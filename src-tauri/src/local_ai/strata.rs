//! Managed Strata Terminal. A private Windows job owns the launcher and all its descendants.
use super::*;
use sha2::{Digest, Sha256};
use std::io::Write;
const ENDPOINT: &str = "http://127.0.0.1:11441";
const LAST: &str = "strata-session.json";
static FAILURE: Mutex<String> = Mutex::new(String::new());
const PKG: &str = "strata-control";
const MARK: &str = ".penguin-strata";
type R<T> = Result<T, String>;
struct Instance {
    #[cfg(windows)]
    _job: std::os::windows::io::OwnedHandle,
    alias: String,
    remote: String,
    context: u64,
    key: String,
}
static LIVE: Mutex<Option<Instance>> = Mutex::new(None);
pub(super) fn close() {
    if let Ok(mut live) = LIVE.lock() {
        *live = None
    }
}
pub(super) fn selected(root: &Path) -> bool {
    crate::companion_llm::load(root)
        .local_model
        .starts_with("strata:")
}
pub(super) fn info(root: &Path) -> Value {
    let dir = root.join(PKG);
    let mut live = LIVE.lock().ok();
    if let Some(guard) = live.as_mut() {
        if guard.is_some() && std::net::TcpListener::bind("127.0.0.1:11441").is_ok() {
            **guard = None;
        }
    }
    let active = live.as_ref().and_then(|v| v.as_ref());
    json!({"error":FAILURE.lock().ok().map(|e|e.clone()),"installed":dir.join(MARK).is_file(),"version":fs::read_to_string(dir.join("VERSION")).unwrap_or_default().trim(),"model":active.map(|i|&i.alias),"context":active.map(|i|i.context),"selected":selected(root)})
}
pub(super) fn provider(name: &str) -> R<Value> {
    let lock = LIVE.lock().map_err(error)?;
    let i = lock
        .as_ref()
        .filter(|i| i.alias == name)
        .ok_or("请在本地 AI → Strata 中启动已选模型。")?;
    Ok(
        json!({"kind":"ollama","engine":"strata","baseUrl":ENDPOINT,"model":name,"remoteModel":i.remote,"localKey":i.key,"policy":{"models":{(name):{"caps":["completion"],"window":i.context}}}}),
    )
}
fn asset(release: &Value) -> R<(&str, &str, u64)> {
    let tag = release["tag_name"].as_str().ok_or("缺少版本")?;
    let a = release["assets"]
        .as_array()
        .and_then(|a| {
            a.iter().find(|v| {
                v["name"].as_str().is_some_and(|n| {
                    n.starts_with("strata-control-") && n.ends_with("-windows-x86_64.zip")
                })
            })
        })
        .ok_or("官方未发布 Windows x64 控制包")?;
    let url = a["browser_download_url"].as_str().ok_or("缺少下载地址")?;
    let name = a["name"].as_str().unwrap();
    if ![name, tag].iter().all(|s| {
        s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-._".contains(&b))
    }) || url != format!("https://github.com/Niko1221/Strata/releases/download/{tag}/{name}")
    {
        return Err("Strata 来源不匹配".into());
    }
    Ok((
        url,
        a["digest"]
            .as_str()
            .and_then(|x| x.strip_prefix("sha256:"))
            .filter(|x| x.len() == 64)
            .ok_or("缺少官方校验值")?,
        a["size"]
            .as_u64()
            .filter(|n| *n > 0 && *n < 512_000_000)
            .ok_or("控制包大小异常")?,
    ))
}
fn command(root: &Path, dir: &Path) -> Command {
    let mut c = hidden(&dir.join("python/python.exe"));
    c.current_dir(dir)
        .env("PYTHONUTF8", "1")
        .env("PYTHONNOUSERSITE", "1")
        .env_remove("PYTHONPATH")
        .env_remove("PYTHONHOME")
        .env_remove("STRATA_INSTALL_DIR");
    for key in [
        "COMPONENTS",
        "RUNTIME",
        "STATE",
        "PROFILE",
        "HOME",
        "DOCUMENTS",
    ] {
        c.env(
            if key == "HOME" {
                "STRATA_HOME".to_owned()
            } else {
                format!("STRATA_{key}_DIR")
            },
            root.join("strata-state").join(key),
        );
    }
    c
}
const CATALOG: &str = r#"import json
from strata_cli.launch.catalog import Catalog
c=Catalog()
print(json.dumps([dict(family=x.family,title=x.family_title,id=x.id,label=x.model,gb=x.download_gb,need=x.disk_need_gb,free=x.disk_free_gb,vram=x.need_vram_gb,installed=x.installed,fit=x.verdict,contexts=c.contexts_for(x.family,x.model)) for x in c.rows() if x.offered and not x.custom]))"#;
fn catalog(root: &Path, dir: &Path, data: &Path) -> R<Value> {
    let out = command(root, dir)
        .env("STRATA_DATA_DIR", data)
        .args(["-c", CATALOG])
        .stdout(Stdio::piped())
        .output()
        .map_err(error)?;
    let mut rows: Vec<Value> =
        serde_json::from_slice(&out.stdout).map_err(|_| "无法读取 Strata 目录，请更新控制程序")?;
    if !out.status.success() || rows.is_empty() {
        return Err("Strata 没有返回适用的模型".into());
    }
    for row in &mut rows {
        let id = format!(
            "{}:{}",
            row["family"].as_str().unwrap_or_default(),
            row["id"].as_str().unwrap_or_default()
        );
        let name = format!("strata:{}", id.replace(':', "-"));
        row["alias"] = json!(if store::local(&name) {
            name
        } else {
            format!("strata:{:x}", Sha256::digest(id.as_bytes()))
        });
    }
    Ok(json!(rows))
}
fn check(root: &Path) -> R<PathBuf> {
    verify_child(root, PKG)?;
    let dir = root.join(PKG);
    if !dir.join(MARK).is_file() {
        return Err("请先安装 Strata 控制程序".into());
    }
    Ok(dir)
}
fn unpack(root: &Path, file: fs::File, data: &Path) -> R<()> {
    let temp = tempfile::tempdir_in(root).map_err(error)?;
    let mut zip = zip::ZipArchive::new(file).map_err(error)?;
    let mut size = 0u64;
    for i in 0..zip.len() {
        cancelled()?;
        let x = zip.by_index_raw(i).map_err(error)?;
        size = size.saturating_add(x.size());
        if size > 2_000_000_000
            || x.is_symlink()
            || x.enclosed_name().is_none()
            || x.name().contains([':', '\\'])
            || x.name().split('/').any(|n| n == "..")
        {
            return Err("不安全的 Strata 压缩包".into());
        }
    }
    zip.extract(temp.path()).map_err(error)?;
    if !temp.path().join("strata.py").is_file() {
        return Err("缺少 Strata 启动器".into());
    }
    catalog(root, temp.path(), data)?;
    fs::write(temp.path().join(MARK), "1").map_err(error)?;
    cancelled()?;
    let target = root.join(PKG);
    let backup = tempfile::tempdir_in(root).map_err(error)?;
    let old = backup.path().join("previous");
    if target.exists() {
        check(root)?;
        fs::rename(&target, &old).map_err(error)?;
    }
    if let Err(e) = fs::rename(temp.path(), &target) {
        if old.exists() && fs::rename(&old, &target).is_err() {
            let path = backup.keep();
            return Err(format!("更新失败，旧版本已保留在 {}", path.display()));
        }
        return Err(error(e));
    }
    Ok(())
}
async fn install(root: &Path, data: &Path) -> R<()> {
    let client = reqwest::Client::builder()
        .user_agent("PenguinPal")
        .timeout(Duration::from_secs(600))
        .build()
        .map_err(error)?;
    let release: Value = client
        .get("https://api.github.com/repos/Niko1221/Strata/releases/latest")
        .send()
        .await
        .map_err(error)?
        .error_for_status()
        .map_err(error)?
        .json()
        .await
        .map_err(error)?;
    let (url, digest, size) = asset(&release)?;
    let mut response = client
        .get(url)
        .send()
        .await
        .map_err(error)?
        .error_for_status()
        .map_err(error)?;
    let mut f = tempfile::tempfile_in(root).map_err(error)?;
    let mut hash = Sha256::new();
    let mut n = 0;
    while let Some(bytes) = response.chunk().await.map_err(error)? {
        cancelled()?;
        n += bytes.len() as u64;
        if n > size {
            return Err("下载超过预期大小".into());
        }
        hash.update(&bytes);
        f.write_all(&bytes).map_err(error)?;
        progress("下载 Strata 控制程序", n, size)
    }
    if n != size || format!("{:x}", hash.finalize()) != digest {
        return Err("Strata 包校验失败".into());
    }
    progress("校验 Strata 模型目录", 0, 0);
    let root = root.to_owned();
    let data = data.to_owned();
    tauri::async_runtime::spawn_blocking(move || unpack(&root, f, &data))
        .await
        .map_err(error)?
}

fn category(raw: &[u8]) -> Option<&'static str> {
    let text = String::from_utf8_lossy(raw).to_ascii_lowercase();
    for (words, label) in [
        (
            "disk full|no space left|not enough space|enospc",
            "磁盘空间不足",
        ),
        (
            "out of memory|insufficient memory|not enough memory|cuda_error_out_of_memory",
            "内存或显存不足",
        ),
        ("driver version|driver not installed", "显卡驱动不兼容"),
        (
            "invalid gguf|unsupported model|unsupported format",
            "模型格式不兼容",
        ),
        (
            "timed out|timeout|connection refused|dns error|connection reset",
            "连接失败或超时",
        ),
    ] {
        if words.split('|').any(|word| text.contains(word)) {
            return Some(label);
        }
    }
    None
}
fn watch_output(
    mut stream: impl std::io::Read + Send + 'static,
) -> std::sync::Arc<Mutex<Option<&'static str>>> {
    let result = std::sync::Arc::new(Mutex::new(None));
    let sink = result.clone();
    std::thread::spawn(move || {
        let mut buf = [0; 4096];
        let mut tail = Vec::new();
        while let Ok(n) = stream.read(&mut buf) {
            if n == 0 {
                break;
            }
            tail.extend_from_slice(&buf[..n]);
            if let Some(label) = category(&tail) {
                if let Ok(mut value) = sink.lock() {
                    *value = Some(label)
                }
            }
            tail.drain(..tail.len().saturating_sub(64));
        }
    });
    result
}
fn valid_probe(probe: &Value) -> bool {
    let Some(content) = probe["choices"][0]["message"]["content"].as_str() else {
        return false;
    };
    serde_json::from_str::<Value>(content.trim()).is_ok_and(|msg| {
        msg["action"] == "answer"
            && msg["answer"]
                .as_str()
                .is_some_and(|s| s.trim().eq_ignore_ascii_case("OK"))
    })
}
fn can_restore(row: &Value, report: &Value) -> bool {
    row["installed"] == true && report["plan"]["download"]["gb"].as_f64() == Some(0.0)
}
#[cfg(windows)]
async fn launch(
    root: &Path,
    cfg: &Settings,
    data: &Path,
    name: &str,
    ctx: u64,
    restoring: bool,
    revision: u64,
) -> R<()> {
    if cfg.gateway {
        return Err("请先断开 Ollama 的 DSH 接入".into());
    }
    let rows = rows(root, data).await?;
    let row = rows
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["alias"] == name)
        .ok_or("请刷新 Strata 目录后重新选择模型")?;
    if !row["contexts"]
        .as_array()
        .is_some_and(|a| a.contains(&json!(ctx)))
    {
        return Err("上下文不受支持".into());
    }
    if row["fit"] == "disk" {
        return Err("模型目录所在磁盘空间不足".into());
    }
    context::guard(&policy::load(root), &context::snapshot(cfg))?;
    cancelled()?;
    let dir = check(root)?;
    progress("Strata 启动预检", 0, 0);
    let family = row["family"].as_str().ok_or("缺少系列")?;
    let model = row["id"].as_str().ok_or("缺少版本")?;
    let mut dry = command(root, &dir);
    dry.env("STRATA_DATA_DIR", data)
        .args([
            "strata.py",
            "launch",
            "--family",
            family,
            "--model",
            model,
            "--context",
            &ctx.to_string(),
            "--access",
            "local",
            "--port",
            "11441",
            "--data-dir",
        ])
        .arg(data)
        .args(["--plan", "--output", "json"])
        .stdout(Stdio::piped());
    let out = tauri::async_runtime::spawn_blocking(move || dry.output())
        .await
        .map_err(error)?
        .map_err(error)?;
    let report: Value =
        serde_json::from_slice(&out.stdout).map_err(|_| "无法读取 Strata 预检结果")?;
    if !out.status.success() || report["ok"] != true || report["plan"]["settings"]["context"] != ctx
    {
        return Err("Strata 预检失败，原服务保持运行".into());
    }
    if restoring && !can_restore(row, &report) {
        return Err("模型可能需要下载，请手动确认启动".into());
    }
    cancelled()?;
    if crate::companion_llm::revision() != revision {
        return Err("模型设置已改变，已取消切换".into());
    }
    close();
    for _ in 0..20 {
        if std::net::TcpListener::bind("127.0.0.1:11441").is_ok() {
            break;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    if std::net::TcpListener::bind("127.0.0.1:11441").is_err() {
        return Err("本机 11441 端口正在使用，请稍后重试".into());
    }
    if owned() {
        stop()
    }
    let key = uuid::Uuid::new_v4().simple().to_string();
    progress("Strata 正在准备引擎、下载并加载模型", 0, 0);
    fs::create_dir_all(data).map_err(error)?;
    let mut start_cmd = command(root, &dir);
    start_cmd
        .env("STRATA_DATA_DIR", data)
        .env("PENGUIN_STRATA_KEY", &key)
        .args([
            "strata.py",
            "launch",
            "--family",
            row["family"].as_str().ok_or("模型系列无效")?,
            "--model",
            row["id"].as_str().ok_or("量化版本无效")?,
            "--context",
            &ctx.to_string(),
            "--access",
            "local",
            "--port",
            "11441",
            "--api-key-env",
            "PENGUIN_STRATA_KEY",
            "--data-dir",
        ])
        .arg(data)
        .args(["--yes", "--no-tui", "--output", "json"]);
    let mut child = start_cmd
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(error)?;
    let logs = [
        watch_output(child.stderr.take().unwrap()),
        watch_output(child.stdout.take().unwrap()),
    ];
    let job = bind_lifetime(&child).map_err(|e| {
        let _ = child.kill();
        error(e)
    })?;
    let start = Instant::now();
    loop {
        cancelled()?;
        if let Some(status) = child.try_wait().map_err(error)? {
            if !status.success() {
                tokio::time::sleep(Duration::from_millis(50)).await;
                let reason = logs
                    .iter()
                    .find_map(|v| v.lock().ok().and_then(|v| *v))
                    .unwrap_or("未识别原因，请检查网络、磁盘和显卡驱动");
                let msg = format!(
                    "{} Strata 启动失败（{status}），{reason}",
                    chrono::Local::now().format("%H:%M:%S")
                );
                if let Ok(mut last) = FAILURE.lock() {
                    *last = msg.clone()
                }
                return Err(msg);
            }
            break;
        }
        if start.elapsed() > Duration::from_secs(43200) {
            return Err("Strata 准备超时".into());
        }
        tokio::time::sleep(Duration::from_millis(500)).await;
    }
    let client = http();
    for _ in 0..60 {
        cancelled()?;
        if let Ok(r) = client
            .get(format!("{ENDPOINT}/v1/models"))
            .bearer_auth(&key)
            .timeout(Duration::from_secs(3))
            .send()
            .await
        {
            if let Ok(v) = r.json::<Value>().await {
                if let Some(remote) = v["data"][0]["id"].as_str().filter(|s| !s.is_empty()) {
                    progress("Strata 正在验证首次推理", 0, 0);
                    let probe:Value=client.post(format!("{ENDPOINT}/v1/chat/completions")).bearer_auth(&key)
                    .json(&json!({"model":remote,"messages":[{"role":"user","content":r#"Return only this JSON: {"action":"answer","answer":"OK"}"#}],"max_tokens":512,"stream":false}))
                    .timeout(Duration::from_secs(120)).send().await.map_err(error)?.error_for_status().map_err(error)?.json().await.map_err(error)?;
                    if !valid_probe(&probe) {
                        return Err("Strata 未返回有效的任务答复 JSON，未切换模型".into());
                    }
                    cancelled()?;
                    let mut llm = crate::companion_llm::load(root);
                    if !llm.local_model.starts_with("strata:") {
                        store::save(root, "before-strata.json", &json!(llm.local_model))?;
                    }

                    llm.provider = "ollama".into();
                    llm.local_model = name.to_owned();
                    crate::companion_llm::save_if_current(root, &llm, Some(revision))?;
                    if store::save(root, LAST, &json!({"name":name,"context":ctx})).is_err() {
                        if let Ok(mut msg) = FAILURE.lock() {
                            *msg = "模型已启动，但未能记录下次自动恢复设置".into()
                        }
                    }
                    *LIVE.lock().map_err(error)? = Some(Instance {
                        _job: job,
                        alias: name.to_owned(),
                        remote: remote.into(),
                        context: ctx,
                        key,
                    });
                    return Ok(());
                }
            }
        }
        tokio::time::sleep(Duration::from_secs(1)).await;
    }
    Err("Strata 未在本机返回可用模型".into())
}
async fn rows(root: &Path, data: &Path) -> R<Value> {
    let dir = check(root)?;
    let root = root.to_owned();
    let data = data.to_owned();
    tauri::async_runtime::spawn_blocking(move || catalog(&root, &dir, &data))
        .await
        .map_err(error)?
}
#[cfg(windows)]
pub(super) async fn restore(root: PathBuf, cfg: Settings) {
    let revision = crate::companion_llm::revision();
    let Some(last) = store::read(&root, LAST) else {
        return;
    };
    let llm = crate::companion_llm::load(&root);
    if llm.provider != "ollama"
        || !selected(&root)
        || last["name"] != llm.local_model
        || cfg.offline
        || cfg.gateway
        || PAUSED.load(Ordering::Acquire)
    {
        return;
    }
    let Ok(_lock) = take(&BUSY) else { return };
    CANCEL.store(false, Ordering::Release);
    if let Err(e) = launch(
        &root,
        &cfg,
        &cfg.parent.join("PenguinPal-Strata"),
        &llm.local_model,
        last["context"].as_u64().unwrap_or_default(),
        true,
        revision,
    )
    .await
    {
        if let Ok(mut msg) = FAILURE.lock() {
            *msg = format!("自动恢复失败：{e}")
        }
    }
}
pub(super) async fn manage(
    root: &Path,
    cfg: &Settings,
    op: &str,
    name: &str,
    payload: &Value,
) -> R<Value> {
    let data = cfg.parent.join("PenguinPal-Strata");
    if cfg.offline && matches!(op, "strataInstall" | "strataLaunch") {
        return Err("离线模式禁止下载引擎或准备模型".into());
    }
    match op {
        "strataInstall" => {
            if LIVE.lock().map_err(error)?.is_some() {
                return Err("请先停止 Strata".into());
            }
            install(root, &data).await?;
        }
        "strataList" => return rows(root, &data).await,
        #[cfg(windows)]
        "strataLaunch" => {
            let revision = crate::companion_llm::revision();
            let previous = LIVE
                .lock()
                .map_err(error)?
                .as_ref()
                .map(|x| (x.alias.clone(), x.context));
            let had_ollama = owned();
            if let Ok(mut msg) = FAILURE.lock() {
                msg.clear()
            }
            if let Err(e) = launch(
                root,
                cfg,
                &data,
                name,
                payload["context"].as_u64().unwrap_or_default(),
                false,
                revision,
            )
            .await
            {
                if LIVE.lock().map_err(error)?.is_some() || owned() {
                    return Err(e);
                }
                progress("正在恢复旧引擎", 0, 0);
                CANCEL.store(false, Ordering::Release);
                let recovery = if let Some((old, n)) = previous {
                    launch(root, cfg, &data, &old, n, true, revision).await
                } else if had_ollama {
                    ensure_up(cfg, root)
                } else {
                    return Err(e);
                };
                return Err(match recovery {
                    Ok(_) => format!("{e}。已恢复旧服务"),
                    Err(reason) => format!("{e}。恢复旧服务失败：{reason}"),
                });
            }
        }
        "strataStop" => {
            store::save(root, LAST, &Value::Null)?;
            close()
        }
        "strataBack" | "strataRemove" => {
            let revision = crate::companion_llm::revision();
            let mut llm = crate::companion_llm::load(root);
            if llm.local_model.starts_with("strata:") {
                llm.local_model = store::read(root, "before-strata.json")
                    .and_then(|v| {
                        v.as_str()
                            .filter(|s| valid(s) && !s.starts_with("strata:"))
                            .map(str::to_owned)
                    })
                    .unwrap_or_else(|| AUTO.into());
                crate::companion_llm::save_if_current(root, &llm, Some(revision))?;
            }
            close();
            if op == "strataRemove" {
                fs::remove_dir_all(check(root)?).map_err(error)?;
            }
        }
        _ => return Err("不支持的 Strata 操作".into()),
    }
    Ok(info(root))
}
#[cfg(test)]
mod tests {
    #[test]
    fn fixed_labels_only() {
        assert_eq!(
            super::category(b"secret=fixture CUDA out of memory"),
            Some("内存或显存不足")
        );
        assert_eq!(super::category(b"token=fixture"), None);
    }
    use super::*;
    #[test]
    fn probe_requires_answer() {
        assert!(!valid_probe(&json!({"choices":[{"message":{}}]})));
        assert!(valid_probe(
            &json!({"choices":[{"message":{"content":r#"{"action":"answer","answer":"OK"}"#}}]})
        ));
    }
    #[test]
    fn restore_requires_known_zero_download() {
        let model = json!({"installed":true});
        assert!(can_restore(&model, &json!({"plan":{"download":{"gb":0}}})));
        assert!(!can_restore(&model, &Value::Null));
        assert!(!can_restore(&model, &json!({"plan":{"download":{"gb":1}}})));
        assert!(!can_restore(
            &Value::Null,
            &json!({"plan":{"download":{"gb":0}}})
        ));
    }
    #[test]
    fn strata_release_boundary() {
        let mut data = json!({"tag_name":"v1","assets":[{"name":"strata-control-1-windows-x86_64.zip","browser_download_url":"https://github.com/Niko1221/Strata/releases/download/v1/strata-control-1-windows-x86_64.zip","size":123,"digest":format!("sha256:{}","a".repeat(64))}]});
        assert!(asset(&data).is_ok());
        data["assets"][0]["browser_download_url"] = json!("https://example.org/wrong");
        assert!(asset(&data).is_err());
        assert!(provider("strata:missing").is_err());
    }
    #[test]
    fn strata_official_archive_if_supplied() {
        let Some(zip) = std::env::var_os("STRATA_TEST_ARCHIVE") else {
            return;
        };
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        unpack(root, fs::File::open(zip).unwrap(), root).unwrap();
        assert!(check(root).is_ok());
        unpack(
            root,
            fs::File::open(std::env::var_os("STRATA_TEST_ARCHIVE").unwrap()).unwrap(),
            root,
        )
        .unwrap();
        let cfg = Settings {
            parent: root.to_owned(),
            ..Default::default()
        };
        fs::create_dir(root.join("PenguinPal-Strata")).unwrap();
        tauri::async_runtime::block_on(manage(root, &cfg, "strataRemove", "", &Value::Null))
            .unwrap();
        assert!(check(root).is_err());
        assert!(root.join("PenguinPal-Strata").is_dir());
    }
}
