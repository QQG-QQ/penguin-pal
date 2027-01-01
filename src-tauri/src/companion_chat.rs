use crate::{
    companion_platform,
    companion_social::{pet_session, Social},
    companion_sync::{scrub, Service},
};
use chrono::Timelike;
use serde_json::{json, Value};
use std::{
    fs,
    io::Write,
    path::PathBuf,
    process::{Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    time::{Duration, Instant},
};
use tauri::WebviewWindow;
#[path = "companion_bili.rs"]
mod bili;
#[path = "pc_tools.rs"]
mod pc_tools;
#[path="agent_runtime.rs"]
mod agent_runtime;
pub(crate) use agent_runtime::workspace;
#[path = "web_tools.rs"]
mod web_tools;
pub(crate) use web_tools::network_error;
#[path = "companion_scheduler.rs"]
mod scheduler;
use scheduler::{Scheduler, Task};

#[derive(Clone, Default)]
struct Gate {
    busy: bool,
    working: bool,
    quiet: bool,
    fullscreen: bool,
    visible: bool,
    scene: Option<&'static str>,
}
#[derive(Clone)]
pub struct ChatService {
    bili_login: Arc<bili::auth::Login>,
    agent: agent_runtime::Runtime,
    scheduler: Scheduler,
    tick_running: Arc<AtomicBool>,
    gate: Arc<Mutex<Gate>>,
    started: Instant,
    retry_learning_at: Arc<Mutex<Option<Instant>>>,
}
impl ChatService {
    fn scene(&self) -> &'static str {
        self.gate.lock().ok().and_then(|gate| gate.scene).unwrap_or("idle")
    }
    pub fn new() -> Self {
        Self {
            bili_login: Default::default(),
            agent: Default::default(),
            scheduler: Scheduler::default(),
            tick_running: Arc::new(AtomicBool::new(false)),
            gate: Arc::new(Mutex::new(Gate::default())),
            started: Instant::now(),
            retry_learning_at: Arc::new(Mutex::new(None)),
        }
    }
}
struct Running(Arc<AtomicBool>);
impl Drop for Running {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

pub(crate) fn executable(name: &str) -> Option<PathBuf> {
    std::env::var_os("PATH")
        .into_iter()
        .flat_map(|v| std::env::split_paths(&v).collect::<Vec<_>>())
        .map(|p| p.join(name))
        .find(|p| p.is_file())
}
pub(crate) fn codex() -> Result<PathBuf, String> {
    if let Some(path) = std::env::var_os("CODEX_BIN")
        .map(PathBuf::from)
        .filter(|p| p.is_file() && p.extension().is_some_and(|x| x == "exe"))
    {
        return Ok(path);
    }
    if let Some(path) = executable("codex.exe") {
        return Ok(path);
    }
    if let Some(root) =
        std::env::var_os("LOCALAPPDATA").map(|p| PathBuf::from(p).join("OpenAI/Codex/bin"))
    {
        let mut paths: Vec<_> = fs::read_dir(root)
            .into_iter()
            .flatten()
            .filter_map(Result::ok)
            .map(|e| e.path().join("codex.exe"))
            .filter(|p| p.is_file())
            .collect();
        paths.sort_by_key(|p| fs::metadata(p).and_then(|m| m.modified()).ok());
        if let Some(path) = paths.pop() {
            return Ok(path);
        }
    }
    Err("没有找到系统 Codex，请安装并登录 Codex 后重试。".into())
}
fn day_key(at: u64) -> String {
    let time = std::time::UNIX_EPOCH + std::time::Duration::from_millis(at);
    chrono::DateTime::<chrono::Local>::from(time)
        .format("%Y-%m-%d")
        .to_string()
}

fn deepseek_sessions(service: &Service) -> Result<Value, String> {
    let view = service.status()?;
    let mut days: Vec<String> = view["document"]["conversations"]
        .as_array()
        .map(|items| {
            items
                .iter()
                .filter_map(|item| item["at"].as_u64())
                .map(day_key)
                .collect()
        })
        .unwrap_or_default();
    days.sort();
    days.dedup();
    days.reverse();
    let sessions: Vec<Value> = days
        .iter()
        .take(30)
        .map(|day| json!({"id": format!("local-{day}"), "name": format!("本地对话 {day}")}))
        .collect();
    Ok(json!({"sessions": sessions}))
}

fn deepseek_read(service: &Service, thread_id: &str) -> Result<Value, String> {
    let day = thread_id
        .strip_prefix("local-")
        .filter(|value| value.len() == 10)
        .ok_or("聊天标识无效。")?;
    let view = service.status()?;
    let messages: Vec<Value> = view["document"]["conversations"]
        .as_array()
        .map(|items| {
            items
                .iter()
                .filter(|item| item["at"].as_u64().map(|at| day_key(at) == day).unwrap_or(false))
                .filter_map(|item| {
                    Some(json!({
                        "id": item["id"],
                        "session": thread_id,
                        "role": item["role"],
                        "text": item["text"],
                        "at": item["at"],
                    }))
                })
                .collect()
        })
        .unwrap_or_default();
    Ok(json!({"messages": messages, "name": format!("本地对话 {day}")}))
}

async fn deepseek_models(llm: &crate::companion_llm::LlmConfig) -> Result<Value, String> {
    let fallback = json!({
        "models": [
            {"id":"deepseek-chat","model":"deepseek-chat","displayName":"DeepSeek Chat（对话 · 兼容别名）","description":"公开 API 通用别名","isDefault":true,"supportedReasoningEfforts":[]},
            {"id":"deepseek-reasoner","model":"deepseek-reasoner","displayName":"DeepSeek Reasoner（推理 · 兼容别名）","description":"公开 API 推理别名","isDefault":false,"supportedReasoningEfforts":[]},
            {"id":"deepseek-flash","model":"deepseek-flash","displayName":"DeepSeek V4.1 Flash","description":"新一代，1M 上下文，需网关支持","isDefault":false,"supportedReasoningEfforts":[]},
            {"id":"deepseek-v4-pro","model":"deepseek-v4-pro","displayName":"DeepSeek V4 Pro","description":"新一代，纯文本，需网关支持","isDefault":false,"supportedReasoningEfforts":[]}
        ],
        "defaultModel": "deepseek-chat",
        "source": "fallback"
    });
    if llm.api_key.trim().is_empty() {
        return Ok(fallback);
    }
    let base = llm.base_url.trim_end_matches('/');
    let response = reqwest::Client::new()
        .get(format!("{base}/models"))
        .bearer_auth(llm.api_key.trim())
        .send()
        .await;
    let Ok(response) = response else {
        return Ok(fallback);
    };
    if !response.status().is_success() {
        return Ok(fallback);
    }
    let value: Value = response.json().await.unwrap_or(Value::Null);
    let models: Vec<Value> = value["data"]
        .as_array()
        .map(|items| {
            items
                .iter()
                .filter_map(|item| item["id"].as_str())
                .map(|id| {
                    json!({
                        "id": id,
                        "model": id,
                        "displayName": id,
                        "description": if id.contains("reasoner") { "推理模型" } else { "DeepSeek 模型" },
                        "isDefault": id == "deepseek-chat",
                        "supportedReasoningEfforts": [],
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    if models.is_empty() {
        return Ok(fallback);
    }
    let default = models
        .iter()
        .find(|model| model["isDefault"] == json!(true))
        .and_then(|model| model["model"].as_str())
        .unwrap_or("deepseek-chat");
    Ok(json!({"models": models, "defaultModel": default, "source": "api"}))
}

const YIELDED: &str = "后台任务已让出模型";
const STARTUP_GRACE: Duration = Duration::from_secs(120);

fn bridge(service: &Service, request: Value) -> Result<Value, String> {
    bridge_progress(service, request, |_| Ok(()), None)
}
fn runtime_info(llm: &crate::companion_llm::LlmConfig, doc: &Value) -> String {
    match llm.provider.as_str() {
        "ollama" => {
            let model = if llm.local_model == "penguin-auto" { "本地自动选择" } else { llm.local_model.as_str() };
            format!("当前对话与风屿大陆小世界的思考均运行在本机 Ollama 本地推理（模型策略：{model}，不上传云端）。")
        }
        "deepseek" => {
            let model = if llm.model.is_empty() { "deepseek-chat" } else { llm.model.as_str() };
            format!("当前对话与风屿大陆小世界的思考均运行在云端 DeepSeek（模型：{model}）。")
        }
        _ => {
            let model = doc["brain"]["config"]["model"].as_str().filter(|s| !s.is_empty()).unwrap_or("Codex CLI 当前模型");
            format!("当前对话与风屿大陆小世界的思考均运行在云端 Codex（模型：{model}）。")
        }
    }
}

fn bridge_progress(service: &Service, mut request: Value, mut progress: impl FnMut(Value) -> Result<(), String>, background: Option<&Scheduler>) -> Result<Value, String> {
    if background.is_some() && crate::local_ai::memory_pressure() { return Err(YIELDED.into()); }
    if background.is_some_and(Scheduler::interactive_waiting) {
        return Err(YIELDED.into());
    }
    request["petSession"] = json!(pet_session(""));
    let action_name = request["action"].as_str().unwrap_or("").to_string();
    if matches!(action_name.as_str(), "reply" | "opener") { request["visualContext"] = crate::companion_visual::context(service); }
    if matches!(action_name.as_str(), "reply" | "opener" | "agentPlan") {
        if let Ok(root) = service.chat_root() {
            if matches!(action_name.as_str(), "reply" | "opener") {
                if let Some(text) = crate::companion_dsh::digest_text(&root, chrono::Utc::now().timestamp_millis() as u64) {
                    request["workDigest"] = json!(text);
                }
            }
            let llm = crate::companion_llm::load(&root);
            request["runtimeInfo"] = json!(runtime_info(&llm, &request["document"]));
        }
        if let Some(text) = service.world_digest() {
            request["worldDigest"] = json!(text);
        }
    }
    if matches!(request["action"].as_str(), Some("reply") | Some("opener")) {
        if let Ok(brain) = crate::companion_brain::load(&request["document"]) {
            if let Ok(value) = serde_json::to_value(crate::companion_brain::tendency(&request["document"], &brain)) {
                request["tendency"] = value;
            }
        }
    }
    // Recall may run alongside inference. Serialize only module installation.
    static FILES: Mutex<()> = Mutex::new(());
    let files = FILES.lock().map_err(|_| "气泡程序暂不可用。")?;
    let root = service.chat_root()?.join("bubble-engine");
    fs::create_dir_all(&root).map_err(|_| "无法建立气泡运行目录。")?;
    let engine = root.join("chat-engine.mjs");
    let helper = root.join("conversation-events.mjs");
    for (path, source) in [
        (&root.join("agent-plan.mjs"),include_bytes!("../resources/companion/agent-plan.mjs").as_slice()),
        (
            &engine,
            include_bytes!("../resources/companion/chat-engine.mjs").as_slice(),
        ),
        (
            &helper,
            include_bytes!("../resources/companion/conversation-events.mjs").as_slice(),
        ),
        (
            &root.join("local-router.mjs"),crate::local_ai::ROUTER,
        ),(
            &root.join("visual-engine.mjs"),
            include_bytes!("../resources/companion/visual-engine.mjs").as_slice(),
        ),
        (
            &root.join("memory-engine.mjs"),
            include_bytes!("../resources/companion/memory-engine.mjs").as_slice(),
        ),
        (
            &root.join("memory-words.txt"),
            include_bytes!("../resources/companion/memory-words.txt").as_slice(),
        ),
        (
            &root.join("memory-words-LICENSE.txt"),
            include_bytes!("../resources/companion/memory-words-LICENSE.txt").as_slice(),
        ),
    ] {
        if fs::read(path).ok().as_deref() != Some(source) {
            fs::write(path, source).map_err(|_| "无法更新气泡运行程序。")?;
        }
    }
    drop(files);
    let _local_slot;
    if request["action"] != "recall" {
        let llm = crate::companion_llm::load(&service.chat_root()?);
        if request["action"] == "biliImpression" {
            bili::check(&service.chat_root()?)?;
            let reason = bili::model_block(&service.chat_root()?, &llm);
            if !reason.is_empty() { return Err(reason.into()); }
        }
        if (request["action"]=="agentPlan"||!request["binding"].is_null()) && request["binding"]!=agent_runtime::binding(&llm){return Err("模型配置变化，已暂停".into())}
        if matches!(request["action"].as_str(),Some("reply"|"opener"|"analysis")){
            workspace::restrict_document(&service.chat_root()?,&llm,&mut request)?;
        }
        request.as_object_mut().unwrap().remove("binding");
        if (request.get("pcReport").is_some() || request["action"]=="pcPlan") && llm.provider!="ollama" {return Err("本机数据仅允许本机 Ollama 分析。请先切换到本地模型。".into())}
        if llm.provider=="ollama" {
            let (provider,slot)=crate::local_ai::chat(&service.chat_root()?, &llm.local_model,
                request["action"].as_str().unwrap_or(""),request["background"]==true,request["moreBatches"]==true)?;
            if matches!(request["action"].as_str(),Some("agentPlan"|"reply")){
                request["localInstructions"]=json!(workspace::prompt(&workspace::profile(&service.chat_root()?)?));
            }
            _local_slot=slot;
            request["provider"]=provider;
        } else if crate::local_ai::offline(&service.chat_root()?){return Err("离线模式仅允许本地推理。".into())}
        else if llm.is_deepseek() {
            request["provider"] = crate::companion_llm::bridge_value(&llm);
        } else {
            request["command"] = json!(codex()?);
        }
    }
    request["cwd"] = json!(root);
    let node = executable("node.exe").ok_or("气泡聊天需要 PATH 中的 Node.js。")?;
    let mut command = Command::new(node);
    command
        .arg(engine)
        .current_dir(root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let mut child = command.spawn().map_err(|_| "无法启动气泡聊天。")?;
    let mut input = child.stdin.take().ok_or("聊天通道未就绪。")?;
    if input
        .write_all(&serde_json::to_vec(&request).map_err(|_| "聊天数据无法编码。")?)
        .is_err()
    {
        let _ = child.kill();
        let _ = child.wait();
        return Err("聊天发送失败。".into());
    }
    drop(input);
    // Only the final result goes into history. Drain background output while polling
    // for new interactive work so a full pipe cannot block model preemption.
    use std::io::{BufRead, BufReader, Read};
    let pipe=child.stdout.take().ok_or("聊天通道未就绪。")?;
    let mut reader: Box<dyn BufRead> = if let Some(scheduler)=background {
        let drain=std::thread::spawn(move || {
            let mut data=Vec::new();
            pipe.take(1024*1024+1).read_to_end(&mut data).map(|_|data)
        });
        while matches!(child.try_wait(),Ok(None)) {
            if scheduler.interactive_waiting() || crate::local_ai::memory_pressure() {
                let _=child.kill();
                let _=child.wait();
                let _=drain.join();
                return Err(YIELDED.into());
            }
            std::thread::sleep(Duration::from_millis(120));
        }
        let data=drain.join().map_err(|_|"后台整理中断")?.map_err(|_|"后台整理中断")?;
        Box::new(std::io::Cursor::new(data))
    } else { Box::new(BufReader::new(pipe)) };
    let result = (|| -> Result<Value, String> {
        let mut frame = Vec::new();
        loop {
            frame.clear();
            reader.by_ref().take(1024*1024+1).read_until(b'\n', &mut frame)
                .map_err(|_| "聊天后台中断。")?;
            if frame.len() > 1024*1024 { return Err("聊天返回超过容量上限。".into()); }
            let mut value: Value = serde_json::from_slice(&frame).map_err(|_| "聊天后台没有返回有效数据。")?;
            if value["progress"].is_object() {
                progress(value["progress"].take())?;
            } else {
                return Ok(value);
            }
        }
    })();
    drop(reader);
    if result.is_err() { let _ = child.kill(); }
    let status = child.wait().map_err(|_| "聊天后台中断。")?;
    let value = result?;
    if request["provider"]["kind"]=="ollama" && workspace::record_usage(&service.chat_root()?,&value["usage"]).is_err(){
        eprintln!("本地用量统计写入失败");
    }
    if let Some(error) = value["error"].as_str() {
        return Err(scrub(error, 200));
    }
    if !status.success() {
        return Err("Codex 未完成本轮回复，请检查登录和连接。".into());
    }
    Ok(value)
}
fn social(view: &Value) -> Result<Social, String> {
    serde_json::from_value(
        view["document"]
            .get("social")
            .cloned()
            .unwrap_or_else(|| json!({})),
    )
    .map_err(|_| "陪伴状态无效。".into())
}
fn result(service: &Service, reply: Option<&str>) -> Result<Value, String> {
    let view = service.status()?;
    let session = pet_session(view["document"]["petId"].as_str().ok_or("宠物身份无效。")?);
    Ok(json!({"status":view,"session":session,"reply":reply}))
}
fn learn(
    service: &Service,
    output: &Value,
    sources: &[Value],
    historical: bool,
) -> Result<(), String> {
    let analyses = output["analyses"].as_array().ok_or("学习结果无效。")?;
    if historical
        && (analyses.len() != sources.len()
            || sources
                .iter()
                .any(|s| !analyses.iter().any(|a| a["sourceId"] == s["id"])))
    {
        return Err("这批对话未完整整理，已保留待重试。".into());
    }
    for item in analyses {
        let source = sources
            .iter()
            .find(|s| s["id"] == item["sourceId"])
            .ok_or("学习来源无效。")?;
        let mut item = item.clone();
        if !historical && !social(&service.status()?)?.enabled {
            item["memories"] = json!([]);
            item["experience"] = Value::Null;
        }
        item["type"] = json!(if historical { "history" } else { "analysis" });
        if historical {
            item["source"] = source.clone();
        }
        // Empty historical analyses need only a local durable acknowledgement.
        if !historical || item["memories"].as_array().is_none_or(|m| !m.is_empty()) {
            service.record("social", item)?;
        }
        service.history_done(source["id"].as_str().ok_or("学习来源无效。")?)?;
    }
    Ok(())
}
// Time the next run from a real learning pass (also survives restarting the pet).
// On a fresh install, use the timestamp of the first unprocessed message.
const LEARNING_THRESHOLD: u64 = 20;
const LEARNING_INTERVAL_MS: i64 = 30 * 60 * 1000;
fn learning_due(history: &Value, now: i64) -> bool {
    let pending = history["pending"].as_u64().unwrap_or(0);
    if pending == 0 {
        return false;
    }
    if pending >= LEARNING_THRESHOLD {
        return true;
    }
    let last = history["lastLearn"]
        .as_str()
        .and_then(|v| v.parse::<i64>().ok())
        .filter(|at| *at > 0 && *at <= now)
        .or_else(|| history["oldestPending"].as_i64().filter(|at| *at > 0));
    last.is_some_and(|at| now.saturating_sub(at) >= LEARNING_INTERVAL_MS)
}
fn learn_batch(service: &Service, view: &Value, background: Option<&Scheduler>, more: bool) -> Result<(), String> {
    let automatic = background.is_some();
    if view["history"]["pending"] == 0 {
        return Ok(());
    }
    let work = || {
        let items = service.history_sources()?;
        if !items.is_empty() {
            let output = bridge_progress(
                service,
                json!({"action":"analysis","background":automatic,"moreBatches":more,"document":view["document"],"sources":items}),
                |_| Ok(()), background,
            )?;
            if social(&service.status()?)?.enabled {
                learn(service, &output, &items, true)?;
            }
            let _ = sync_if_server(service, view);
        }
        Ok(())
    };
    let result: Result<(), String> = work();
    if result.as_ref().err().map(String::as_str) == Some(YIELDED) { return result; }
    service.history_note(
        "learningError",
        result.as_ref().err().map(String::as_str).unwrap_or(""),
    )?;
    if result.is_ok() {
        service.history_note(
            "lastLearn",
            &chrono::Utc::now().timestamp_millis().to_string(),
        )?;
    }
    result
}
pub(crate) fn learn_selected_session(
    service: &Service,
    chat: &ChatService,
    sources: Vec<Value>,
) -> Result<(), String> {
    let _inference = chat.scheduler.acquire(Task::Interactive, Duration::from_secs(150))?;
    let view = service.status()?;
    if !social(&view)?.enabled {
        return Err("请先在「记忆与主动陪伴」中开启记忆整理。".into());
    }
    let output = bridge(service, json!({
        "action": "analysis", "document": view["document"], "sources": sources
    }))?;
    if !social(&service.status()?)?.enabled {
        return Err("记忆整理已关闭。".into());
    }
    learn(service, &output, &sources, true)?;
    sync_if_server(service, &view)
}
fn scan(service: &Service) -> Result<(), String> {
    let result = service.scan_history();
    service.history_note(
        "scanError",
        result.as_ref().err().map(String::as_str).unwrap_or(""),
    )?;
    result
}
fn sync_if_server(service: &Service, view: &Value) -> Result<(), String> {
    if view["mode"] == "server" {
        service.sync_chat()?;
    }
    Ok(())
}
fn remember_output(service: &Service, output: &Value, consume: bool) -> Result<(), String> {
    if !output["recallReport"].is_null() {
        service.history_note(
            "recallReport",
            &serde_json::to_string(&output["recallReport"]).map_err(|_| "召回解释无效。")?,
        )?;
    }
    if consume
        && output["usedMoodEventId"]
            .as_str()
            .is_some_and(|s| !s.is_empty())
    {
        service.record(
            "brain",
            json!({"type":"consume","eventId":output["usedMoodEventId"],"text":output["moodText"]}),
        )?;
    }
    Ok(())
}
fn recall_preview(service: &Service, chat: &ChatService, data: &Value, proactive: bool) -> Result<Value, String> {
    let view = service.status()?;
    let brain = crate::companion_brain::load(&view["document"])?;
    let recalled = bridge(service, json!({"action":"recall","document":view["document"],"prompt":data["text"].as_str().unwrap_or(""),"proactive":proactive,"scene":chat.scene()}))?;
    let mut response = result(service, None)?;
    response["preview"] = json!({"recall":recalled,"motive":brain.config.motive,"reason":environment_reason(chat,&brain.config,false).unwrap_or("环境允许；实际发送仍需满足共享预约、冷却和概率")});
    Ok(response)
}
fn policy_reason(
    g: &Gate,
    cfg: &crate::companion_brain::Config,
    manual: bool,
    hour: u32,
    idle: u32,
) -> Option<&'static str> {
    if g.busy {
        return Some("桌宠正在被拖动，暂不发话");
    }
    if g.fullscreen {
        return Some("正在全屏，暂不打扰");
    }
    if !g.visible {
        return Some("桌宠暂未显示");
    }
    if manual {
        return None;
    }
    if g.working {
        return Some("Codex 正在工作，已开启工作免打扰");
    }
    if g.quiet {
        return Some("安静模式、拖动或面板打开中");
    }
    let quiet = if cfg.quiet_start == cfg.quiet_end {
        false
    } else if cfg.quiet_start < cfg.quiet_end {
        (cfg.quiet_start..cfg.quiet_end).contains(&hour)
    } else {
        hour >= cfg.quiet_start || hour < cfg.quiet_end
    };
    if quiet {
        return Some("当前是安静时段");
    }
    if idle < 90 {
        return Some("正在使用电脑，等待空闲90秒");
    }
    if idle >= 1800 {
        return Some("离开较久，等你回来再聊");
    }
    None
}
fn environment_reason(
    chat: &ChatService,
    cfg: &crate::companion_brain::Config,
    manual: bool,
) -> Option<&'static str> {
    let Ok(g) = chat.gate.lock() else {
        return Some("环境状态暂不可用");
    };
    policy_reason(
        &g,
        cfg,
        manual,
        chrono::Local::now().hour(),
        companion_platform::desktop(false, false).idle_seconds,
    )
}
fn prefers_silence(view: &Value, scene: &str) -> bool {
    view["habits"][scene] == "wait" || view["reflections"].as_array().is_some_and(|rows| {
        rows.iter().any(|r| {
            r["scene"] == scene && r["action"] == "greet"
                && (r["stance"] == "avoid" || (r["stance"] == "tentative" && r["previous"].is_string()))
        })
    })
}

fn outreach(service: &Service, chat: &ChatService, manual: bool) -> Result<Value, String> {
    let mut view = service.status()?;
    let initial = crate::companion_brain::load(&view["document"])?;
    let status = |reason: &str| -> Result<Value, String> {
        service.history_note("outreachStatus", reason)?;
        result(service, None)
    };
    if manual && chat.scheduler.manual_cancelled() { return status("手动搭话已取消"); }
    if !manual && !social(&view)?.proactive {
        return status("主动搭话已关闭；仍可手动真发一次");
    }
    if !manual && chat.started.elapsed() < STARTUP_GRACE {
        return status("启动后先等待两分钟");
    }
    if let Some(reason) = environment_reason(chat, &initial.config, manual) {
        return status(reason);
    }
    if view["mode"] == "server" {
        service.sync_chat()?;
        view = service.status()?;
        if !manual && view["active"] != true {
            return status("另一台设备负责主动陪伴");
        }
    }
    if view["pending"] != 0 {
        return status("等待积压数据同步确认");
    }
    let at = chrono::Utc::now().timestamp_millis().max(0) as u64;
    let brain = crate::companion_brain::load(&view["document"])?;
    let state = social(&view)?;
    let cfg = &brain.config;
    if !manual {
        if state.day == at / 86400000 && state.sent_today >= cfg.daily_limit {
            return status("今天的自动搭话次数已用完");
        }
        if state.last_outreach_at > 0
            && at.saturating_sub(state.last_outreach_at) < cfg.cooldown_minutes as u64 * 60000
        {
            return status("搭话冷却中；可在记录中查看上次时间");
        }
        if state.reserved_until > at {
            return status("已有一轮搭话正在准备");
        }
        if brain.next_check_at > at {
            return status("等待下一次随机机会");
        }
        let elapsed = at.saturating_sub(state.last_response_at.max(state.last_outreach_at));
        let factor = if state.last_response_at.max(state.last_outreach_at) == 0 {
            1.0
        } else if elapsed < cfg.recent_minutes as u64 * 60000 {
            0.15
        } else if elapsed > cfg.distant_minutes as u64 * 60000 {
            1.5
        } else {
            1.0
        };
        if prefers_silence(&view, chat.scene()) {
            return status("根据这个场景的反馈，暂时安静陪伴");
        }
        let tendency = crate::companion_brain::tendency(&view["document"], &brain);
        let chance = (cfg.probability * factor * tendency.proactive
            + (brain.misses as f64 * cfg.miss_bonus).min(cfg.bonus_cap))
        .min(100.0);
        let random = uuid::Uuid::new_v4();
        let bytes = random.as_bytes();
        let roll = u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]) as f64
            / (u32::MAX as f64 + 1.0)
            * 100.0;
        let reason = if roll >= chance {
            "随机未命中，下次机会按设置增加概率"
        } else if cfg.dry_run {
            "试运行命中：只记记录，不调用模型、不发气泡"
        } else {
            "随机命中，正在准备话题"
        };
        service.record(
            "brain",
            json!({"type":"decision","chance":chance,"roll":roll,"reason":reason}),
        )?;
        sync_if_server(service, &view)?;
        if roll >= chance || cfg.dry_run {
            return status(reason);
        }
    }
    let token = uuid::Uuid::new_v4().to_string();
    if manual && chat.scheduler.manual_cancelled() { return status("手动搭话已取消"); }
    service.record(
        "social",
        json!({"type":"reserve","token":token,"manual":manual}),
    )?;
    sync_if_server(service, &view)?;
    view = service.status()?;
    if view["pending"] != 0 || view["document"]["social"]["reservation"] != token {
        return status("共享预约未取得，本轮未生成");
    }
    let scene = chat.scene();
    let generated = bridge_progress(
        service,
        json!({"action":"opener","background":!manual,"document":view["document"],"sources":[],"prompt":cfg.motive,"scene":scene,"habit":view["habits"][scene],"reflections":view["reflections"]}),
        |_| Ok(()), (!manual).then_some(&chat.scheduler),
    );
    let output = match generated {
        Ok(v) => v,
        Err(e) => {
            service.record("social", json!({"type":"release","token":token}))?;
            if e == YIELDED { return status("自动搭话已暂停，优先回复聊天"); }
            let _ = sync_if_server(service, &view);
            return Err(e);
        }
    };
    sync_if_server(service, &view)?;
    view = service.status()?;
    let current = crate::companion_brain::load(&view["document"])?;
    if view["pending"] != 0
        || (manual && chat.scheduler.manual_cancelled())
        || environment_reason(chat, &current.config, manual).is_some()
        || (!manual && current.config.dry_run)
        || (!manual && prefers_silence(&view, chat.scene()))
        || view["document"]["social"]["reservation"] != token
        || (view["mode"] == "server" && view["active"] != true)
    {
        service.record("social", json!({"type":"release","token":token}))?;
        let _ = sync_if_server(service, &view);
        return status("环境或共享状态已变化，本轮气泡已取消");
    }
    let previous = view["document"]["social"]["lastOutreachAt"]
        .as_u64()
        .unwrap_or(0);
    service.record("social",json!({"type":"commit","token":token,"text":output["reply"],"topic":output["topic"],"selfMood":output["selfMood"]}))?;
    sync_if_server(service, &view)?;
    view = service.status()?;
    if view["pending"] == 0
        && view["document"]["social"]["lastOutreachAt"]
            .as_u64()
            .unwrap_or(0)
            > previous
        && view["document"]["social"]["lastTopic"] == output["topic"]
    {
        remember_output(service, &output, true)?;
        service.record(
            "brain",
            json!({"type":"log","reason":if manual{"手动搭话已发出"}else{"主动气泡已发出"}}),
        )?;
        let _ = sync_if_server(service, &view);
        service.history_note("outreachError", "")?;
        service.history_note("outreachStatus", "本轮气泡已发出")?;
        if !(manual && chat.scheduler.manual_cancelled()) && environment_reason(chat, &current.config, manual).is_none() {
            let mut response = result(service, output["reply"].as_str())?;
            response["manual"] = json!(manual);
            let document=response["status"]["document"].clone();
            let id=document["conversations"].as_array().and_then(|items|items.iter().rev().find(|m|m["role"]=="assistant")).map(|m|m["id"].clone()).unwrap_or(Value::Null);
            crate::companion_visual::schedule(service,&cfg.motive,&json!({"visual":output["visual"],"messageId":id,"visualDocument":document}),None);
            return Ok(response);
        }
    }
    status("本轮未显示新气泡；可能话题重复或预约已取消")
}
pub(crate) fn reply_text(service: &Service, chat: &ChatService, prompt: &str, queue_visual: bool) -> Result<Value, String> {
    let root = service.chat_root()?;
    let cfg = crate::companion_llm::load(&root);
    let group = workspace::thread(&root);
    let response = bound_reply(service,chat,prompt,queue_visual,Some(&agent_runtime::binding(&cfg)),Some(&group),None,None,None)?;
    if workspace::archive(&root,Some(&json!({
        "id":response["userId"],"provider":cfg.provider,"model":response["localModel"].as_str().unwrap_or(&cfg.provider),
        "thread":group,"parts":response["parts"],"userId":response["userId"],"replyId":response["replyId"]
    }))).is_err(){eprintln!("普通回复未能更新会话索引")}
    Ok(response)
}
fn bound_reply(service:&Service,chat:&ChatService,prompt:&str,queue_visual:bool,binding:Option<&Value>,thread:Option<&str>,summary:Option<&str>,window:Option<u64>,job:Option<&str>)->Result<Value,String>{
    if prompt.trim().is_empty() || prompt.chars().count() > 3000 { return Err("请输入 1 至 3000 字的聊天内容。".into()); }
    let stop=agent_runtime::reply_stop(chat, job)?;
    let _slot=chat.scheduler.reply(stop.as_deref())?;
    workspace::migrate(&service.chat_root()?,&service.status()?["document"])?;
    service.record("social",json!({"type":"user","text":prompt}))?;
    let initial=service.status()?;
    let session=pet_session(initial["document"]["petId"].as_str().ok_or("宠物身份无效。")?);
    let source=initial["document"]["conversations"].as_array().and_then(|items|items.iter().rev().find(|m|m["session"]==session&&m["role"]=="user")).cloned().ok_or("用户消息未保存。")?;
    let _=sync_if_server(service,&initial);
    let view=service.status()?;
    let scene=chat.scene();
    let output=bridge_progress(service,json!({"action":"reply","splitReply":job.is_some(),"windowLimit":window,"summary":summary,"thread":thread,"binding":binding,"document":view["document"],"prompt":scrub(prompt,3000),
        "sources":[source.clone()],"scene":scene,"habit":view["habits"][scene],"reflections":view["reflections"],"learnExperiences":thread.unwrap_or_default().is_empty()&&social(&view)?.enabled}),
        |frame| agent_runtime::progress(chat,job,frame), None)?;
    agent_runtime::begin_save(chat,job)?;
    if output["deferred"]!=true && thread.unwrap_or_default().is_empty(){
        learn(service,&output,std::slice::from_ref(&source),false)?;
    }
    let reply=output["reply"].as_str().filter(|s|!s.trim().is_empty()).ok_or("回复为空。")?;
    let mut parts=Vec::new();
    let mut anchor=None;
    if reply.chars().count()>1200 {
        let id=uuid::Uuid::new_v4().to_string();
        let mut messages=Vec::new();
        append_parts(&mut messages,&mut parts,&session,&id,chrono::Utc::now().timestamp_millis(),1,"assistant",reply);
        anchor=Some(messages[0]["id"].clone());
        service.record_turn(&messages)?;
    } else {
        service.record("social",json!({"type":"reply","text":reply}))?;
    }
    remember_output(service,&output,true)?;
    let _=sync_if_server(service,&view);
    let mut response=result(service,Some(reply))?;
    if let Some(model)=output["localModel"].as_str(){response["localModel"]=json!(model)}
    let document=response["status"]["document"].clone();
    let message_id=document["conversations"].as_array().and_then(|items|items.iter().rev().find(|m|m["role"]=="assistant"&&m["session"]==session)).map(|m|m["id"].clone()).unwrap_or(Value::Null);
    response["usage"]=output["usage"].clone();
    response["userId"]=source["id"].clone();
    response["replyId"]=anchor.unwrap_or_else(||message_id.clone());
    response["parts"]=json!(parts);
    let intent=json!({"visual":output["visual"],"messageId":message_id,"visualDocument":document});
    if queue_visual { crate::companion_visual::schedule(service,prompt,&intent,None); }
    else { response["visualIntent"]=intent; }
    if output["deferred"]==true && thread.unwrap_or_default().is_empty() {
        let service=service.clone();
        let chat=chat.clone();
        let binding=binding.cloned();
        let task=job.map(str::to_owned);
        let enabled=social(&view)?.enabled;
        // Keep the original binding and source. Never forward this work to a changed provider.
        let _ = std::thread::Builder::new().name("reply-memory".into()).spawn(move || {
            let result=loop {
                std::thread::sleep(Duration::from_secs(2));
                if crate::local_ai::memory_pressure() || chat.scheduler.viewing() { continue; }
                let attempt=(|| -> Result<(),String> {
                    let _slot=chat.scheduler.acquire(Task::Learning,Duration::from_secs(300))?;
                    let current=service.status()?;
                    if current["document"]["petId"]!=view["document"]["petId"] || binding.is_none()
                        || !current["document"]["conversations"].as_array().is_some_and(|rows|rows.iter().any(|m|m["id"]==source["id"])) {
                        return Ok(());
                    }
                    let output=bridge_progress(&service,json!({"action":"analysis","background":true,"memoryOnly":true,"thread":"",
                        "binding":binding,"document":current["document"],"sources":[source],"scene":scene,
                        "learnExperiences":enabled && social(&current)?.enabled}), |_| Ok(()), Some(&chat.scheduler))?;
                    if !enabled && social(&service.status()?)?.enabled {return Ok(());}
                    learn(&service,&output,std::slice::from_ref(&source),false)?;
                    sync_if_server(&service,&current)
                })();
                // The slot is dropped before another attempt. Re-check the source and binding.
                if attempt.as_ref().err().map(String::as_str) != Some(YIELDED) { break attempt; }
            };
            agent_runtime::memory_status(&chat,task.as_deref(),result);
        });
    }
    Ok(response)
}
// Use the existing durable conversation queue. Never enqueue the tool transcript.
fn record_pc_turn(service: &Service, data: Value) -> Result<Value, String> {
    save_pc_turn(service, &data, &uuid::Uuid::new_v4().to_string(), chrono::Utc::now().timestamp_millis())
}
fn append_parts(messages:&mut Vec<Value>,parts:&mut Vec<Value>,session:&str,id:&str,at:i64,index:usize,role:&str,text:&str) {
        let clean = scrub(text, usize::MAX);
        let chars:Vec<_> = clean.chars().collect();
        for (n,chunk) in chars.chunks(6000).enumerate() {
            let mid = if n==0 {format!("{id}-{index}")} else {format!("{id}-{index}-{n:06}")};
            messages.push(json!({
                "session":session, "id":mid, "at":at,
                "role":role, "text":chunk.iter().collect::<String>()
            }));
            if n>0 {parts.push(json!({"role":role,"id":mid}));}
        }
}
fn save_pc_turn(service: &Service, data: &Value, id: &str, at: i64) -> Result<Value, String> {
    let session = pet_session("");
    if data["session"] != session {
        return Err("聊天会话已改变。".into());
    }
    let mut messages=Vec::new();
    let input = data["input"].as_str().filter(|v| !v.trim().is_empty()).ok_or("缺少任务问题。")?;
    let reply = data["reply"].as_str().filter(|v| !v.trim().is_empty()).ok_or("缺少任务答复。")?;
    if input.chars().count()>12000 {return Err("任务要求超过 12000 字。".into())}
    // Redact the complete text before splitting at the sync protocol's limit.
    let mut parts = Vec::new();
    for (index, role, text) in [(0, "user", input), (1, "assistant", reply)] {
        append_parts(&mut messages,&mut parts,&session,id,at,index,role,text);
    }
    service.record_turn(&messages)?;
    let mut response = result(service, None)?;
    response["parts"] = json!(parts);
    response["turnId"] = json!(id);
    Ok(response)
}

fn heard_event_name(kind: &str) -> Option<&'static str> {
    match kind {
        "storm" => Some("强降雨"),
        "typhoon" => Some("沿海风暴"),
        "drought" => Some("水源枯竭"),
        "slide" => Some("山坡滑塌"),
        "flood" => Some("河水溢岸"),
        "sky" => Some("流星划过"),
        "bloom" => Some("野花盛开"),
        "birds" => Some("候鸟停歇"),
        "migration" => Some("兽群迁徙"),
        "rare_sighting" => Some("珍稀物种现身"),
        "fire" => Some("山林失火"),
        "regrowth" => Some("植被恢复"),
        "dispute" => Some("集市纠纷"),
        "market" => Some("赶集换货"),
        "opening" => Some("新店开张"),
        "feast" => Some("节日庆典"),
        "wedding" => Some("邻里婚礼"),
        "care" => Some("邻里探病"),
        "closure" => Some("道路中断"),
        "shortage" => Some("物资紧张"),
        "rescue" => Some("居民救援"),
        "repair" => Some("抢修道路"),
        "research" => Some("野外研究"),
        "build" => Some("邻里施工"),
        "pests" => Some("菜地虫害"),
        "boar_raid" => Some("野猪拱田"),
        "hatch" => Some("雏鸡孵出"),
        "inspiration" => Some("旅途灵感"),
        "reunion" => Some("老友相聚"),
        _ => None,
    }
}

fn chronicle_label(kind: &str) -> Option<&'static str> {
    match kind {
        "home_built" => Some("建成家园设施"),
        "home_damaged" => Some("家园建筑受损"),
        "home_destroyed" => Some("牧场防线被摧毁"),
        "home_rebuilt" => Some("修缮或重建家园"),
        "exiled" => Some("被迫流亡避难"),
        "injured" => Some("负伤休养"),
        "friend_lost" => Some("熟识伙伴遇难离世"),
        "friend_bond" => Some("与邻里结下深厚情谊"),
        "region_first" => Some("首次踏足并探索"),
        "monster_seen" => Some("亲眼目击怪物或围城"),
        "monster_fought" => Some("参与探渊或援城抗敌"),
        "monster_tamed" => Some("驯养温顺地底生物"),
        "animal_tamed" => Some("结识动物伙伴或坐骑"),
        "disaster_lived" => Some("亲历突发灾害"),
        "milestone" => Some("农耕或采矿取得阶段成果"),
        _ => None,
    }
}

fn animal_cn(kind: &str) -> Option<&'static str> {
    match kind {
        "horse" => Some("野马"), "deer" => Some("骡鹿"), "reindeer" => Some("驯鹿"),
        "camel" => Some("双峰驼"), "goat" => Some("山羊"), "alpaca" => Some("羊驼"),
        "yak" => Some("牦牛"), "fox" => Some("赤狐"), "arctic_fox" => Some("北极狐"),
        "fennec" => Some("耳廓狐"), "cat" => Some("流浪猫"), "dog" => Some("田园犬"),
        "hare" => Some("北极兔"), "squirrel" => Some("地松鼠"), "red_panda" => Some("小熊猫"),
        "panda" => Some("大熊猫"), "otter" => Some("水獭"), "hedgehog" => Some("刺猬"),
        "duck" => Some("鸭"), "owl" => Some("雪鸮"), "parrot" => Some("金刚鹦鹉"),
        "seal" => Some("海豹"), "turtle" => Some("绿海龟"),
        "chicken" => Some("母鸡"), "goose" => Some("大白鹅"), "cow" => Some("奶牛"),
        "sheep" => Some("绵羊"), "pig" => Some("家猪"), "rabbit" => Some("家兔"),
        _ => None,
    }
}

fn safe_short_token(s: &str, max: usize) -> bool {
    let trimmed = s.trim();
    !trimmed.is_empty()
        && trimmed.chars().count() <= max
        && !trimmed.chars().any(|c| c.is_control() || c == '\r' || c == '\n')
        && !trimmed.to_ascii_lowercase().contains("http:")
        && !trimmed.to_ascii_lowercase().contains("https:")
}

fn world_prompt(data: &Value) -> Result<String, String> {
    let personality = match data["personality"].as_str() {
        Some("quiet") => "安静",
        Some("playful") => "活泼",
        Some("warm") => "热情",
        Some("gentle") => "温柔",
        _ => return Err("性格无效".into()),
    };
    let number = |key: &str| data[key].as_u64().filter(|n| *n <= 1_000_000_000).ok_or("游戏统计无效");
    let opt_num = |key: &str, max: u64| data.get(key).and_then(Value::as_u64).filter(|n| *n <= max);
    let mood = number("mood")?;
    if mood > 100 { return Err("心情无效".into()); }
    let mut text = format!(
        "你正像一个真实的人一样生活在风屿大陆，有自己的作息、脾气、牵挂与兴致——晴天可以忙活、串门或远行，下雨或累了可以回家做顿热饭、躲屋里做手工、陪动物伙伴或单纯歇会儿看风景，过节或挂念朋友时也可以去看看大家，不必机械赶工。你只能依据自己当前身处位置、刚才发生的事、过往亲身经历、亲眼所见和听闻的有限信息亲自拍板下一步做什么（并不知道未探明区域或未听说的远处动态）。性格{personality}，心情{mood}/100，已建{}处，收获{}次，矿洞{}层，背包{}条鱼，交友{}次。",
        number("buildings")?, number("harvest")?, number("depth")?, number("fish")?, number("friends")?
    );
    if let Some(energy) = opt_num("energy", 100) {
        let seasons = ["春", "夏", "秋", "冬"];
        let skies = ["晴", "雨", "阴", "雪", "雾", "雷暴"];
        let regions = ["溪谷家园", "榆灯镇", "远杉林", "雾菇谷", "芦花泽", "赤铜岭", "霜冠雪山", "流金沙丘", "星门遗迹", "风车原", "潮汐湾", "珊瑚岛", "马林海岸"];
        let channels = ["目击", "口传", "告示", "广播", "信件", "报纸", "旅人"];
        let phases = ["预兆", "发生", "发展", "响应", "结束", "余波", "中断"];
        let day = opt_num("day", 1_000_000_000).unwrap_or(1);
        let hour = opt_num("hour", 23).unwrap_or(8);
        let season = opt_num("season", 3).map(|i| seasons[i as usize]).unwrap_or("春");
        let sky = opt_num("sky", 5).map(|i| skies[i as usize]).unwrap_or("晴");
        let region = opt_num("region", 11).unwrap_or(0);
        let period = match hour {
            5..=8 => "清晨",
            9..=11 => "上午",
            12..=13 => "中午",
            14..=17 => "午后",
            18..=20 => "傍晚",
            _ => "夜里",
        };
        text.push_str(&format!(" 第{day}天 {season} {period}{hour}时 {sky}，体力{energy}/100，身处{}({region})。", regions[region as usize]));
        if let Some(vibe_cn) = data.get("vibe").and_then(Value::as_str).and_then(|v| match v {
            "happy" => Some("心境轻快"),
            "calm" => Some("心里平静踏实"),
            "tired" => Some("略感疲惫想缓一缓"),
            "social" => Some("有点想找人聊聊天"),
            "low" => Some("情绪稍低落想散散心"),
            _ => None,
        }) {
            text.push_str(&format!(" 此刻感受:{vibe_cn}。"));
        }
        if let Some(fest) = data.get("festival").and_then(Value::as_str).map(str::trim)
            .filter(|s| !s.is_empty() && s.chars().count() <= 24 && !s.contains('\n') && !s.contains('\r') && !s.to_ascii_lowercase().contains("http")) {
            text.push_str(&format!(" 今日是{fest}。"));
        }
        if let Some(goal) = data.get("currentGoal").and_then(Value::as_str).map(str::trim)
            .filter(|s| !s.is_empty() && s.chars().count() <= 40 && !s.contains('\n') && !s.contains('\r') && !s.to_ascii_lowercase().contains("http")) {
            text.push_str(&format!(" 心里记挂的小目标:「{goal}」。"));
        }
        if let Some(people) = data.get("knownPeople").and_then(Value::as_array) {
            let items: Vec<String> = people.iter().take(3).filter_map(|p| {
                let name = p.get("name").and_then(Value::as_str)?.trim();
                let role = p.get("role").and_then(Value::as_str)?.trim();
                if name.is_empty() || role.is_empty() || name.chars().count() > 12 || role.chars().count() > 12
                    || name.contains('\n') || role.contains('\n') || name.to_ascii_lowercase().contains("http") {
                    return None;
                }
                let bond = p.get("bond").and_then(Value::as_u64).filter(|n| *n <= 1000).unwrap_or(0);
                let near = if p.get("nearby") == Some(&Value::Bool(true)) { "·在附近" } else { "" };
                let key = p.get("key").and_then(Value::as_u64).map(|k| format!("·编号{k}")).unwrap_or_default();
                Some(format!("{name}({role}·好感{bond}{near}{key})"))
            }).collect();
            if !items.is_empty() {
                text.push_str(&format!(" 熟识与身旁居民:[{}]。", items.join("，")));
            }
            text.push_str(" 拜访时用 visitKey 指定上面一位居民的编号，其他行动填 -1。说要找谁就选谁。没有编号时请选择其他行动。刚拜访过或没见到的人先不重复拜访，根据最近的实际结果重新决定。拜访只能尝试找人交谈，不要虚构身体不适或约定对方会提供食物、饮品。");
        } else {
            let close_friends = opt_num("closeFriends", 100).unwrap_or(0);
            let nearby_friends = opt_num("nearbyFriends", 100).unwrap_or(0);
            if close_friends > 0 || nearby_friends > 0 {
                text.push_str(&format!(" 熟识邻居{close_friends}位，附近可串门{nearby_friends}位。"));
            }
        }
        let wood = opt_num("wood", 1_000_000_000).unwrap_or(0);
        let stone = opt_num("stone", 1_000_000_000).unwrap_or(0);
        let ore = opt_num("ore", 1_000_000_000).unwrap_or(0);
        let iron = opt_num("iron", 1_000_000_000).unwrap_or(0);
        let fruit = opt_num("fruit", 1_000_000_000).unwrap_or(0);
        let egg = opt_num("egg", 1_000_000_000).unwrap_or(0);
        let milk = opt_num("milk", 1_000_000_000).unwrap_or(0);
        let coin = opt_num("coin", 1_000_000_000).unwrap_or(0);
        let nearby_plots = opt_num("nearbyPlots", 1_000_000_000).unwrap_or(0);
        let nearby_mature = opt_num("nearbyMature", 1_000_000_000).unwrap_or(0);
        let nearby_thirsty = opt_num("nearbyThirsty", 1_000_000_000).unwrap_or(0);
        let nearby_empty = opt_num("nearbyEmpty", 1_000_000_000).unwrap_or(0);
        let nearby_damaged = opt_num("nearbyDamaged", 1_000_000_000).unwrap_or(0);
        let custom_builds = opt_num("customBuilds", 1_000_000_000).unwrap_or(0);
        text.push_str(&format!(" 随身物资:木{wood}/石{stone}/矿{ore}/铁{iron}/果蔬{fruit}/蛋{egg}/奶{milk}/贝币{coin}，眼前耕地{nearby_plots}(成熟{nearby_mature}/待浇水{nearby_thirsty}/空地{nearby_empty})，扩建{custom_builds}处(眼前受损或废墟{nearby_damaged}处)。"));
        let pack_food = opt_num("packFood", 500).unwrap_or(0);
        let pack_water = opt_num("packWater", 500).unwrap_or(0);
        let fed_today = data.get("fedToday") == Some(&Value::Bool(true));
        let wood_cut = data.get("woodCutToday") == Some(&Value::Bool(true));
        if pack_food > 0 || pack_water > 0 || fed_today || wood_cut {
            let mut notes = Vec::new();
            if pack_food > 0 || pack_water > 0 { notes.push(format!("行囊干粮{pack_food}饮水{pack_water}")); }
            if fed_today { notes.push("今日牧场已喂过".into()); }
            if wood_cut { notes.push("本区林木今日刚采过".into()); }
            text.push_str(&format!(" 贴身状态:{}。", notes.join("，")));
        }
        if let (Some(ra), Some(rc)) = (data.get("repeatAct").and_then(Value::as_str), opt_num("repeatCount", 20)) {
            let act_cn = match ra {
                "farm" => Some("打理菜园"), "fish" => Some("垂钓"), "mine" => Some("挖矿"),
                "wood" => Some("伐木"), "forage" => Some("林间采集"), "build" => Some("建造"),
                "cook" => Some("做饭"), "feed" => Some("照料牧场"), "craft" => Some("手工锻造"),
                "explore" => Some("探索"), "visit" => Some("串门"), "trade" => Some("赶集"),
                "rest" => Some("歇息"), "decorate" => Some("布置家园"), _ => None,
            };
            if let Some(cn) = act_cn {
                if rc >= 2 {
                    text.push_str(&format!(" 已连续{rc}次{cn}，若觉得乏了可自然换件事做。"));
                }
            }
        }
        if let Some(mounts) = data.get("mounts").and_then(Value::as_array) {
            let list: Vec<String> = mounts.iter().take(8).filter_map(|m| {
                let id = m.get("id").and_then(Value::as_u64)?;
                let kind = m.get("kind").and_then(Value::as_str).and_then(animal_cn)?;
                let active = m.get("active") == Some(&Value::Bool(true));
                Some(format!("{id}:{kind}{}", if active { "(当前)" } else { "" }))
            }).collect();
            if !list.is_empty() {
                text.push_str(&format!(" 已驯坐骑:[{}]。", list.join(",")));
            }
        }
        if let Some(comps) = data.get("companions").and_then(Value::as_array) {
            let list: Vec<String> = comps.iter().take(4).filter_map(|c| {
                let kind = c.get("kind").and_then(Value::as_str).and_then(animal_cn)?;
                let bond = c.get("bond").and_then(Value::as_u64).filter(|n| *n <= 100).unwrap_or(50);
                Some(format!("{kind}(亲密{bond})"))
            }).collect();
            if !list.is_empty() {
                text.push_str(&format!(" 身边动物伙伴:[{}]。", list.join(",")));
            }
        }
        if let Some(recent) = data.get("recentLife").and_then(Value::as_array) {
            let items: Vec<String> = recent.iter().take(4).filter_map(|v| {
                let raw = v.as_str()?.trim();
                let clean: String = raw.chars().filter(|c| *c != '\r' && *c != '\n').take(36).collect();
                let lower = clean.to_ascii_lowercase();
                if clean.is_empty() || lower.contains("http:") || lower.contains("https:") || lower.contains("sessdata") || lower.contains("bili_jct") {
                    None
                } else {
                    Some(clean)
                }
            }).collect();
            if !items.is_empty() {
                text.push_str(&format!(" 刚才刚经历:[{}]。", items.join("；")));
            }
        }
        if let Some(lk) = data.get("livestockKinds").and_then(Value::as_array) {
            let kinds: Vec<String> = lk.iter().take(8).filter_map(|v| {
                let k = v.as_str()?;
                Some(format!("{k}:{}", animal_cn(k)?))
            }).collect();
            if !kinds.is_empty() {
                let cnt = opt_num("livestockCount", 10000).unwrap_or(0);
                let feed = (cnt + 5) / 6;
                let meat = opt_num("ranchMeat", 1000000).unwrap_or(0);
                let hungry = opt_num("hungryLivestock", 10000).unwrap_or(0);
                let cap = opt_num("ranchCap", 10000).unwrap_or(0);
                text.push_str(&format!(" 牧场家畜{cnt}/{cap}只，每次需{feed}份果蔬，每日喂一次(长期不喂会降状态甚至饿死)。"));
                if hungry > 0 {
                    text.push_str(&format!(" 其中{hungry}只挨饿，请优先feed喂饱现有家畜，勿再选livestock添养。"));
                }
                text.push_str(&format!(" 鲜肉{meat}份(可烹饪或在集市出售，久放会变质)。"));
                if cap > 0 && cnt >= cap {
                    text.push_str(" 牧舍栏位已满，勿再选livestock添养，请改做喂养/种菜/建造/探索/交易等其他活动。");
                } else if hungry == 0 {
                    text.push_str(&format!(" 可添养(需2果蔬):[{}]。", kinds.join(",")));
                }
                if let Some(groups) = data.get("herdByKind").and_then(Value::as_array) {
                    for group in groups.iter().take(8) {
                        if let (Some(name), Some(total), Some(adult)) = (
                            group.get("kind").and_then(Value::as_str).and_then(animal_cn),
                            group.get("total").and_then(Value::as_u64),
                            group.get("adult").and_then(Value::as_u64),
                        ) {
                            if total > 0 && adult <= total {
                                text.push_str(&format!(" {name}{total}只，其中成年{adult}只。"));
                            }
                        }
                    }
                }
            }
        }
        if let Some(wl) = data.get("localWildlife").and_then(Value::as_array) {
            let kinds: Vec<String> = wl.iter().take(8).filter_map(|v| {
                let k = v.as_str()?;
                Some(format!("{k}:{}", animal_cn(k)?))
            }).collect();
            if !kinds.is_empty() {
                text.push_str(&format!(" 附近可寻访驯服动物:[{}]。", kinds.join(",")));
            }
        }
        if let Some(opts) = data.get("buildOptions").and_then(Value::as_array) {
            let items: Vec<String> = opts.iter().take(8).filter_map(|o| {
                let op = o.get("op").and_then(Value::as_str)?;
                let op_cn = match op {
                    "new" => "新建", "upgrade" => "扩建", "repair" => "修复",
                    "repurpose" => "改建", "demolish" => "拆除", _ => return None,
                };
                let target = o.get("target").and_then(Value::as_str).filter(|s| safe_short_token(s, 24))?;
                let label = o.get("label").and_then(Value::as_str).filter(|s| safe_short_token(s, 32));
                let w_cost = o.get("wood").and_then(Value::as_u64).filter(|n| *n <= 10000).unwrap_or(0);
                let s_cost = o.get("stone").and_then(Value::as_u64).filter(|n| *n <= 10000).unwrap_or(0);
                let i_cost = o.get("iron").and_then(Value::as_u64).filter(|n| *n <= 10000).unwrap_or(0);
                let c_cost = o.get("coin").and_then(Value::as_u64).filter(|n| *n <= 10000).unwrap_or(0);
                let named = match label {
                    Some(l) => format!("{target}({l})"),
                    None => target.to_string(),
                };
                Some(format!("{op}({op_cn}) target={named} 耗木{w_cost}石{s_cost}铁{i_cost}币{c_cost}"))
            }).collect();
            if !items.is_empty() {
                text.push_str(&format!(" 建造候选:[{}]。", items.join("；")));
            }
        }
        if let Some(chron) = data.get("chronicle").and_then(Value::as_array) {
            let items: Vec<String> = chron.iter().take(10).filter_map(|m| {
                let kind = m.get("kind").and_then(Value::as_str).and_then(chronicle_label)?;
                let last_day = m.get("lastDay").and_then(Value::as_u64).filter(|n| *n <= 1_000_000_000)?;
                let r = m.get("region").and_then(Value::as_u64).filter(|n| *n < 12).map(|i| regions[i as usize]).unwrap_or("附近");
                let count = m.get("count").and_then(Value::as_u64).filter(|n| *n >= 1 && *n <= 9999).unwrap_or(1);
                let ago = day.saturating_sub(last_day);
                let times = if count > 1 { format!("(共{count}次)") } else { String::new() };
                Some(format!("第{last_day}天(距今{ago}天)在{r}:{kind}{times}"))
            }).collect();
            if !items.is_empty() {
                text.push_str(&format!(" 背景经历(仅作参考，不必每次复述):[{}]。", items.join("；")));
            }
        }
        if let Some(known_list) = data.get("knownRegions").and_then(Value::as_array) {
            let list: Vec<String> = known_list.iter()
                .filter_map(Value::as_u64)
                .filter(|n| *n < 12)
                .take(12)
                .map(|n| format!("{n}:{}", regions[n as usize]))
                .collect();
            let unknown = opt_num("unknownReachable", 12).unwrap_or(0);
            if !list.is_empty() {
                text.push_str(&format!(" 已知地区:[{}]", list.join(",")));
                if unknown > 0 { text.push_str(&format!("，另有{unknown}处未探明方向(region=12可前往探索)")); }
                if data.get("canBalloon") == Some(&Value::Bool(true)) { text.push_str("，可乘热气球远航(balloon=true)"); }
                text.push('。');
            }
        }
        if let Some(heard) = data.get("heard").and_then(Value::as_array) {
            let items: Vec<String> = heard.iter().take(3).filter_map(|h| {
                let kind = h.get("kind").and_then(Value::as_str).and_then(heard_event_name)?;
                let phase = h.get("phase").and_then(Value::as_u64).filter(|n| *n < 7).map(|i| phases[i as usize]).unwrap_or("发生");
                let r = h.get("region").and_then(Value::as_u64).filter(|n| *n < 13).map(|i| regions[i as usize]).unwrap_or("附近");
                let via = h.get("via").and_then(Value::as_u64).filter(|n| *n < 7).map(|i| channels[i as usize]).unwrap_or("听说");
                let id = h.get("id").and_then(Value::as_u64).filter(|n| *n > 0);
                let opts: Vec<&str> = h.get("options").and_then(Value::as_array)
                    .map(|a| a.iter().filter_map(Value::as_str).filter(|s| matches!(*s, "观察" | "帮忙" | "调查" | "记录" | "社交" | "避险")).collect())
                    .unwrap_or_default();
                let suffix = match (id, opts.is_empty()) {
                    (Some(eid), false) => format!(" #id={eid} 可选:{}", opts.join("/")),
                    _ => String::new(),
                };
                Some(format!("{via}:{r}{kind}({phase}){suffix}"))
            }).collect();
            if !items.is_empty() {
                text.push_str(&format!(" 近期见闻:[{}]。", items.join("；")));
            }
        }
        let era_names = ["原始时代", "冷兵器时代", "火器时代", "工业时代", "信息时代", "未来时代", "星际科技时代"];
        if let Some(ke) = opt_num("knownEra", 6) {
            let era_cn = era_names[ke as usize];
            let mut civ_parts = vec![format!("见识时代:{era_cn}")];
            if let Some(gear) = data.get("personalGear").and_then(Value::as_str).filter(|s| safe_short_token(s, 48)) {
                civ_parts.push(format!("随身武装:{gear}"));
            }
            if let Some(veh) = data.get("personalVehicle").and_then(Value::as_str).filter(|s| safe_short_token(s, 32)) {
                let fuel = opt_num("vehicleFuel", 100).unwrap_or(100);
                civ_parts.push(format!("个人载具:{veh}(油电{fuel}%)"));
            }
            text.push_str(&format!(" 文明与装备:{}。", civ_parts.join("，")));
        }
        let nb = opt_num("nearbyBattles", 64).unwrap_or(0);
        let battle_desc: Vec<String> = data.get("nearbyBattleDesc").and_then(Value::as_array)
            .map(|a| a.iter().take(2).filter_map(|v| v.as_str().filter(|s| safe_short_token(s, 48)).map(String::from)).collect())
            .unwrap_or_default();
        let unit_list: Vec<String> = data.get("nearbyUnits").and_then(Value::as_array)
            .map(|a| a.iter().take(4).filter_map(|v| v.as_str().filter(|s| safe_short_token(s, 32)).map(String::from)).collect())
            .unwrap_or_default();
        let chaos_list: Vec<String> = data.get("nearbyChaos").and_then(Value::as_array)
            .map(|a| a.iter().take(2).filter_map(|v| v.as_str().filter(|s| safe_short_token(s, 64)).map(String::from)).collect())
            .unwrap_or_default();
        if nb > 0 || !unit_list.is_empty() || !chaos_list.is_empty() {
            let mut scene = Vec::new();
            if nb > 0 {
                let detail = if battle_desc.is_empty() { String::new() } else { format!("({})", battle_desc.join("；")) };
                scene.push(format!("附近正爆发{nb}场实景交火{detail}"));
            }
            if !unit_list.is_empty() {
                scene.push(format!("周边行进编队:[{}]", unit_list.join("、")));
            }
            if !chaos_list.is_empty() {
                scene.push(format!("附近莫名风波:[{}]", chaos_list.join("；")));
            }
            text.push_str(&format!(" 眼前动向:{}。", scene.join("，")));
        }
        let local_poll = opt_num("localPollution", 100).unwrap_or(0);
        let hab_dmg = opt_num("habitatDamage", 100).unwrap_or(0);
        let ash_days = opt_num("ashDays", 365).unwrap_or(0);
        let bounties = opt_num("bounties", 10000).unwrap_or(0);
        let wanted = opt_num("wanted", 100).unwrap_or(0);
        let geo_list: Vec<String> = data.get("recentTectonics").and_then(Value::as_array)
            .map(|a| a.iter().take(2).filter_map(|v| v.as_str().filter(|s| safe_short_token(s, 64)).map(String::from)).collect())
            .unwrap_or_default();
        if local_poll >= 45 || hab_dmg >= 15 || ash_days > 0 || !geo_list.is_empty() {
            let mut env_notes = Vec::new();
            if local_poll >= 45 { env_notes.push(format!("城镇最高综合污染AQI {local_poll}")); }
            if hab_dmg >= 15 { env_notes.push(format!("所在区林地受损{hab_dmg}%（去林间wood可主动植树修复）")); }
            if ash_days > 0 { env_notes.push(format!("火山灰遮蔽剩余{ash_days}天")); }
            if !geo_list.is_empty() { env_notes.push(format!("近期地质活动:[{}]", geo_list.join("；"))); }
            text.push_str(&format!(" 环境与地质:{}。", env_notes.join("，")));
        }
        if bounties > 0 || wanted > 0 {
            let mut rep = Vec::new();
            if bounties > 0 { rep.push(format!("已获城镇嘉奖{bounties}次")); }
            if wanted > 0 { rep.push(format!("通缉度{wanted}")); }
            text.push_str(&format!(" 城镇声望:{}。", rep.join("，")));
        }
        if let Some(shops) = data.get("shopOptions").and_then(Value::as_array) {
            let items: Vec<String> = shops.iter().take(3).filter_map(|o| {
                let kind = o.get("kind").and_then(Value::as_str).filter(|k| matches!(*k, "gear" | "vehicle" | "refill"))?;
                let label = o.get("label").and_then(Value::as_str).filter(|s| safe_short_token(s, 40))?;
                let cost = o.get("cost").and_then(Value::as_u64).filter(|n| *n <= 100000)?;
                let kind_cn = match kind { "gear" => "武装", "refill" => "补给", _ => "载具" };
                Some(format!("civBuy={kind}({kind_cn}:{label}·{cost}贝币)"))
            }).collect();
            if !items.is_empty() {
                text.push_str(&format!(" 可购置升级:[{}]。", items.join("；")));
            }
        }
        let seen_nests = opt_num("seenNests", 64).unwrap_or(0);
        let seen_surface = opt_num("seenSurfaceNests", 64).unwrap_or(0);
        let seen_monsters = opt_num("seenMonsters", 64).unwrap_or(0);
        let seen_sieges = opt_num("seenSieges", 12).unwrap_or(0);
        let local_threat = opt_num("localThreat", 1000).unwrap_or(0);
        let injury = opt_num("injuryDays", 365).unwrap_or(0);
        let grief = opt_num("grief", 100).unwrap_or(0);
        let fallen = opt_num("fallenFriends", 1000).unwrap_or(0);
        let missions = opt_num("missions", 10000).unwrap_or(0);
        let rescued = opt_num("rescued", 10000).unwrap_or(0);
        let tamed_m = opt_num("tamedMonsters", 1000).unwrap_or(0);
        let mats = opt_num("monsterMats", 10000).unwrap_or(0);
        let ruined = data.get("ranchDestroyed") == Some(&Value::Bool(true));
        let exiled = data.get("exiled") == Some(&Value::Bool(true));
        let active_crisis = seen_nests > 0 || seen_monsters > 0 || seen_sieges > 0 || ruined || exiled || injury > 0 || fallen > 0;
        if active_crisis {
            text.push_str(&format!(" 眼前异常与战备:已见巢穴{seen_nests}(地表{seen_surface})，附近怪物族群{seen_monsters}，目击/近处围城{seen_sieges}，周边威胁{local_threat}，探渊/战备{missions}次，救援{rescued}次，驯养地底生物{tamed_m}只，怪物材料{mats}"));
            if let Some(hp) = opt_num("ranchIntegrity", 100) {
                let def = opt_num("ranchDefense", 500).unwrap_or(0);
                text.push_str(&format!("，家园耐久{hp}/100、防务{def}"));
            }
            if ruined || exiled { text.push_str("，牧场曾被毁或流亡中"); }
            if injury > 0 { text.push_str(&format!("，负伤休养剩{injury}天")); }
            if fallen > 0 || grief > 0 { text.push_str(&format!("，熟识伙伴遇难{fallen}位(悲痛{grief}/100)")); }
            text.push('。');
        } else if data.get("abyssPath").is_some() && (tamed_m > 0 || mats > 0) {
            text.push_str(&format!(" 随身驯养地底生物{tamed_m}只，怪物材料{mats}。"));
        }
        if let Some(pw) = data.get("prevWish").and_then(Value::as_str)
            .filter(|w| matches!(*w, "garden" | "angler" | "builder" | "wander" | "friends" | "ranch")) {
            let prev_act = data.get("prevAct").and_then(Value::as_str)
                .filter(|a| matches!(*a, "farm" | "fish" | "mine" | "wood" | "forage" | "build" | "cook" | "feed" | "craft" | "explore" | "tame" | "livestock" | "visit" | "trade" | "rest" | "sleep" | "decorate" | "event"));
            text.push_str(&format!(" 上轮打算:心愿{pw}"));
            if let Some(pa) = prev_act { text.push_str(&format!("，行动{pa}")); }
            if let Some(pt) = data.get("prevThought").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()) {
                let clean_pt: String = pt.chars().filter(|c| *c != '\r' && *c != '\n').take(48).collect();
                if !clean_pt.is_empty() {
                    text.push_str(&format!("，上次刚说过「{clean_pt}」"));
                }
            }
            text.push('。');
        } else if let Some(wish) = data.get("wish").and_then(Value::as_str)
            .filter(|w| matches!(*w, "garden" | "angler" | "builder" | "wander" | "friends" | "ranch")) {
            text.push_str(&format!(" 当前心愿:{wish}。"));
        }
    }
    text.push_str(" 请亲自决定下一步具体做什么，顺着刚才的经历、心里记挂的小目标、眼前物资、天气时辰与兴致自然往下过日子；背景经历仅作心里有数，不要每次都挂在嘴边反复复述旧事（例如别反复念叨救援了几次或以前建过什么）。返回严格 JSON：act(farm/fish/mine/wood/forage/build/cook/feed/craft/explore/tame/livestock/visit/trade/rest/sleep/decorate/event)；reply 选心愿(garden/angler/builder/wander/friends/ranch)；region 选已知地区编号0~11、12探索未知方向或-1留在原地（建造时选要把建筑修在哪个已知地区）；balloon 布尔(是否乘热气球)；buildOp(none/new/upgrade/repair/repurpose/demolish)；buildTarget 填建造候选中的 target 或 none；buildTo 改建目标建筑名或 none；buildPlace 建造选址偏好(home家门口/water临水/woods林边/town近镇/outpost外围前哨/here就地)；civBuy 顺道购置升级(none/gear换武装/vehicle买载具/refill给现有载具补给)；animalKind 选驯兽或添养动物英文代号或 none；mountId 填已驯坐骑id、0步行或-1不变；eventId 填待回应见闻id或0；eventResponse(none/观察/帮忙/调查/记录/社交/避险)；abyssPath(auto/ranch/adventurer/crafter/defender/tamer/refugee/diplomat，未感知威胁选auto)；goal 用24字以内写下当前记挂的跨步小目标（可沿用或更新，达成或不想做时填none）；thought 用12~30字自然口语的第一人称自言自语写出眼前念头，像真人平时心里想的那样随性自然，不要写工作汇报，换个说法别和上次重复，不夹杂英文术语，不自称AI或桌宠。");
    Ok(text)
}

fn default_focus_for_wish(wish: &str) -> Vec<&'static str> {
    match wish {
        "garden" => vec!["farm", "cook"],
        "angler" => vec!["fish", "trade"],
        "builder" => vec!["build", "wood", "mine"],
        "wander" => vec!["explore", "mine"],
        "friends" => vec!["visit", "trade"],
        "ranch" => vec!["feed", "farm"],
        _ => vec!["explore"],
    }
}

fn default_wish_for_act(act: &str) -> &'static str {
    match act {
        "farm" | "cook" => "garden",
        "fish" => "angler",
        "build" | "wood" | "mine" | "craft" | "decorate" => "builder",
        "feed" | "livestock" => "ranch",
        "visit" | "trade" => "friends",
        _ => "wander",
    }
}

fn parse_world_plan(result: &Value) -> Result<Value, String> {
    let act = result.get("act").and_then(Value::as_str).map(str::trim).filter(|a| matches!(
        *a,
        "farm" | "fish" | "mine" | "wood" | "forage" | "build" | "cook" | "feed" | "craft"
        | "explore" | "tame" | "livestock" | "visit" | "trade" | "rest" | "sleep" | "decorate" | "event"
    ));
    let raw_wish = result["reply"].as_str().or_else(|| result["wish"].as_str()).map(str::trim);
    let wish = match raw_wish {
        Some(goal @ ("garden" | "angler" | "builder" | "wander" | "friends" | "ranch")) => goal,
        _ => match act {
            Some(a) => default_wish_for_act(a),
            None => return Err("模型没有选出有效心愿".into()),
        },
    };
    let mut focus: Vec<String> = Vec::new();
    if let Some(arr) = result.get("focus").and_then(Value::as_array) {
        for item in arr {
            if let Some(a) = item.as_str().map(str::trim) {
                if matches!(a, "farm" | "fish" | "mine" | "wood" | "forage" | "build" | "cook" | "feed" | "craft" | "explore" | "visit" | "trade" | "rest" | "decorate")
                    && !focus.iter().any(|x| x == a) {
                    focus.push(a.to_string());
                    if focus.len() == 3 { break; }
                }
            }
        }
    }
    if focus.is_empty() {
        if let Some(a) = act {
            let mapped = match a {
                "tame" => "forage",
                "livestock" => "feed",
                "event" => "explore",
                "sleep" => "rest",
                other => other,
            };
            focus.push(mapped.to_string());
        } else {
            focus = default_focus_for_wish(wish).into_iter().map(String::from).collect();
        }
    }
    let mut out = serde_json::Map::new();
    out.insert("reply".into(), json!(wish));
    out.insert("wish".into(), json!(wish));
    out.insert("focus".into(), json!(focus));
    if let Some(a) = act {
        out.insert("act".into(), json!(a));
    }
    if let Some(r) = result.get("region").and_then(Value::as_i64) {
        if (0..=12).contains(&r) {
            out.insert("region".into(), json!(r));
        }
    }
    if result.get("balloon") == Some(&Value::Bool(true)) {
        out.insert("balloon".into(), json!(true));
    }
    if let Some(op) = result.get("buildOp").and_then(Value::as_str).map(str::trim) {
        if matches!(op, "new" | "upgrade" | "repair" | "repurpose" | "demolish") {
            out.insert("buildOp".into(), json!(op));
        }
    }
    if let Some(bt) = result.get("buildTarget").and_then(Value::as_str).map(str::trim) {
        if bt != "none" && safe_short_token(bt, 48) {
            out.insert("buildTarget".into(), json!(bt));
        }
    }
    if let Some(to) = result.get("buildTo").and_then(Value::as_str).map(str::trim) {
        if to != "none" && safe_short_token(to, 48) {
            out.insert("buildTo".into(), json!(to));
        }
    }
    if let Some(bp) = result.get("buildPlace").and_then(Value::as_str).map(str::trim) {
        if matches!(bp, "home" | "water" | "woods" | "town" | "outpost" | "here") {
            out.insert("buildPlace".into(), json!(bp));
        }
    }
    if let Some(cb) = result.get("civBuy").and_then(Value::as_str).map(str::trim) {
        if matches!(cb, "gear" | "vehicle" | "refill") {
            out.insert("civBuy".into(), json!(cb));
        }
    }
    if let Some(ak) = result.get("animalKind").and_then(Value::as_str).map(str::trim) {
        if animal_cn(ak).is_some() {
            out.insert("animalKind".into(), json!(ak));
        }
    }
    if let Some(mid) = result.get("mountId").and_then(Value::as_i64) {
        if mid >= 0 {
            out.insert("mountId".into(), json!(mid));
        }
    }
    if result["act"] == "visit" {
        if let Some(key) = result.get("visitKey").and_then(Value::as_u64).filter(|k| *k < 1 << 53) {
            out.insert("visitKey".into(), json!(key));
        }
    }
    if let Some(eid) = result.get("eventId").and_then(Value::as_u64) {
        if eid >= 1 {
            out.insert("eventId".into(), json!(eid));
        }
    }
    if let Some(er) = result.get("eventResponse").and_then(Value::as_str).map(str::trim) {
        if matches!(er, "观察" | "帮忙" | "调查" | "记录" | "社交" | "避险") {
            out.insert("eventResponse".into(), json!(er));
        }
    }
    if let Some(bf) = result.get("buildFocus").and_then(Value::as_str).map(str::trim) {
        if matches!(bf, "home" | "farm" | "craft" | "trade" | "culture" | "defense" | "medical") {
            out.insert("buildFocus".into(), json!(bf));
        }
    }
    if let Some(rp) = result.get("ruinPolicy").and_then(Value::as_str).map(str::trim) {
        if matches!(rp, "repair" | "repurpose" | "demolish") {
            out.insert("ruinPolicy".into(), json!(rp));
        }
    }
    if let Some(ap) = result.get("abyssPath").and_then(Value::as_str).map(str::trim) {
        if matches!(ap, "ranch" | "adventurer" | "crafter" | "defender" | "tamer" | "refugee" | "diplomat") {
            out.insert("abyssPath".into(), json!(ap));
        }
    }
    if let Some(raw_goal) = result.get("goal").and_then(Value::as_str) {
        let cleaned: String = raw_goal.chars().filter(|c| *c != '\r' && *c != '\n').collect();
        let trimmed = cleaned.trim();
        let lower = trimmed.to_ascii_lowercase();
        if trimmed == "none" || trimmed == "无" {
            out.insert("goal".into(), json!("none"));
        } else if !trimmed.is_empty() && !lower.contains("http:") && !lower.contains("https:") && !lower.contains("sessdata") && !lower.contains("bili_jct") {
            let short: String = trimmed.chars().take(40).collect();
            out.insert("goal".into(), json!(short));
        }
    }
    if let Some(raw_thought) = result.get("thought").and_then(Value::as_str) {
        let cleaned: String = raw_thought.chars().filter(|c| *c != '\r' && *c != '\n').collect();
        let trimmed = cleaned.trim();
        let lower = trimmed.to_ascii_lowercase();
        if !trimmed.is_empty() && !lower.contains("http:") && !lower.contains("https:") && !lower.contains("sessdata") && !lower.contains("bili_jct") {
            let short: String = trimmed.chars().take(56).collect();
            out.insert("thought".into(), json!(short));
        }
    }
    Ok(Value::Object(out))
}

fn world_plan(service: &Service, chat: &ChatService, data: Value) -> Result<Value, String> {
    if crate::local_ai::background_blocked() { return Err("后台任务暂停".into()); }
    let _slot = chat.scheduler.try_learning("小世界规划").ok_or("模型忙")?;
    let llm = crate::companion_llm::load(&service.chat_root()?);
    if data["provider"] != llm.provider { return Err("模型来源已变更".into()); }
    let view = service.status()?;
    if view["mode"] == "server" && view["active"] != true {
        return Err("由当前主设备规划小世界。".into());
    }
    let model = view["document"]["brain"]["config"]["model"].as_str().unwrap_or("");
    let request = json!({"action":"worldPlan","background":true,"prompt":world_prompt(&data)?,
        "binding":agent_runtime::binding(&llm),"document":{"brain":{"config":{"model":model}}}});
    let result = bridge_progress(service, request, |_| Ok(()), Some(&chat.scheduler))?;
    parse_world_plan(&result)
}

#[tauri::command]
pub async fn companion_chat(
    window: WebviewWindow,
    chat: tauri::State<'_, ChatService>,
    service: tauri::State<'_, Service>,
    action: String,
    payload: Option<Value>,
) -> Result<Value, String> {
    if window.label() != "main" {
        return Err("仅允许桌宠主窗口调用。".into());
    }
    let chat = chat.inner().clone();
    let service = service.inner().clone();
    let data = payload.unwrap_or(Value::Null);
    if action == "worldPlan" {
        return tauri::async_runtime::spawn_blocking(move || world_plan(&service, &chat, data))
            .await.map_err(|_| "小世界规划中断".to_string())?;
    }
    if action=="resources" { return crate::local_ai::resource_sample(&service.chat_root()?).await; }
    if action=="agent" {return tauri::async_runtime::spawn_blocking(move||agent_runtime::handle(service,chat,data)).await.map_err(|_|"任务后台中断")?;}
    if action == "recordPcTurn" {
        return tauri::async_runtime::spawn_blocking(move || record_pc_turn(&service, data))
            .await.map_err(|_| "任务记录保存中断。".to_string())?;
    }
    if action == "biliSpeech" {
        let root=service.chat_root()?;
        return tauri::async_runtime::spawn_blocking(move || bili::stream::speech(&root,data))
            .await.map_err(|_|"本地语音识别中断".to_string())?;
    }
    if action == "biliEnd" {
        chat.scheduler.video_session(false);
        return Ok(Value::Null);
    }
    if action == "biliClip" {
        bili::check(&service.chat_root()?)?;
        chat.scheduler.video_session(true);
    }
    if action == "biliImpression" {
        return tauri::async_runtime::spawn_blocking(move || {
            let deferred = || {
                let reason = if crate::local_ai::memory_pressure() {
                    "可用内存不足，暂停观影".to_string()
                } else {
                    chat.scheduler.blocker().map(|label|format!("等待{label}结束，观影暂停"))
                        .unwrap_or_else(||"模型调度切换，观影暂停".to_string())
                };
                json!({"deferred":true,"reason":reason})
            };
            if crate::local_ai::memory_pressure() { return Ok(json!({"deferred":true,"reason":"可用内存不足"})); }
            chat.scheduler.video_session(true);
            let task = if data["manual"] == true { Task::ManualVideo } else { Task::AutoVideo };
            let slot = chat.scheduler.reserve(task)?;
            let Ok(_slot) = slot.wait(Duration::from_secs(8)) else {
                return Ok(json!({"deferred":true,"busy":true}));
            };
            let image = data["image"].as_str().filter(|v| v.len() <= 32 * 1024 * 1024).ok_or("画面无效")?;
            match bridge_progress(&service, json!({"action":"biliImpression","background":true,"image":image,
                "document":{"brain":{"config":{"model":scrub(data["model"].as_str().unwrap_or_default(),200)}}},
                "subtitles":scrub(data["subtitles"].as_str().unwrap_or(""),4000),
                "title":scrub(data["title"].as_str().unwrap_or(""),160),
                "story":scrub(data["story"].as_str().unwrap_or(""),1200),"last":data["last"]==true,
                "previous":scrub(data["previous"].as_str().unwrap_or(""),160),
                "topic":scrub(data["topic"].as_str().unwrap_or(""),40),
                "personality":scrub(data["personality"].as_str().unwrap_or(""),20)}),
                |_| Ok(()), Some(&chat.scheduler)) {
                Err(e) if e == YIELDED => Ok(deferred()),
                result => result,
            }
        }).await.map_err(|_| "观影分析中断".to_string())?;
    }
    if action.starts_with("bili") {
        return bili::handle(&service.chat_root()?, &action, data, &chat.bili_login).await;
    }
    if action=="webGet"||action=="webSave"{
        return web_tools::settings(&service.chat_root()?,(action=="webSave").then_some(data));
    }
    if action=="pcTool" && matches!(data["id"].as_str(),Some("search"|"readWeb")) {
        if data["confirmed"] != true {return Err("需要先批准联网请求。".into())}
        let root=service.chat_root()?;
        if crate::local_ai::offline(&root)||crate::companion_llm::load(&root).provider!="ollama" {
            return Err("联网工具仅供未开启离线模式的本地模型使用。".into())
        }
        return Ok(web_tools::fetch(&root,data["id"].as_str().unwrap(),data["command"].as_str().unwrap_or_default(),data["revision"].as_str().unwrap_or_default()).await
            .unwrap_or_else(|e|json!({"ok":false,"text":e})));
    }
    if action=="pcTool" {return tauri::async_runtime::spawn_blocking(move||pc_tools::dispatch(&window,&service,&chat,data)).await.map_err(|_|"本机工具执行中断")?;}
    if action.starts_with("visual") { return crate::companion_visual::dispatch(service,chat,action,data).await; }
    if action == "send" {
        chat.gate.lock().map_err(|_| "陪伴状态忙。")?.quiet = true;
        let prompt=data["text"].as_str().ok_or("请输入内容。")?.to_string();
        return tauri::async_runtime::spawn_blocking(move||reply_text(&service,&chat,&prompt,true)).await.map_err(|_|"聊天后台中断。".to_string())?;
    }

    if action == "localChoices" {return Ok(crate::local_ai::policy::choices(&service.chat_root()?).await.into());}
    if action == "llmGet" {
        let llm = crate::companion_llm::load(&service.chat_root()?);
        return Ok(crate::companion_llm::public_view(&llm));
    }
    if action == "llmSet" {
        let revision=crate::companion_llm::revision();
        let mut llm = crate::companion_llm::load(&service.chat_root()?);
        if let Some(value) = data["provider"].as_str() {
            if !matches!(value,"codex"|"deepseek"|"ollama"){return Err("未知模型来源。".into())}
            if value!="ollama" && crate::local_ai::offline(&service.chat_root()?){return Err("请先在 AI 工具中关闭离线模式。".into())}
            llm.provider = value.to_string();
        }
        if let Some(model)=data["localModel"].as_str(){
            let root=service.chat_root()?;
            crate::local_ai::check_selection(&root,model).await?;
            llm.local_model=model.to_string();
        }
        if let Some(value) = data["model"].as_str() { llm.model = value.to_string(); }
        if let Some(value) = data["baseUrl"].as_str() { llm.base_url = value.to_string(); }
        if let Some(value) = data["apiKey"].as_str() {
            if !value.trim().is_empty() { llm.api_key = value.to_string(); }
        }
        if data["clearKey"].as_bool() == Some(true) { llm.api_key = String::new(); }
        let saved = crate::companion_llm::save_if_current(&service.chat_root()?, &llm,Some(revision))?;
        service.history_note("learningError", "")?;
        return Ok(crate::companion_llm::public_view(&saved));
    }
    if action == "models" {
        let llm = crate::companion_llm::load(&service.chat_root()?);
        if llm.provider=="ollama"{return crate::local_ai::catalog(&service.chat_root()?).await}
        if crate::local_ai::offline(&service.chat_root()?){return Err("离线模式已关闭云端模型列表。".into())}
        if llm.is_deepseek() {
            return deepseek_models(&llm).await;
        }
    }
    if action == "sessions" {
        let llm = crate::companion_llm::load(&service.chat_root()?);
        if llm.is_deepseek() || llm.provider=="ollama" {
            return deepseek_sessions(&service);
        }
    }
    if action == "runtime" { return serde_json::to_value(chat.scheduler.status()?).map_err(|_| "调度状态无效。".into()); }
    if action == "cancelOutreach" { chat.scheduler.cancel_manual(); return Ok(json!({"ok":true})); }
    if action == "tick" || action == "gate" {
        let mut gate = chat.gate.lock().map_err(|_| "陪伴状态忙。")?;
        *gate = Gate {
            busy: data["busy"].as_bool().unwrap_or(true),
            working: data["working"].as_bool().unwrap_or(true),
            quiet: data["quiet"].as_bool().unwrap_or(true),
            fullscreen: data["fullscreen"].as_bool().unwrap_or(true),
            visible: data["visible"].as_bool().unwrap_or(false),
            scene: crate::companion_brain::SCENES.into_iter().find(|scene| data["scene"] == *scene),
        };
    }
    if action == "gate" {
        return Ok(json!({"ok":true}));
    }
    if action == "status" {
        return result(&service, None);
    }
    // Only one scan/tick runs, but manual actions and local previews stay available.
    let tick_guard = if action == "tick" {
        if chat.tick_running.swap(true, Ordering::AcqRel) { return result(&service, None); }
        Some(Running(chat.tick_running.clone()))
    } else { None };
    // Register before spawning so even immediate cancellation sees this request.
    let manual_request = if action == "outreach" { Some(chat.scheduler.reserve(Task::Manual)?) } else { None };
    let report_service = service.clone();
    let report_error = action == "tick" || action == "outreach";
    let outcome = tauri::async_runtime::spawn_blocking(move||{
        let _tick_guard = tick_guard;
        let task = match action.as_str() { "sessions"|"models"|"read"|"learn"|"previewMemories" => Some(Task::Interactive), _ => None };
        let _inference = if let Some(request)=manual_request { Some(request.wait(Duration::from_secs(150))?) } else { task.map(|task| chat.scheduler.acquire(task, Duration::from_secs(150))).transpose()? };
        let mut view=service.status()?;
        match action.as_str(){
            "settings"=>{service.record("social",json!({"type":"settings","enabled":data["enabled"],"proactive":data["proactive"]}))?;let _=sync_if_server(&service,&view);}
            "sessions"=>return bridge(&service,json!({"action":"sessions"})),
            "models"=>return bridge(&service,json!({"action":"models"})),
            "read"=>{
                let id=data["threadId"].as_str().ok_or("请选择聊天。")?;
                let llm = crate::companion_llm::load(&service.chat_root()?);
                let output=if llm.is_deepseek()||llm.provider=="ollama"{deepseek_read(&service,id)?}else{bridge(&service,json!({"action":"read","threadId":id}))?};
                let known: std::collections::HashSet<String> = view["document"]["conversations"].as_array().map(|items| items.iter().filter_map(|m| m["id"].as_str().map(|id| id.to_string())).collect()).unwrap_or_default();
                for m in output["messages"].as_array().ok_or("聊天历史无效。")?{service.record("conversation",m.clone())?;}
                view=service.status()?;
                if social(&view)?.enabled {
                    let items:Vec<Value>=output["messages"].as_array().unwrap().iter().rev().filter(|m|m["role"]=="user"&&!known.contains(m["id"].as_str().unwrap_or(""))).take(8).cloned().collect();
                    if !items.is_empty(){let generated=bridge(&service,json!({"action":"analysis","document":view["document"],"sources":items}))?;if social(&service.status()?)?.enabled{learn(&service,&generated,&items,true)?;}}
                }
                let _=sync_if_server(&service,&view);
            }
            "brain"=>{service.record("brain",data)?;let _=sync_if_server(&service,&view);}
            "outreach"=>return outreach(&service,&chat,true),
            "recall"|"rehearse"=>{
                return recall_preview(&service,&chat,&data,action=="rehearse");
            }
            "previewMemories"=>{
                let mut sources:Vec<Value>=serde_json::from_value(data["sources"].clone()).map_err(|_|"资料格式无效。")?;
                if sources.is_empty()||sources.len()>8||sources.iter().any(|m|m["text"].as_str().is_none_or(|s|s.chars().count()>6000)||m["role"]!="user"){return Err("每批请选择1至8段资料，每段最多6000字。".into())}
                for source in &mut sources {source["text"]=json!(scrub(source["text"].as_str().unwrap_or(""),6000));}
                let generated=bridge(&service,json!({"action":"analysis","document":view["document"],"sources":sources}))?;
                return Ok(json!({"sources":sources,"analyses":generated["analyses"]}));
            }
            "importMemories"=>{
                let sources:Vec<Value>=serde_json::from_value(data["sources"].clone()).map_err(|_|"资料格式无效。")?;
                if sources.is_empty()||sources.len()>8{return Err("一次最多导入八段资料。".into())}
                learn(&service,&data,&sources,true)?;let _=sync_if_server(&service,&view);
            }
            "history"=>return service.history_search(&data),
            "learn"=>{
                scan(&service)?;
                view=service.status()?;
                if !social(&view)?.enabled { return Err("请先开启自动学习。".into()); }
                learn_batch(&service,&view,None,false)?;
            }
            "tick"=>{
                // Archive and learning are independent of the gate for visible proactive bubbles.
                // A server outage leaves extracted memories in the existing durable sync queue.
                let _=scan(&service);
                if chat.started.elapsed() < STARTUP_GRACE || crate::local_ai::memory_pressure() {
                    return result(&service,None);
                }
                if crate::companion_llm::load(&service.chat_root()?).provider=="ollama" &&
                    (crate::local_ai::background_blocked()||chat.gate.lock().map_err(|_|"状态忙")?.fullscreen){
                    return result(&service,None)
                }
                view=service.status()?;
                let state=social(&view)?;
                let mut outreach_error=None;
                // Give a due opener the next free slot before starting more learning.
                if let Some(_slot)=chat.scheduler.try_acquire(Task::Automatic) {
                    match outreach(&service,&chat,false) {
                        Ok(response) if response["reply"].as_str().is_some_and(|s|!s.is_empty()) => return Ok(response),
                        Ok(_) => (),
                        Err(error) => { service.history_note("outreachError",&error)?; outreach_error=Some(error); }
                    }
                }
                let retry = *chat.retry_learning_at.lock().map_err(|_| "陪伴状态忙。")?;
                let due = retry.map_or_else(
                    || learning_due(&view["history"], chrono::Utc::now().timestamp_millis()),
                    |at| Instant::now() >= at,
                );
                if state.enabled && due {
                    // The inference protocol accepts eight sources at once. A cycle
                    // can drain 20 queued items without waiting 30 min between chunks.
                    for pass in 0..3 {
                        let Some(_slot) = chat.scheduler.try_learning("历史聊天整理") else {
                            break;
                        };
                        view = service.status()?;
                        let pending = view["history"]["pending"].as_u64().unwrap_or(0);
                        if pending == 0 || !social(&view)?.enabled {
                            break;
                        }
                        if crate::companion_llm::load(&service.chat_root()?).provider == "ollama"
                            && (crate::local_ai::background_blocked()
                                || chat.gate.lock().map_err(|_| "状态忙")?.fullscreen)
                        {
                            break;
                        }
                        let more = pending > 8 && pass < 2;
                        if let Err(error) = learn_batch(&service, &view, Some(&chat.scheduler), more) {
                            // A preempted batch has no acknowledgements. Re-read it on the next idle tick.
                            let delay = if error == YIELDED { 0 } else { 300 };
                            *chat.retry_learning_at.lock().map_err(|_| "陪伴状态忙。")? =
                                Some(Instant::now() + Duration::from_secs(delay));
                            break;
                        }
                        *chat.retry_learning_at.lock().map_err(|_| "陪伴状态忙。")? = None;
                        if !more {
                            break;
                        }
                    }
                }
                // Recheck after a long learning batch; queued manual work goes first.
                if let Some(error)=outreach_error { return Err(error); }
                if let Some(_slot)=chat.scheduler.try_acquire(Task::Automatic) { return outreach(&service,&chat,false); }
                return result(&service,None);
            }
            _=>return Err("不支持的气泡操作。".into()),
        }
        result(&service,None)
    }).await.map_err(|_|"气泡任务中断，已保存的数据仍保留。".to_string())?;
    if report_error {
        if let Err(error) = &outcome {
            report_service.history_note("outreachError", error)?;
        }
    }
    outcome
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn world_planning_uses_only_bounded_game_fields() {
        let mut game = json!({"personality":"quiet","mood":60,"buildings":2,"harvest":3,
            "depth":4,"fish":1,"friends":0,"prompt":"UNTRUSTED","history":"PRIVATE"});
        let prompt = world_prompt(&game).unwrap();
        assert!(prompt.contains("安静") && prompt.contains("矿洞4层"));
        assert!(!prompt.contains("PRIVATE") && !prompt.contains("UNTRUSTED"));
        game["mood"]=json!(101);
        assert!(world_prompt(&game).is_err());
        game["mood"]=json!(0);
        game["fish"]=json!(-1);
        assert!(world_prompt(&game).is_err());
        game["fish"]=json!(1);
        game["personality"]=json!("custom text");
        assert!(world_prompt(&game).is_err());
    }
    #[test]
    fn world_plan_prompt_and_parser_enforce_perception_and_whitelists() {
        let mut game = json!({
            "personality":"warm","mood":72,"buildings":5,"harvest":12,"depth":11,"fish":2,"friends":6,
            "energy":80,"day":18,"hour":9,"season":1,"sky":0,"region":0,
            "knownRegions":[0,1],"unknownReachable":2,"canBalloon":true,
            "wood":12,"stone":8,"ore":4,"iron":2,"fruit":6,"egg":3,"milk":2,"coin":30,
            "nearbyPlots":12,"nearbyMature":3,"nearbyDamaged":1,"customBuilds":2,
            "mounts":[{"id":1,"kind":"horse","active":true}],
            "livestockCount":4,"livestockKinds":["chicken","cow"],
            "localWildlife":["fox","horse"]
        });
        let extra = game.as_object_mut().unwrap();
        extra.insert("buildOptions".into(), json!([
            {"op":"repair","target":"c1","wood":3,"stone":2,"iron":0,"coin":0},
            {"op":"new","target":"library","label":"河畔书屋","wood":18,"stone":12,"iron":4,"coin":0}
        ]));
        extra.insert("chronicle".into(), json!([
            {"day":8,"lastDay":8,"kind":"home_destroyed","region":0,"weight":5,"count":1},
            {"day":12,"lastDay":15,"kind":"friend_lost","region":0,"weight":5,"count":2},
            {"day":1,"lastDay":1,"kind":"UNTRUSTED_TAG","region":0,"weight":5,"count":1}
        ]));
        extra.insert("heard".into(), json!([{"kind":"storm","phase":1,"region":1,"via":2,"trust":96,"id":7,"options":["观察","避险"]}]));
        for (k, v) in [
            ("seenNests", json!(1)), ("seenSurfaceNests", json!(1)), ("seenMonsters", json!(2)),
            ("seenSieges", json!(0)), ("localThreat", json!(50)), ("ranchIntegrity", json!(30)),
            ("ranchDefense", json!(18)), ("ranchDestroyed", json!(true)), ("grief", json!(40)),
            ("fallenFriends", json!(1)), ("prevWish", json!("builder")), ("prevAct", json!("build")),
            ("prevThought", json!("先把漏雨的木棚修补好。")),
            ("currentGoal", json!("凑够木材和石头盖座阁楼")),
            ("vibe", json!("social")),
            ("fedToday", json!(true)),
            ("woodCutToday", json!(true)),
            ("packFood", json!(4)),
            ("packWater", json!(6)),
            ("nearbyThirsty", json!(2)),
            ("nearbyEmpty", json!(1)),
            ("repeatAct", json!("wood")),
            ("repeatCount", json!(3)),
            ("knownPeople", json!([{"name":"阿松","role":"木匠","bond":5,"nearby":true,"key":1}])),
            ("festival", json!("中秋节")),
            ("closeFriends", json!(2)),
            ("nearbyFriends", json!(1)),
            ("companions", json!([{"kind":"fox","bond":72}])),
            ("recentLife", json!(["终于建好了商队驿站！","https://bad.example/leak"])),
            ("knownEra", json!(4)),
            ("personalGear", json!("智能突击步枪/复合战术甲")),
            ("personalVehicle", json!("电动越野皮卡")),
            ("vehicleFuel", json!(85)),
            ("nearbyBattles", json!(1)),
            ("nearbyBattleDesc", json!(["扫黑远征军交战断桥匪帮"])),
            ("nearbyUnits", json!(["风车原武装商队","溪谷镇巡防警队"])),
            ("nearbyChaos", json!(["邮差装反了两城调货信封·货栈按错单连夜装车"])),
            ("shopOptions", json!([{"kind":"gear","label":"等离子脉冲枪+外骨骼动力甲","cost":260,"town":"风车原"}])),
            ("prevFocus", json!(["wood","build","bad_act"])), ("abyssStage", json!("warfare")), ("activeWars", json!(9)),
        ] { extra.insert(k.into(), v); }
        let prompt = world_prompt(&game).unwrap();
        assert!(prompt.contains("第8天(距今10天)在溪谷家园:牧场防线被摧毁"));
        assert!(prompt.contains("第15天(距今3天)在溪谷家园:熟识伙伴遇难离世(共2次)"));
        assert!(prompt.contains("告示:榆灯镇强降雨(发生) #id=7 可选:观察/避险"));
        assert!(prompt.contains("已驯坐骑:[1:野马(当前)]"));
        assert!(prompt.contains("可添养(需2果蔬):[chicken:母鸡,cow:奶牛]"));
        assert!(prompt.contains("附近可寻访驯服动物:[fox:赤狐,horse:野马]"));
        assert!(prompt.contains("建造候选:[repair(修复) target=c1 耗木3石2铁0币0；new(新建) target=library(河畔书屋) 耗木18石12铁4币0]"));
        assert!(prompt.contains("文明与装备:见识时代:信息时代，随身武装:智能突击步枪/复合战术甲，个人载具:电动越野皮卡(油电85%)。"));
        assert!(prompt.contains("眼前动向:附近正爆发1场实景交火(扫黑远征军交战断桥匪帮)，周边行进编队:[风车原武装商队、溪谷镇巡防警队]，附近莫名风波:[邮差装反了两城调货信封·货栈按错单连夜装车]。"));
        assert!(prompt.contains("可购置升级:[civBuy=gear(武装:等离子脉冲枪+外骨骼动力甲·260贝币)]。"));
        assert!(prompt.contains("可乘热气球远航(balloon=true)"));
        assert!(prompt.contains("上轮打算:心愿builder，行动build，上次刚说过「先把漏雨的木棚修补好。」"));
        assert!(prompt.contains("此刻感受:有点想找人聊聊天。"));
        assert!(prompt.contains("今日是中秋节。"));
        assert!(prompt.contains("心里记挂的小目标:「凑够木材和石头盖座阁楼」。"));
        assert!(prompt.contains("熟识与身旁居民:[阿松(木匠·好感5·在附近·编号1)]。"));
        assert!(prompt.contains("visitKey"));
        assert!(prompt.contains("成熟3/待浇水2/空地1"));
        assert!(prompt.contains("今日牧场已喂过，本区林木今日刚采过"));
        assert!(prompt.contains("已连续3次伐木"));
        assert!(prompt.contains("身边动物伙伴:[赤狐(亲密72)]"));
        assert!(prompt.contains("刚才刚经历:[终于建好了商队驿站！]"));
        assert!(!prompt.contains("bad.example"));
        assert!(prompt.contains("不要每次都挂在嘴边反复复述旧事"));
        assert!(!prompt.contains("UNTRUSTED_TAG") && !prompt.contains("战争期"));

        let parsed = parse_world_plan(&json!({
            "act":"build",
            "reply":"builder",
            "focus":["wood","build","invalid","wood","mine","fish"],
            "region":12,
            "balloon":true,
            "buildOp":"repair",
            "buildTarget":"c1",
            "buildTo":"none",
            "buildPlace":"water",
            "civBuy":"gear",
            "animalKind":"horse",
            "mountId":1,
            "eventId":7,
            "eventResponse":"避险",
            "buildFocus":"defense",
            "ruinPolicy":"repair",
            "abyssPath":"ranch",
            "thought":"先把家园修好再说\nhttps://bad.example"
        })).unwrap();
        assert_eq!(parsed["act"], "build");
        assert_eq!(parsed["wish"], "builder");
        assert_eq!(parsed["focus"], json!(["wood","build","mine"]));
        assert_eq!(parsed["region"], 12);
        assert_eq!(parsed["balloon"], true);
        assert_eq!(parsed["buildOp"], "repair");
        assert_eq!(parsed["buildTarget"], "c1");
        assert!(parsed.get("buildTo").is_none());
        assert_eq!(parsed["buildPlace"], "water");
        assert_eq!(parsed["civBuy"], "gear");
        let refill = parse_world_plan(&json!({"act":"trade","civBuy":"refill"})).unwrap();
        assert_eq!(refill["civBuy"], "refill");
        assert_eq!(parsed["animalKind"], "horse");
        assert_eq!(parsed["mountId"], 1);
        assert_eq!(parsed["eventId"], 7);
        let visit = parse_world_plan(&json!({"act":"visit","reply":"friends","visitKey":0})).unwrap();
        assert_eq!(visit["visitKey"], 0);
        for order in [json!({"act":"visit","reply":"friends","visitKey":-1}),json!({"act":"rest","reply":"friends","visitKey":1})] {
            assert!(parse_world_plan(&order).unwrap().get("visitKey").is_none());
        }
        assert_eq!(parsed["eventResponse"], "避险");
        assert_eq!(parsed["buildFocus"], "defense");
        assert!(parsed.get("thought").is_none());

        let clean = parse_world_plan(&json!({"act":"tame","animalKind":"fox","mountId":0,"goal":"在林边结交一只赤狐伙伴","thought":"想去林边寻访一只赤狐作伴。"})).unwrap();
        assert_eq!(clean["act"], "tame");
        assert_eq!(clean["wish"], "wander");
        assert_eq!(clean["focus"], json!(["forage"]));
        assert_eq!(clean["animalKind"], "fox");
        assert_eq!(clean["mountId"], 0);
        assert_eq!(clean["goal"], "在林边结交一只赤狐伙伴");
        assert_eq!(clean["thought"], "想去林边寻访一只赤狐作伴。");
    }
    #[test]
    fn automatic_learning_thresholds_and_restart() {
        let now = 10_000_000;
        let mut h = json!({"pending":0,"lastLearn":"3000000"});
        assert!(!learning_due(&h, now));
        h["pending"] = json!(19);
        assert!(learning_due(&h, now));
        h["lastLearn"] = json!((now - LEARNING_INTERVAL_MS + 1).to_string());
        assert!(!learning_due(&h, now));
        assert!(learning_due(&h, now + 1));
        h["pending"] = json!(20);
        assert!(learning_due(&h, now));
        assert!(!learning_due(
            &json!({"pending":1,"oldestPending":now}),
            now
        ));
        assert!(learning_due(
            &json!({"pending":1,"oldestPending":now-LEARNING_INTERVAL_MS}),
            now
        ));
    }

    #[test]
    fn long_turn_round_trips_with_session_index() {
        let dir=tempfile::tempdir().unwrap();
        let service=Service::new(dir.path(),json!({})).unwrap();
        let root=service.chat_root().unwrap();
        workspace::migrate(&root,&service.status().unwrap()["document"]).unwrap();
        let input=format!("{}最后要求","🐧".repeat(11996));
        let reply=format!("{}最终答案","中".repeat(6010));
        let turn=record_pc_turn(&service,json!({"session":pet_session(""),"input":input,"reply":reply})).unwrap();
        let tid=turn["turnId"].as_str().unwrap();
        workspace::archive(&root,Some(&json!({"id":tid,"thread":"a","userId":format!("{tid}-0"),"replyId":format!("{tid}-1"),"parts":turn["parts"]}))).unwrap();
        drop(service);
        let service=Service::new(dir.path(),json!({})).unwrap();
        let sessions=workspace::handle(&root,&service,None,"sessions").unwrap();
        assert_eq!(sessions["jobs"][0]["input"],input);
        assert_eq!(sessions["jobs"][0]["reply"],reply);
        let mut req=json!({"document":service.status().unwrap()["document"],"thread":"a"});
        workspace::restrict_document(&root,&crate::companion_llm::LlmConfig::default(),&mut req).unwrap();
        let rows=req["document"]["conversations"].as_array().unwrap();
        assert_eq!(rows.len(),4);
        assert_eq!(rows[1]["role"],"user");
        assert_eq!(rows[2]["role"],"assistant");
    }

    #[test]
    fn local_pc_turn_survives_restart_without_tool_transcript() {
        let root = tempfile::tempdir().unwrap();
        let service = Service::new(root.path(), json!({})).unwrap();
        let out = record_pc_turn(&service, json!({
            "session":pet_session(""), "input":"查看配置", "reply":"已完成",
            "steps":[{"text":"raw-private-output"}]
        })).unwrap();
        drop(service);
        let restored = Service::new(root.path(), json!({})).unwrap().status().unwrap();
        let messages = &restored["document"]["conversations"];
        assert_eq!(messages[0]["text"], "查看配置");
        assert_eq!(messages[1]["text"], "已完成");
        assert_eq!(messages[1]["id"], format!("{}-1", out["turnId"].as_str().unwrap()));
        assert!(!restored.to_string().contains("raw-private-output"));
    }

    #[test]
    #[cfg(windows)]
    fn local_chat_through_rust_node_and_a_loopback_fixture() {
        use std::io::{BufRead, BufReader, Read, Write};
        use std::net::TcpListener;
        let Ok(listener) = TcpListener::bind(("127.0.0.1", 11434)) else {
            // Never contact a user's actual Ollama service.
            return;
        };
        let root = tempfile::tempdir().unwrap();
        let service = Service::new(root.path(), json!({})).unwrap();
        fs::write(
            root.path().join("local-ai.json"),
            json!({"parent":root.path(),"external":true,"offline":true}).to_string(),
        )
        .unwrap();
        let llm = crate::companion_llm::LlmConfig {
            provider: "ollama".into(),
            api_key: "mock-cloud-only".into(),
            ..Default::default()
        };
        crate::companion_llm::save(root.path(), &llm).unwrap();
        let (started, ready) = std::sync::mpsc::channel();
        listener.set_nonblocking(true).unwrap();
        let server = std::thread::spawn(move || {
            let mut first_history=true;
            let start = Instant::now();
            while start.elapsed() < Duration::from_secs(20) {
                let Ok((mut stream, _)) = listener.accept() else {
                    std::thread::sleep(Duration::from_millis(10));
                    continue;
                };
                // Winsock inherits nonblocking mode from the listening socket.
                stream.set_nonblocking(false).unwrap();
                stream
                    .set_read_timeout(Some(Duration::from_secs(5)))
                    .unwrap();
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut line = String::new();
                if reader.read_line(&mut line).unwrap() == 0 {
                    continue;
                }
                let mut length = 0usize;
                for h in reader.by_ref().lines() {
                    let h = h.unwrap().to_lowercase();
                    if h.is_empty() {
                        break;
                    }
                    assert!(!h.contains("authorization:"));
                    if let Some(n) = h.strip_prefix("content-length:") {
                        length = n.trim().parse().unwrap()
                    }
                }
                // A running AI Tools window polls 11434 while the test owns this port.
                // Don't advertise the fixture as a real Ollama service or count probes.
                if line.starts_with("GET /api/version ") {
                    let _ = stream.write_all(
                        b"HTTP/1.1 503 Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n",
                    );
                    continue;
                }
                let data = if line.starts_with("GET /api/ps ") {
                    json!({"models":[]})
                } else if line.starts_with("GET /api/tags") {
                    json!({"models":[{"name":crate::local_ai::QWEN},{"name":crate::local_ai::GEMMA}]})
                } else {
                    assert!(line.starts_with("POST /api/chat"));
                    let mut buf = vec![0u8; length];
                    reader.read_exact(&mut buf).unwrap();
                    assert!(!String::from_utf8_lossy(&buf).contains("mock-cloud-only"));
                    let body: Value = serde_json::from_slice(&buf).unwrap();
                    let history_request=body["messages"].to_string().contains("slow-history-source") && body["format"]["properties"].get("analyses").is_some();
                    if history_request && first_history {
                        first_history=false;
                        started.send(()).unwrap();
                        // A deliberately stalled Ollama request must disconnect on preemption.
                        let mut byte=[0];
                        let closed=reader.read(&mut byte);
                        assert!(matches!(closed,Ok(0)) || closed.is_err_and(|e|matches!(e.kind(),
                            std::io::ErrorKind::ConnectionReset|std::io::ErrorKind::ConnectionAborted)));
                        continue;
                    }
                    assert_eq!(body["model"], crate::local_ai::QWEN);
                    let reply = if history_request {
                        json!({"reply":"","topic":"","analyses":[{"sourceId":"slow-history-source","memories":[],"delta":0}]})
                    }else if body["format"]["properties"].get("action").is_some(){
                        if body["messages"][1]["content"].as_str().unwrap().contains("demo-data"){
                            json!({"action":"answer","answer":"已回读"})
                        }else{json!({"action":"readFile","command":body["messages"][1]["content"].as_str().unwrap().lines().last().unwrap()})}
                    }else{json!({"reply":"本地测试成功","topic":"编译","analyses":[]})};
                    json!({"done":true,"done_reason":"stop","prompt_eval_count":10,"eval_count":4,"message":{"content":reply.to_string()}})
                }
                .to_string();
                write!(stream,"HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",data.len(),data).unwrap();
                if data.contains("已回读") {
                    return;
                }
            }
            panic!("missing local requests")
        });
        let scheduler=Scheduler::default();
        let busy=scheduler.try_acquire(Task::Learning).unwrap();
        let history=service.clone();
        let queue=scheduler.clone();
        let worker=std::thread::spawn(move || {
            let _slot=busy;
            history.record("conversation",json!({"id":"slow-history-source","session":"history","role":"user","text":"慢速学习","at":1})).unwrap();
            learn_batch(&history,&history.status().unwrap(),Some(&queue),false)
        });
        ready.recv_timeout(Duration::from_secs(8)).expect("后台学习未启动");
        let slot=scheduler.acquire(Task::Reply,Duration::from_secs(2)).expect("聊天未能抢占后台学习");
        assert_eq!(worker.join().unwrap().unwrap_err(),"后台任务已让出模型");
        assert_eq!(service.status().unwrap()["history"]["pending"],1);
        drop(slot);
        let _idle = scheduler.try_learning("历史聊天整理").unwrap();
        learn_batch(&service,&service.status().unwrap(),Some(&scheduler),false).unwrap();
        assert_eq!(service.status().unwrap()["history"]["pending"],0);
        drop(_idle);
        let mut frames=Vec::new();
        let streamed=bridge_progress(&service,json!({"action":"reply","splitReply":true,
            "document":service.status().unwrap()["document"],"prompt":"分析编译报错","sources":[]}),
            |frame| {frames.push(frame); Ok(())},None).unwrap();
        assert_eq!(streamed["reply"],"本地测试成功");
        assert_eq!(frames.last().unwrap()["preview"],"本地测试成功");
        let response = reply_text(&service, &ChatService::new(), "分析编译报错", false).unwrap();
        assert_eq!(response["reply"], "本地测试成功");
        assert_eq!(response["localModel"], crate::local_ai::QWEN);
        let chat=ChatService::new();
        let call=|d| agent_runtime::handle(service.clone(),chat.clone(),d);
        let wait=||{
            for _ in 0..200{
                let st=call(json!({"op":"status"})).unwrap();
                if st["busy"]==false{return st["job"].clone()}
                std::thread::sleep(Duration::from_millis(50));
            }
            panic!("Agent 超时")
        };
        let path=root.path().join("sample.txt");
        fs::write(&path,"demo-data").unwrap();
        call(json!({"op":"start","input":path})).unwrap();
        let j=wait();
        assert_eq!(j["state"],"pending","{j}");
        assert_eq!(j["pending"]["proposal"],"readFile");
        assert!(call(json!({"op":"approve","id":j["id"],"nonce":"expired"})).is_err());
        call(json!({"op":"approve","id":j["id"],"nonce":j["pending"]["nonce"]})).unwrap();
        let done=wait();
        assert_eq!(done["state"],"done","{done}");
        assert_eq!(done["reply"],"已回读");
        assert_eq!(done["steps"][0]["text"],"demo-data");
        let dir=service.chat_root().unwrap();
        let usage=workspace::handle(&dir,&service,None,"usage").unwrap();
        assert_eq!(usage["totals"],json!({"calls":5,"input":50,"output":20}));
        let mut cloud=crate::companion_llm::LlmConfig::default();
        cloud.provider="deepseek".into();
        let mut req=json!({"document":service.status().unwrap()["document"]});
        workspace::restrict_document(&dir,&cloud,&mut req).unwrap();
        let rows=req["document"]["conversations"].as_array().unwrap();
        assert_eq!(rows.len(),4);
        assert!(rows.iter().any(|m|m["text"]=="本地测试成功"));
        assert!(rows.iter().any(|m|m["text"]=="已回读"));
        server.join().unwrap();
    }
    #[test]
    fn negative_greeting_feedback_suppresses_only_matching_automatic_outreach() {
        let mut view = serde_json::json!({"habits":{"idle":"wait"},"reflections":[
            {"scene":"working","action":"greet","stance":"avoid"},
            {"scene":"after_work","action":"play","stance":"avoid"}
        ]});
        assert!(super::prefers_silence(&view, "working"));
        assert!(super::prefers_silence(&view, "idle"));
        assert!(!super::prefers_silence(&view, "after_work"));
        view["reflections"][0]["stance"] = serde_json::json!("tentative");
        assert!(!super::prefers_silence(&view, "working"));
        view["reflections"][0]["previous"] = serde_json::json!("no");
        assert!(super::prefers_silence(&view, "working"));
        view["reflections"][0]["stance"] = serde_json::json!("supported");
        assert!(!super::prefers_silence(&view, "working"));
    }

    #[test]
    fn explicit_manual_opener_bypasses_work_policy_but_not_hidden_or_fullscreen() {
        let config = crate::companion_brain::Config::default();
        let gate = Gate {
            working: true,
            quiet: true,
            visible: true,
            ..Default::default()
        };
        assert!(policy_reason(&gate, &config, true, 23, 0).is_none());
        assert_eq!(
            policy_reason(&gate, &config, false, 12, 120),
            Some("Codex 正在工作，已开启工作免打扰")
        );
        assert!(policy_reason(
            &Gate {
                visible: false,
                ..gate.clone()
            },
            &config,
            true,
            12,
            120
        )
        .is_some());
        assert!(policy_reason(
            &Gate {
                fullscreen: true,
                ..gate
            },
            &config,
            true,
            12,
            120
        )
        .is_some());
    }

    #[test]
    #[cfg(windows)]
    fn local_rehearsal_succeeds_during_learning_without_reservation_or_inference() {
        let root = tempfile::tempdir().unwrap();
        let service = Service::new(root.path(), json!({})).unwrap();
        service.record("memory", json!({"id":"local-recall","text":"喜欢看星星","at":1,"deleted":false})).unwrap();
        let chat = ChatService::new();
        let _learning = chat.scheduler.try_acquire(Task::Learning).unwrap();
        let before = service.status().unwrap();
        let preview = recall_preview(&service, &chat, &Value::Null, true).unwrap();
        assert_eq!(preview["preview"]["recall"]["memories"].as_array().unwrap().len(), 1);
        assert!(preview["reply"].is_null());
        assert_eq!(preview["status"]["document"]["social"], before["document"]["social"]);
        assert_eq!(preview["status"]["document"]["brain"], before["document"]["brain"]);
        assert_eq!(serde_json::to_value(chat.scheduler.status().unwrap()).unwrap()["active"], "learning");
    }
    fn allowed(hour: u32, idle: u32, gate: &Gate) -> bool {
        policy_reason(
            gate,
            &crate::companion_brain::Config::default(),
            false,
            hour,
            idle,
        )
        .is_none()
    }
    #[test]
    fn configurable_quiet_hours_and_manual_action_use_actual_policy() {
        let gate = Gate {
            visible: true,
            quiet: true,
            ..Default::default()
        };
        let mut cfg = crate::companion_brain::Config::default();
        assert!(policy_reason(&gate, &cfg, true, 2, 0).is_none());
        assert!(policy_reason(
            &Gate {
                busy: true,
                ..gate.clone()
            },
            &cfg,
            true,
            2,
            0
        )
        .is_some());
        assert!(policy_reason(
            &Gate {
                fullscreen: true,
                ..gate.clone()
            },
            &cfg,
            true,
            2,
            0
        )
        .is_some());
        cfg.quiet_start = 10;
        cfg.quiet_end = 12;
        let gate = Gate {
            quiet: false,
            ..gate
        };
        assert_eq!(
            policy_reason(&gate, &cfg, false, 10, 120),
            Some("当前是安静时段")
        );
        assert!(policy_reason(&gate, &cfg, false, 12, 120).is_none());
        cfg.quiet_start = 0;
        cfg.quiet_end = 0;
        assert!(policy_reason(&gate, &cfg, false, 2, 120).is_none());
    }
    #[test]
    fn realtime_mood_and_automatic_memory_can_be_controlled_independently() {
        let root = tempfile::tempdir().unwrap();
        let service = Service::new(root.path(), json!({})).unwrap();
        service
            .record(
                "social",
                json!({"type":"settings","enabled":false,"proactive":false}),
            )
            .unwrap();
        service
            .record(
                "social",
                json!({"type":"user","text":"我喜欢小鱼，谢谢你陪我"}),
            )
            .unwrap();
        let source = service.status().unwrap()["document"]["conversations"][0].clone();
        let analysis = json!({"sourceId":source["id"],"memories":[{"kind":"preference","key":"food","text":"喜欢小鱼","quote":"我喜欢小鱼"}],"delta":2,"dims":{"happy":2},"confidence":80,"reason":"被感谢","quote":"谢谢你陪我"});
        learn(&service, &json!({"analyses":[analysis]}), &[source], false).unwrap();
        let view = service.status().unwrap();
        assert!(view["document"]["memories"].as_array().unwrap().is_empty());
        assert_eq!(view["document"]["pet"]["mood"], 72.0);
    }
    #[test]
    fn idle_policy_covers_work_night_away_and_quiet() {
        let gate = Gate {
            visible: true,
            ..Default::default()
        };
        assert!(allowed(12, 120, &gate));
        assert!(!allowed(12, 89, &gate));
        assert!(allowed(8, 90, &gate));
        assert!(allowed(21, 1799, &gate));
        assert!(!allowed(22, 120, &gate));
        assert!(!allowed(12, 1800, &gate));
        assert!(!allowed(23, 120, &gate));
        assert!(!allowed(7, 120, &gate));
        assert!(!allowed(12, 10, &gate));
        assert!(!allowed(12, 2000, &gate));
        assert!(!allowed(
            12,
            120,
            &Gate {
                busy: true,
                ..gate.clone()
            }
        ));
        assert!(!allowed(
            12,
            120,
            &Gate {
                quiet: true,
                ..gate.clone()
            }
        ));
        assert!(!allowed(
            12,
            120,
            &Gate {
                fullscreen: true,
                ..gate.clone()
            }
        ));
    }
    #[test]
    fn backlog_is_learned_after_recent_eviction_and_acknowledged_only_after_success() {
        let root = tempfile::tempdir().unwrap();
        let service = Service::new(root.path(), json!({})).unwrap();
        for n in 0..510 {
            service.record("conversation",json!({"id":format!("u-{n}"),"session":"project-or-outside","role":"user","text":format!("我喜欢清淡小鱼 {n}"),"at":n+1})).unwrap();
        }
        let view = service.status().unwrap();
        assert_eq!(
            view["document"]["conversations"].as_array().unwrap().len(),
            500
        );
        assert_eq!(view["history"]["pending"], 510);
        let items = service.history_sources().unwrap();
        assert_eq!(items[0]["id"], "u-0");
        assert!(learn(&service, &json!({"analyses":[]}), &items, true).is_err());
        assert_eq!(service.status().unwrap()["history"]["pending"], 510);
        let analyses:Vec<Value>=items.iter().enumerate().map(|(n,m)|json!({"sourceId":m["id"],"memories":if n==0 {vec![json!({"kind":"preference","key":"饮食","text":"喜欢清淡小鱼","quote":"我喜欢清淡小鱼"})]}else{vec![]},"delta":3,"reason":"旧日互动","quote":"我喜欢清淡小鱼"})).collect();
        learn(&service, &json!({"analyses":analyses}), &items, true).unwrap();
        let view = service.status().unwrap();
        assert_eq!(view["history"]["pending"], 502);
        assert_eq!(view["document"]["memories"][0]["at"], 1);
        assert!(view["document"]["memories"][0]["text"]
            .as_str()
            .unwrap()
            .contains("来源：u-0"));
        assert_eq!(view["document"]["pet"]["mood"], 70.0);
        drop(service);
        let restarted = Service::new(root.path(), json!({})).unwrap();
        assert_eq!(restarted.status().unwrap()["history"]["pending"], 502);
        assert_eq!(restarted.history_sources().unwrap()[0]["id"], "u-8");
    }
}
