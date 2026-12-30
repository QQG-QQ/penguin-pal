//! Companion-owned Ollama instance. Unmanaged services are inference-only.
mod bench;
mod context;
mod download;
mod install;
pub(crate) mod policy;
mod runtime;
#[cfg(windows)]
pub(crate) use runtime::bind_lifetime;
mod store;
mod strata;
mod vram;
mod resources;
pub(crate) use resources::{memory_pressure, sample as resource_sample};
pub fn shutdown() {
    strata::close();
    stop_gateway();
    stop()
}
pub fn restore(root: PathBuf) {
    PAUSED.store(policy::load(&root)["paused"] == true, Ordering::Release);
    store::sync_background(root.clone());
    policy::monitor(root.clone());
    if let Ok(cfg) = Settings::load(&root) {
        #[cfg(windows)]
        if !cfg.gateway && strata::selected(&root){
            tauri::async_runtime::spawn(strata::restore(root,cfg));
            return
        }
        if cfg.gateway {
            std::thread::spawn(move || {
                if ensure_up(&cfg, &root).is_ok() {
                    let _ = start_gateway(&root, cfg.base());
                }
            });
        }
    }
}
use runtime::*;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    fs,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    time::{Duration, Instant},
};
use tauri::{Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

#[cfg(test)]
pub const GEMMA: &str = "gemma4:12b-it-q4_K_M";
#[cfg(test)]
pub const QWEN: &str = "qwen3.5:9b-q8_0";
pub const AUTO: &str = "penguin-auto";
const OWN: &str = "http://127.0.0.1:11439";
const SHARED: &str = "http://127.0.0.1:11434";
const CONTAINER: &str = "PenguinPal-LocalAI";
pub const ROUTER: &[u8] = include_bytes!("../../resources/companion/local-router.mjs");
static BUSY: AtomicBool = AtomicBool::new(false);
static CANCEL: AtomicBool = AtomicBool::new(false);
static PROGRESS: Mutex<Value> = Mutex::new(Value::Null);
static INFERENCE: AtomicBool = AtomicBool::new(false);
static PAUSED: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct Settings {
    parent: PathBuf,
    external: bool,
    offline: bool,
    gateway: bool,
    owner: String,
}
impl Settings {
    fn dir(&self) -> PathBuf {
        self.parent.join(CONTAINER)
    }
    fn base(&self) -> &'static str {
        if self.external {
            SHARED
        } else {
            OWN
        }
    }
    fn load(root: &Path) -> Result<Self, String> {
        let path = root.join("local-ai.json");
        if !path.try_exists().map_err(error)? {
            return Ok(Self {
                parent: if Path::new("E:\\").is_dir() {
                    PathBuf::from("E:\\LocalAI")
                } else {
                    root.to_owned()
                },
                ..Self::default()
            });
        }
        let value: Self = serde_json::from_slice(&fs::read(path).map_err(error)?).map_err(error)?;
        if !value.parent.is_absolute() {
            return Err("模型目录无效".into());
        }
        Ok(value)
    }
    fn save(&self, root: &Path) -> Result<(), String> {
        fs::create_dir_all(root).map_err(error)?;
        let tmp = tempfile::NamedTempFile::new_in(root).map_err(error)?;
        serde_json::to_writer(tmp.as_file(), self).map_err(error)?;
        tmp.persist(root.join("local-ai.json")).map_err(error)?;
        Ok(())
    }
    fn verify(&self) -> Result<(), String> {
        let dir = self.dir();
        if self.external
            || self.owner.is_empty()
            || !directory(&dir)
            || fs::read_to_string(dir.join(".penguin-owner"))
                .ok()
                .as_deref()
                != Some(&self.owner)
        {
            return Err("不是当前桌宠管理的目录，已阻止修改。".into());
        }
        for name in ["runtime", "models"] {
            verify_child(&dir, name)?
        }
        Ok(())
    }
    fn provision(&mut self, root: &Path) -> Result<(), String> {
        if self.external {
            return Err("请先切回桌宠管理模式。".into());
        }
        let dir = self.dir();
        if dir.try_exists().map_err(error)? {
            return self.verify();
        }
        fs::create_dir_all(&self.parent).map_err(error)?;
        self.owner = uuid::Uuid::new_v4().to_string();
        self.save(root)?;
        fs::create_dir(&dir).map_err(error)?;
        fs::write(dir.join(".penguin-owner"), &self.owner).map_err(error)
    }
}
fn directory(path: &Path) -> bool {
    let Ok(m) = fs::symlink_metadata(path) else {
        return false;
    };
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if m.file_attributes() & 0x400 != 0 {
            return false;
        }
    }
    m.is_dir() && !m.is_symlink()
}
fn verify_child(dir: &Path, name: &str) -> Result<(), String> {
    let path = dir.join(name);
    match fs::symlink_metadata(&path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Ok(_)
            if directory(&path)
                && path.canonicalize().map_err(error)?.parent()
                    == Some(dir.canonicalize().map_err(error)?.as_path()) =>
        {
            Ok(())
        }
        _ => Err("拒绝操作软链接、联接或非专属目录。".into()),
    }
}
pub fn offline(root: &Path) -> bool {
    Settings::load(root).map(|c| c.offline).unwrap_or(true)
}
static ACTIVE_TASK: Mutex<&'static str> = Mutex::new("");
static CHAT_UNTIL: Mutex<Option<Instant>> = Mutex::new(None);
fn pause(root: &Path, paused: bool) -> Result<(), String> {
    if PAUSED.load(Ordering::Acquire) != paused {
        policy::update(root, |p| p["paused"] = json!(paused))?;
        PAUSED.store(paused, Ordering::Release);
    }
    if paused {
        clear_chat_hold();
    }
    Ok(())
}
fn clear_chat_hold() {
    if let Ok(mut until) = CHAT_UNTIL.lock() {
        *until = None
    }
}
pub struct Inference {
    _guard: Guard,
    hold: Option<Duration>,
}
impl Drop for Inference {
    fn drop(&mut self) {
        if let Ok(mut task) = ACTIVE_TASK.lock() {
            *task = ""
        }
        if let Some(hold) = self.hold {
            if let Ok(mut until) = CHAT_UNTIL.lock() {
                *until = Instant::now().checked_add(hold);
            }
        }
    }
}
pub fn background_blocked() -> bool {
    memory_pressure() || PAUSED.load(Ordering::Acquire)
        || CHAT_UNTIL
            .lock()
            .is_ok_and(|v| v.is_some_and(|until| until > Instant::now()))
        || policy::gaming()
        || INFERENCE.load(Ordering::Acquire)
        || BUSY.load(Ordering::Acquire)
        || agent_active()
}
pub fn configured(root: &Path) -> bool {
    Settings::load(root).is_ok_and(|c| c.external || c.dir().join("runtime/ollama.exe").is_file())
}
pub fn valid(model: &str) -> bool {
    store::local(model) || model == AUTO
}
fn error(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn progress(stage: &str, done: u64, total: u64) {
    if let Ok(mut v) = PROGRESS.lock() {
        *v = json!({"stage":stage,"done":done,"total":total})
    }
}
fn cancelled() -> Result<(), String> {
    if CANCEL.load(Ordering::Acquire) {
        Err("任务已取消，重新下载可复用已完成的分层。".into())
    } else {
        Ok(())
    }
}
pub struct Guard(&'static AtomicBool);
impl Drop for Guard {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release)
    }
}
fn take(flag: &'static AtomicBool) -> Result<Guard, String> {
    flag.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .map_err(|_| "本地 AI 正忙，请等待当前任务完成。")?;
    Ok(Guard(flag))
}
fn retention(p: &Value, automatic: bool, more: bool) -> u64 {
    if automatic {
        if more {
            30
        } else {
            0
        }
    } else {
        p["keepMinutes"].as_u64().filter(|v| *v <= 120).unwrap_or(5) * 60
    }
}
pub fn chat(
    root: &Path,
    model: &str,
    action: &str,
    automatic: bool,
    more: bool,
) -> Result<(Value, Inference), String> {
    if automatic && (if action == "biliImpression" {
        memory_pressure() || PAUSED.load(Ordering::Acquire)
    } else { background_blocked() }) {
        return Err("后台任务已暂停".into());
    }
    let guard = take(&INFERENCE)?;
    if BUSY.load(Ordering::Acquire) || agent_active() {
        return Err("本地服务正在管理模型或处理 DSH 请求，请稍后重试。".into());
    }
    if !valid(model) {
        return Err("未知的本地模型".into());
    }
    let cfg = Settings::load(root)?;
    let mut p = policy::routing(root);
    if automatic && p["game"] == true && crate::companion_platform::desktop(false, false).fullscreen
    {
        return Err("全屏期间暂停后台推理".into());
    }
    let hold = retention(&p, automatic, more);
    let label = match (action, automatic) {
        ("reply", _) => "桌宠聊天",
        ("worldPlan", _) => "小世界 AI 思考",
        ("analysis", true) => "自动整理历史聊天",
        ("analysis", false) => "手动整理记忆",
        ("opener", _) => "主动搭话",
        _ => "桌宠推理",
    };
    if let Ok(mut task) = ACTIVE_TASK.lock() {
        *task = label
    }
    let mut slot = Inference {
        _guard: guard,
        hold: None,
    };
    if model.starts_with("strata:") {
        context::guard(&p, &context::snapshot(&cfg))?;
        return Ok((strata::provider(model)?,slot))
    }
    ensure_up(&cfg, root)?;
    let hw = context::snapshot(&cfg);
    context::guard(&p, &hw)?;
    p["capacity"] = hw.clone();
    p["capacity"]["sampled"] = json!(true);
    if let Some(models) = p["models"].as_object_mut() {
        for rule in models.values_mut().filter(|m| m.is_object()) {
            rule["window"] = json!(context::effective(rule, &hw));
        }
    }
    if !automatic && action == "reply" {
        pause(root, false)?;
    }
    if !automatic {
        slot.hold = Some(Duration::from_secs(hold));
    }
    Ok((
        json!({"kind":"ollama","model":model,"baseUrl":cfg.base(),"policy":p,
            "automaticLearning":automatic && action=="analysis",
            "keepSeconds":if cfg.external{300}else{hold}}),
        slot,
    ))
}
fn http() -> reqwest::Client {
    reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(2))
        .build()
        .expect("localhost http")
}
async fn get(base: &str, path: &str) -> Result<Value, String> {
    http()
        .get(format!("{base}/api/{path}"))
        .timeout(Duration::from_secs(3))
        .send()
        .await
        .map_err(error)?
        .error_for_status()
        .map_err(error)?
        .json()
        .await
        .map_err(error)
}
async fn installed(base: &str) -> Result<Vec<Value>, String> {
    let data = get(base, "tags").await?;
    Ok(data["models"]
        .as_array()
        .ok_or("模型清单无效")?
        .iter()
        .filter(|m| store::local(m["name"].as_str().unwrap_or("")) && m["remote_host"].as_str().unwrap_or("").is_empty() && m["remote_model"].as_str().unwrap_or("").is_empty())
        .map(|m| json!({"name":m["name"],"size":m["size"],"details":m["details"],"digest":m["digest"]}))
        .collect())
}
pub async fn check_selection(root: &Path, name: &str) -> Result<(), String> {
    if name.starts_with("strata:"){return strata::provider(name).map(|_|())}
    if strata::selected(root){return Err("请先在本地 AI 中切回 Ollama".into())}
    if !valid(name) || !configured(root) {
        return Err("请先在 AI 工具 → 本地 AI 中部署模型。".into());
    }
    let cfg = Settings::load(root)?;
    let base = cfg.base();
    let _busy = take(&BUSY)?;
    let home = root.to_owned();
    tauri::async_runtime::spawn_blocking(move || ensure_up(&cfg, &home))
        .await
        .map_err(error)??;
    let tags = policy::inventory(root, base).await?;
    if tags.is_empty() || name != AUTO && !tags.iter().any(|tag| tag["name"] == name) {
        return Err("请先在 AI 工具 → 本地 AI 中下载选定模型。".into());
    }
    Ok(())
}
pub async fn catalog(root: &Path) -> Result<Value, String> {
    if strata::selected(root){
        let name=crate::companion_llm::load(root).local_model;
        return Ok(json!({"models":[{"name":name,"caps":["completion"]}],"defaultModel":name}))
    }
    let cfg = Settings::load(root)?;
    Ok(json!({"models":policy::inventory(root, cfg.base()).await?,"defaultModel":AUTO}))
}
async fn pull_once(base: &str, model: &str) -> Result<(), String> {
    let mut response = http()
        .post(format!("{base}/api/pull"))
        .json(&json!({"model":model,"stream":true}))
        .timeout(Duration::from_secs(14400))
        .send()
        .await
        .map_err(|e| error(e.without_url()))?;
    let status = response.status();
    let mut buffer = Vec::new();
    loop {
        cancelled()?;
        let part = response.chunk().await.map_err(|_| "Ollama 下载中断")?;
        if let Some(bytes) = &part {
            buffer.extend_from_slice(bytes)
        } else {
            buffer.push(b'\n')
        }
        while let Some(i) = buffer.iter().position(|&c| c == b'\n') {
            let line = buffer.drain(..=i).collect::<Vec<_>>();
            if line.iter().all(u8::is_ascii_whitespace) {
                continue;
            }
            let data: Value = serde_json::from_slice(&line)
                .map_err(|_| format!("Ollama 返回无效下载状态（HTTP {}）", status.as_u16()))?;
            if let Some(msg) = data["error"].as_str() {
                return Err(msg.to_owned());
            }
            if !status.is_success() {
                return Err(format!("Ollama HTTP {}", status.as_u16()));
            }
            let label = data["status"].as_str().unwrap_or("下载中");
            if label == "success" {
                return Ok(());
            }
            progress(
                &format!("{model} · {label}"),
                data["completed"].as_u64().unwrap_or(0),
                data["total"].as_u64().unwrap_or(0),
            )
        }
        if buffer.len() > 65536 || part.is_none() {
            return Err("下载中断，可重新尝试。".into());
        }
    }
}
async fn generate(root: &Path, base: &str, model: &str, kind: &str) -> Result<Value, String> {
    let mut body = json!({"model":model,"stream":false,"keep_alive":if kind=="release"{json!(0)}else{json!("5m")}});
    let mut entry = Value::Null;
    if kind != "release" {
        let cfg = Settings::load(root)?;
        entry = policy::inventory(root, base)
            .await?
            .into_iter()
            .find(|m| m["name"] == model)
            .ok_or("请先安装对话模型")?;
        let p = policy::load(root);
        let hw = context::snapshot(&cfg);
        context::guard(&p, &hw)?;
        entry["limit"] = p["models"][model]["limit"].clone();
        body["options"] = json!({"num_ctx":context::effective(&entry,&hw)});
    }
    if kind == "test" {
        body["prompt"] = json!("用一句简短中文介绍你自己。");
        if entry["caps"]
            .as_array()
            .is_some_and(|a| a.iter().any(|v| v == "thinking"))
        {
            body["think"] = json!(false);
        }
        body["options"]["num_predict"] = json!(96);
    }
    let result: Value = http()
        .post(format!("{base}/api/generate"))
        .json(&body)
        .timeout(Duration::from_secs(180))
        .send()
        .await
        .map_err(error)?
        .error_for_status()
        .map_err(error)?
        .json()
        .await
        .map_err(error)?;
    if kind == "test" && result["response"].as_str().unwrap_or("").trim().is_empty() {
        return Err("未收到有效的测试回复".into());
    }
    let speed = result["eval_count"].as_f64().unwrap_or(0.) * 1e9
        / result["eval_duration"].as_f64().unwrap_or(1.).max(1.);
    Ok(json!({"speed":speed,"text":result["response"],"load":result["load_duration"]}))
}

async fn status(root: &Path, cfg: &Settings) -> Result<Value, String> {
    let attached = owned();
    let online = cfg.external || attached;
    let version = if online {
        get(cfg.base(), "version").await.ok()
    } else {
        None
    };
    let models = if version.is_some() {
        policy::inventory(root, cfg.base()).await?
    } else {
        policy::cached(root, &cfg)
    };
    let loaded = if version.is_some() {
        get(cfg.base(), "ps").await.unwrap_or_default()["models"].clone()
    } else {
        Value::Null
    };
    let dedicated = if !cfg.external && loaded.as_array().is_some_and(|v| !v.is_empty()) {
        vram::sample().await
    } else {
        None
    };
    let task = ACTIVE_TASK.lock().map(|t| *t).unwrap_or("");
    let external = if cfg.external {
        version.is_some()
    } else {
        get(SHARED, "version").await.is_ok()
    };
    let active = crate::companion_llm::load(root);
    Ok(
        json!({"strata":strata::info(root),"strataDir":cfg.parent.join("PenguinPal-Strata"),"engine":"Ollama","dir":cfg.dir(),"external":cfg.external,"detected":external,"installed":cfg.dir().join("runtime/ollama.exe").is_file(),
        "policy":policy::load(root),"gaming":policy::gaming(),"online":version.is_some(),"version":version.unwrap_or_default()["version"],"models":models,"running":loaded,"dedicated":dedicated,"task":task,
        "busy":BUSY.load(Ordering::Acquire),"progress":PROGRESS.lock().map_err(|_|"进度忙")?.clone(),
        "systemProxy": !cfg.external && download::windows_proxy().is_some(),
        "offline":cfg.offline,"gateway":cfg.gateway,"agent":agent_active(),"gatewayUp":gateway_up(),"paused":PAUSED.load(Ordering::Acquire),
        "selected":if active.provider=="ollama"{active.local_model}else{active.provider}}),
    )
}
#[tauri::command]
pub async fn companion_local_ai(
    window: WebviewWindow,
    service: tauri::State<'_, crate::companion_sync::Service>,
    action: String,
    model: Option<String>,
    enabled: Option<bool>,
    payload: Option<Value>,
) -> Result<Value, String> {
    if window.label() != "ai-tools" {
        return Err("仅 AI 工具窗口可管理本机模型。".into());
    }
    let root = service.chat_root()?;
    let mut cfg = Settings::load(&root)?;
    let dir = cfg.dir();
    match action.as_str() {
        "workspace"=>return crate::companion_chat::workspace::handle(&root,&service,payload,model.as_deref().unwrap_or("")),
        "search" => {
            let source = payload
                .as_ref()
                .and_then(|p| p["source"].as_str())
                .unwrap_or("");
            return store::search(&root, model.as_deref().unwrap_or(""), source).await.map(store::compatible);
        }
        "store" | "versions" | "refreshStore" | "license" => {
            return store::market(&root, &action, model.as_deref().unwrap_or("")).await.map(store::compatible)
        }
        "resources" => return resource_sample(&root).await,
        "status" => return status(&root, &cfg).await,
        "hardware" => {
            return tauri::async_runtime::spawn_blocking(move || hardware(&dir))
                .await
                .map_err(error)
        }
        "cancel" => {
            CANCEL.store(true, Ordering::Release);
            return Ok(Value::Null);
        }
        _ => {}
    }
    let _busy = take(&BUSY)?;
    CANCEL.store(false, Ordering::Release);
    progress(if action.starts_with("strata"){"Strata 准备中"}else{"准备中"}, 0, 0);
    let op = action.as_str();
    if agent_active() || INFERENCE.load(Ordering::Acquire) {
        return Err("正在生成回复，请稍后操作。".into());
    }
    let name = model.as_deref().unwrap_or("");
    let base = cfg.base();
    if op=="pauseBackground"{pause(&root,true)?;return Ok(json!({"ok":true}))}
    if op.starts_with("strata"){
        return strata::manage(&root,&cfg,op,name,&payload.unwrap_or_default()).await
    }
    if strata::selected(&root) && !matches!(op,"preferences"|"resume"|"offline"){
        return Err("请先切回 Ollama".into())
    }
    if op == "resume" {
        pause(&root, false)?;
        return Ok(json!({"ok":true}));
    }
    if op == "preferences" {
        return policy::preferences(&root, payload.unwrap_or_default());
    }
    if matches!(op, "pull" | "load" | "test" | "delete" | "benchmark") && !store::local(name) {
        return Err("请选择模型库中的模型。".into());
    }
    if matches!(op, "pull" | "install" | "import-engine") && cfg.offline {
        return Err("离线模式中，下载前请先关闭。".into());
    }
    if cfg.external
        && matches!(
            op,
            "delete"
                | "install"
                | "import-engine"
                | "pull"
                | "purge"
                | "uninstall"
                | "stop"
                | "release"
                | "folder"
        )
    {
        return Err("共享服务只允许推理，请在原应用中管理。".into());
    }
    // Installed entries may come from disk while Ollama is stopped.
    // Start and verify our own service before querying a cached selection.
    if op == "select" || (op == "offline" && enabled == Some(true)) {
        let copy = cfg.clone();
        let home = root.clone();
        tauri::async_runtime::spawn_blocking(move || ensure_up(&copy, &home))
            .await
            .map_err(error)??;
    }
    if op == "pull"
        && !store::allowed(&root, name)
        && (name.starts_with("hf.co/")
            || !policy::cached(&root, &cfg)
                .iter()
                .any(|v| v["name"] == name))
    {
        return Err("请先打开商店并获取该模型的量化版本。".into());
    }
    match op {
        "folder" => {
            if dir.exists() {
                return Err("请先完整卸载旧的托管环境再更换目录。".into());
            }
            let app = window.app_handle().clone();
            if let Some(folder) = tauri::async_runtime::spawn_blocking(move || {
                app.dialog().file().blocking_pick_folder()
            })
            .await
            .map_err(error)?
            {
                let parent = folder.into_path().map_err(error)?;
                if !directory(&parent)
                    || !parent.is_absolute()
                    || parent.to_string_lossy().starts_with("\\\\")
                    || parent.join(CONTAINER).exists()
                {
                    return Err("请另选本地文件夹，专属子目录不能已存在。".into());
                }
                cfg.parent = parent;
                cfg.save(&root)?;
            }
        }
        "external" => {
            if cfg.offline {
                return Err("请先关闭离线模式。".into());
            }
            if cfg.gateway {
                return Err("请先断开 DSH 本地接入。".into());
            }
            cfg.external = enabled.ok_or("模式缺失")?;
            if cfg.external && get(SHARED, "version").await.is_err() {
                return Err("没有发现 11434 端口的 Ollama。".into());
            }
            stop();
            cfg.save(&root)?;
        }
        "offline" => {
            cfg.offline = enabled.ok_or("设置缺失")?;
            if cfg.offline {
                if service.status()?["mode"] == "server" || service.status()?["running"] == true {
                    return Err("请先在同步设置切换为本地保存，避免暂存的消息日后上传。".into());
                }
                let mut llm = crate::companion_llm::load(&root);
                let current = policy::inventory(&root, base).await?;
                if current.is_empty() {
                    return Err("请先安装本地模型。".into());
                }
                if !current.iter().any(|v| v["name"] == llm.local_model) {
                    llm.local_model = AUTO.into()
                }
                llm.provider = "ollama".into();
                crate::companion_llm::save(&root, &llm)?;
            }
            cfg.save(&root)?;
        }
        "select" => {
            if !valid(name) {
                return Err("未知的本地模型".into());
            }
            let models = policy::inventory(&root, base).await?;
            if models.is_empty() || name != AUTO && !models.iter().any(|m| m["name"] == name) {
                return Err("请先安装该模型。".into());
            }
            let mut llm = crate::companion_llm::load(&root);
            llm.provider = "ollama".into();
            llm.local_model = name.into();
            crate::companion_llm::save(&root, &llm)?;
        }
        "uninstall" | "purge" => {
            cfg.verify()?;
            if cfg.gateway || cfg.offline || crate::companion_llm::load(&root).provider == "ollama"
            {
                return Err("请先停用离线模式，切换气泡服务商并断开 DSH 本地接入。".into());
            }
            stop();
            remove_owned(&cfg, op == "purge")?;
            if op == "purge" {
                store::save(&root, "installed-local.json", &json!([]))?;
            }
        }
        "stop" => {
            if cfg.gateway {
                return Err("请先断开 DSH 接入。".into());
            }
            pause(&root, true)?;
            stop()
        }
        "dsh" if enabled == Some(false) => {
            crate::ai_tools::local_dsh(window.app_handle(), &root, None)?;
            stop_gateway();
            cfg.gateway = false;
            cfg.save(&root)?;
        }
        "dsh" | "start" | "test" | "load" | "release" | "delete" | "install" | "benchmark"
        | "pull" | "import-engine" => {
            let needs_runtime = !dir.join("runtime/ollama.exe").is_file();
            if op == "pull" {
                let family = name.split_once(':').unwrap().0;
                let index = store::cache(&root);
                let bytes = index["versions"][family]
                    .as_array()
                    .and_then(|a| a.iter().find(|v| v["name"] == name))
                    .and_then(|v| v["size"].as_u64())
                    .unwrap_or(0);
                if bytes > 0
                    && !policy::cached(&root, &cfg)
                        .iter()
                        .any(|m| m["name"] == name)
                {
                    let required =
                        bytes
                            .saturating_add(bytes / 10)
                            .saturating_add(if needs_runtime {
                                9_000_000_000
                            } else {
                                1 << 30
                            });
                    if free_space(&dir).is_some_and(|size| size < required) {
                        return Err(format!(
                            "安装盘空间不足，建议至少预留 {:.1} GiB。",
                            required as f64 / 1073741824.
                        ));
                    }
                }
            }
            if matches!(op, "install" | "import-engine") || op == "pull" && needs_runtime {
                let local = if op == "import-engine" {
                    if dir.join("runtime").exists() {
                        return Err("已有引擎，请使用更新引擎。".into());
                    }
                    let app = window.app_handle().clone();
                    let file = tauri::async_runtime::spawn_blocking(move || {
                        app.dialog()
                            .file()
                            .set_title("选择 Ollama v0.40.22 Windows x64 官方 ZIP")
                            .add_filter("Ollama ZIP", &["zip"])
                            .blocking_pick_file()
                    })
                    .await
                    .map_err(error)?;
                    let Some(file) = file else {
                        return Ok(json!({"cancelled":true}));
                    };
                    let path = file.into_path().map_err(error)?;
                    if !path.is_absolute()
                        || path.to_string_lossy().starts_with("\\\\")
                        || !path.is_file()
                    {
                        return Err("请选择本机 ZIP 文件。".into());
                    }
                    Some(path)
                } else {
                    None
                };
                cfg.provision(&root)?;
                let needed = 9_000_000_000;
                if free_space(&dir).is_some_and(|n| n < needed) {
                    return Err("目标磁盘空间不足，安装引擎建议预留 9 GB。".into());
                }
                if op == "install" || local.is_some() || !dir.join("runtime/ollama.exe").is_file() {
                    if cfg.gateway {
                        return Err("更新前请先断开 DSH。".into());
                    }
                    stop();
                    install::install(&dir, local).await?;
                }
            }
            let copy = cfg.clone();
            let home = root.clone();
            tauri::async_runtime::spawn_blocking(move || ensure_up(&copy, &home))
                .await
                .map_err(error)??;
            if !cfg.external {
                cfg.verify()?
            }
            if op == "start" {
                pause(&root, false)?;
            }
            match op {
                "dsh" => {
                    let mut available = policy::inventory(&root, base).await?;
                    let hw = context::snapshot(&cfg);
                    for m in &mut available {
                        let n = context::window(m, &hw);
                        m["window"] = json!(if cfg.external {
                            n
                        } else {
                            n.min(DEFAULT_CTX.load(Ordering::Relaxed))
                        });
                    }
                    if available.is_empty() {
                        return Err("请先下载本地模型。".into());
                    }
                    let key = start_gateway(&root, base)?;
                    if let Err(e) = crate::ai_tools::local_dsh(
                        window.app_handle(),
                        &root,
                        Some((&key, &available)),
                    ) {
                        if !cfg.gateway {
                            stop_gateway()
                        }
                        return Err(e);
                    }
                    cfg.gateway = true;
                    cfg.save(&root)?;
                }
                "pull" => {
                    cancelled()?;
                    progress(&format!("准备下载 {name}"), 0, 0);
                    download::pull(name).await?;
                    policy::record_revision(&root, name, base).await?;
                    cancelled()?;
                    progress(&format!("验证 {name} 推理"), 0, 0);
                    return match generate(&root, base, name, "test").await {
                        Ok(v) => Ok(v),
                        Err(e) => {
                            policy::update(&root, |p| p["models"][name]["enabled"] = json!(false))?;
                            Err(format!("{name} 已下载，但推理测试失败，已暂停该模型的自动调度。可在已安装模型中重试，成功后在智能调度重新启用。{e}"))
                        }
                    };
                }
                "release" => {
                    policy::release(&root, base).await?;
                    pause(&root, true)?;
                }
                "benchmark" => {
                    let models = policy::inventory(&root, base).await?;
                    let entry = models
                        .iter()
                        .find(|m| m["name"] == name)
                        .ok_or("请先安装该模型。")?;
                    let result = bench::run(
                        base,
                        entry,
                        context::window(entry, &context::snapshot(&cfg)),
                    )
                    .await?;
                    policy::update(&root, |p| p["models"][name]["bench"] = result.clone())?;
                    return Ok(result);
                }
                "delete" => {
                    let inventory = policy::inventory(&root, base).await?;
                    if !inventory.iter().any(|m| m["name"] == name) {
                        return Err("该模型未安装。".into());
                    }
                    let llm = crate::companion_llm::load(&root);
                    let rules = policy::load(&root);
                    if cfg.gateway
                        || llm.provider == "ollama"
                            && (llm.local_model == name
                                || llm.local_model == AUTO
                                    && !inventory.iter().any(|m| {
                                        m["name"] != name
                                            && rules["models"][m["name"].as_str().unwrap_or("")]
                                                ["enabled"]
                                                != false
                                    }))
                    {
                        return Err("模型仍被引用，请先切换聊天模型并断开 DSH 本地接入。".into());
                    }
                    http()
                        .delete(format!("{base}/api/delete"))
                        .json(&json!({"model":name}))
                        .send()
                        .await
                        .map_err(error)?
                        .error_for_status()
                        .map_err(error)?;
                    policy::update(&root, |p| {
                        if let Some(models) = p["models"].as_object_mut() {
                            models.remove(name);
                        }
                        if p["learningModel"] == name {
                            p["learningModel"] = json!("");
                        }
                    })?;
                }
                "test" | "load" => {
                    if !installed(base).await?.iter().any(|m| m["name"] == name) {
                        return Err("请先安装模型。".into());
                    }
                    return generate(&root, base, name, op).await;
                }
                _ => {}
            }
        }
        _ => return Err("未知的本地 AI 操作。".into()),
    }
    Ok(json!({"ok":true}))
}

#[cfg(test)]
mod local_tests {
    use super::*;
    #[test]
    fn chat_retention_defaults_and_final_batch_unloads() {
        assert_eq!(retention(&json!({}), false, false), 300);
        let p = json!({"keepMinutes":15});
        assert_eq!(retention(&p, false, false), 900);
        assert_eq!(retention(&p, true, true), 30);
        assert_eq!(retention(&p, true, false), 0);
        assert_eq!(retention(&json!({"keepMinutes":0}), false, false), 0);
    }
    #[test]
    fn only_managed_paths_can_be_removed() {
        let root = tempfile::tempdir().unwrap();
        let mut cfg = Settings {
            parent: root.path().to_owned(),
            ..Default::default()
        };
        let user_file = root.path().join("keep.txt");
        fs::write(&user_file, "private").unwrap();
        cfg.provision(root.path()).unwrap();
        let dir = cfg.dir();
        fs::create_dir(dir.join("models")).unwrap();
        fs::create_dir(dir.join("runtime")).unwrap();
        assert!(remove_owned(&cfg, true).is_err());
        fs::write(dir.join("runtime/.penguin-runtime"), "test").unwrap();
        cfg.external = true;
        assert!(remove_owned(&cfg, true).is_err());
        cfg.external = false;
        remove_owned(&cfg, false).unwrap();
        assert!(dir.join("models").exists());
        let mut other = cfg.clone();
        other.owner = "other".into();
        assert!(remove_owned(&other, true).is_err());
        remove_owned(&cfg, true).unwrap();
        assert!(!dir.exists());
        assert!(user_file.exists());
    }
    #[test]
    fn unsupported_or_cloud_tags_rejected() {
        assert!(valid(AUTO) && valid(GEMMA) && valid(QWEN));
        assert!(!valid("qwen3.5:cloud"));
        assert!(!valid("../../x"));
    }
}
