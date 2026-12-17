use super::{filesystem::Side, Result};
use opendal::{blocking::Operator, services};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    fs,
    io::{Read, Write},
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
};

#[derive(Deserialize)]
pub(crate) struct Config {
    kind: String,
    endpoint: String,
    user: String,
    password: String,
    bucket: String,
    region: String,
}
pub(super) fn connect(c: Config) -> Result<Operator> {
    if [&c.endpoint, &c.user, &c.password, &c.bucket, &c.region]
        .iter()
        .any(|s| s.chars().any(char::is_control))
    {
        return Err("连接参数不能包含控制字符。".into());
    }
    let url = reqwest::Url::parse(&c.endpoint).map_err(|_| "请填写完整的服务地址。")?;
    if url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err("请单独填写账户信息。".into());
    }
    let bad = |_: opendal::Error| "协议配置无效，请检查地址和参数。";
    let op = match (c.kind.as_str(), url.scheme()) {
        ("ftp", "ftp") | ("ftps", "ftps") => {
            if url.path() != "/" && !url.path().is_empty() {
                return Err("FTP 地址请只填写主机与端口。".into());
            }
            opendal::Operator::new(
                services::Ftp::default()
                    .endpoint(c.endpoint.trim_end_matches('/'))
                    .user(&c.user)
                    .password(&c.password),
            )
            .map_err(bad)?
            .finish()
        }
        ("webdav", "https") => opendal::Operator::new(
            services::Webdav::default()
                .endpoint(&c.endpoint)
                .username(&c.user)
                .password(&c.password),
        )
        .map_err(bad)?
        .finish(),
        ("s3", "https")
            if !c.bucket.is_empty()
                && !c.user.is_empty()
                && !c.password.is_empty()
                && !c.region.is_empty() =>
        {
            opendal::Operator::new(
                services::S3::default()
                    .disable_config_load()
                    .disable_ec2_metadata()
                    .endpoint(&c.endpoint)
                    .region(&c.region)
                    .bucket(&c.bucket)
                    .access_key_id(&c.user)
                    .secret_access_key(&c.password),
            )
            .map_err(bad)?
            .finish()
        }
        _ => return Err("协议与地址不匹配，WebDAV 和 S3 需要 HTTPS。".into()),
    };
    Operator::new(op).map_err(|_| "无法启动存储服务。".into())
}
pub(super) fn checked(path: &str) -> Result<String> {
    if !path.starts_with('/')
        || path.contains('\\')
        || path.chars().any(char::is_control)
        || path.split('/').any(|p| matches!(p, "." | ".."))
    {
        return Err("远程路径无效。".into());
    }
    let clean = path.trim_matches('/');
    if clean.contains("//") || clean.split('/').any(|name| name.trim() != name) {
        return Err("远程路径包含空段或首尾空格。".into());
    }
    Ok(clean.to_owned())
}
pub(super) fn list(op: &Operator, path: &str) -> Result<Value> {
    let root = checked(path)?;
    let prefix = if root.is_empty() {
        String::new()
    } else {
        format!("{root}/")
    };
    let mut rows = vec![];
    for entry in op
        .lister(&prefix)
        .map_err(|_| "无法打开目录，请检查地址和登录信息。")?
    {
        let entry = entry.map_err(|_| "读取目录失败，请检查服务地址和权限。")?;
        let Some(name) = entry.path().trim_end_matches('/').strip_prefix(&prefix) else {
            continue;
        };
        if name.is_empty() || name.contains('/') || checked(&format!("/{name}")).is_err() {
            continue;
        }
        let m = entry.metadata();
        rows.push(json!({"name":name,"kind":if m.is_dir(){"dir"}else if m.is_file(){"file"}else{"other"},"size":m.content_length(),"modified":m.last_modified().map(|t|t.timestamp()).unwrap_or(0)}));
        if rows.len() > 50000 {
            return Err("目录超过 5 万项。".into());
        }
    }
    Ok(json!({"path":path,"entries":rows}))
}
pub(super) fn copy(
    op: &Operator,
    upload: bool,
    src: &str,
    dir: &str,
    cancel: &AtomicBool,
    mut report: impl FnMut(u64, u64),
) -> Result<u64> {
    let mut transfer = |input: &mut dyn Read, out: &mut dyn Write, len: u64| -> Result<u64> {
        let mut last = std::time::Instant::now();
        report(0, len);
        let mut buf = vec![0; 128 * 1024];
        let mut done = 0;
        loop {
            if cancel.load(Ordering::Acquire) {
                return Err("已取消传输。".into());
            }
            let n = input.read(&mut buf).map_err(|_| "读取中断。")?;
            if n == 0 {
                break;
            }
            if done + n as u64 > len {
                return Err("传输长度不一致。".into());
            }
            out.write_all(&buf[..n]).map_err(|_| "写入失败。")?;
            done += n as u64;
            if last.elapsed().as_millis() >= 180 || done == len {
                report(done, len);
                last = std::time::Instant::now()
            }
        }
        if done != len {
            return Err("传输长度不一致。".into());
        }
        if cancel.load(Ordering::Acquire) {
            return Err("已取消传输。".into());
        }
        Ok(done)
    };
    let local = Side(None);
    if upload {
        let path = Path::new(src);
        let parent = local.directory(
            path.parent()
                .and_then(Path::to_str)
                .ok_or("本地路径无效。")?,
        )?;
        let name = path
            .file_name()
            .and_then(|s| s.to_str())
            .ok_or("文件名无效。")?;
        let path = local.child(&parent, name)?;
        let entry = local.inspect(&path)?;
        if entry.kind != "file" {
            return Err("此协议仅支持单文件传输。".into());
        }
        let dst = checked(&format!("{dir}/{name}"))?;
        if !matches!(op.stat(&dst),Err(e) if e.kind()==opendal::ErrorKind::NotFound) {
            return Err("目标已存在或无法确认，已停止上传。".into());
        }
        let mut input = fs::File::open(path).map_err(|_| "无法读取本地文件。")?;
        let mut out = op
            .writer(&dst)
            .map_err(|_| "不能创建远端文件。")?
            .into_std_write();
        let done = transfer(&mut input, &mut out, entry.size)?;
        out.close().map_err(|_| "服务器尚未确认写入。")?;
        let meta = op
            .stat(&dst)
            .map_err(|_| "无法确认远端文件，请刷新目录核对。")?;
        if !meta.is_file() || meta.content_length() != done {
            return Err("远端文件大小不符，请刷新目录核对。".into());
        }
        Ok(done)
    } else {
        let key = checked(src)?;
        let parent = local.directory(dir)?;
        let target = local.child(&parent, key.rsplit('/').next().unwrap())?;
        local.vacant(&target)?;
        let meta = op.stat(&key).map_err(|_| "无法获取文件信息。")?;
        if !meta.is_file() {
            return Err("此协议仅支持单文件传输。".into());
        }
        let mut input = op
            .reader(&key)
            .and_then(|r| r.into_std_read(..))
            .map_err(|_| "无法打开远端文件。")?;
        let mut out = tempfile::NamedTempFile::new_in(parent).map_err(|_| "无法创建临时文件。")?;
        let done = transfer(&mut input, &mut out, meta.content_length())?;
        out.as_file().sync_all().map_err(|_| "本地文件写入失败。")?;
        out.persist_noclobber(target)
            .map_err(|_| "无法保存文件。")?;
        Ok(done)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn config(kind: &str, endpoint: &str) -> Config {
        Config {
            kind: kind.into(),
            endpoint: endpoint.into(),
            user: "demo".into(),
            password: "fixture".into(),
            bucket: "demo".into(),
            region: "us-east-1".into(),
        }
    }
    #[tokio::test]
    async fn protocols_and_paths() {
        tokio::task::spawn_blocking(|| {
            for (kind, endpoint) in [
                ("ftp", "ftp://localhost:21"),
                ("ftps", "ftps://localhost"),
                ("webdav", "https://example.invalid/dav"),
                ("s3", "https://example.invalid"),
            ] {
                connect(config(kind, endpoint)).unwrap();
            }
            for (kind, endpoint) in [
                ("ftp", "ftps://localhost"),
                ("ftps", "ftp://localhost"),
                ("webdav", "http://example.invalid"),
                ("s3", "https://user@example.invalid"),
            ] {
                assert!(connect(config(kind, endpoint)).is_err());
            }
            for p in [
                "relative",
                "/../escape",
                "/a/./b",
                "/a//b",
                "/a\\b",
                "/a\n",
                "/ spaced",
            ] {
                assert!(checked(p).is_err())
            }
        })
        .await
        .unwrap();
    }
    fn roundtrip(op: Operator) {
        let local = tempfile::tempdir().unwrap();
        let file = local.path().join("demo.bin");
        let src = file.to_str().unwrap();
        let dst = local.path().to_str().unwrap();
        let data = vec![42; 300001];
        fs::write(src, &data).unwrap();
        assert!(copy(&op, true, src, "/", &true.into(), |_, _| {}).is_err());
        assert_eq!(
            copy(&op, true, src, "/", &false.into(), |_, _| {}).unwrap(),
            data.len() as u64
        );
        assert!(copy(&op, true, src, "/", &false.into(), |_, _| {}).is_err());
        assert_eq!(list(&op, "/").unwrap()["entries"][0]["name"], "demo.bin");
        assert!(copy(&op, false, "/demo.bin", dst, &false.into(), |_, _| {}).is_err());
        fs::remove_file(src).unwrap();
        copy(&op, false, "/demo.bin", dst, &false.into(), |_, _| {}).unwrap();
        assert_eq!(fs::read(src).unwrap(), data);
    }
    #[tokio::test]
    async fn storage_roundtrip() {
        tokio::task::spawn_blocking(|| {
            roundtrip(
                Operator::new(
                    opendal::Operator::new(services::Memory::default())
                        .unwrap()
                        .finish(),
                )
                .unwrap(),
            )
        })
        .await
        .unwrap();
    }
    #[tokio::test]
    #[ignore = "requires an empty disposable loopback FTP fixture"]
    async fn ftp_roundtrip() {
        tokio::task::spawn_blocking(|| {
            let port = std::env::var("PP_FTP_PORT")
                .unwrap()
                .parse::<u16>()
                .unwrap();
            roundtrip(connect(config("ftp", &format!("ftp://127.0.0.1:{port}"))).unwrap())
        })
        .await
        .unwrap();
    }
}
