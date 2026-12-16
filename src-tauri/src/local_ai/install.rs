//! Fetch only the official Windows x64 portable distribution, never a user-supplied URL.
use super::*;
use sha2::{Digest, Sha256};
use std::io::{BufReader, Read, Write};

fn package(release: &Value) -> Result<(&str, &str, u64), String> {
    let tag = release["tag_name"].as_str().ok_or("版本信息缺失")?;
    if !tag.starts_with('v') || !tag[1..].chars().all(|c| c.is_ascii_digit() || c == '.') {
        return Err("版本格式无效".into());
    }
    let name = "ollama-windows-amd64.zip";
    let file = release["assets"]
        .as_array()
        .and_then(|a| a.iter().find(|x| x["name"] == name))
        .ok_or("未找到 Windows x64 独立包")?;
    let url = file["browser_download_url"]
        .as_str()
        .ok_or("下载地址缺失")?;
    if url != format!("https://github.com/ollama/ollama/releases/download/{tag}/{name}") {
        return Err("安装包来源无效".into());
    }
    let sha = file["digest"]
        .as_str()
        .and_then(|s| s.strip_prefix("sha256:"))
        .filter(|s| s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()))
        .ok_or("官方未提供 SHA256，已停止安装")?;
    Ok((
        url,
        sha,
        file["size"]
            .as_u64()
            .filter(|n| *n > 0 && *n < 10_000_000_000)
            .ok_or("安装包大小无效")?,
    ))
}

const RELEASE: &str = "https://github.com/ollama/ollama/releases/latest/download";
fn checksum(manifest: &str) -> Result<String, String> {
    manifest
        .lines()
        .find_map(|line| {
            let mut fields = line.split_whitespace();
            let hash = fields.next()?;
            let name = fields.next()?.trim_start_matches('*');
            (matches!(
                name,
                "ollama-windows-amd64.zip" | "./ollama-windows-amd64.zip"
            ) && hash.len() == 64
                && hash.bytes().all(|b| b.is_ascii_hexdigit())
                && fields.next().is_none())
            .then(|| hash.to_owned())
        })
        .ok_or_else(|| "官方清单缺少可验证的 Windows 独立包，已停止安装。".into())
}
async fn metadata(net: &reqwest::Client) -> Result<(String, String, u64), String> {
    let metadata = async {
        let meta: Value = net
            .get("https://api.github.com/repos/ollama/ollama/releases/latest")
            .timeout(Duration::from_secs(15))
            .send()
            .await
            .map_err(error)?
            .error_for_status()
            .map_err(error)?
            .json()
            .await
            .map_err(error)?;
        let (url, digest, size) = package(&meta)?;
        Ok::<_, String>((url.to_owned(), digest.to_owned(), size))
    }
    .await;
    if let Ok(meta) = metadata {
        return Ok(meta);
    }
    cancelled()?;
    progress("正在核对官方发布清单", 0, 0);
    let mut response = net
        .get(format!("{RELEASE}/sha256sum.txt"))
        .timeout(Duration::from_secs(25))
        .send()
        .await
        .map_err(|_| "无法连接 GitHub 发布页，请检查网络，或连接已安装的 Ollama。")?
        .error_for_status()
        .map_err(error)?;
    let mut manifest = Vec::new();
    while let Some(bytes) = response.chunk().await.map_err(error)? {
        if manifest.len() + bytes.len() > 131072 {
            return Err("官方清单超出大小限制".into());
        }
        manifest.extend_from_slice(&bytes)
    }
    let hash = checksum(std::str::from_utf8(&manifest).map_err(error)?)?;
    Ok((format!("{RELEASE}/ollama-windows-amd64.zip"), hash, 0))
}

// Only unpack the SHA-256 verified release in a fresh staging folder. Never
// invoke a system archive utility or resolve paths against the app's cwd.
fn unpack(archive: &Path, dest: &Path) -> Result<(), String> {
    const MAX_BYTES: u64 = 12_000_000_000;
    let file = fs::File::open(archive).map_err(|e| format!("无法读取引擎安装包：{e}"))?;
    let mut zip = zip::ZipArchive::new(BufReader::new(file))
        .map_err(|e| format!("无法读取引擎 ZIP 目录：{e}"))?;
    if zip.len() > 10_000 {
        return Err("引擎压缩包文件数异常。".into());
    }
    let mut entries = Vec::with_capacity(zip.len());
    let mut total = 0u64;
    let mut has_exe = false;
    for index in 0..zip.len() {
        let entry = zip.by_index_raw(index).map_err(error)?;
        let path = entry.enclosed_name().ok_or("压缩包内的相对路径无效。")?;
        if entry.is_symlink()
            || entry.name().contains([':', '\\', '\0'])
            || path
                .components()
                .any(|c| !matches!(c, std::path::Component::Normal(_)))
        {
            return Err("拒绝解压链接或异常路径。".into());
        }
        if entry.is_dir() {
            continue;
        }
        has_exe |= path == Path::new("ollama.exe") && entry.size() > 0;
        total = total
            .checked_add(entry.size())
            .filter(|v| *v <= MAX_BYTES)
            .ok_or("引擎解压大小异常。")?;
        entries.push((index, path, entry.size()));
    }
    if !has_exe {
        return Err("官方 ZIP 根目录缺少 ollama.exe，未更换现有引擎。".into());
    }
    if let Some(free) = free_space(dest) {
        if free < total {
            return Err(format!(
                "解压需要 {:.2} GiB，安装盘仅剩 {:.2} GiB。",
                total as f64 / 1073741824.,
                free as f64 / 1073741824.
            ));
        }
    }
    fs::create_dir(dest).map_err(|e| format!("无法新建解压目录 {}：{e}", dest.display()))?;
    let mut buf = vec![0u8; 1024 * 1024];
    let mut done = 0;
    for (index, path, size) in entries {
        cancelled()?;
        let stage = format!("正在解压 {}", path.display());
        let target = dest.join(&path);
        let write_error = |e| format!("无法写入 {}：{e}", target.display());
        fs::create_dir_all(target.parent().ok_or("解压文件路径错误")?).map_err(write_error)?;
        let mut output = fs::File::create_new(&target).map_err(write_error)?;
        let mut input = zip
            .by_index(index)
            .map_err(|e| format!("无法打开 {}：{e}", path.display()))?;
        let mut written = 0;
        loop {
            cancelled()?;
            let n = input
                .read(&mut buf)
                .map_err(|e| format!("解压 {} 失败：{e}", path.display()))?;
            if n == 0 {
                break;
            }
            written += n as u64;
            if written > size {
                return Err(format!("文件大小超出清单：{}", path.display()));
            }
            output.write_all(&buf[..n]).map_err(write_error)?;
            done += n as u64;
            progress(&stage, done, total);
        }
        if written != size {
            return Err(format!("文件未完整解压：{}", path.display()));
        }
    }
    if !dest.join("ollama.exe").is_file() {
        return Err("解压后找不到 ollama.exe，请检查系统安全软件的隔离记录。".into());
    }
    Ok(())
}

// SHA-256 published for v0.40.22/ollama-windows-amd64.zip. Local imports
// never accept a digest supplied by the UI or a sidecar file.
const BUNDLED_DIGEST: &str = "8c07d3b7cdc20d8d5a5e129b44f2001e1bd55a06623c448ddcfa91673103f0a8";
fn verify_local(source: &Path, archive: &Path) -> Result<String, String> {
    let mut file = fs::File::open(source).map_err(error)?;
    let size = file.metadata().map_err(error)?.len();
    if size != 1_770_695_005 {
        return Err(
            "文件大小不符，请选择 Ollama v0.40.22 官方 Windows x64 ZIP，或使用在线安装。".into(),
        );
    }
    let mut output = fs::File::create_new(archive).map_err(error)?;
    let mut buf = vec![0; 1024 * 1024];
    let mut hash = Sha256::new();
    let mut count = 0;
    loop {
        cancelled()?;
        let n = file.read(&mut buf).map_err(error)?;
        if n == 0 {
            break;
        }
        count += n as u64;
        if count > size {
            return Err("读取期间安装包有变化。".into());
        }
        hash.update(&buf[..n]);
        output.write_all(&buf[..n]).map_err(error)?;
        progress("校验本地 Ollama 压缩包", count, size);
    }
    if count != size || format!("{:x}", hash.finalize()) != BUNDLED_DIGEST {
        return Err("本地 ZIP 未通过官方 SHA-256 校验，已停止安装。".into());
    }
    Ok(BUNDLED_DIGEST.into())
}
async fn download_archive(archive: &Path) -> Result<String, String> {
    let net = reqwest::Client::builder()
        .user_agent("PenguinPal-LocalAI")
        .https_only(true)
        .connect_timeout(Duration::from_secs(25))
        .read_timeout(Duration::from_secs(90))
        .build()
        .map_err(error)?;
    progress("正在查询 Ollama 版本", 0, 0);
    let (url, digest, expected) = metadata(&net).await?;
    cancelled()?;
    let mut output = fs::File::create_new(archive).map_err(error)?;
    let mut hash = Sha256::new();
    let mut download = net
        .get(url)
        .send()
        .await
        .map_err(error)?
        .error_for_status()
        .map_err(error)?;
    let size = if expected > 0 {
        expected
    } else {
        download.content_length().unwrap_or(0)
    };
    let mut received = 0;
    while let Some(part) = download.chunk().await.map_err(error)? {
        cancelled()?;
        received += part.len() as u64;
        if received > 10_000_000_000 || (size > 0 && received > size) {
            return Err("安装包长度异常".into());
        }
        hash.update(&part);
        output.write_all(&part).map_err(error)?;
        progress("下载 Ollama", received, size);
    }
    output.sync_all().map_err(error)?;
    drop(output);
    if (size > 0 && received != size)
        || !format!("{:x}", hash.finalize()).eq_ignore_ascii_case(&digest)
    {
        return Err("安装包校验失败，未执行".into());
    }
    Ok(digest)
}
pub(super) async fn install(dir: &Path, local: Option<PathBuf>) -> Result<(), String> {
    if !cfg!(all(windows, target_arch = "x86_64")) {
        return Err("暂仅提供 Windows x64 安装包".into());
    }
    let temp = tempfile::Builder::new()
        .prefix(".install-")
        .tempdir_in(dir)
        .map_err(error)?;
    let archive = temp.path().join("runtime.zip");
    let extracted = temp.path().join("runtime");
    let digest = if let Some(path) = local {
        let target = archive.clone();
        tauri::async_runtime::spawn_blocking(move || verify_local(&path, &target))
            .await
            .map_err(error)??
    } else {
        download_archive(&archive).await?
    };
    cancelled()?;
    progress("校验完成，正在读取 ZIP 目录", 0, 0);
    let staging = extracted.clone();
    tauri::async_runtime::spawn_blocking(move || unpack(&archive, &staging))
        .await
        .map_err(error)??;
    cancelled()?;
    fs::write(extracted.join(".penguin-runtime"), digest).map_err(error)?;
    let current = dir.join("runtime");
    let previous = temp.path().join("previous");
    if current.exists() {
        verify_child(dir, "runtime")?;
        if !current.join(".penguin-runtime").is_file() {
            return Err("该目录不是桌宠安装的引擎".into());
        }
        fs::rename(&current, &previous)
            .map_err(|e| format!("无法替换旧引擎，请检查进程占用：{e}"))?;
    }
    if let Err(e) = fs::rename(&extracted, &current) {
        if previous.exists() {
            if fs::rename(&previous, &current).is_err() {
                let recovery = temp.keep();
                return Err(format!("更新失败，旧版本保存在 {}", recovery.display()));
            }
        }
        return Err(format!("无法将解压后的引擎移入 {}：{e}", current.display()));
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    fn fixture(file: &Path, names: &[&str]) {
        let mut zip = zip::ZipWriter::new(fs::File::create_new(file).unwrap());
        for name in names {
            zip.start_file(
                *name,
                zip::write::SimpleFileOptions::default()
                    .compression_method(zip::CompressionMethod::Deflated),
            )
            .unwrap();
            zip.write_all(b"fixture data").unwrap();
        }
        zip.finish().unwrap();
    }
    #[test]
    fn extracts_engine_and_cuda_into_unicode_staging_folder() {
        let dir = tempfile::tempdir().unwrap();
        let archive = dir.path().join("引擎.zip");
        let dest = dir.path().join("测试 1");
        fixture(
            &archive,
            &["ollama.exe", "lib/ollama/cuda_v13/ggml-cuda.dll"],
        );
        unpack(&archive, &dest).unwrap();
        assert_eq!(
            fs::read(dest.join("lib/ollama/cuda_v13/ggml-cuda.dll")).unwrap(),
            b"fixture data"
        );
        assert!(dest.join("ollama.exe").exists());
        assert!(unpack(&archive, &dest).is_err());
        assert!(verify_local(&archive, &dir.path().join("copy.zip")).is_err());
    }
    #[test]
    fn rejects_escape_missing_engine_and_corrupt_data() {
        let dir = tempfile::tempdir().unwrap();
        let dest = dir.path().join("new");
        for (i, name) in [
            "../escape",
            "lib/../../escape",
            "file:stream",
            r"lib\..\escape",
        ]
        .iter()
        .enumerate()
        {
            let archive = dir.path().join(i.to_string());
            fixture(&archive, &["ollama.exe", name]);
            assert!(unpack(&archive, &dest).is_err());
            assert!(!dest.exists());
        }
        assert!(!dir.path().join("escape").exists());
        let archive = dir.path().join("missing.zip");
        fixture(&archive, &["other.exe"]);
        assert!(unpack(&archive, &dest).unwrap_err().contains("ollama.exe"));
        fs::write(&archive, b"corrupt").unwrap();
        assert!(unpack(&archive, &dest).unwrap_err().contains("ZIP"));
    }
    #[test]
    fn verified_official_zip_when_supplied() {
        let Some(source) = std::env::var_os("PENGUINPAL_TEST_OLLAMA_ZIP") else {
            return;
        };
        let root = tempfile::tempdir().unwrap();
        tauri::async_runtime::block_on(install(root.path(), Some(PathBuf::from(source)))).unwrap();
        let runtime = root.path().join("runtime");
        assert!(runtime.join("ollama.exe").is_file());
        assert!(runtime.join("lib/ollama/cuda_v12/ggml-cuda.dll").is_file());
        assert!(runtime.join("lib/ollama/cuda_v13/ggml-cuda.dll").is_file());
        assert_eq!(
            fs::read_to_string(runtime.join(".penguin-runtime")).unwrap(),
            BUNDLED_DIGEST
        );
        println!("Verified official archive and extracted NVIDIA runtime.");
    }
    #[test]
    fn official_release_fallback_chooses_exact_nvidia_archive() {
        let hash = "b".repeat(64);
        assert_eq!(
            checksum(&format!(
                "{}  ./ollama-windows-amd64-mlx.zip\n{hash}  ./ollama-windows-amd64.zip\n",
                "a".repeat(64)
            ))
            .unwrap(),
            hash
        );
        assert!(checksum("not-a-digest  ./ollama-windows-amd64.zip").is_err());
        assert!(checksum(&format!("{hash}  ./ollama-windows-amd64-rocm.zip")).is_err());
    }
    #[test]
    fn reject_untrusted_packages() {
        let mut meta = json!({"tag_name":"v1.2.3","assets":[{"name":"ollama-windows-amd64.zip","browser_download_url":"https://github.com/ollama/ollama/releases/download/v1.2.3/ollama-windows-amd64.zip","digest":format!("sha256:{}","a".repeat(64)),"size":123}]});
        assert!(package(&meta).is_ok());
        meta["assets"][0]["browser_download_url"] = json!("http://127.0.0.1/test");
        assert!(package(&meta).is_err());
    }
}
