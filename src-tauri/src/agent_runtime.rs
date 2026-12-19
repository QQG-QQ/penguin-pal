use super::*;
use crate::companion_llm::{self, dpapi};
use sha2::{Digest, Sha256};
use std::path::Path;
#[path = "agent_actions.rs"]
mod actions;
#[path = "agent_diagnostics.rs"]
mod diagnostics;
#[path = "agent_parallel.rs"]
mod parallel;
type R<T> = Result<T, String>;
#[derive(Default)]
struct State {
    root: PathBuf,
    job: Value,
    running: bool,
    stop: Arc<AtomicBool>,
    grants: Vec<String>,
    web: String,
    delegate: bool,
}
#[derive(Default, Clone)]
pub(super) struct Runtime(Arc<Mutex<State>>);
pub(super) fn binding(c: &companion_llm::LlmConfig) -> Value {
    json!(format!(
        "{:x}",
        Sha256::digest(
            json!([c.provider, c.model, c.local_model, c.base_url, c.api_key]).to_string()
        )
    ))
}
fn s(v: &Value) -> &str {
    v.as_str().unwrap_or("")
}
fn id() -> String {
    uuid::Uuid::new_v4().to_string()
}
fn web(k: &str) -> bool {
    matches!(k, "search" | "readWeb")
}
fn low(k: &str) -> bool {
    matches!(k, "report" | "calc" | "taskmgr" | "notepad")
}
fn basic_query(cmd: &str) -> bool {
    matches!(
        cmd.trim().to_ascii_lowercase().as_str(),
        "get-date"
            | "get-location"
            | "get-timezone"
            | "get-culture"
            | "get-uiculture"
            | "get-host"
            | "get-random"
    )
}
fn public_query(query: &str) -> bool {
    let lower = query.to_lowercase();
    !query.is_empty()
        && query.chars().count() <= 120
        && query
            .chars()
            .all(|c| c.is_alphanumeric() || " .-+()".contains(c))
        && ![
            "密码",
            "密钥",
            "身份证",
            "手机号",
            "住址",
            "口令",
            "token",
            "secret",
            "password",
            "cookie",
            "apikey",
            "api key",
            "sk-",
        ]
        .iter()
        .any(|v| lower.contains(v))
        && !query
            .split_whitespace()
            .any(|v| v.is_ascii() && v.len() > 32)
        && !query
            .split(|c: char| !c.is_ascii_digit())
            .any(|v| v.len() >= 7)
}
fn named_source(input: &str, arg: &str, list: bool) -> bool {
    let path = Path::new(arg);
    if !input.contains(arg)
        || !path.is_absolute()
        || !matches!(path.components().next(),Some(std::path::Component::Prefix(pre)) if matches!(pre.kind(),std::path::Prefix::Disk(_)))
        || arg.chars().skip(2).any(|c| c == ':')
    {
        return false;
    }
    if path.ancestors().any(|p| p.is_symlink())
        || path
            .components()
            .any(|c| matches!(c, std::path::Component::ParentDir))
    {
        return false;
    }
    let lower = arg.to_lowercase();
    if [
        "secret",
        "credential",
        "password",
        "token",
        "appdata",
        "密钥",
        "隐私",
        "密码",
    ]
    .iter()
    .any(|v| lower.contains(v))
        || lower.split(['\\', '/']).any(|part| part.starts_with('.'))
    {
        return false;
    }
    if list {
        return path.parent().is_some() && path.is_dir();
    }
    matches!(
        path.extension().and_then(|e| e.to_str()),
        Some("rs" | "vue" | "ts" | "js" | "mjs" | "py" | "css" | "md" | "cpp" | "h" | "java")
    ) && path.is_file()
}
fn recent_failures(j: &Value) -> impl Iterator<Item = &Value> {
    j["steps"]
        .as_array()
        .into_iter()
        .flatten()
        .skip(j["retryFrom"].as_u64().unwrap_or_default() as usize)
        .filter(|v| web(s(&v["id"])) && v["ok"] == false)
}
fn retry_policy(j: &Value) -> &'static str {
    let mut failures = recent_failures(j).filter(|v| v["id"] == "search");
    match failures.next() {
        Some(first)
            if first["noMatch"] == true && failures.next().is_none() && j["avoid"] != "search" =>
        {
            "rewrite"
        }
        Some(_) => "unavailable",
        None if recent_failures(j).next().is_some() => "readFailed",
        _ => "",
    }
}
fn repeated_web(j: &Value, k: &str, arg: &str) -> bool {
    web(k)
        && j["steps"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|v| v["ok"] == true)
            .chain(recent_failures(j))
            .any(|v| {
                v["id"] == k
                    && if k == "search" {
                        s(&v["command"])
                            .split_whitespace()
                            .eq(arg.split_whitespace())
                    } else {
                        s(&v["command"]) == arg
                    }
            })
}
fn write(root: &Path, v: &Value) -> R<()> {
    let bytes = dpapi::protect(&serde_json::to_vec(v).map_err(|_| "任务编码失败")?)
        .ok_or("无法加密任务")?;
    let mut tmp = tempfile::NamedTempFile::new_in(root).map_err(|_| "无法建立任务记录")?;
    tmp.write_all(&bytes).map_err(|_| "无法写入任务")?;
    tmp.persist(root.join("agent-state.bin"))
        .map_err(|_| "无法保存任务")?;
    Ok(())
}
fn restore(root: &Path) -> R<Value> {
    let bytes = match fs::read(root.join("agent-state.bin")) {
        Ok(v) => v,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Value::Null),
        _ => return Err("无法加载任务".into()),
    };
    let mut v: Value = serde_json::from_slice(&dpapi::unprotect(&bytes).ok_or("任务解密失败")?)
        .map_err(|_| "任务记录损坏")?;
    if !v.is_null() && v["state"] != "done" {
        let uncertain = v["state"] == "executing" || v["state"] == "saving";
        v["state"] = json!("paused");
        v["note"] = json!(if uncertain {
            "上次执行结果未知。请先核对实际变化，继续将重新规划。"
        } else {
            "任务已恢复，继续时将重新请求批准。"
        });
        v["pending"] = Value::Null;
    }
    Ok(v)
}
impl State {
    fn persist(&mut self) -> R<()> {
        self.job["version"] = json!(id());
        write(&self.root, &self.job)?;
        if self.job["skipLog"] != true && diagnostics::save(&self.root, &self.job).is_err() {
            self.job["diagnosticError"] = json!(true)
        }
        Ok(())
    }
    fn view(&self) -> Value {
        let mut j = self.job.clone();
        if let Some(o) = j.as_object_mut() {
            o.remove("binding");
            o.remove("backup");
            o.remove("history");
        }
        json!({"job":j,"busy":self.running,"grants":self.grants,"delegate":self.delegate,"web":self.web})
    }
    fn auto(&self, p: &Value) -> bool {
        let k = s(&p["proposal"]);
        let steps = self.job["steps"].as_array().unwrap();
        let arg = s(&p["command"]);
        let local = self.job["provider"] == "ollama";
        let clean = steps.iter().all(|v| {
            matches!(
                s(&v["id"]),
                "report" | "calc" | "notepad" | "taskmgr" | "search" | "readWeb" | "review"
            )
        });
        if web(k) {
            if self.web != "auto" {
                return false;
            }
            if k == "search" {
                return clean
                    && public_query(arg)
                    && (steps.is_empty()
                        || arg.split_whitespace().all(|word| {
                            s(&self.job["input"])
                                .to_lowercase()
                                .contains(&word.to_lowercase())
                        }));
            }
            return web_tools::page_url(arg)
                .is_ok_and(|u| u.query().is_none() && u.fragment().is_none())
                && (s(&self.job["input"]).contains(arg)
                    || steps.iter().any(|v| {
                        v["id"] == "search"
                            && v["ok"] == true
                            && v["links"]
                                .as_array()
                                .is_some_and(|l| l.contains(&p["command"]))
                    }));
        }
        if low(k) {
            return (self.delegate || self.grants.iter().any(|g| g == k))
                && (k != "report" || local || self.grants.iter().any(|g| g == k));
        }
        if !self.delegate {
            return false;
        }
        match k {
            "review" => true,
            "command" => basic_query(arg),
            "readFile" | "listFiles" => {
                local && named_source(s(&self.job["input"]), arg, k == "listFiles")
            }
            _ => false,
        }
    }
    fn check(&self) -> R<()> {
        if self.stop.load(Ordering::SeqCst) {
            return Err("已停止，已执行的操作不会自动撤销。".into());
        }
        if self.job["binding"] != binding(&companion_llm::load(&self.root)) {
            return Err("请切回任务原来的模型配置再继续。".into());
        }
        Ok(())
    }
}
fn lock(chat: &ChatService) -> R<std::sync::MutexGuard<'_, State>> {
    chat.agent.0.lock().map_err(|_| "任务状态不可用".into())
}
pub(super) fn handle(service: Service, chat: ChatService, d: Value) -> R<Value> {
    let root = service.chat_root()?;
    let mut a = lock(&chat)?;
    if a.root != root {
        if a.running {
            return Err("等待上一任务结束".into());
        }
        let job = restore(&root)?;
        *a = State {
            web: if job["offline"] == true { "off" } else { "ask" }.into(),
            job,
            root: root.clone(),
            ..Default::default()
        };
    }
    let op = s(&d["op"]);
    if op == "revoke" {
        a.grants.clear();
        a.delegate = false;
        if a.web == "auto" {
            a.web = "ask".into()
        }
        return Ok(a.view());
    }
    if op == "diagnostics" {
        return Ok(json!(diagnostics::read(&root)?));
    }
    if op == "clearDiagnostics" {
        if a.running {
            return Err("任务结束后可清除诊断".into());
        }
        let file = root.join("agent-diagnostics.bin");
        if file.exists() {
            fs::remove_file(file).map_err(|_| "无法清除诊断")?
        }
        if a.job.is_object() {
            a.job["skipLog"] = json!(true);
            a.persist()?
        }
        return Ok(json!([]));
    }
    if op == "status" {
        return Ok(a.view());
    }
    if op == "refresh" {
        drop(a);
        return result(&service, None);
    }
    if op == "policy" {
        a.grants.clear();
        a.delegate = d["delegate"] == true;
        a.web = match s(&d["web"]) {
            "off" => "off",
            "auto" => "auto",
            _ => "ask",
        }
        .into();
        if a.job.is_object() {
            a.job["offline"] = json!(a.web == "off");
            a.persist()?
        }
        return Ok(a.view());
    }
    if d["id"] != a.job["id"] {
        return Err("任务已改变".into());
    }
    if matches!(op, "approve" | "resume" | "append" | "next" | "queue")
        && a.job.is_object()
        && a.job["binding"] != binding(&companion_llm::load(&root))
    {
        return Err("配置已变化，请切回原配置或清除任务。".into());
    }
    if op == "stop" {
        if !a.running || a.job["state"] == "saving" {
            return Err("当前没有可停止的操作".into());
        }
        a.stop.store(true, Ordering::SeqCst);
        a.job["state"] = json!("paused");
        a.job["pending"] = Value::Null;
        a.job["note"] = json!("已请求停止，等待当前调用结束。");
        a.persist()?;
        return Ok(a.view());
    }
    let input = s(&d["input"]).trim();
    if matches!(op, "start" | "append" | "queue")
        && (input.is_empty() || input.chars().count() > 3000)
    {
        return Err("输入需为 1 至 3000 字".into());
    }
    if op == "queue" && a.job.is_object() {
        if a.job["queue"].as_array().unwrap().len() >= 20 {
            return Err("队列已满".into());
        }
        a.job["queue"].as_array_mut().unwrap().push(json!(input));
        a.persist()?;
        return Ok(a.view());
    }
    if op == "append" && a.job.is_object() && a.job["state"] != "done" && a.job["state"] != "saving"
    {
        let updated = format!("{}\n补充要求：{}", s(&a.job["input"]), input);
        if updated.chars().count() > 12000 {
            return Err("补充内容过长".into());
        }
        a.job["retryFrom"] = json!(a.job["steps"].as_array().unwrap().len());
        a.job["forceAnswer"] = json!(false);
        a.job["verified"] = json!(false);
        a.job["correction"] = Value::Null;
        a.job["input"] = json!(updated);
        a.job["avoid"] = Value::Null;
        a.job["pending"] = Value::Null;
        a.persist()?;
        if a.running {
            return Ok(a.view());
        }
    } else if a.running {
        return Err("当前任务仍在执行".into());
    }
    if op == "clear" {
        write(&root, &Value::Null)?;
        a.job = Value::Null;
        return Ok(a.view());
    }
    let mut approved = None;
    match op {
        "start" | "next" => {
            if !a.job.is_null() && a.job["state"] != "done" {
                return Err("请先结束当前任务".into());
            }
            let mut queue = a.job["queue"].as_array().cloned().unwrap_or_default();
            let prompt = if op == "next" {
                if queue.is_empty() {
                    return Err("队列为空".into());
                }
                queue.remove(0)
            } else {
                json!(input)
            };
            let cfg = companion_llm::load(&root);
            let session = pet_session("");
            let view = service.status()?;
            let history: Vec<_> = view["document"]["conversations"]
                .as_array()
                .into_iter()
                .flatten()
                .filter(|v| v["session"] == session)
                .map(|v| json!({"role":v["role"],"text":v["text"]}))
                .collect();
            let backup = if a.job.is_null() || a.job["binding"] == binding(&cfg) {
                a.job["backup"].clone()
            } else {
                a.grants.clear();
                a.delegate = false;
                if a.web == "auto" {
                    a.web = "ask".into()
                }
                Value::Null
            };
            a.job = json!({"id":id(),"session":session,"provider":cfg.provider,"binding":binding(&cfg),"input":prompt,"steps":[],"queue":queue,"history":history,"backup":backup,"offline":a.web=="off"});
        }
        "approve" | "decline"
            if a.job["state"] == "pending" && d["nonce"] == a.job["pending"]["nonce"] =>
        {
            let p = a.job["pending"].clone();
            if op == "decline" {
                a.job["state"] = json!("paused");
                a.job["note"] = json!("已拒绝，可补充要求或结束任务。");
                a.job["pending"] = Value::Null;
                a.persist()?;
                return Ok(a.view());
            }
            let k = s(&p["proposal"]);
            if d["remember"] == true {
                if low(k) {
                    a.grants.push(k.into())
                } else if web(k) {
                    a.web = "auto".into()
                }
            }
            approved = Some(p);
        }
        "resume" | "append" if a.job.is_object() && a.job["state"] != "done" => {}
        _ => return Err("任务状态已改变".into()),
    }
    if matches!(op, "resume" | "append") {
        a.job["retryFrom"] = json!(a.job["steps"].as_array().map_or(0, Vec::len));
        a.job["avoid"] = Value::Null;
    }
    a.stop = Default::default();
    a.check()?;
    a.job["state"] = json!("planning");
    a.job["note"] = json!("");
    a.job["pending"] = Value::Null;
    a.persist()?;
    a.running = true;
    let snapshot = a.view();
    drop(a);
    std::thread::spawn(move || {
        let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            drive(&service, &chat, approved)
        }))
        .unwrap_or_else(|_| Err("任务异常中止，请检查执行结果".into()));
        let mut next = None;
        if let Ok(mut a) = lock(&chat) {
            a.running = false;
            if result.is_ok()
                && a.job["state"] == "done"
                && a.job["queue"].as_array().is_some_and(|q| !q.is_empty())
            {
                next = Some(a.job["id"].clone());
            }
            if let Err(e) = result {
                a.job["state"] = json!("paused");
                a.job["note"] = json!(e);
                a.job["pending"] = Value::Null;
                let _ = a.persist();
            }
        }
        if let Some(task) = next {
            let _ = handle(service, chat, json!({"op":"next","id":task}));
        }
    });
    Ok(snapshot)
}

fn restrict_repeats(j: &Value, tools: &mut Vec<&str>) {
    let steps = j["steps"].as_array().unwrap();
    if steps.iter().any(|s| s["id"] == "review") {
        tools.retain(|k| *k != "review");
    }
    let attempts = j["decisions"].as_array().map_or(0, |d| {
        d.iter().rev().take_while(|d| d["tool"] != "answer").count()
    });
    if attempts >= steps.len() + 5 || j["forceAnswer"] == true {
        tools.clear()
    }
}
fn plan(service: &Service, chat: &ChatService, j: &Value, worker: Option<&str>) -> R<Value> {
    let _slot = chat
        .scheduler
        .acquire(Task::Reply, Duration::from_secs(90))?;
    let root = service.chat_root()?;
    let online = j["offline"] != true && !crate::local_ai::offline(&root);
    let mut tools = vec![
        "report",
        "calc",
        "taskmgr",
        "notepad",
        "cmd",
        "powershell",
        "command",
        "readFile",
        "listFiles",
        "patch",
        "desktop",
        "review",
        "parallel",
    ];
    if online {
        tools.extend(["search", "readWeb", "browser"])
    }
    if !j["backup"].is_null() {
        tools.push("undo")
    }
    let mut catalog = actions::catalog();
    if !online {
        catalog["servers"] = json!([])
    }
    if !catalog["skills"].as_array().unwrap().is_empty() {
        tools.push("skill")
    }
    if online && !catalog["servers"].as_array().unwrap().is_empty() {
        tools.push("mcp")
    }
    restrict_repeats(j, &mut tools);
    if j["skipFile"] == true {
        tools.retain(|k| *k != "readFile")
    }
    if worker.is_some() {
        tools.clear()
    }
    let recovery = retry_policy(j);
    if recovery == "unavailable" {
        tools.retain(|v| {
            !matches!(
                *v,
                "search" | "command" | "browser" | "mcp" | "cmd" | "powershell"
            )
        })
    }
    if j["avoid"] == "answer" {
        tools.clear()
    } else if let Some(skip) = j["avoid"].as_str() {
        tools.retain(|v| *v != skip)
    }
    let mut document = json!({});
    if j["provider"] == "codex" {
        document["brain"]["config"]["model"] =
            service.status()?["document"]["brain"]["config"]["model"].clone();
    }
    bridge(
        service,
        json!({"action":"agentPlan","tools":tools,"catalog":catalog,"binding":j["binding"],"worker":worker.is_some(),"prompt":worker.unwrap_or(s(&j["input"])),"recovery":j["avoid"],"networkStatus":recovery,"correction":if tools.is_empty()&&worker.is_none(){json!("不要再调用工具，使用已有结果直接回答，明确列出无法核实的内容。")}else{j["correction"].clone()},"checkpoint":j["checkpoint"],"steps":j["steps"],"history":j["history"],"pinned":j["model"],"document":document}),
    )
}
fn drive(service: &Service, chat: &ChatService, mut approved: Option<Value>) -> R<()> {
    let root = service.chat_root()?;
    let start = Instant::now();
    let mut count = 0;
    loop {
        let mut a = lock(chat)?;
        a.check()?;
        if count >= 32 || start.elapsed() > Duration::from_secs(1200) {
            return Err("已到本批执行预算，核对后可继续。".into());
        }
        let j = a.job.clone();
        let p = if let Some(p) = approved.take() {
            p
        } else {
            drop(a);
            let mut p = plan(service, chat, &j, None)?;
            a = lock(chat)?;
            a.check()?;
            if a.job["input"] != j["input"] || a.job["offline"] != j["offline"] {
                continue;
            }
            a.job["model"] = p["model"].clone();
            a.job["size"] = p["size"].clone();
            let k = s(&p["proposal"]).to_owned();
            if k == "checkpoint" {
                a.job["checkpoint"] = p["checkpoint"].clone();
                a.persist()?;
                continue;
            }
            diagnostics::decision(&mut a.job, &k);
            let steps = j["steps"].as_array().unwrap();
            if k == "answer"
                && j["verified"] != true
                && steps.iter().any(|v| v["ok"] == false || web(s(&v["id"])))
            {
                a.job["verified"] = json!(true);
                a.job["correction"]=json!("提交前核对：逐项对照用户要求与本轮成功结果。如缺本机实测配置且用户需要它，选 report；不要猜测路径。失败步骤无法补救则在答复开头说明未完成项。引用第三方来源时明确为第三方，不声称官方证实。已满足则直接 answer。");
                a.persist()?;
                continue;
            }
            if k == "answer" || k == "none" {
                a.job["state"] = json!("saving");
                a.persist()?;
                drop(a);
                let reply = if k == "none" {
                    let response = reply_text(service, chat, s(&j["input"]), true)?;
                    s(&response["reply"]).to_string()
                } else {
                    let (answer, _) = diagnostics::finish(&j, s(&p["answer"]));
                    record_pc_turn(
                        service,
                        json!({"session":j["session"],"input":j["input"],"reply":answer}),
                    )?;
                    answer
                };
                a = lock(chat)?;
                a.job["state"] = json!("done");
                a.job["reply"] = json!(reply);
                a.job["note"] = json!(diagnostics::finish(&j, "").1);
                return a.persist();
            }
            let arg = s(&p["command"]);
            if arg.len() > 32000
                || arg.chars().any(|c| {
                    c.is_control() || matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}')
                })
            {
                return Err("参数不可审阅".into());
            }
            if k == "readFile"
                && (!Path::new(arg).is_absolute()
                    || arg.contains("://")
                    || steps
                        .iter()
                        .any(|v| v["id"] == "readFile" && v["ok"] == false && v["command"] == arg))
            {
                a.job["skipFile"] = json!(true);
                a.job["correction"]=json!("文件参数无效或已读取失败，不猜路径。硬件实测选 report，网址选 readWeb，确需用户文件时请用户提供具体路径。");
                a.persist()?;
                continue;
            }
            a.job["correction"] = Value::Null;
            a.job["skipFile"] = Value::Null;
            if k == "patch" || k == "undo" {
                p["preview"] = actions::preview(arg, k == "undo", &j)?;
            }
            if k == "command" {
                pc_tools::validated_command(s(&p["command"]))?;
            }
            if repeated_web(&j, &k, s(&p["command"])) {
                a.job["avoid"] = if j["avoid"].is_string() {
                    json!("answer")
                } else {
                    json!(k)
                };
                a.persist()?;
                continue;
            }
            if web(&k) {
                let cfg = web_tools::settings(&root, None)?;
                p["revision"] = cfg["revision"].clone();
                p["routes"] = cfg[if k == "search" {
                    "searchLabel"
                } else {
                    "readLabel"
                }]
                .clone();
            }
            if k == "mcp" {
                p["server"] = actions::mcp_config(s(&p["command"]))?
            }
            if j["steps"]
                .as_array()
                .unwrap()
                .iter()
                .rev()
                .take(2)
                .filter(|x| x["id"] == k && x["command"] == p["command"])
                .count()
                == 2
            {
                a.job["forceAnswer"] = json!(true);
                a.persist()?;
                continue;
            }
            a.job["avoid"] = Value::Null;
            if !a.auto(&p) {
                p["nonce"] = json!(id());
                a.job["pending"] = p;
                a.job["state"] = json!("pending");
                return a.persist();
            }
            p
        };
        let k = s(&p["proposal"]);
        let arg = s(&p["command"]);
        if (web(k) || matches!(k, "browser" | "mcp"))
            && (a.web == "off" || crate::local_ai::offline(&root))
        {
            return Err("联网已关闭".into());
        }
        a.job["state"] = json!("executing");
        a.job["operation"] = p.clone();
        a.persist()?;
        let stop = a.stop.clone();
        drop(a);
        let output = match k {
            "parallel" => match parallel::prepare(service, chat, &j, arg) {
                Ok(next) => {
                    a = lock(chat)?;
                    a.check()?;
                    if a.job["input"] != j["input"] {
                        continue;
                    }
                    a.job["state"] = json!("pending");
                    a.job["pending"] = next;
                    return a.persist();
                }
                Err(e) => Err(e),
            },
            "applyBatch" => parallel::apply(&p, &stop),
            "search" | "readWeb" => {
                tauri::async_runtime::block_on(web_tools::fetch(&root, k, arg, s(&p["revision"])))
            }
            "review" => plan(service, chat, &j, Some(arg)).map(|v| json!({"text":v["answer"]})),
            "patch" | "undo"
                if actions::preview(arg, k == "undo", &j).ok().as_ref() != Some(&p["preview"]) =>
            {
                Err("审批后文件内容发生变化，未修改".into())
            }
            "command" => pc_tools::controlled(arg, &actions::home()?, &stop, 900),
            "report" | "calc" | "taskmgr" | "notepad" | "cmd" | "powershell" => {
                pc_tools::simple(service, chat, json!({"id":k,"confirmed":true}))
            }
            _ => actions::execute(k, arg, &j, &p, &stop),
        };
        let mut v = output.unwrap_or_else(|e| json!({"ok":false,"text":e}));
        a = lock(chat)?;
        if let Some(backup) = v.as_object_mut().unwrap().remove("backup") {
            a.job["backup"] = backup
        }
        if k == "search" && v["ok"] != false {
            a.job["retryFrom"] = json!(a.job["steps"].as_array().unwrap().len() + 1);
        }
        v["at"] = json!(chrono::Utc::now().timestamp_millis());
        v["approval"] = json!(if p["nonce"].is_string() {
            "manual"
        } else {
            "auto"
        });
        v["id"] = json!(k);
        v["command"] = json!(arg);
        v["ok"] = json!(v["ok"] != false);
        a.job["steps"].as_array_mut().unwrap().push(v);
        a.job["state"] = json!("planning");
        a.persist()?;
        count += 1;
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn local_agent_clear_diagnostics() {
        let tmp = tempfile::tempdir().unwrap();
        let service = Service::new(tmp.path(), json!({})).unwrap();
        let chat = ChatService::new();
        let call = |op: &str| handle(service.clone(), chat.clone(), json!({"op":op})).unwrap();
        call("status");
        {
            let mut a = lock(&chat).unwrap();
            a.job = json!({"id":"sim","state":"done","steps":[]});
            a.persist().unwrap();
        }
        assert_eq!(call("diagnostics")[0]["id"], "sim");
        call("clearDiagnostics");
        assert_eq!(call("diagnostics"), json!([]));
        assert_eq!(call("status")["job"]["id"], "sim");
    }
    #[test]
    fn local_agent_restore_revokes_approval() {
        let tmp = tempfile::tempdir().unwrap();
        let v = json!({"state":"executing","input":"sensitive","pending":{"nonce":"old"},"steps":[{"id":"calc"}],"queue":["later"]});
        write(tmp.path(), &v).unwrap();
        assert!(
            !String::from_utf8_lossy(&fs::read(tmp.path().join("agent-state.bin")).unwrap())
                .contains("sensitive")
        );
        let job = restore(tmp.path()).unwrap();
        assert_eq!(job["state"], "paused");
        assert!(job["pending"].is_null());
        assert_eq!(job["steps"], v["steps"]);
        assert_eq!(job["queue"], v["queue"]);
    }
    #[test]
    fn local_review_loop() {
        let mut tools = vec!["readWeb", "report", "review"];
        let mut j = json!({"steps":[{"id":"search","ok":false},{"id":"readWeb","ok":true},{"id":"report","ok":true},{"id":"review","ok":true}]});
        restrict_repeats(&j, &mut tools);
        assert!(!tools.contains(&"review"));
        j["decisions"] = json!(vec![json!({"tool":"readWeb"}); 12]);
        restrict_repeats(&j, &mut tools);
        assert!(tools.is_empty());
    }
    #[test]
    fn local_agent_web_recovery() {
        let mut j = json!({"steps":[{"id":"search","command":"example query","ok":false}]});
        assert!(repeated_web(&j, "search", "example  query"));
        assert_eq!(retry_policy(&j), "unavailable");
        j["steps"][0]["noMatch"] = json!(true);
        assert_eq!(retry_policy(&j), "rewrite");
        j["steps"]
            .as_array_mut()
            .unwrap()
            .push(json!({"id":"search","command":"example","ok":false,"noMatch":true}));
        assert_eq!(retry_policy(&j), "unavailable");
        j["retryFrom"] = json!(2);
        assert_eq!(retry_policy(&j), "");
        assert!(!repeated_web(&j, "search", "example"));
    }
    #[test]
    fn local_agent_delegation() {
        let mut a = State {
            delegate: true,
            web: "auto".into(),
            job: json!({"steps":[],"provider":"ollama","input":"DeepSeek 参数"}),
            ..Default::default()
        };
        let auto =
            |a: &State, k: &str| a.auto(&json!({"proposal":k,"command":"https://example.org"}));
        for k in [
            "command", "patch", "mcp", "desktop", "cmd", "readFile", "undo",
        ] {
            assert!(!auto(&a, k))
        }
        let search = |q: &str| json!({"proposal":"search","command":q});
        assert!(a.auto(&search("DeepSeek 参数")) && auto(&a, "report"));
        assert!(!a.auto(&search("me@example.com")));
        assert!(!a.auto(&search("token abc")));
        assert!(basic_query("Get-Date"));
        assert!(!basic_query("Get-Date; Write-Output 1"));
        assert!(!basic_query("Get-Content private.txt"));
        a.job["steps"] = json!([{"id":"search","ok":true,"command":"DeepSeek 参数","links":["https://example.org"]}]);
        assert!(repeated_web(&a.job, "search", "DeepSeek  参数"));
        assert!(!repeated_web(&a.job, "search", "DeepSeek 显存"));
        assert!(a.auto(&search("DeepSeek")));
        assert!(!a.auto(&search("private data")));
        a.web = "off".into();
        assert!(!a.auto(&search("DeepSeek")));
        a.web = "auto".into();
        a.job["provider"] = json!("deepseek");
        assert!(!auto(&a, "report"));
        a.job["provider"] = json!("ollama");
        assert!(auto(&a, "report") && !auto(&a, "search") && auto(&a, "readWeb"));
        assert!(!a.auto(&json!({"proposal":"readWeb","command":"https://other.example"})));
    }
    #[test]
    fn local_agent_patch_undo() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("demo.txt");
        fs::write(&path, "abc").unwrap();
        let exec = |k: &str, arg: &str, j: &Value| {
            actions::execute(k, arg, j, &Value::Null, &AtomicBool::new(false))
        };
        let output = exec(
            "patch",
            &json!({"path":path,"before":"b","after":"B"}).to_string(),
            &Value::Null,
        )
        .unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "aBc");
        fs::write(&path, "external").unwrap();
        assert!(exec("undo", path.to_str().unwrap(), &output).is_err());
        fs::write(&path, "aBc").unwrap();
        exec("undo", path.to_str().unwrap(), &output).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "abc");
    }
}
