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
#[path = "agent_workspace.rs"]
pub(crate) mod workspace;
type R<T> = Result<T, String>;
#[derive(Default)]
struct State {
    live: Value,
    committing: bool,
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
    !query.trim().is_empty()
        && query.chars().count() <= 120
        && query
            .chars()
            .all(|c| c.is_alphanumeric() || " .-+()_".contains(c))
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
            "api_key",
            "api-key",
            "authorization",
            "验证码",
            "银行卡",
            "护照",
            "私钥",
            "access key",
            "bearer ",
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
// Only delegate known search routes with one decoded query, never arbitrary URL parameters.
fn browser_query(arg: &str) -> Option<String> {
    let url = web_tools::page_url(arg).ok()?;
    if url.fragment().is_some() {
        return None;
    }
    let key = match (url.domain()?, url.path()) {
        (
            "www.google.com" | "google.com" | "www.bing.com" | "bing.com" | "cn.bing.com",
            "/search",
        )
        | ("duckduckgo.com" | "www.duckduckgo.com", "/")
        | ("search.brave.com", "/search") => "q",
        ("www.baidu.com" | "baidu.com", "/s") => "wd",
        _ => return None,
    };
    let mut pairs = url.query_pairs();
    let (name, value) = pairs.next()?;
    (name == key && pairs.next().is_none()).then(|| value.into_owned())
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
        v["note"] = json!(if v["commitAt"].is_i64() {
            "答复已生成，继续时将完成保存，不会重新执行任务。"
        } else if uncertain {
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
        json!({"llmRevision":companion_llm::revision(),"job":j,"busy":self.running,"grants":self.grants,"delegate":self.delegate,"web":self.web})
    }
    fn auto(&self, p: &Value) -> bool {
        let k = s(&p["proposal"]);
        let steps = self.job["steps"].as_array().unwrap();
        let arg = s(&p["command"]);
        let local = self.job["provider"] == "ollama";

        if k == "searchProject" {
            return local && self.delegate && public_query(arg);
        }
        if web(k) || k == "browser" {
            if self.web != "auto" || self.job["offline"] == true {
                return false;
            }
            let input = s(&self.job["input"]).to_lowercase();
            let safe_search = |query: &str| {
                public_query(query)
                    && !query.split_whitespace().any(|w| {
                        w.len() >= 16
                            && w.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
                            && w.bytes().any(|b| b.is_ascii_digit())
                    })
                    && (steps.iter().all(|v| {
                        matches!(s(&v["id"]), "calc" | "taskmgr" | "notepad")
                            || (v["id"] == "search"
                                && public_query(s(&v["command"]))
                                && v["ok"] == false)
                    }) || query
                        .split_whitespace()
                        .all(|w| input.contains(&w.to_lowercase())))
            };
            if k == "search" {
                return safe_search(arg);
            }
            if k == "browser" {
                if let Some(query) = browser_query(arg) {
                    return safe_search(&query);
                }
                // A normal browser can carry login cookies. Only open an explicitly supplied URL.
                return web_tools::page_url(arg)
                    .is_ok_and(|url| url.query().is_none() && url.fragment().is_none())
                    && s(&self.job["input"])
                        .split_whitespace()
                        .any(|word| word == arg);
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
pub(super) fn reply_stop(chat:&ChatService,id:Option<&str>) -> R<Option<Arc<AtomicBool>>> {
    if id.is_none() { return Ok(None); }
    let a=lock(chat)?;
    a.check()?;
    Ok(Some(a.stop.clone()))
}
pub(super) fn begin_save(chat:&ChatService,id:Option<&str>) -> R<()> {
    if id.is_some() {
        let mut a=lock(chat)?;
        a.check()?;
        a.committing=true;
    }
    Ok(())
}
pub(super) fn progress(chat:&ChatService,id:Option<&str>,frame:Value) -> R<()> {
    let Some(id)=id else {return Ok(())};
    let mut a=lock(chat)?;
    if a.job["id"]!=id || a.stop.load(Ordering::Acquire) {return Err("已停止生成，未保存未完成的答复。".into());}
    if frame["heartbeat"]==true {
        a.live["ms"]=frame["ms"].clone();
    } else {
        if frame["diagnostic"].is_string(){a.job["generation"]=frame["diagnostic"].clone();}
        a.live=frame;
    }
    Ok(())
}
pub(super) fn memory_status(chat:&ChatService,id:Option<&str>,result:R<()>) {
    let Some(id)=id else {return};
    if let Ok(mut a)=lock(chat) {
        if a.job["id"]==id {
            let note=match result {
                Ok(())=>"后台整理完成".to_owned(),
                Err(e) if e.starts_with("本地模型输出未通过陪伴数据校验")=>e,
                Err(_)=>"后台整理未完成，答复已保留".to_owned()
            };
            a.job["memoryStatus"]=json!(note);
            let _=a.persist();
        }
    }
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
        workspace::migrate(&root, &service.status()?["document"])?;
        workspace::archive(&root, None)?;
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
        let mut view=a.view();
        view["waitingFor"]=json!(chat.scheduler.reply_blocker());
        if a.running {view["live"]=a.live.clone();}
        view["canStopReply"]=json!(a.job["provider"]=="ollama" && !a.committing && !a.job["commitAt"].is_i64());
        return Ok(view);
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
        if !a.running || a.committing || (a.job["state"] == "saving" && (a.job["provider"]!="ollama" || a.job["commitAt"].is_i64())) {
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
        a.job["queue"]
            .as_array_mut()
            .unwrap()
            .push(json!({"input":input,"thread":workspace::thread(&root)}));
        a.persist()?;
        return Ok(a.view());
    }
    if op == "append" && a.job["commitAt"].is_i64() {
        return Err("请先继续保存上次答复，或将新要求加入队列。".into());
    }
    if op == "append" && a.job.is_object() && a.job["state"] != "done" && a.job["state"] != "saving"
    {
        let updated = format!("{}\n补充要求：{}", s(&a.job["input"]), input);
        if updated.chars().count() > 12000 {
            return Err("补充内容过长".into());
        }
        a.job["retryFrom"] = json!(a.job["steps"].as_array().unwrap().len());
        new_round(&mut a.job);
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
            bind_legacy_queue(&mut queue, s(&a.job["thread"]));
            let (prompt, thread) = if op == "next" {
                if queue.is_empty() {
                    return Err("队列为空".into());
                }
                let entry = queue.remove(0);
                (entry["input"].clone(), s(&entry["thread"]).to_owned())
            } else {
                (json!(input), workspace::thread(&root))
            };
            let cfg = companion_llm::load(&root);
            let session = pet_session("");
            let view = service.status()?;
            workspace::migrate(&root, &view["document"])?;
            let ids = workspace::messages(&root, &thread)?;
            let history: Vec<_> = view["document"]["conversations"]
                .as_array()
                .into_iter()
                .flatten()
                .filter(|v| v["session"] == session && ids.contains(s(&v["id"])))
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
            a.job = json!({"id":id(),"session":session,"thread":thread,"provider":cfg.provider,"binding":binding(&cfg),"input":prompt,"steps":[],"queue":queue,"history":history,"backup":backup,"offline":a.web=="off"});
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
                } else if web(k) || k == "browser" {
                    a.web = "auto".into()
                }
            }
            approved = Some(p);
        }
        "resume" | "append" if a.job.is_object() && a.job["state"] != "done" => {}
        _ => return Err("任务状态已改变".into()),
    }
    if matches!(op, "resume" | "append") {
        // A manual resume may follow a window or hardware setting change.
        if op == "resume" && a.job["commitAt"].is_null() {
            a.job["size"] = Value::Null;
        }
        new_round(&mut a.job);
        a.job["retryFrom"] = json!(a.job["steps"].as_array().map_or(0, Vec::len));
        a.job["avoid"] = Value::Null;
    }
    a.stop = Default::default();
    a.live=Value::Null;
    a.committing=false;
    a.job["generation"]=Value::Null;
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

fn bind_legacy_queue(queue: &mut [Value], thread: &str) {
    for item in queue.iter_mut().filter(|v| v.is_string()) {
        *item = json!({"input":item,"thread":thread})
    }
}
fn add_usage(job: &mut Value, u: &Value) {
    if let (Some(input), Some(output)) = (u["input"].as_u64(), u["output"].as_u64()) {
        for (k, n) in [
            ("input", input),
            ("output", output),
            ("calls", u["calls"].as_u64().unwrap_or(1)),
        ] {
            job["usage"][k] = json!(job["usage"][k]
                .as_u64()
                .unwrap_or_default()
                .saturating_add(n))
        }
    }
}
fn new_round(j: &mut Value) {
    // Resume and append keep the same task identity and completed operations.
    j["blocked"] = json!(0);
    j["verified"] = json!(false);
    j["skipFile"] = Value::Null;
}
fn current_steps(j: &Value) -> &[Value] {
    j["steps"].as_array().unwrap()
}
fn reuse_page(j: &Value, k: &str, arg: &str) -> bool {
    if k != "browser" || s(&j["input"]).contains(arg) {
        return false;
    }
    let Ok(url) = web_tools::page_url(arg) else {
        return false;
    };
    current_steps(j).iter().any(|v| {
        v["id"] == "readWeb"
            && v["ok"] == true
            && web_tools::page_url(s(&v["command"])).is_ok_and(|old| old == url)
    })
}
fn duplicate(j: &Value, k: &str, arg: &str) -> bool {
    if web(k) {
        return repeated_web(j, k, arg);
    }
    for prev in current_steps(j).iter().rev() {
        let id = s(&prev["id"]);
        let old = s(&prev["command"]);
        if (id == k || (id == "applyBatch" && k == "parallel"))
            && (arg == old
                || match k {
                    "browser" => web_tools::page_url(arg)
                        .ok()
                        .is_some_and(|url| web_tools::page_url(old).ok() == Some(url)),
                    "desktop" | "patch" | "mcp" | "parallel" => serde_json::from_str::<Value>(arg)
                        .ok()
                        .is_some_and(|v| serde_json::from_str::<Value>(old).ok() == Some(v)),
                    "report" | "calc" | "notepad" | "taskmgr" | "cmd" | "powershell" => true,
                    _ => false,
                })
        {
            return true;
        }
        // A mutation can make another inspection or verification necessary.
        if prev["ok"] == true
            && matches!(
                id,
                "patch" | "undo" | "applyBatch" | "desktop" | "command" | "mcp"
            )
            && matches!(
                k,
                "readFile" | "listFiles" | "command" | "desktop" | "patch" | "undo"
            )
        {
            break;
        }
    }
    false
}
fn restrict_repeats(j: &Value, tools: &mut Vec<&str>) {
    let steps = current_steps(j);
    if steps.iter().any(|s| s["id"] == "review") {
        tools.retain(|k| *k != "review")
    }
    if j["blocked"].as_u64().unwrap_or_default() >= 3 {
        tools.clear()
    }
}
fn plan(service: &Service, chat: &ChatService, j: &Value, worker: Option<&str>) -> R<Value> {
    let stop = lock(chat)?.stop.clone();
    let _slot = chat.scheduler.reply(Some(&stop))?;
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
    if j["provider"] == "ollama" {
        let p = workspace::profile(&root)?;
        if !s(&p["project"]).is_empty() {
            tools.push("searchProject")
        }
        tools.retain(|k| workspace::enabled(&p, k));
        if !workspace::enabled(&p, "skill") {
            catalog["skills"] = json!([])
        }
        if !workspace::enabled(&p, "mcp") {
            catalog["servers"] = json!([])
        }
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
    bridge_progress(
        service,
        json!({"action":"agentPlan","thread":j["thread"],"tools":tools,"catalog":catalog,"binding":j["binding"],"worker":worker.is_some(),"prompt":worker.unwrap_or(s(&j["input"])),"recovery":j["avoid"],"networkStatus":recovery,"correction":if tools.is_empty()&&worker.is_none(){json!("不要再调用工具，使用已有结果直接回答，明确列出无法核实的内容。")}else{j["correction"].clone()},"checkpoint":j["checkpoint"],"tokenScale":j["tokenScale"],"windowLimit":j["size"],"steps":j["steps"],"history":j["history"],"pinned":j["model"],"document":document}),
        |frame| progress(chat,j["id"].as_str(),frame), None,
    )
}
fn finish_saved_turn(service: &Service, a: &mut State) -> R<()> {
    let job = &mut a.job;
    let tid = s(&job["id"]).to_owned();
    let turn = save_pc_turn(
        service,
        job,
        &tid,
        job["commitAt"].as_i64().ok_or("缺少保存时间")?,
    )?;
    job["userId"] = json!(format!("{tid}-0"));
    job["replyId"] = json!(format!("{tid}-1"));
    job["parts"] = turn["parts"].clone();
    workspace::archive(&a.root, Some(job))?;
    job["state"] = json!("done");
    job["note"] = json!(diagnostics::finish(job, "").1);
    let at = job.as_object_mut().unwrap().remove("commitAt").unwrap();
    if let Err(e) = a.persist() {
        a.job["commitAt"] = at;
        return Err(e);
    }
    Ok(())
}
fn drive(service: &Service, chat: &ChatService, mut approved: Option<Value>) -> R<()> {
    let root = service.chat_root()?;
    let start = Instant::now();
    let mut count = 0;
    loop {
        let mut a = lock(chat)?;
        a.check()?;
        if a.job["commitAt"].is_i64() {
            a.live=Value::Null;
            a.job["state"] = json!("saving");
            return finish_saved_turn(service, &mut a);
        }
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
            a.live=Value::Null;
            a.check()?;
            if a.job["input"] != j["input"] || a.job["offline"] != j["offline"] {
                continue;
            }
            add_usage(&mut a.job, &p["usage"]);
            a.job["model"] = p["model"].clone();
            a.job["size"] = p["size"].clone();
            if p["tokenScale"].is_number() {
                a.job["tokenScale"] = p["tokenScale"].clone();
            }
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
                a.live=Value::Null;
                a.job["state"] = json!("saving");
                if k == "answer" {
                    a.job["reply"] = json!(diagnostics::finish(&j, s(&p["answer"])).0);
                    a.job["commitAt"] = json!(chrono::Utc::now().timestamp_millis());
                    a.persist()?;
                    return finish_saved_turn(service, &mut a);
                }
                a.persist()?;
                drop(a);
                let response = bound_reply(
                    service,
                    chat,
                    s(&j["input"]),
                    true,
                    Some(&j["binding"]),
                    Some(s(&j["thread"])),
                    j["checkpoint"]["text"].as_str(),
                    p["size"].as_u64(),
                    j["id"].as_str(),
                )?;
                a = lock(chat)?;
                a.live=Value::Null;
                add_usage(&mut a.job, &response["usage"]);
                a.job["userId"] = response["userId"].clone();
                a.job["replyId"] = response["replyId"].clone();
                a.job["parts"] = response["parts"].clone();
                if workspace::archive(&root, Some(&a.job)).is_err() {
                    a.job["diagnosticError"] = json!(true)
                }
                a.job["state"] = json!("done");
                a.job["reply"] = response["reply"].clone();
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
            if duplicate(&j, &k, arg) || (a.web == "auto" && reuse_page(&j, &k, arg)) {
                a.job["blocked"] = json!(j["blocked"].as_u64().unwrap_or_default() + 1);
                a.job["avoid"] = json!(k);
                a.job["correction"]=json!("已跳过相同操作。复用已成功的结果，失败时根据原因更换方案。没有新信息则直接回答并列出限制。");
                a.persist()?;
                continue;
            }
            if k == "readFile" && (!Path::new(arg).is_absolute() || arg.contains("://")) {
                a.job["blocked"] = json!(j["blocked"].as_u64().unwrap_or_default() + 1);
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
        if j["provider"] == "ollama" && !workspace::enabled(&workspace::profile(&root)?, k) {
            return Err("该工具已在本地 AI 授权中心停用".into());
        }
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
            "searchProject" if j["provider"] == "ollama" => workspace::search(&root, arg, &stop),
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
        a.job["blocked"] = json!(0);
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
    fn interrupted_index_write_replays_without_duplicate_turns() {
        let dir = tempfile::tempdir().unwrap();
        let service = Service::new(dir.path(), json!({})).unwrap();
        let root = service.chat_root().unwrap();
        let marker = root.join("conversation-index.bin");
        fs::create_dir(&marker).unwrap();
        let mut state = State {
            root: root.clone(),
            job: json!({"state":"saving","id":id(),"session":pet_session(""),"thread":"a","input":"a".repeat(9000),"reply":"完成","steps":[],"commitAt":chrono::Utc::now().timestamp_millis()}),
            ..Default::default()
        };
        state.persist().unwrap();
        assert!(finish_saved_turn(&service, &mut state).is_err());
        fs::remove_dir(marker).unwrap();
        state.job = restore(&root).unwrap();
        assert!(state.job["commitAt"].is_i64());
        finish_saved_turn(&service, &mut state).unwrap();
        assert_eq!(
            service.status().unwrap()["document"]["conversations"]
                .as_array()
                .unwrap()
                .len(),
            3
        );
        assert_eq!(workspace::messages(&root, "a").unwrap().len(), 3);
        assert_eq!(restore(&root).unwrap()["state"], "done");
    }
    #[test]
    fn queued_messages_keep_their_thread() {
        let mut q = vec![json!("old"), json!({"input":"new","thread":"b"})];
        bind_legacy_queue(&mut q, "a");
        bind_legacy_queue(&mut q, "c");
        assert_eq!(
            q,
            vec![
                json!({"input":"old","thread":"a"}),
                json!({"input":"new","thread":"b"})
            ]
        );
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
        j["blocked"] = json!(3);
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
        assert!(!a.auto(&search("longCode123456789abc")));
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
    fn browser_approval_scope() {
        let mut a = State {
            delegate: true,
            web: "auto".into(),
            job: json!({"input":"查询 GPU 参数","steps":[]}),
            ..Default::default()
        };
        let open = |a: &State, url: &str| a.auto(&json!({"proposal":"browser","command":url}));
        let url = "https://www.bing.com/search?q=GPU+%E5%8F%82%E6%95%B0";
        assert!(open(&a, url));
        for bad in [
            "https://www.bing.com.evil.org/search?q=test",
            "https://www.google.com/search?q=token%20abc",
            "https://www.google.com/search?q=test&url=abc",
            "https://example.org/login",
            "http://www.bing.com/search?q=test",
        ] {
            assert!(!open(&a, bad))
        }
        a.job["steps"] = json!([{"id":"search","command":"GPU","ok":false}]);
        assert!(open(&a, "https://www.baidu.com/s?wd=GPU+requirements"));
        a.job["steps"] = json!([{"id":"readFile","ok":true}]);
        assert!(!open(&a, "https://duckduckgo.com/?q=private"));
        assert!(open(&a, url));
        for mode in ["ask", "off"] {
            a.web = mode.into();
            assert!(!open(&a, url))
        }
    }
    #[test]
    fn usage_is_reported_only() {
        let mut j = json!({});
        add_usage(&mut j, &Value::Null);
        assert!(j["usage"].is_null());
        for _ in 0..2 {
            add_usage(&mut j, &json!({"input":9,"output":4}))
        }
        assert_eq!(j["usage"], json!({"input":18,"output":8,"calls":2}));
    }
    #[test]
    fn duplicate_actions() {
        let mut j = json!({"steps":[{"id":"browser","command":"https://example.org","ok":true},{"id":"desktop","ok":false,"command":r#"{"op":"ocr","name":"bar"}"#}]});
        let mut page =
            json!({"steps":[{"id":"readWeb","command":"https://example.org/page","ok":true}]});
        assert!(reuse_page(&page, "browser", "https://example.org/page"));
        assert!(!reuse_page(&page, "browser", "https://example.org/other"));
        page["input"] = json!("打开 https://example.org/page");
        assert!(!reuse_page(&page, "browser", "https://example.org/page"));
        assert!(duplicate(&j, "browser", "https://example.org/"));
        assert!(duplicate(&j, "desktop", r#"{"name":"bar", "op":"ocr"}"#));
        assert!(!duplicate(&j, "desktop", r#"{"name":"other","op":"ocr"}"#));
        new_round(&mut j);
        assert!(duplicate(&j, "browser", "https://example.org/"));
        j["steps"]
            .as_array_mut()
            .unwrap()
            .push(json!({"id":"command","command":"test","ok":false}));
        assert!(duplicate(&j, "command", "test"));
        j["steps"]
            .as_array_mut()
            .unwrap()
            .push(json!({"id":"patch","ok":true}));
        assert!(!duplicate(&j, "command", "test"));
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
    #[test]
    fn live_progress_stops_before_commit_and_never_persists_thoughts() {
        let chat = ChatService::new();
        {
            let mut a=lock(&chat).unwrap();
            a.job=json!({"id":"job","state":"saving"});
        }
        progress(&chat,Some("job"),json!({"phase":"正在思考","fragments":4250})).unwrap();
        progress(&chat,Some("job"),json!({"heartbeat":true,"ms":201000})).unwrap();
        let a=lock(&chat).unwrap();
        assert_eq!(a.live["fragments"],4250);
        assert_eq!(a.live["ms"],201000);
        assert!(a.job.get("live").is_none());
        a.stop.store(true,Ordering::Release);
        drop(a);
        assert!(progress(&chat,Some("job"),json!({"heartbeat":true})).is_err());
        assert!(begin_save(&chat,Some("job")).is_err());
    }

}
