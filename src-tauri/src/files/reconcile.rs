use super::{filesystem::Side, Result};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use ssh2::{OpenFlags, OpenType, Sftp};
use std::{collections::BTreeMap, fs, io::Read, path::Path};
use uuid::Uuid;

const TEXT_LIMIT: u64 = 2 * 1024 * 1024;

pub(super) fn reader(side: Side, path: &str) -> Result<Box<dyn Read>> {
    if side.inspect(path)?.kind != "file" {
        return Err("只支持普通文件。".into());
    }
    if let Some(s) = side.0 {
        Ok(Box::new(s.open(path).map_err(|_| "无法读取远程文件。")?))
    } else {
        Ok(Box::new(
            fs::File::open(path).map_err(|_| "无法读取本地文件。")?,
        ))
    }
}
pub(super) fn hash(input: &mut dyn Read) -> Result<String> {
    let mut h = Sha256::new();
    std::io::copy(input, &mut h).map_err(|_| "校验文件时读取失败。")?;
    Ok(format!("{:x}", h.finalize()))
}
fn revision(side: Side, path: &str) -> Result<String> {
    hash(&mut reader(side, path)?)
}
pub(super) fn read_text(side: Side, dir: &str, name: &str) -> Result<serde_json::Value> {
    let path = side.child(&side.directory(dir)?, name)?;
    text(reader(side, &path)?)
}
pub(super) fn text(input: impl Read) -> Result<serde_json::Value> {
    let mut bytes = Vec::new();
    input
        .take(TEXT_LIMIT + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| "读取文件失败。")?;
    if bytes.len() > TEXT_LIMIT as usize || bytes.contains(&0) {
        return Err("仅支持 2 MiB 以内的 UTF-8 文本。".into());
    }
    let body = std::str::from_utf8(&bytes).map_err(|_| "文件不是 UTF-8 文本。")?;
    Ok(serde_json::json!({"body":body,"revision":crate::companion_sync::digest(&bytes)}))
}
pub(super) fn save_text(
    side: Side,
    dir: &str,
    name: &str,
    body: &str,
    expected: &str,
) -> Result<()> {
    if body.len() > TEXT_LIMIT as usize || body.contains('\0') {
        return Err("文本超过大小限制或包含空字符。".into());
    }
    let target = side.child(&side.directory(dir)?, name)?;
    replace(side, &target, expected, &mut body.as_bytes())
}
pub(super) fn replace(side: Side, path: &str, expected: &str, input: &mut dyn Read) -> Result<()> {
    let conflict = "目标文件已变化，请重新读取或对比。";
    if revision(side, path)? != expected {
        return Err(conflict.into());
    }
    if let Some(s) = side.0 {
        let parent = path.rsplit_once('/').unwrap().0;
        let key = Uuid::new_v4();
        let tmp = format!("{parent}/.penguin-{key}.tmp");
        let bak = format!("{parent}/.penguin-{key}.bak");
        let stat = s.lstat(Path::new(path)).map_err(|_| "无法获取原始权限。")?;
        let mut out = s
            .open_mode(
                &tmp,
                OpenFlags::EXCLUSIVE | OpenFlags::WRITE,
                0o600,
                OpenType::File,
            )
            .map_err(|_| "无法创建暂存文件。")?;
        let result = (|| {
            let len = std::io::copy(input, &mut out).map_err(|_| "写入未完成。")?;
            out.close().map_err(|_| "服务器未确认写入。")?;
            if side.inspect(&tmp)?.size != len {
                return Err("文件长度不符。".into());
            }
            if let Some(mode) = stat.perm {
                s.setstat(
                    Path::new(&tmp),
                    ssh2::FileStat {
                        perm: Some(mode & 0o777),
                        size: None,
                        uid: None,
                        gid: None,
                        atime: None,
                        mtime: None,
                    },
                )
                .map_err(|_| "无法保留原始权限。")?;
            }
            if revision(side, path)? != expected {
                return Err(conflict.into());
            }
            side.rename(path, &bak)?;
            if let Err(e) = side.rename(&tmp, path) {
                side.rename(&bak, path)
                    .map_err(|_| format!("回滚未完成，原文件保存在 {bak}"))?;
                return Err(e);
            }
            s.unlink(Path::new(&bak))
                .map_err(|_| format!("已写入，旧文件仍在 {bak}"))
        })();
        if result.is_err() {
            let _ = s.unlink(Path::new(&tmp));
        }
        result
    } else {
        let mut tmp = tempfile::NamedTempFile::new_in(Path::new(path).parent().ok_or("无效目录")?)
            .map_err(|_| "无法创建临时文件。")?;
        std::io::copy(input, tmp.as_file_mut()).map_err(|_| "无法写入本地文件。")?;
        tmp.as_file().sync_all().map_err(|_| "磁盘写入失败。")?;
        if revision(side, path)? != expected {
            return Err(conflict.into());
        }
        #[cfg(windows)]
        {
            use windows::{
                core::{HSTRING, PCWSTR},
                Win32::Storage::FileSystem::ReplaceFileW,
            };
            // Preserve the original ACL and named streams such as Zone.Identifier.
            let temp = tmp.into_temp_path();
            let replacement = HSTRING::from(temp.to_str().ok_or("本地临时路径无效。")?);
            unsafe {
                ReplaceFileW(
                    &HSTRING::from(path),
                    &replacement,
                    PCWSTR::null(),
                    Default::default(),
                    None,
                    None,
                )
            }
            .map_err(|_| "本地文件替换失败，请检查权限或文件占用。")?;
        }
        #[cfg(not(windows))]
        tmp.persist(path).map_err(|_| "本地文件替换失败。")?;
        Ok(())
    }
}

#[derive(Serialize, Deserialize)]
pub(crate) struct Diff {
    pub(super) path: String,
    local: Option<String>,
    remote: Option<String>,
    kind: String,
}
fn scan(side: Side, base: &str) -> Result<BTreeMap<String, String>> {
    let mut pending = vec![(side.directory(base)?, String::new())];
    let mut files = BTreeMap::new();
    while let Some((dir, prefix)) = pending.pop() {
        if prefix.matches('/').count() > 64 {
            return Err("目录过深。".into());
        }
        for item in side.list(&dir)? {
            if super::transfer::internal(&item.name) {
                continue;
            }
            if files.len() >= 10000 {
                return Err("目录超过一万项，请缩小范围。".into());
            }
            let path = side.child(&dir, &item.name)?;
            let rel = format!("{prefix}{}", item.name);
            let value = if !matches!(item.kind, "file" | "dir") {
                "blocked".into()
            } else if item.kind == "dir" {
                side.directory(&path)?;
                pending.push((path, format!("{rel}/")));
                "dir".into()
            } else {
                revision(side, &path)?
            };
            files.insert(rel, value);
        }
    }
    Ok(files)
}
pub(super) fn compare(s: &Sftp, local: &str, remote: &str) -> Result<Vec<Diff>> {
    let a = scan(Side(None), local)?;
    let b = scan(Side(Some(s)), remote)?;
    Ok(differences(a, b))
}
fn differences(mut a: BTreeMap<String, String>, mut b: BTreeMap<String, String>) -> Vec<Diff> {
    let keys = a
        .keys()
        .chain(b.keys())
        .cloned()
        .collect::<std::collections::BTreeSet<_>>();
    let mut out = vec![];
    let mut blocked = std::collections::HashSet::new();
    for path in keys {
        if path
            .match_indices('/')
            .any(|(i, _)| blocked.contains(&path[..i]))
        {
            continue;
        }
        let local = a.remove(&path);
        let remote = b.remove(&path);
        let unsafe_type =
            local.as_deref() == Some("blocked") || remote.as_deref() == Some("blocked");
        if !unsafe_type && local == remote {
            continue;
        }
        let dir = |v: &Option<String>| v.as_deref() == Some("dir");
        let kind = if unsafe_type
            || local.is_some() && remote.is_some() && (dir(&local) || dir(&remote))
        {
            blocked.insert(path.clone());
            "blocked"
        } else if dir(&local) || dir(&remote) {
            "dir"
        } else {
            "file"
        };
        out.push(Diff {
            path,
            local,
            remote,
            kind: kind.into(),
        });
    }
    out
}

pub(super) fn apply(
    s: &Sftp,
    local: &str,
    remote: &str,
    row: Diff,
    upload: bool,
    overwrite: bool,
) -> Result<()> {
    if row.kind == "blocked" {
        return Err("无法同步链接或类型冲突项。".into());
    }
    let (from, to, src, dst, a, b) = if upload {
        (
            Side(None),
            Side(Some(s)),
            local,
            remote,
            row.local,
            row.remote,
        )
    } else {
        (
            Side(Some(s)),
            Side(None),
            remote,
            local,
            row.remote,
            row.local,
        )
    };
    let mut src = from.directory(src)?;
    let mut dst = to.directory(dst)?;
    let mut parts = row.path.split('/').peekable();
    while let Some(name) = parts.next() {
        let source = from.child(&src, name)?;
        let target = to.child(&dst, name)?;
        if parts.peek().is_some() {
            src = from.directory(&source)?;
            dst = to.directory(&target)?;
            continue;
        }
        if a.as_deref() == Some("dir") && b.is_none() && from.inspect(&source)?.kind == "dir" {
            return to.mkdir(&target);
        }
        if revision(from, &source)? != a.ok_or("方向无效。")? {
            return Err("源文件已变化，请重新对比。".into());
        }
        if let Some(expected) = b {
            if !overwrite || row.kind != "file" {
                return Err("未授权覆盖。".into());
            }
            return replace(to, &target, &expected, &mut reader(from, &source)?);
        }
        return super::transfer::copy(s, upload, &source, &dst, &false.into(), |_, _| {})
            .map(|_| ());
    }
    Err("相对路径无效。".into())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn blocked_parent_cannot_schedule_its_children() {
        let a = BTreeMap::from([
            ("x".into(), "dir".into()),
            ("x/y".into(), "abc".into()),
            ("z".into(), "blocked".into()),
        ]);
        let b = BTreeMap::from([("x".into(), "def".into())]);
        let rows = differences(a, b);
        assert_eq!(rows.len(), 2);
        assert!(rows.iter().all(|r| r.kind == "blocked"));
    }
    #[test]
    fn local_replace_rejects_stale_revision() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("f");
        let file = path.to_str().unwrap();
        fs::write(file, b"v1").unwrap();
        let token = revision(Side(None), file).unwrap();
        replace(Side(None), file, &token, &mut &b"v2"[..]).unwrap();
        assert!(replace(Side(None), file, &token, &mut &b"v3"[..]).is_err());
        assert_eq!(fs::read(file).unwrap(), b"v2");
    }
}
