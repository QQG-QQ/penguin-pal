//! Fetch only the official Windows x64 portable distribution, never a user-supplied URL.
use super::*;
use sha2::{Digest, Sha256};
use std::io::Write;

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

pub(super) async fn install(dir: &Path) -> Result<(), String> {
    if !cfg!(all(windows, target_arch = "x86_64")) {
        return Err("暂仅提供 Windows x64 安装包".into());
    }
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
    let temp = tempfile::Builder::new()
        .prefix(".install-")
        .tempdir_in(dir)
        .map_err(error)?;
    let archive = temp.path().join("runtime.zip");
    let extracted = temp.path().join("runtime");
    let mut output = fs::File::create_new(&archive).map_err(error)?;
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
    cancelled()?;
    progress("校验完成，正在解压", size, size);
    fs::create_dir(&extracted).map_err(error)?;
    let tar = PathBuf::from(std::env::var_os("SystemRoot").ok_or("找不到 Windows 系统目录")?)
        .join("System32/tar.exe");
    let status = hidden(&tar)
        .arg("-xf")
        .arg(&archive)
        .arg("-C")
        .arg(&extracted)
        .status()
        .map_err(error)?;
    if !status.success() || !extracted.join("ollama.exe").is_file() {
        return Err("解压失败，请检查磁盘空间和 Windows tar".into());
    }
    cancelled()?;
    fs::write(extracted.join(".penguin-runtime"), digest).map_err(error)?;
    let current = dir.join("runtime");
    let previous = temp.path().join("previous");
    if current.exists() {
        verify_child(dir, "runtime")?;
        if !current.join(".penguin-runtime").is_file() {
            return Err("该目录不是桌宠安装的引擎".into());
        }
        fs::rename(&current, &previous).map_err(error)?;
    }
    if let Err(e) = fs::rename(&extracted, &current) {
        if previous.exists() {
            if fs::rename(&previous, &current).is_err() {
                let recovery = temp.keep();
                return Err(format!("更新失败，旧版本保存在 {}", recovery.display()));
            }
        }
        return Err(error(e));
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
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
