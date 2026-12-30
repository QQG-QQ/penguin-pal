use super::*;
const FILE: &str = "local-workspace.bin";
fn read(root: &Path) -> R<Value> {
    let bytes = match fs::read(root.join(FILE)) {
        Ok(v) => v,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            return Ok(
                json!({"current":{"prompt":"","project":"","instructions":"","disabled":[]},"history":[],"revision":""}),
            )
        }
        Err(_) => return Err("无法读取本地 AI 配置".into()),
    };
    serde_json::from_slice(&dpapi::unprotect(&bytes).ok_or("本地 AI 配置解密失败")?)
        .map_err(|_| "本地 AI 配置损坏".into())
}
pub(crate) fn profile(root: &Path) -> R<Value> {
    Ok(read(root)?["current"].clone())
}
pub(super) fn enabled(p: &Value, k: &str) -> bool {
    let group = match k {
        "search" | "readWeb" | "browser" => "web",
        "cmd" | "command" | "powershell" => "shell",
        "readFile" | "listFiles" | "searchProject" => "files",
        "patch" | "undo" | "parallel" | "applyBatch" => "edit",
        "report" | "notepad" | "calc" | "taskmgr" | "desktop" => "desktop",
        _ => k,
    };
    !p["disabled"]
        .as_array()
        .is_some_and(|groups| groups.iter().any(|v| v == group))
}
pub(crate) fn prompt(p: &Value) -> String {
    ["prompt", "project", "instructions"]
        .iter()
        .zip(["偏好", "项目目录", "项目要求"])
        .filter_map(|(key, label)| {
            let value = s(&p[*key]).trim();
            (!value.is_empty()).then(|| format!("{label}：{value}\n"))
        })
        .collect()
}
fn change(root: &Path, mut db: Value, data: &Value) -> R<Value> {
    if data["revision"] != db["revision"] {
        return Err("配置已更改，请刷新后重试".into());
    }
    let next = if let Some(key) = data["restore"].as_str() {
        db["history"]
            .as_array()
            .unwrap()
            .iter()
            .find(|v| v["id"] == key)
            .ok_or("备份已过期")?["profile"]
            .clone()
    } else {
        data["current"].clone()
    };
    for (k, max) in [("prompt", 1000), ("project", 400), ("instructions", 1000)] {
        if !next[k].as_str().is_some_and(|v| v.chars().count() <= max) {
            return Err("本地配置字段无效或过长".into());
        }
    }
    if !next["disabled"].as_array().is_some_and(|a| {
        a.len() <= 8
            && a.iter().all(|v| {
                matches!(
                    s(v),
                    "shell" | "web" | "files" | "edit" | "desktop" | "skill" | "mcp" | "review"
                )
            })
    }) {
        return Err("工具设置无效".into());
    }
    if next == db["current"] {
        return Ok(db);
    }
    let old = json!({"id":id(),"at":chrono::Utc::now().timestamp_millis(),"profile":db["current"]});
    let history = db["history"].as_array_mut().unwrap();
    history.insert(0, old);
    history.truncate(15);
    db["current"] = next;
    db["revision"] = json!(id());
    let blob = dpapi::protect(&serde_json::to_vec(&db).map_err(|_| "无法编码配置")?)
        .ok_or("无法加密配置")?;
    let mut tmp = tempfile::NamedTempFile::new_in(root).map_err(|_| "无法建立配置")?;
    tmp.write_all(&blob).map_err(|_| "无法写入配置")?;
    tmp.persist(root.join(FILE)).map_err(|_| "无法保存配置")?;
    Ok(db)
}
pub(crate) fn thread(root: &Path) -> String {
    fs::read_to_string(root.join("local-thread")).unwrap_or_default()
}
const INDEX: &str = "conversation-index.bin";
static INDEX_LOCK: Mutex<()> = Mutex::new(());
fn read_index(root: &Path) -> R<Vec<Value>> {
    match fs::read(root.join(INDEX)){
  Ok(b)=>serde_json::from_slice(&dpapi::unprotect(&b).ok_or("无法解密会话索引")?).map_err(|_|"会话索引格式错误".into()),
  Err(e) if e.kind()==std::io::ErrorKind::NotFound=>Ok(diagnostics::read(root)?.into_iter().filter(|v|v["userId"].is_string()&&v["replyId"].is_string()).map(|v|json!({"id":v["id"],"provider":v["provider"],"thread":v["thread"],"model":v["model"],"userId":v["userId"],"replyId":v["replyId"],"at":v["at"],"state":"done","events":[]})).collect()),
  _=>Err("无法读取会话索引".into())
 }
}
fn write_index(root: &Path, index: &[Value]) -> R<()> {
    let bytes = dpapi::protect(&serde_json::to_vec(index).map_err(|_| "无法编码会话索引")?)
        .ok_or("无法加密会话索引")?;
    let mut file = tempfile::NamedTempFile::new_in(root).map_err(|_| "无法创建会话索引")?;
    file.write_all(&bytes).map_err(|_| "无法写入会话索引")?;
    file.persist(root.join(INDEX))
        .map_err(|_| "无法保存会话索引")?;
    Ok(())
}
// 1.9.4 had a single pet timeline and no message IDs in its diagnostics.
// Snapshot it before recording the first new turn, never infer threads later.
pub(crate) fn migrate(root: &Path, doc: &Value) -> R<()> {
    let _guard = INDEX_LOCK.lock().map_err(|_| "会话索引忙")?;
    if root
        .join(INDEX)
        .try_exists()
        .map_err(|_| "无法读取会话索引")?
    {
        return Ok(());
    }
    let mut index = read_index(root)?;
    let linked: std::collections::HashSet<String> = index
        .iter()
        .flat_map(|j| [&j["userId"], &j["replyId"]])
        .filter_map(|v| v.as_str().map(str::to_owned))
        .collect();
    let mut pending = None;
    let session = pet_session("");
    let Some(rows) = doc["conversations"].as_array() else {
        return Ok(());
    };
    for m in rows.iter().filter(|m| m["session"] == session) {
        let Some(mid) = m["id"].as_str().filter(|id| !id.is_empty()) else {
            continue;
        };
        if linked.contains(mid) {
            pending = None;
            continue;
        }
        if !matches!(s(&m["role"]), "user" | "assistant") {
            continue;
        }
        if m["role"] == "assistant" {
            if let Some(i) = pending.take() {
                let row: &mut Value = &mut index[i];
                row["replyId"] = json!(mid);
                continue;
            }
        }
        let user = m["role"] == "user";
        pending = user.then_some(index.len());
        index.push(json!({"id":format!("legacy-{mid}"),"thread":"","model":"历史对话","userId":user.then_some(mid),"replyId":(!user).then_some(mid),"at":m["at"],"state":"done","events":[]}));
    }
    index.sort_by_key(|j| std::cmp::Reverse(j["at"].as_u64().unwrap_or_default()));
    write_index(root, &index)
}
pub(crate) fn archive(root: &Path, job: Option<&Value>) -> R<()> {
    let _guard = INDEX_LOCK.lock().map_err(|_| "会话索引忙")?;
    let mut index = read_index(root)?;
    if let Some(j) = job {
        if !j["userId"].is_string() || !j["replyId"].is_string() {
            return Err("缺少消息编号".into());
        }
        index.retain(|v| v["id"] != j["id"]);
        index.insert(0,json!({"id":j["id"],"provider":j["provider"],"parts":j["parts"],"thread":j["thread"],"model":j["model"],"userId":j["userId"],"replyId":j["replyId"],"at":chrono::Utc::now().timestamp_millis(),"state":"done","events":[]}));
    }
    write_index(root, &index)
}
pub(crate) fn messages(root: &Path, thread: &str) -> R<std::collections::HashSet<String>> {
    let _guard = INDEX_LOCK.lock().map_err(|_| "会话索引忙")?;
    Ok(read_index(root)?
        .into_iter()
        .filter(|v| v["thread"].is_string() && s(&v["thread"]) == thread)
        .flat_map(|v| {
            let mut ids = vec![v["userId"].clone(), v["replyId"].clone()];
            ids.extend(
                v["parts"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|p| p["id"].clone()),
            );
            ids
        })
        .filter_map(|v| v.as_str().map(str::to_owned))
        .collect())
}
pub(crate) fn restrict_document(
    root: &Path,
    c: &companion_llm::LlmConfig,
    req: &mut Value,
) -> R<()> {
    let group = req["thread"]
        .as_str()
        .map(str::to_owned)
        .unwrap_or_else(|| thread(root));
    migrate(root, &req["document"])?;
    let ids = messages(root, &group)?;
    let doc = &mut req["document"];
    if let Some(rows) = doc["conversations"].as_array_mut() {
        rows.retain(|m| ids.contains(s(&m["id"])))
    }
    if c.provider != "ollama" || !group.is_empty() {
        if let Some(d) = doc.as_object_mut() {
            d.remove("memories");
            d.remove("social");
            if let Some(brain) = d.get_mut("brain").and_then(Value::as_object_mut) {
                brain.retain(|key, _| key == "config")
            }
        }
        for key in ["workDigest", "tendency", "habit", "reflections", "visualContext"] {
            req.as_object_mut().unwrap().remove(key);
        }
        if !group.is_empty() {
            req.as_object_mut().unwrap().remove("worldDigest");
        }
    }
    Ok(())
}
pub(super) fn search(root: &Path, arg: &str, stop: &AtomicBool) -> R<Value> {
    let config = profile(root)?;
    let path = Path::new(s(&config["project"]));
    if !path.is_absolute()
        || path.parent().is_none()
        || !matches!(path.components().next(),Some(std::path::Component::Prefix(p)) if matches!(p.kind(),std::path::Prefix::Disk(_)))
        || arg.trim().is_empty()
        || arg.len() > 200
    {
        return Err("需要本机项目目录和搜索词".into());
    }
    let base = path.canonicalize().map_err(|_| "项目目录不存在")?;
    let mut stack = vec![base.clone()];
    let mut hits = vec![];
    let mut n = 0;
    let query = arg.trim().to_lowercase();
    let mut bytes = 0;
    'scan: while let Some(dir) = stack.pop() {
        for file in fs::read_dir(&dir).map_err(|_| "项目目录不可读")?.flatten() {
            if stop.load(Ordering::Acquire) {
                return Err("已取消".into());
            }
            n += 1;
            if n > 4000 || bytes > 16 * 1024 * 1024 {
                break 'scan;
            }
            let name = file.file_name().to_string_lossy().to_lowercase();
            if name.starts_with('.')
                || matches!(
                    name.as_str(),
                    "node_modules" | "target" | "dist" | "build" | "vendor"
                )
            {
                continue;
            }
            let Ok(kind) = file.file_type() else { continue };
            if kind.is_symlink() {
                continue;
            }
            let Ok(p) = file.path().canonicalize() else {
                continue;
            };
            if !p.starts_with(&base) {
                continue;
            }
            if kind.is_dir() {
                stack.push(p);
                continue;
            }
            if !matches!(
                p.extension().and_then(|v| v.to_str()),
                Some(
                    "rs" | "ts"
                        | "tsx"
                        | "js"
                        | "mjs"
                        | "vue"
                        | "go"
                        | "py"
                        | "c"
                        | "cpp"
                        | "h"
                        | "java"
                        | "cs"
                        | "md"
                )
            ) {
                continue;
            }
            let Ok(text) = actions::text(&p) else {
                continue;
            };
            bytes += text.len();
            for (i, line) in text.lines().enumerate() {
                if line.to_lowercase().contains(&query) {
                    hits.push(format!(
                        "{}:{} {}",
                        p.display(),
                        i + 1,
                        line.chars().take(160).collect::<String>()
                    ));
                    if hits.len() >= 16 {
                        break 'scan;
                    }
                }
            }
        }
    }
    Ok(
        json!({"text":format!("检查 {} 项，返回前 16 条匹配（限 4000 项、16 MiB）\n{}",n,hits.join("\n"))}),
    )
}
const TOTALS: &str = "local-token-usage.json";
fn totals(root: &Path) -> R<Value> {
    match fs::read(root.join(TOTALS)) {
        Ok(bytes) => serde_json::from_slice::<Value>(&bytes)
            .ok()
            .filter(|v| ["input", "output", "calls"].iter().all(|k| v[*k].is_u64()))
            .ok_or_else(|| "用量记录格式错误".into()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            Ok(json!({"input":0,"output":0,"calls":0}))
        }
        _ => Err("无法读取用量记录".into()),
    }
}
pub(crate) fn record_usage(root: &Path, u: &Value) -> R<()> {
    static LOCK: Mutex<()> = Mutex::new(());
    if !u["input"].is_u64() || !u["output"].is_u64() {
        return Ok(());
    }
    let _guard = LOCK.lock().map_err(|_| "用量记录忙")?;
    let mut job = json!({"usage":totals(root)?});
    add_usage(&mut job, u);
    let mut f = tempfile::NamedTempFile::new_in(root).map_err(|_| "无法创建用量记录")?;
    serde_json::to_writer(&mut f, &job["usage"]).map_err(|_| "无法写入用量记录")?;
    f.persist(root.join(TOTALS))
        .map_err(|_| "无法保存用量记录")?;
    Ok(())
}
pub(crate) fn handle(root: &Path, service: &Service, data: Option<Value>, page: &str) -> R<Value> {
    static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _lock = LOCK.lock().map_err(|_| "配置忙")?;
    let mut db = read(root)?;
    if page == "sessions" {
        migrate(root, &service.status()?["document"])?;
    }
    if let Some(d) = data {
        if page == "sessions" && d["thread"].is_string() {
            let value = s(&d["thread"]);
            let next = if value == "new" {
                id()
            } else if value.is_empty() || read_index(root)?.iter().any(|j| j["thread"] == value) {
                value.to_owned()
            } else {
                return Err("找不到会话记录".into());
            };
            fs::write(root.join("local-thread"), next).map_err(|_| "无法切换会话")?;
        } else {
            db = change(root, db, &d)?;
        }
    }
    if page == "extensions" {
        db["catalog"] = actions::catalog()
    }
    if page == "usage" {
        db["totals"] = totals(root)?;
    }
    if matches!(page, "sessions" | "usage") {
        let mut jobs: Vec<Value> = if page == "sessions" {
            read_index(root)?
        } else {
            diagnostics::read(root)?
        }
        .into_iter()
        .filter(|j| page == "sessions" || j["provider"] == "ollama")
        .collect();
        if page == "sessions" {
            db["thread"] = json!(thread(root));
            let view = service.status()?;
            for job in &mut jobs {
                for (key, field, role) in [
                    ("userId", "input", "user"),
                    ("replyId", "reply", "assistant"),
                ] {
                    let ids = job[key].as_str().into_iter().chain(
                        job["parts"]
                            .as_array()
                            .into_iter()
                            .flatten()
                            .filter(|p| p["role"] == role)
                            .filter_map(|p| p["id"].as_str()),
                    );
                    let mut text = String::new();
                    for mid in ids {
                        if let Some(m) = view["document"]["conversations"]
                            .as_array()
                            .into_iter()
                            .flatten()
                            .find(|m| m["id"] == mid && m["session"] == pet_session(""))
                        {
                            text.push_str(s(&m["text"]));
                        }
                    }
                    if !text.is_empty() {
                        job[field] = json!(text)
                    }
                }
            }
        }
        db["jobs"] = json!(jobs)
    }
    Ok(db)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn project_search_and_thread_isolation() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        let project = root.join("project");
        fs::create_dir_all(project.join("target")).unwrap();
        fs::write(project.join("main.rs"), "fn run_test() {}").unwrap();
        fs::write(project.join("target/generated.rs"), "fn run_test() {}").unwrap();
        fs::write(root.join("outside.rs"), "fn run_test() {}").unwrap();
        let mut db = read(root).unwrap();
        db["current"]["project"] = json!(project);
        change(root, read(root).unwrap(), &db).unwrap();
        let out = search(root, "run_test", &AtomicBool::new(false)).unwrap();
        let text = s(&out["text"]);
        assert!(
            text.contains("main.rs:1")
                && !text.contains("generated.rs")
                && !text.contains("outside.rs")
        );
        for (key, provider) in [("one", "ollama"), ("two", "ollama"), ("three", "deepseek")] {
            diagnostics::save(root,&json!({"id":key,"provider":provider,"thread":key,"userId":key,"replyId":format!("{key}-reply"),"steps":[]})).unwrap();
        }
        let mut cfg = companion_llm::LlmConfig::default();
        cfg.provider = "ollama".into();

        let j = json!({"id":"one","thread":"one","provider":"ollama","userId":"one","replyId":"one-reply"});
        archive(root, Some(&j)).unwrap();
        fs::remove_file(root.join("agent-diagnostics.bin")).unwrap();
        assert_eq!(messages(root, "one").unwrap().len(), 2);
        assert!(messages(root, "").unwrap().is_empty());
        cfg.provider = "deepseek".into();
        fs::write(root.join("local-thread"), "one").unwrap();
        let mut req = json!({"document":{"conversations":[{"id":"one"},{"id":"two"}],"memories":["private"],"brain":{"experiences":["private"]}}});
        restrict_document(root, &cfg, &mut req).unwrap();
        assert_eq!(req["document"]["conversations"], json!([{"id":"one"}]));
        assert!(req["document"]["memories"].is_null());
        for (provider, thread, allowed) in [
            ("deepseek", "", false), ("codex", "", false),
            ("ollama", "one", false), ("ollama", "", true),
        ] {
            cfg.provider = provider.into();
            let mut req = json!({"thread":thread,"document":{},"habit":"wait","reflections":[{"action":"wait"}],"worldDigest":"当前步行在途"});
            restrict_document(root, &cfg, &mut req).unwrap();
            assert_eq!(req.get("reflections").is_some(), allowed);
            assert_eq!(req.get("habit").is_some(), allowed);
            assert_eq!(req.get("worldDigest").is_some(), thread.is_empty());
        }
    }
    #[test]
    fn migrate_194_once() {
        let d = tempfile::tempdir().unwrap();
        let root = d.path();
        let session = pet_session("");
        diagnostics::save(root, &json!({"id":"old","provider":"ollama","steps":[]})).unwrap();
        let mut doc = json!({"conversations":[{"session":session,"role":"user","id":"u"},{"session":session,"role":"assistant","id":"a"},{"session":"external","role":"user","id":"x"}]});
        migrate(root, &doc).unwrap();
        doc["conversations"][2]["session"] = json!(session);
        migrate(root, &doc).unwrap();
        assert_eq!(
            messages(root, "").unwrap(),
            ["u".to_string(), "a".to_string()].into_iter().collect()
        );
        assert!(messages(root, "private").unwrap().is_empty());
        assert_eq!(read_index(root).unwrap().len(), 1);
    }
    #[test]
    fn accumulated_usage() {
        let d = tempfile::tempdir().unwrap();
        for _ in 0..2 {
            record_usage(d.path(), &json!({"input":7,"output":3,"calls":3})).unwrap();
        }
        assert_eq!(
            totals(d.path()).unwrap(),
            json!({"input":14,"output":6,"calls":6})
        );
    }
    #[test]
    fn local_workspace_policy_and_history() {
        let d = tempfile::tempdir().unwrap();
        let root = d.path();
        let db = read(root).unwrap();
        let mut data = db.clone();
        data["current"]["prompt"] = json!("简洁");
        data["current"]["disabled"] = json!(["web", "edit"]);
        let saved = change(root, db, &data).unwrap();
        let p = profile(root).unwrap();
        assert!(prompt(&p).contains("简洁"));
        assert!(!enabled(&p, "browser") && !enabled(&p, "applyBatch") && enabled(&p, "report"));
        assert!(change(root, saved.clone(), &data).is_err());
        let restore = json!({"restore":saved["history"][0]["id"],"revision":saved["revision"]});
        change(root, saved, &restore).unwrap();
        assert!(prompt(&profile(root).unwrap()).is_empty())
    }
}
