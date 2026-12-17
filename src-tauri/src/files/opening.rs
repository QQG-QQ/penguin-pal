use super::{reconcile, storage, ManagerState, Result, Side};
use serde_json::{json, Value};
use std::{
    fs,
    io::{Read, Seek},
    path::Path,
};
use uuid::Uuid;

// Never pass scripts, shortcuts, executables or unknown extensions to the shell.
fn external(name: &str) -> bool {
    let ext = Path::new(name)
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or_default();
    const ALLOWED: &[&str] = &[
        "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "rtf", "odt", "ods", "odp", "zip",
        "rar", "7z", "tar", "gz", "tgz", "xz", "bz2", "zst", "png", "jpg", "jpeg", "bmp", "gif",
        "webp", "tif", "tiff", "mp3", "wav", "flac", "mp4", "mkv", "mov",
    ];
    ALLOWED.iter().any(|kind| ext.eq_ignore_ascii_case(kind))
}

#[cfg(windows)]
fn launch(path: &str) -> Result<()> {
    use windows::{
        core::{w, HSTRING, PCWSTR},
        Win32::{
            System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED},
            UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL},
        },
    };
    let file = HSTRING::from(path);
    // Shell extensions can require an STA. No arguments or command interpreter.
    let result = unsafe {
        let initialized = CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok();
        let code = ShellExecuteW(
            None,
            w!("open"),
            &file,
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        );
        if initialized {
            CoUninitialize()
        }
        code.0 as isize
    };
    match result {
        0..=32 => Err(format!(
            "Windows 无法打开文件，请检查默认应用和访问权限（{result}）。"
        )),
        _ => Ok(()),
    }
}
#[cfg(not(windows))]
fn launch(_: &str) -> Result<()> {
    Err("当前平台不支持调用 Windows 默认应用。".into())
}

const COPY_LIMIT: u64 = 256 * 1024 * 1024;
pub(super) struct Copy {
    id: String,
    path: String,
    name: String,
    local: String,
    revision: String,
    writable: bool,
}

fn download(
    input: impl Read,
    size: u64,
    name: &str,
) -> Result<(tempfile::TempDir, String, String)> {
    if size > COPY_LIMIT {
        return Err("远程文件超过 256 MiB，请用“下载”保存后打开。".into());
    }
    let dir = tempfile::Builder::new()
        .prefix("PenguinPal-")
        .tempdir()
        .map_err(|_| "无法创建临时目录。")?;
    let parent = Side(None).directory(dir.path().to_str().ok_or("临时路径无效。")?)?;
    let local = Side(None).child(&parent, name)?;
    let mut out = fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .read(true)
        .open(&local)
        .map_err(|_| "无法创建本地副本。")?;
    let count = std::io::copy(&mut input.take(size + 1), &mut out)
        .map_err(|_| "下载失败，请检查连接及剩余空间。")?;
    if count != size {
        return Err("文件长度已变化，请刷新后重试。".into());
    }
    out.rewind().map_err(|_| "无法读取副本。")?;
    let revision = reconcile::hash(&mut out)?;
    drop(out);
    #[cfg(windows)]
    fs::write(
        format!("{local}:Zone.Identifier"),
        b"[ZoneTransfer]\r\nZoneId=3\r\n",
    )
    .map_err(|_| "无法为远程文件标记来源，请手动下载。")?;
    Ok((dir, local, revision))
}

impl Copy {
    fn file(&self) -> Result<fs::File> {
        let parent = Path::new(&self.local)
            .parent()
            .and_then(Path::to_str)
            .ok_or("副本路径无效。")?;
        Side(None).directory(parent)?;
        if Side(None).inspect(&self.local)?.kind != "file" {
            return Err("副本已被替换。".into());
        }
        let mut options = fs::OpenOptions::new();
        #[cfg(windows)]
        {
            use std::os::windows::fs::OpenOptionsExt;
            options.share_mode(1); // FILE_SHARE_READ: keep bytes stable until the upload ends.
        }
        options
            .read(true)
            .open(&self.local)
            .map_err(|_| "请先保存并关闭外部应用中的文件。".into())
    }
}

impl Drop for Copy {
    fn drop(&mut self) {
        // Keep unsent edits and never recursively remove extracted archive contents.
        if self
            .file()
            .and_then(|mut f| reconcile::hash(&mut f))
            .is_ok_and(|h| h == self.revision)
        {
            let _ = fs::remove_file(&self.local);
            if let Some(parent) = Path::new(&self.local).parent() {
                let _ = fs::remove_dir(parent);
            }
        }
    }
}

impl ManagerState {
    pub(super) fn open_file(
        &self,
        id: Option<String>,
        path: String,
        name: String,
    ) -> Result<Value> {
        self.open_with(id, path, name, launch)
    }

    fn open_with(
        &self,
        id: Option<String>,
        path: String,
        name: String,
        open: impl FnOnce(&str) -> Result<()>,
    ) -> Result<Value> {
        let Some(id) = id else {
            let side = Side(None);
            if !external(&name) {
                return reconcile::read_text(side, &path, &name);
            }
            let file = side.child(&side.directory(&path)?, &name)?;
            if side.inspect(&file)?.kind != "file" {
                return Err("仅支持打开普通文件。".into());
            }
            open(&file)?;
            return Ok(Value::Null);
        };
        let store = self
            .stores
            .lock()
            .map_err(|_| "存储忙。")?
            .get(&id)
            .cloned();
        let writable = store.is_none();
        let (dir, local, revision) = if let Some(op) = store {
            super::filesystem::component(&name, false)?;
            let key = storage::checked(&format!("{}/{name}", path.trim_end_matches('/')))?;
            let meta = op.stat(&key).map_err(|_| "无法读取文件信息。")?;
            if !meta.is_file() {
                return Err("仅支持打开普通文件。".into());
            }
            let input = op
                .reader(&key)
                .and_then(|r| r.into_std_read(..))
                .map_err(|_| "无法读取文件。")?;
            if !external(&name) {
                return reconcile::text(input);
            }
            download(input, meta.content_length(), &name)?
        } else {
            let link = self.link(&id)?;
            let side = Side(Some(&link.sftp));
            if !external(&name) {
                return reconcile::read_text(side, &path, &name);
            }
            let file = side.child(&side.directory(&path)?, &name)?;
            let size = side.inspect(&file)?.size;
            download(reconcile::reader(side, &file)?, size, &name)?
        };
        open(&local)?;
        let key = Uuid::new_v4().to_string();
        let response = json!({"key":key,"local":local,"writable":writable});
        let _ = dir.keep();
        self.copies.lock().map_err(|_| "副本列表忙。")?.insert(
            key,
            Copy {
                id,
                path,
                name,
                local,
                revision,
                writable,
            },
        );
        Ok(response)
    }

    pub(super) fn finish_copy(&self, key: &str, upload: bool) -> Result<Value> {
        let mut copies = self.copies.lock().map_err(|_| "副本列表忙。")?;
        let copy = copies.get_mut(key).ok_or("副本已关闭。")?;
        if upload {
            if !copy.writable {
                return Err("此协议仅支持打开副本。".into());
            }
            let _guard = self.writes.try_lock().map_err(|_| "正在写入文件。")?;
            let link = self.link(&copy.id)?;
            let side = Side(Some(&link.sftp));
            let target = side.child(&side.directory(&copy.path)?, &copy.name)?;
            let mut file = copy.file()?;
            let revision = reconcile::hash(&mut file)?;
            if revision == copy.revision {
                return Err("副本没有变化，请在外部应用中保存后再回传。".into());
            }
            file.rewind().map_err(|_| "无法读取副本。")?;
            reconcile::replace(side, &target, &copy.revision, &mut file)?;
            copy.revision = revision;
        }
        copies.remove(key);
        Ok(Value::Null)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opens_data_only_and_edits_local_text_with_conflict_detection() {
        for name in [
            "测试.PdF",
            "表格.xlsx",
            "photo.JPG",
            "a.tar.gz",
            "a.7z",
            "a.zip",
        ] {
            assert!(external(name));
        }
        for name in [
            "a.zip.exe",
            "a.url",
            "a.lnk",
            "a.bat",
            "a.ps1",
            "a.js",
            "a.html",
            "Makefile",
        ] {
            assert!(!external(name));
        }
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().to_str().unwrap();
        let file = tmp.path().join("example.cmd");
        let service = ManagerState::new(tmp.path());
        fs::write(&file, b"@rem text\r\n").unwrap();
        #[cfg(windows)]
        let zone = format!("{}:Zone.Identifier", file.display());
        #[cfg(windows)]
        fs::write(&zone, b"[ZoneTransfer]\r\nZoneId=3\r\n").unwrap();
        let data = service
            .open_file(None, dir.into(), "example.cmd".into())
            .unwrap();
        assert_eq!(data["body"], "@rem text\r\n");
        let rev = data["revision"].as_str().unwrap();
        reconcile::save_text(Side(None), dir, "example.cmd", "changed", rev).unwrap();
        assert!(reconcile::save_text(Side(None), dir, "example.cmd", "stale", rev).is_err());
        assert_eq!(fs::read(file).unwrap(), b"changed");
        #[cfg(windows)]
        assert!(fs::read_to_string(zone).unwrap().contains("ZoneId=3"));
        assert!(service
            .open_file(None, dir.into(), "../a.zip".into())
            .is_err());
        assert!(service.finish_copy("invalid", true).is_err());
        assert!(reconcile::text(&b"abc\0def"[..]).is_err());
        assert!(reconcile::text(&[0xff][..]).is_err());
        assert!(reconcile::text(std::io::repeat(b'a')).is_err());
    }

    #[test]
    #[ignore = "requires isolated loopback SFTP fixture on stdin"]
    fn sftp_external_save_and_conflict() {
        let mut line = String::new();
        std::io::stdin().read_line(&mut line).unwrap();
        let cfg: Value = serde_json::from_str(&line).unwrap();
        let site = super::super::Site {
            name: "test".into(),
            host: "127.0.0.1".into(),
            port: cfg["port"].as_u64().unwrap() as u16,
            username: "tester".into(),
            fingerprint: cfg["fingerprint"].as_str().unwrap().into(),
        };
        let link = super::super::connect(&site, cfg["password"].as_str().unwrap()).unwrap();
        let temp = tempfile::tempdir().unwrap();
        let service = ManagerState::new(temp.path());
        let id = Uuid::new_v4().to_string();
        let path = link.home.clone();
        let name = format!("{}.docx", Uuid::new_v4());
        let remote = Side(Some(&link.sftp)).child(&path, &name).unwrap();
        use std::io::Write;
        link.sftp
            .create(Path::new(&remote))
            .unwrap()
            .write_all(b"v1")
            .unwrap();
        service
            .links
            .lock()
            .unwrap()
            .insert(id.clone(), std::sync::Arc::new(link));
        let open = || {
            service
                .open_with(Some(id.clone()), path.clone(), name.clone(), |file| {
                    assert_eq!(fs::read(file).unwrap(), b"v1");
                    Ok(())
                })
                .unwrap()
        };
        let a = open();
        let b = open();
        let key = a["key"].as_str().unwrap();
        let local = a["local"].as_str().unwrap();
        assert!(service
            .finish_copy(key, true)
            .unwrap_err()
            .contains("没有变化"));
        fs::write(local, b"v2\0").unwrap();
        service.finish_copy(key, true).unwrap();
        assert!(!Path::new(local).exists());
        let stale = b["local"].as_str().unwrap();
        fs::write(stale, b"v3").unwrap();
        let key = b["key"].as_str().unwrap();
        assert!(service
            .finish_copy(key, true)
            .unwrap_err()
            .contains("已变化"));
        service.finish_copy(key, false).unwrap();
        assert_eq!(fs::read(stale).unwrap(), b"v3");
        fs::remove_file(stale).unwrap();
        fs::remove_dir(Path::new(stale).parent().unwrap()).unwrap();
        let link = service.link(&id).unwrap();
        let mut bytes = vec![];
        link.sftp
            .open(&remote)
            .unwrap()
            .read_to_end(&mut bytes)
            .unwrap();
        assert_eq!(bytes, b"v2\0");
        link.sftp.unlink(Path::new(&remote)).unwrap();
    }

    #[test]
    fn isolated_copies_check_size_and_keep_unsent_changes() {
        let make = || {
            let (dir, local, revision) = download(&b"abc"[..], 3, "example.zip").unwrap();
            let _ = dir.keep();
            Copy {
                id: String::new(),
                path: "/".into(),
                name: "example.zip".into(),
                local,
                revision,
                writable: false,
            }
        };
        let first = make();
        let second = make();
        assert_ne!(first.local, second.local);
        let a = first.local.clone();
        let b = second.local.clone();
        #[cfg(windows)]
        assert!(fs::read_to_string(format!("{a}:Zone.Identifier"))
            .unwrap()
            .contains("ZoneId=3"));
        fs::write(&b, b"new").unwrap();
        drop(first);
        drop(second);
        assert!(!Path::new(&a).exists());
        assert_eq!(fs::read(&b).unwrap(), b"new");
        fs::remove_file(&b).unwrap();
        fs::remove_dir(Path::new(&b).parent().unwrap()).unwrap();
        for size in [1, 4, COPY_LIMIT + 1] {
            assert!(download(&b"abc"[..], size, "a.zip").is_err());
        }
        assert!(download(&b"abc"[..], 3, "../a.zip").is_err());
    }
}
