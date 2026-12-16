use super::{filesystem::Side, Result};
use crate::companion_sync::digest;
use ssh2::{OpenFlags, OpenType, Sftp};
use std::{
    fs,
    io::{Read, Seek, SeekFrom, Write},
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
    time::Instant,
};

pub(super) fn partial_name(source: &str, size: u64) -> String {
    let id = digest(format!("{source}\0{size}").as_bytes());
    format!(".penguin-{}.part", &id[..24])
}
pub(super) fn internal(name: &str) -> bool {
    let Some(rest) = name.strip_prefix(".penguin-") else {
        return false;
    };
    match rest.rsplit_once('.') {
        Some((hash, "part")) => hash.len() == 24 && hash.bytes().all(|b| b.is_ascii_hexdigit()),
        Some((id, "tmp" | "bak")) => uuid::Uuid::parse_str(id).is_ok(),
        _ => false,
    }
}

fn verify_prefix(
    a: &mut dyn Read,
    b: &mut dyn Read,
    mut n: u64,
    cancel: &AtomicBool,
) -> Result<()> {
    let mut x = vec![0; 131072];
    let mut y = vec![0; 131072];
    while n > 0 {
        check(cancel)?;
        let len = n.min(x.len() as u64) as usize;
        a.read_exact(&mut x[..len]).map_err(|_| "源文件已变化。")?;
        b.read_exact(&mut y[..len]).map_err(|_| "无法读取断点。")?;
        if x[..len] != y[..len] {
            return Err("断点内容不一致，请核对临时文件。".into());
        }
        n -= len as u64;
    }
    Ok(())
}

fn check(cancel: &AtomicBool) -> Result<()> {
    if cancel.load(Ordering::Acquire) {
        Err("已取消传输。".into())
    } else {
        Ok(())
    }
}
struct Item {
    src: String,
    dst: String,
    size: Option<u64>,
}
pub(super) fn copy(
    sftp: &Sftp,
    upload: bool,
    source: &str,
    destination: &str,
    cancel: &AtomicBool,
    mut progress: impl FnMut(u64, u64),
) -> Result<u64> {
    let (from, to) = if upload {
        (Side(None), Side(Some(sftp)))
    } else {
        (Side(Some(sftp)), Side(None))
    };
    let (parent, name) = if upload {
        let path = Path::new(source);
        (
            path.parent()
                .and_then(Path::to_str)
                .ok_or("请选择本机文件或目录。")?,
            path.file_name()
                .and_then(|n| n.to_str())
                .ok_or("无效文件名。")?,
        )
    } else {
        let (dir, name) = source.rsplit_once('/').ok_or("远程路径无效。")?;
        (if dir.is_empty() { "/" } else { dir }, name)
    };
    let src = from.child(&from.directory(parent)?, name)?;
    let destination = to.directory(destination)?;
    let dst = to.child(&destination, name)?;
    to.vacant(&dst)?;
    let mut todo = vec![(src, dst, 0)];
    let mut plan = Vec::new();
    let mut total = 0u64;
    let mut names = std::collections::HashSet::new();
    while let Some((src, dst, depth)) = todo.pop() {
        check(cancel)?;
        if depth > 64 || plan.len() + todo.len() >= 50000 {
            return Err("目录超过 64 层或 5 万项。".into());
        }
        if !upload && !names.insert(dst.to_lowercase()) {
            return Err("目录中存在 Windows 同名冲突。".into());
        }
        let entry = from.inspect(&src)?;
        let size = match entry.kind {
            "dir" => {
                for child in from.list(&src)? {
                    if internal(&child.name) {
                        continue;
                    }
                    todo.push((
                        from.child(&src, &child.name)?,
                        to.child(&dst, &child.name)?,
                        depth + 1,
                    ))
                }
                None
            }
            "file" => {
                total = total.checked_add(entry.size).ok_or("传输大小无效。")?;
                Some(entry.size)
            }
            _ => return Err(format!("无法传输链接或特殊文件「{src}」。")),
        };
        plan.push(Item { src, dst, size });
    }
    progress(0, total);
    let mut last = Instant::now();
    let mut done = 0;
    let mut buffer = vec![0u8; 128 * 1024];
    for Item { src, dst, size } in plan {
        check(cancel)?;
        let Some(size) = size else {
            to.mkdir(&dst)?;
            continue;
        };
        let current = from.inspect(&src)?;
        if current.kind != "file" || current.size != size {
            return Err("源文件已变化。".into());
        }
        let part = partial_name(&src, size);
        let tmp = if upload {
            to.child(dst.rsplit_once('/').ok_or("无效的上传路径。")?.0, &part)?
        } else {
            to.child(
                Path::new(&dst)
                    .parent()
                    .and_then(Path::to_str)
                    .ok_or("无效的下载路径。")?,
                &part,
            )?
        };
        let resume = to.inspect(&tmp).ok();
        if resume
            .as_ref()
            .is_some_and(|e| e.kind != "file" || e.size > size)
        {
            return Err(format!("断点异常，请检查 {tmp}"));
        }
        let offset = resume.as_ref().map_or(0, |e| e.size);
        let mut stream = |input: &mut dyn Read, output: &mut dyn Write| -> Result<()> {
            let mut written = offset;
            done += offset;
            progress(done, total);
            loop {
                check(cancel)?;
                let n = input.read(&mut buffer).map_err(|_| "读取文件失败。")?;
                if n == 0 {
                    break;
                }
                written += n as u64;
                if written > size {
                    return Err("源文件大小已变化。".into());
                }
                output
                    .write_all(&buffer[..n])
                    .map_err(|_| "写入失败，请检查连接、权限及剩余空间。")?;
                done += n as u64;
                if last.elapsed().as_millis() >= 180 {
                    progress(done, total);
                    last = Instant::now()
                }
            }
            if written != size {
                return Err("文件大小变化或数据传输不完整。".into());
            }
            output.flush().map_err(|_| "无法完成文件写入。")?;
            check(cancel)
        };
        if upload {
            let mut input = fs::File::open(&src).map_err(|_| "无法读取本地文件。")?;
            if offset > 0 {
                let mut prev = sftp.open(&tmp).map_err(|_| "无法打开上传断点。")?;
                verify_prefix(&mut input, &mut prev, offset, cancel)?;
            }
            let mut out = sftp
                .open_mode(
                    &tmp,
                    if resume.is_some() {
                        OpenFlags::WRITE
                    } else {
                        OpenFlags::WRITE | OpenFlags::EXCLUSIVE
                    },
                    0o600,
                    OpenType::File,
                )
                .map_err(|_| "无法在远程目录创建文件。")?;
            out.seek(SeekFrom::Start(offset))
                .map_err(|_| "无法定位断点。")?;
            let result = stream(&mut input, &mut out);
            let closed = out.close().map_err(|_| "远程写入未确认。".to_owned());
            drop(out);
            let result = result.and(closed).and_then(|_| {
                let actual = to.inspect(&tmp)?;
                if actual.kind != "file" || actual.size != size {
                    return Err("远程文件大小校验失败。".into());
                }
                check(cancel)?;
                to.rename(&tmp, &dst)
            });
            result?;
        } else {
            let mut input = sftp.open(&src).map_err(|_| "无法打开远程文件。")?;
            let mut out = fs::OpenOptions::new()
                .create_new(resume.is_none())
                .read(true)
                .write(true)
                .open(&tmp)
                .map_err(|_| "无法打开下载断点。")?;
            verify_prefix(&mut input, &mut out, offset, cancel)?;
            stream(&mut input, &mut out)?;
            out.sync_all().map_err(|_| "本地文件写入失败。")?;
            drop(out);
            let actual = to.inspect(&tmp)?;
            if actual.kind != "file" || actual.size != size {
                return Err("本地文件大小校验失败。".into());
            }
            check(cancel)?;
            to.rename(&tmp, &dst)?;
        }
    }
    progress(done, total);
    Ok(total)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn resume_requires_matching_path_size_and_contents() {
        assert_ne!(partial_name("/a/f", 3), partial_name("/b/f", 3));
        assert_ne!(partial_name("/a/f", 3), partial_name("/a/f", 4));
        assert!(internal(&partial_name("/a/f", 3)));
        assert!(!internal(".penguin-user.txt"));
        assert!(verify_prefix(&mut &b"abc"[..], &mut &b"abd"[..], 3, &false.into()).is_err());
        assert!(verify_prefix(&mut &b"abc"[..], &mut &b"abc"[..], 3, &true.into()).is_err());
    }
}
