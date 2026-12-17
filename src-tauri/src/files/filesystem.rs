use super::Result;
use serde::Serialize;
use ssh2::{FileStat, RenameFlags, Sftp};
use std::{fs, path::Path, time::UNIX_EPOCH};

#[derive(Serialize)]
pub(super) struct Entry {
    pub name: String,
    pub kind: &'static str,
    pub size: u64,
    modified: u64,
    mode: Option<String>,
}
#[derive(Clone, Copy)]
pub(super) struct Side<'a>(pub Option<&'a Sftp>);

pub(super) fn remote_text(path: &Path) -> Result<String> {
    let s = path.to_str().ok_or("远程路径不是有效的 UTF-8。")?;
    if !s.starts_with('/') || s.contains(['\\', '\0']) {
        return Err("仅支持绝对 POSIX 路径。".into());
    }
    Ok(s.to_owned())
}
pub(super) fn component(name: &str, local: bool) -> Result<()> {
    if matches!(name, "" | "." | "..")
        || name.contains(['/', '\\'])
        || name.chars().any(char::is_control)
    {
        return Err("文件名无效，不能包含路径分隔符。".into());
    }
    if local {
        let stem = name
            .split('.')
            .next()
            .unwrap()
            .trim_end()
            .to_ascii_uppercase();
        if name.ends_with([' ', '.'])
            || name.contains([':', '*', '?', '"', '<', '>', '|'])
            || matches!(
                stem.as_str(),
                "AUX" | "CON" | "NUL" | "PRN" | "CONIN$" | "CONOUT$"
            )
            || (stem.starts_with("COM") || stem.starts_with("LPT"))
                && stem[3..].chars().count() == 1
                && stem.ends_with(|c: char| c.is_ascii_digit() || "¹²³".contains(c))
        {
            return Err(format!("Windows 不支持该名称「{name}」。"));
        }
    }
    Ok(())
}
fn local_path(path: &str) -> Result<()> {
    if !Path::new(path).is_absolute() {
        return Err("请选择本机绝对路径。".into());
    }
    #[cfg(windows)]
    if !matches!(Path::new(path).components().next(),Some(std::path::Component::Prefix(p)) if matches!(p.kind(),std::path::Prefix::Disk(_)))
        || path[2..].contains(':')
    {
        return Err("仅支持本机盘符路径。".into());
    }
    if path.split(['\\', '/']).any(|p| p == ".." || p == ".") {
        return Err("路径不能包含相对目录。".into());
    }
    Ok(())
}
fn is_link(m: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if m.file_attributes() & 0x400 != 0 {
            return true;
        }
    }
    m.is_symlink()
}
fn local_entry(name: String, m: fs::Metadata) -> Entry {
    let kind = if is_link(&m) {
        "link"
    } else if m.is_dir() {
        "dir"
    } else if m.is_file() {
        "file"
    } else {
        "other"
    };
    Entry {
        name,
        kind,
        size: m.len(),
        modified: m
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map_or(0, |d| d.as_secs()),
        mode: None,
    }
}
fn remote_entry(name: String, m: FileStat) -> Entry {
    let kind = if m.is_dir() {
        "dir"
    } else if m.is_file() {
        "file"
    } else if m.file_type().is_symlink() {
        "link"
    } else {
        "other"
    };
    Entry {
        name,
        kind,
        size: m.size.unwrap_or(0),
        modified: m.mtime.unwrap_or(0),
        mode: m.perm.map(|p| format!("{:03o}", p & 0o777)),
    }
}

impl Side<'_> {
    pub fn child(self, dir: &str, name: &str) -> Result<String> {
        component(name, self.0.is_none())?;
        if self.0.is_some() {
            Ok(format!("{}/{name}", dir.trim_end_matches('/')))
        } else {
            Ok(Path::new(dir).join(name).to_string_lossy().into_owned())
        }
    }
    pub fn directory(self, path: &str) -> Result<String> {
        if let Some(s) = self.0 {
            remote_text(Path::new(path))?;
            let mut prefix = String::new();
            for name in path.split('/').filter(|p| !p.is_empty()) {
                prefix = self.child(&prefix, name)?;
                if !s
                    .lstat(Path::new(&prefix))
                    .map_err(|_| "远程目录不存在或无权读取。")?
                    .is_dir()
                {
                    return Err("不支持进入链接或特殊文件。".into());
                }
            }
            Ok(if prefix.is_empty() {
                "/".into()
            } else {
                prefix
            })
        } else {
            local_path(path)?;
            for p in Path::new(path).ancestors() {
                let m = fs::symlink_metadata(p).map_err(|_| "本地目录不存在或无权读取。")?;
                if is_link(&m) || !m.is_dir() {
                    return Err("不支持进入链接或目录联接。".into());
                }
            }
            Ok(Path::new(path)
                .components()
                .collect::<std::path::PathBuf>()
                .to_string_lossy()
                .into_owned())
        }
    }
    pub fn inspect(self, path: &str) -> Result<Entry> {
        if let Some(s) = self.0 {
            Ok(remote_entry(
                String::new(),
                s.lstat(Path::new(path))
                    .map_err(|_| "远程文件不存在或无权访问。")?,
            ))
        } else {
            Ok(local_entry(
                String::new(),
                fs::symlink_metadata(path).map_err(|_| "本地文件不存在或无权访问。")?,
            ))
        }
    }
    pub fn list(self, path: &str) -> Result<Vec<Entry>> {
        let mut rows = Vec::new();
        if let Some(s) = self.0 {
            let mut dir = s
                .opendir(Path::new(path))
                .map_err(|_| "无法打开远程目录。")?;
            loop {
                let (name, m) = match dir.readdir() {
                    Ok(v) => v,
                    Err(e) if e.code() == ssh2::ErrorCode::Session(-16) => break,
                    Err(_) => return Err("远程目录读取中断，请刷新或重新连接。".into()),
                };
                let name = name.to_str().ok_or("不支持非 UTF-8 文件名。")?;
                if matches!(name, "." | "..") {
                    continue;
                }
                component(name, false)?;
                rows.push(remote_entry(name.to_owned(), m));
                if rows.len() > 50000 {
                    return Err("单个目录超过 5 万项。".into());
                }
            }
        } else {
            for item in fs::read_dir(path).map_err(|_| "无法打开本地目录。")? {
                let item = item.map_err(|_| "本地目录读取失败。")?;
                let name = item
                    .file_name()
                    .into_string()
                    .map_err(|_| "文件名编码不受支持。")?;
                match fs::symlink_metadata(item.path()) {
                    Ok(m) => rows.push(local_entry(name, m)),
                    Err(_) => rows.push(Entry {
                        name,
                        kind: "other",
                        size: 0,
                        modified: 0,
                        mode: None,
                    }),
                }
                if rows.len() > 50000 {
                    return Err("单个目录超过 5 万项。".into());
                }
            }
        }
        Ok(rows)
    }
    pub fn vacant(self, path: &str) -> Result<()> {
        let missing = if let Some(s) = self.0 {
            matches!(s.lstat(Path::new(path)),Err(e) if matches!(e.code(),ssh2::ErrorCode::SFTP(2)|ssh2::ErrorCode::SFTP(10)))
        } else {
            matches!(fs::symlink_metadata(path),Err(e) if e.kind()==std::io::ErrorKind::NotFound)
        };
        if missing {
            Ok(())
        } else {
            Err(format!("目标已存在或无法检查，已停止以防覆盖「{path}」。"))
        }
    }
    pub fn mkdir(self, path: &str) -> Result<()> {
        if let Some(s) = self.0 {
            s.mkdir(Path::new(path), 0o755)
                .map_err(|_| "无法创建远程目录。".into())
        } else {
            fs::create_dir(path).map_err(|_| "无法创建本地目录。".into())
        }
    }
    pub fn rename(self, path: &str, to: &str) -> Result<()> {
        self.vacant(to)?;
        if let Some(s) = self.0 {
            s.rename(Path::new(path), Path::new(to), Some(RenameFlags::empty()))
                .map_err(|_| "远程重命名失败。".into())
        } else {
            fs::rename(path, to).map_err(|_| "本地重命名失败。".into())
        }
    }
}

pub(super) fn change(
    side: Side,
    path: &str,
    action: &str,
    name: &str,
    value: &str,
    confirmed: bool,
) -> Result<()> {
    let dir = side.directory(path)?;
    let file = side.child(&dir, name)?;
    if action == "mkdir" {
        return side.mkdir(&file);
    }
    let kind = side.inspect(&file)?.kind;
    if !matches!(kind, "dir" | "file") {
        return Err("不支持修改链接或特殊文件。".into());
    }
    match action {
        "rename" => side.rename(&file, &side.child(&dir, value)?),
        "delete" if confirmed => {
            let result = if let Some(s) = side.0 {
                if kind == "dir" {
                    s.rmdir(Path::new(&file))
                } else {
                    s.unlink(Path::new(&file))
                }
                .is_ok()
            } else if kind == "dir" {
                fs::remove_dir(&file).is_ok()
            } else {
                fs::remove_file(&file).is_ok()
            };
            if result {
                Ok(())
            } else {
                Err("删除失败，请检查权限及目录是否为空。".into())
            }
        }
        "chmod"
            if confirmed && value.len() == 3 && value.bytes().all(|b| matches!(b, b'0'..=b'7')) =>
        {
            let s = side.0.ok_or("仅能修改远程权限。")?;
            s.setstat(
                Path::new(&file),
                FileStat {
                    perm: Some(u32::from_str_radix(value, 8).unwrap()),
                    uid: None,
                    gid: None,
                    size: None,
                    mtime: None,
                    atime: None,
                },
            )
            .map_err(|_| "权限修改失败。".into())
        }
        _ => Err("操作未确认或参数不正确。".into()),
    }
}
