//! Recovery for interrupted official registry downloads. Never import a manifest
//! or an upstream URL from the renderer. Ollama still verifies and registers the tag.
use super::*;
use reqwest::{
    header::{CONTENT_LENGTH, CONTENT_RANGE, RANGE},
    Client, StatusCode,
};
use sha2::{Digest, Sha256};
use std::{io, sync::Arc};
use tokio::time::sleep;

#[cfg(any(windows, test))]
fn loopback_proxy(value: &str) -> Option<String> {
    let raw = if value.contains('=') {
        value
            .split(';')
            .filter_map(|s| s.trim().split_once('='))
            .find(|(key, _)| key.eq_ignore_ascii_case("https"))?
            .1
    } else {
        value.trim()
    };
    let addr = raw.strip_prefix("http://").unwrap_or(raw);
    let (host, port) = addr.rsplit_once(':')?;
    let port = port.parse::<u16>().ok()?;
    if port == 0 || !matches!(host, "127.0.0.1" | "localhost" | "[::1]") {
        return None;
    }
    Some(format!("http://{host}:{port}"))
}

// Respect explicit environment settings. Do not modify the user's system proxy,
// route localhost traffic, or accept credentials, PAC URLs or arbitrary hosts.
pub(super) fn windows_proxy() -> Option<String> {
    #[cfg(windows)]
    {
        if ["HTTPS_PROXY", "ALL_PROXY"]
            .iter()
            .any(|k| std::env::var_os(k).is_some())
        {
            return None;
        }
        let reg = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER)
            .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Internet Settings")
            .ok()?;
        if reg.get_value::<u32, _>("ProxyEnable").ok()? != 1 {
            return None;
        }
        loopback_proxy(&reg.get_value::<String, _>("ProxyServer").ok()?)
    }
    #[cfg(not(windows))]
    {
        None
    }
}

fn transient(msg: &str) -> bool {
    let s = msg.to_lowercase();
    ![
        "no space left",
        "disk full",
        "permission denied",
        "access is denied",
        "unauthorized",
        "certificate",
        "x509",
        "too many requests",
        "429 too many",
        "does not exist",
    ]
    .iter()
    .any(|v| s.contains(v))
        && [
            "max retries exceeded",
            "timeout",
            "timed out",
            "unexpected eof",
            "connection reset",
            "connection refused",
            "connection aborted",
            "no such host",
            "tls handshake",
            "broken pipe",
            "502 bad gateway",
            "503 service",
            "504 gateway",
            "下载中断",
        ]
        .iter()
        .any(|v| s.contains(v))
}
fn friendly(msg: &str) -> String {
    let s = msg.to_lowercase();
    if s.contains("certificate") || s.contains("x509") {
        return "下载证书验证失败，请检查系统时间与代理证书。".into();
    }
    if s.contains("no space left") || s.contains("disk full") {
        return "模型盘空间不足，请释放空间后重试。".into();
    }
    if s.contains("too many requests") || s.contains("429 too many") {
        return "官方仓库暂时限制请求频率，请稍后再试。".into();
    }
    if s.contains("no such host") {
        return "无法解析模型下载域名，请检查 DNS 或代理。".into();
    }
    if s.contains("timeout") || s.contains("timed out") {
        return "模型文件下载超时，请检查网络或本机代理。".into();
    }
    if transient(msg) {
        return "模型文件传输中断，请检查网络或本机代理。".into();
    }
    if s.contains("://")
        || s.contains("x-amz-")
        || s.contains("credential=")
        || s.contains("token=")
    {
        return "模型仓库请求失败，临时下载链接已隐藏。".into();
    }
    msg.chars().take(200).collect()
}

const REGISTRY: &str = "https://registry.ollama.ai/v2/library";
fn remote() -> Result<Client, String> {
    let mut builder = Client::builder()
        .https_only(true)
        .connect_timeout(Duration::from_secs(12))
        .read_timeout(Duration::from_secs(45))
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            let host = attempt.url().host_str().unwrap_or("");
            if attempt.previous().len() < 5
                && attempt.url().scheme() == "https"
                && (matches!(
                    host,
                    "registry.ollama.ai" | "registry.ollama.com" | "ollama.com"
                ) || host.ends_with(".r2.cloudflarestorage.com"))
            {
                attempt.follow()
            } else {
                attempt.stop()
            }
        }));
    if let Some(proxy) = windows_proxy() {
        builder = builder.proxy(reqwest::Proxy::https(proxy).map_err(|_| "本机代理地址无效")?);
    }
    builder.build().map_err(|_| "无法创建下载连接".into())
}
#[derive(Deserialize)]
struct Layer {
    digest: String,
    size: u64,
}
#[derive(Deserialize)]
struct Manifest {
    config: Layer,
    layers: Vec<Layer>,
}
fn valid_digest(s: &str) -> bool {
    s.strip_prefix("sha256:").is_some_and(|v| {
        v.len() == 64
            && v.bytes()
                .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
    })
}
async fn manifest(client: &Client, url: &str) -> Result<Vec<Layer>, String> {
    let mut res = client
        .get(url)
        .header(
            "accept",
            "application/vnd.docker.distribution.manifest.v2+json",
        )
        .timeout(Duration::from_secs(30))
        .send()
        .await
        .map_err(|_| "官方清单连接失败，请检查网络或代理。")?;
    if res.status() != StatusCode::OK {
        return Err(format!(
            "无法获取官方清单（HTTP {}）",
            res.status().as_u16()
        ));
    }
    let mut data = vec![];
    while let Some(chunk) = res.chunk().await.map_err(|_| "官方清单读取失败")? {
        if data.len() + chunk.len() > 256 * 1024 {
            return Err("模型清单过大。".into());
        }
        data.extend_from_slice(&chunk);
    }
    let mut parsed: Manifest =
        serde_json::from_slice(&data).map_err(|_| "官方模型清单格式不支持")?;
    if parsed.layers.is_empty() || parsed.layers.len() > 64 {
        return Err("模型文件数量异常。".into());
    }
    parsed.layers.push(parsed.config);
    let mut total = 0;
    for item in &parsed.layers {
        if !valid_digest(&item.digest) || item.size == 0 || item.size > 96_000_000_000 {
            return Err("模型文件摘要或大小无效。".into());
        }
        total += item.size;
    }
    if total > 128_000_000_000 {
        return Err("模型总大小超出预期。".into());
    }
    Ok(parsed.layers)
}

fn valid_range(value: &str, offset: u64, end: u64, size: u64) -> bool {
    value == format!("bytes {offset}-{end}/{size}")
}

// Feed each verified layer to the local Ollama blob API in a single streaming
// request. Reopen the original registry URL on interruption to refresh signed URLs.
struct Transfer {
    net: Client,
    url: String,
    layer: Layer,
    stage: String,
    offset: u64,
    end: u64,
    failures: u8,
    response: Option<reqwest::Response>,
    hash: Sha256,
}
impl Transfer {
    async fn open(&mut self) -> Result<(), String> {
        self.end = (self.offset + 32 * 1024 * 1024).min(self.layer.size) - 1;
        let res = self
            .net
            .get(&self.url)
            .header(RANGE, format!("bytes={}-{}", self.offset, self.end))
            .send()
            .await
            .map_err(|_| "无法连接官方文件服务器")?;
        match res.status() {
            StatusCode::PARTIAL_CONTENT => {
                let header = res
                    .headers()
                    .get(CONTENT_RANGE)
                    .and_then(|v| v.to_str().ok())
                    .unwrap_or("");
                if !valid_range(header, self.offset, self.end, self.layer.size) {
                    return Err("服务器返回的分段位置不一致".into());
                }
            }
            StatusCode::OK if self.offset == 0 => self.end = self.layer.size - 1,
            code => return Err(format!("官方分段下载失败（HTTP {}）", code.as_u16())),
        }
        if res
            .content_length()
            .is_some_and(|n| n != self.end + 1 - self.offset)
        {
            return Err("模型分段长度不一致".into());
        }
        self.response = Some(res);
        Ok(())
    }
    async fn retry(&mut self, why: String) -> Result<(), String> {
        self.response = None;
        if self.failures >= 4 {
            return Err(why);
        }
        self.failures += 1;
        progress(
            &format!("{} · 重连 {}/4", self.stage, self.failures),
            self.offset,
            self.layer.size,
        );
        sleep(Duration::from_secs(1 << (self.failures - 1))).await;
        Ok(())
    }
    async fn next_chunk(&mut self) -> Result<Option<Vec<u8>>, String> {
        while self.offset < self.layer.size {
            cancelled()?;
            if self.response.is_none() {
                if let Err(e) = self.open().await {
                    self.retry(e).await?;
                    continue;
                }
            }
            let Some(res) = self.response.as_mut() else {
                return Err("分段连接丢失".into());
            };
            let bytes = match res.chunk().await {
                Ok(Some(b)) if !b.is_empty() => b,
                _ => {
                    self.retry("文件传输反复中断，请稍后重试。".into()).await?;
                    continue;
                }
            };
            if bytes.len() as u64 > self.end + 1 - self.offset {
                return Err("文件超出请求范围。".into());
            }
            self.offset += bytes.len() as u64;
            self.hash.update(&bytes);
            if self.offset == self.end + 1 {
                self.response = None;
                self.failures = 0;
            }
            if self.offset == self.layer.size
                && format!("sha256:{:x}", self.hash.clone().finalize()) != self.layer.digest
            {
                return Err("模型文件 SHA-256 校验失败，未完成导入。".into());
            }
            progress(&self.stage, self.offset, self.layer.size);
            return Ok(Some(bytes.to_vec()));
        }
        Ok(None)
    }
}

async fn recover(base: &str, net: Client, registry: &str, model: &str) -> Result<(), String> {
    let (name, tag) = model.split_once(':').ok_or("缺少模型标签")?;
    let api = http();
    let layers = manifest(&net, &format!("{registry}/{name}/manifests/{tag}")).await?;
    let total = layers.len();
    for (index, layer) in layers.into_iter().enumerate() {
        cancelled()?;
        let local = format!("{base}/api/blobs/{}", layer.digest);
        let status = api
            .head(&local)
            .timeout(Duration::from_secs(10))
            .send()
            .await
            .map_err(|_| "无法查询桌宠专用 Ollama，请检查引擎。")?
            .status();
        match status {
            StatusCode::OK => continue,
            StatusCode::NOT_FOUND => {}
            _ => return Err(format!("本地文件查询失败（HTTP {}）", status.as_u16())),
        }
        let size = layer.size;
        let stage = format!("{model} · 分段下载 {}/{total}", index + 1);
        progress(&stage, 0, size);
        let transfer = Transfer {
            net: net.clone(),
            url: format!("{registry}/{name}/blobs/{}", layer.digest),
            layer,
            stage,
            offset: 0,
            end: 0,
            failures: 0,
            response: None,
            hash: Sha256::new(),
        };
        let detail = Arc::new(Mutex::new(None));
        let failure = detail.clone();
        let body = futures_util::stream::try_unfold(transfer, move |mut state| {
            let record = failure.clone();
            async move {
                match state.next_chunk().await {
                    Ok(chunk) => Ok::<_, io::Error>(chunk.map(|b| (b, state))),
                    Err(reason) => {
                        if let Ok(mut entry) = record.lock() {
                            *entry = Some(reason);
                        }
                        Err(io::Error::other("interrupted transfer"))
                    }
                }
            }
        });
        let response = api
            .post(local)
            .header(CONTENT_LENGTH, size)
            .body(reqwest::Body::wrap_stream(body))
            .timeout(Duration::from_secs(14400))
            .send()
            .await;
        if let Some(reason) = detail.lock().ok().and_then(|mut e| e.take()) {
            return Err(reason);
        }
        let res = response.map_err(|_| "传输至本机引擎失败，请检查引擎状态和磁盘空间。")?;
        if !res.status().is_success() {
            return Err(format!(
                "本机引擎未接受文件（HTTP {}），请检查磁盘空间并重试。",
                res.status().as_u16()
            ));
        }
    }
    Ok(())
}

async fn run(model: &str) -> Result<(), String> {
    if !store::local(model) || !owned() {
        return Err("请先启动桌宠专用引擎。".into());
    }
    match pull_once(OWN, model).await {
        Ok(()) => return Ok(()),
        Err(e) if !transient(&e) => return Err(friendly(&e)),
        Err(_) => {}
    }
    cancelled()?;
    progress("网络中断，正在重新连接 Ollama", 0, 0);
    sleep(Duration::from_secs(2)).await;
    match pull_once(OWN, model).await {
        Ok(()) => return Ok(()),
        Err(e) if !transient(&e) => return Err(friendly(&e)),
        Err(_) => {}
    }
    cancelled()?;
    if !owned() {
        return Err("桌宠引擎已停止。".into());
    }
    if model.starts_with("hf.co/") {
        return Err("Hugging Face 下载中断，请检查代理或 GGUF 兼容性后重试。".into());
    }
    progress("常规下载失败，正在核对官方文件清单", 0, 0);
    recover(OWN, remote()?, REGISTRY, model).await?;
    cancelled()?;
    if !owned() {
        return Err("桌宠引擎已停止。".into());
    }
    progress("正在让 Ollama 校验并登记模型", 0, 0);
    pull_once(OWN, model)
        .await
        .map_err(|e| format!("登记模型失败。{}", friendly(&e)))
}

pub(super) async fn pull(model: &str) -> Result<(), String> {
    tokio::select! {
        r=run(model)=>r,
        _=async {while !CANCEL.load(Ordering::Acquire){sleep(Duration::from_millis(200)).await;}} => cancelled()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        io::{BufRead, BufReader, Read, Write},
        net::{TcpListener, TcpStream},
        thread,
    };
    #[test]
    fn proxy_only_accepts_uncredentialed_loopback() {
        assert_eq!(
            loopback_proxy("http=127.0.0.1:1;https=127.0.0.1:7990").unwrap(),
            "http://127.0.0.1:7990"
        );
        assert_eq!(
            loopback_proxy("127.0.0.1:8888").unwrap(),
            "http://127.0.0.1:8888"
        );
        for invalid in [
            "host:3128",
            "127.0.0.1:0",
            "user@localhost:1",
            "http=localhost:1",
            "localhost:1/path",
        ] {
            assert!(loopback_proxy(invalid).is_none());
        }
    }
    #[test]
    fn never_show_signed_links_or_retry_terminal_errors() {
        let message="max retries exceeded: Get \"https://storage.example/a?X-Amz-Credential=SECRET\": i/o timeout";
        assert!(transient(message));
        assert!(friendly(message).contains("超时"));
        assert!(!friendly(message).contains("SECRET"));
        assert!(!friendly("Get https://example.com/test?token=SECRET").contains("SECRET"));
        for reason in [
            "no space left on device",
            "max retries exceeded: x509 certificate failure",
            "permission denied",
            "429 too many requests",
            "model does not exist",
        ] {
            assert!(!transient(reason))
        }
    }
    #[test]
    fn rejects_unexpected_offsets_and_untrusted_digests() {
        assert!(valid_range("bytes 4-7/8", 4, 7, 8));
        assert!(!valid_range("bytes 0-7/8", 4, 7, 8));
        assert!(!valid_range("bytes 4-7/9", 4, 7, 8));
        assert!(!valid_digest("sha256:../../other"));
        assert!(!valid_digest(&format!("sha256:{}", "z".repeat(64))));
    }
    fn request(listener: &TcpListener) -> (BufReader<TcpStream>, String) {
        let (stream, _) = listener.accept().unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(8)))
            .unwrap();
        let mut reader = BufReader::new(stream);
        let mut headers = String::new();
        while !headers.ends_with("\r\n\r\n") {
            assert!(reader.read_line(&mut headers).unwrap() > 0)
        }
        (reader, headers.to_ascii_lowercase())
    }
    fn answer(mut socket: BufReader<TcpStream>, code: &str, body: &str) {
        write!(
            socket.get_mut(),
            "HTTP/1.1 {code}\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{body}",
            body.len()
        )
        .unwrap();
    }
    #[test]
    fn interrupted_stream_resumes_missing_bytes_and_skips_cached_layers() {
        let reg = TcpListener::bind("127.0.0.1:0").unwrap();
        let api = TcpListener::bind("127.0.0.1:0").unwrap();
        let registry = format!("http://{}", reg.local_addr().unwrap());
        let base = format!("http://{}", api.local_addr().unwrap());
        let upstream = thread::spawn(move || {
            let (s, h) = request(&reg);
            assert!(h.starts_with("get /gemma4/manifests/"));
            let manifest = json!({"config":{"digest":format!("sha256:{}","a".repeat(64)),"size":4},"layers":[{"digest":format!("sha256:{:x}",Sha256::digest(b"abcdefgh")),"size":8}]});
            answer(s, "200 OK", &manifest.to_string());
            let (mut s, h) = request(&reg);
            assert!(h.contains("range: bytes=0-7"));
            s.get_mut().write_all(b"HTTP/1.1 206 Partial Content\r\nContent-Length: 8\r\nContent-Range: bytes 0-7/8\r\nConnection: close\r\n\r\nabcd").unwrap();
            thread::sleep(Duration::from_millis(120));
            drop(s);
            let (mut s, h) = request(&reg);
            assert!(h.contains("range: bytes=4-7"), "{h}");
            s.get_mut().write_all(b"HTTP/1.1 206 Partial Content\r\nContent-Length: 4\r\nContent-Range: bytes 4-7/8\r\nConnection: close\r\n\r\nefgh").unwrap();
        });
        let engine = thread::spawn(move || {
            let (s, h) = request(&api);
            assert!(h.starts_with("head /api/blobs/"));
            answer(s, "404 Not Found", "");
            let (mut s, h) = request(&api);
            assert!(h.starts_with("post /api/blobs/"));
            assert!(h.contains("content-length: 8"));
            let mut buf = [0; 8];
            s.read_exact(&mut buf).unwrap();
            assert_eq!(&buf, b"abcdefgh");
            answer(s, "201 Created", "");
            let (s, h) = request(&api);
            assert!(h.starts_with("head /api/blobs/sha256:aaaa"));
            answer(s, "200 OK", "");
        });
        tauri::async_runtime::block_on(async {
            tokio::time::timeout(
                Duration::from_secs(15),
                recover(&base, http(), &registry, GEMMA),
            )
            .await
            .unwrap()
            .unwrap()
        });
        upstream.join().unwrap();
        engine.join().unwrap();
    }
    #[test]
    fn rejects_corrupt_final_chunk_before_sending_it() {
        let reg = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", reg.local_addr().unwrap());
        let upstream = thread::spawn(move || {
            let (s, _) = request(&reg);
            answer(s, "200 OK", "wrong");
        });
        let mut transfer = Transfer {
            net: http(),
            url,
            layer: Layer {
                size: 5,
                digest: format!("sha256:{:x}", Sha256::digest(b"right")),
            },
            stage: "test".into(),
            offset: 0,
            end: 0,
            failures: 0,
            response: None,
            hash: Sha256::new(),
        };
        assert!(tauri::async_runtime::block_on(transfer.next_chunk())
            .unwrap_err()
            .contains("SHA-256"));
        upstream.join().unwrap();
    }
}
