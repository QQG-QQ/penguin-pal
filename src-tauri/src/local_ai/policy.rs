use super::*;
const FILE: &str = "local-routing.json";
static WRITE: Mutex<()> = Mutex::new(());
static GAME: AtomicBool = AtomicBool::new(false);
static INDEXING: AtomicBool = AtomicBool::new(false);
pub(super) fn gaming() -> bool {
    GAME.load(Ordering::Acquire)
}
pub(super) fn load(root: &Path) -> Value {
    store::read(root, FILE)
        .filter(|v| v["models"].is_object())
        .unwrap_or_else(|| json!({"strategy":"balanced","models":{},"daily":true,"game":false}))
}
pub(super) fn update(root: &Path, change: impl FnOnce(&mut Value)) -> Result<Value, String> {
    let _guard = WRITE.lock().map_err(|_| "策略保存失败")?;
    let mut p = load(root);
    change(&mut p);
    store::save(root, FILE, &p)?;
    Ok(p)
}
pub(super) fn routing(root: &Path) -> Value {
    let mut p = load(root);
    p["capacity"] = store::read(root, "local-capacity.json")
        .filter(|c| store::now().saturating_sub(c["time"].as_i64().unwrap_or(0)) < 120)
        .unwrap_or_default();
    p
}
pub(super) fn preferences(root: &Path, v: Value) -> Result<Value, String> {
    let strategy = v["strategy"].as_str().unwrap_or("");
    if !matches!(strategy, "balanced" | "quality" | "speed" | "eco") {
        return Err("调度策略无效".into());
    }
    if v.get("maxTemp").is_some() && !matches!(v["maxTemp"].as_u64(), Some(65..=88)) {
        return Err("温度阈值须为 65 到 88°C".into());
    }
    let models = v["models"].as_object().ok_or("调度列表无效")?;
    if models.len() > 512
        || models.iter().any(|(id, m)| {
            !store::local(id)
                || (m.get("limit").is_some()
                    && !matches!(m["limit"].as_u64(), Some(0 | 2048..=2147483647)))
                || (m.get("effort").is_some()
                    && !matches!(
                        m["effort"].as_str(),
                        Some("auto" | "off" | "low" | "medium" | "high")
                    ))
                || !m["enabled"].is_boolean()
                || !matches!(
                    m["role"].as_str(),
                    Some(
                        "auto"
                            | "code"
                            | "writing"
                            | "thinking"
                            | "chat"
                            | "background"
                            | "vision"
                            | "tools"
                    )
                )
        })
    {
        return Err("请检查模型及用途".into());
    }
    if !models.is_empty() && models.values().all(|m| m["enabled"] == false) {
        return Err("至少保留一款参与自动选择的对话模型。".into());
    }
    let minutes = v
        .get("keepMinutes")
        .map(|n| {
            n.as_u64()
                .filter(|v| *v <= 120)
                .ok_or("保留时间应为 0 到 120 分钟的整数")
        })
        .transpose()?;
    let learning = v
        .get("learningModel")
        .map(|s| s.as_str().ok_or("请选择可用的学习模型"))
        .transpose()?;
    if let Some(id) = learning.filter(|id| !id.is_empty()) {
        if !models.get(id).is_some_and(|m| m["enabled"] == true) {
            return Err("学习模型需参与调度，请先选择其他模型或自动选择。".into());
        }
    }
    update(root, |p| {
        if let Some(n) = minutes {
            p["keepMinutes"] = json!(n);
        }
        if let Some(id) = learning {
            p["learningModel"] = json!(id);
        }
        if let Some(t) = v.get("maxTemp") {
            p["maxTemp"] = t.clone()
        }
        p["strategy"] = json!(strategy);
        p["daily"] = json!(v["daily"] != false);
        p["game"] = json!(v["game"] == true);
        for (id, rule) in models {
            for k in ["enabled", "role", "limit", "effort"] {
                if rule.get(k).is_none() {
                    continue;
                }
                p["models"][id][k] = rule[k].clone();
            }
        }
    })
}
fn file(cfg: &Settings) -> &'static str {
    if cfg.external {
        "installed-external.json"
    } else {
        "installed-local.json"
    }
}
pub(super) fn cached(root: &Path, cfg: &Settings) -> Vec<Value> {
    store::read(root, file(cfg))
        .and_then(|v| v.as_array().cloned())
        .unwrap_or_default()
}
fn chat_capable(v: &Value) -> bool {
    v["caps"].as_array().map_or(true, |a| {
        a.is_empty() || a.iter().any(|k| k == "completion")
    })
}
pub(crate) async fn choices(root: &Path) -> Vec<String> {
    if strata::selected(root){return vec![crate::companion_llm::load(root).local_model]}
    let Ok(cfg) = Settings::load(root) else {
        return vec![];
    };
    let items = if cfg.external || owned() {
        inventory(root, cfg.base())
            .await
            .unwrap_or_else(|_| cached(root, &cfg))
    } else {
        cached(root, &cfg)
    };
    items
        .iter()
        .filter(|v| chat_capable(v))
        .filter_map(|v| v["name"].as_str().map(str::to_owned))
        .collect()
}
pub(super) async fn inventory(root: &Path, base: &str) -> Result<Vec<Value>, String> {
    let mut list = installed(base).await?;
    let Ok(_guard) = take(&INDEXING) else {
        return Ok(list);
    };
    let cfg = Settings::load(root)?;
    let old = cached(root, &cfg);
    let mut changed = false;
    for entry in &mut list {
        let name = entry["name"].as_str().unwrap_or("").to_owned();
        if let Some(hit) = old.iter().find(|m| {
            m["name"] == name
                && m["digest"] == entry["digest"]
                && m["caps"].is_array()
                && m.get("kvBytes").is_some()
        }) {
            *entry = hit.clone();
            continue;
        }
        let info = async {
            http()
                .post(format!("{base}/api/show"))
                .json(&json!({"model":name}))
                .timeout(Duration::from_secs(7))
                .send()
                .await
                .ok()?
                .error_for_status()
                .ok()?
                .json::<Value>()
                .await
                .ok()
        }
        .await;
        if let Some(details) = info {
            if details["remote_host"].is_string() || details["remote_model"].is_string() {
                entry["remote"] = json!(true);
                continue;
            }
            entry["caps"] = details["capabilities"].clone();
            entry["kvBytes"] = json!(context::kv_bytes(&details["model_info"]));
            entry["context"] = details["model_info"]
                .as_object()
                .and_then(|m| m.iter().find(|(k, _)| k.ends_with(".context_length")))
                .map(|(_, v)| v.clone())
                .unwrap_or_default();
            entry["license"] = json!(details["license"]
                .as_str()
                .unwrap_or("")
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ")
                .chars()
                .take(280)
                .collect::<String>());
            changed = true;
        }
    }
    list.retain(|m| m["remote"] != true && chat_capable(m));
    if changed || old != list {
        store::save(root, file(&cfg), &json!(list))?;
        update(root, |p| {
            for m in &list {
                let k = m["name"].as_str().unwrap_or("");
                let rule = &mut p["models"][k];
                if rule["digest"] != m["digest"] {
                    rule["bench"] = Value::Null;
                }
                for field in ["size", "caps", "digest", "context", "kvBytes"] {
                    rule[field] = m[field].clone()
                }
            }
        })?;
    }
    Ok(list)
}
pub(super) async fn record_revision(root: &Path, name: &str, base: &str) -> Result<(), String> {
    let items = inventory(root, base).await?;
    if let Some((id, _)) = name.split_once(':') {
        let cache = store::cache(root);
        let version = cache["versions"][id]
            .as_array()
            .and_then(|a| a.iter().find(|v| v["name"] == name));
        if let Some(v) = version {
            if !v["revision"].is_null() && items.iter().any(|x| x["name"] == name) {
                update(root, |p| {
                    p["models"][name]["revision"] = v["revision"].clone()
                })?;
            }
        }
    }
    Ok(())
}
pub(super) async fn release(root: &Path, base: &str) -> Result<(), String> {
    let loaded = get(base, "ps").await?;
    for tag in loaded["models"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|m| m["name"].as_str())
        .filter(|s| store::local(s))
    {
        if agent_active() || INFERENCE.load(Ordering::Acquire) {
            return Err("正有请求进行，未释放模型。".into());
        }
        generate(root, base, tag, "release").await?;
    }
    clear_chat_hold();
    Ok(())
}
pub(super) fn monitor(root: PathBuf) {
    tauri::async_runtime::spawn(async move {
        let mut last = Instant::now() - Duration::from_secs(60);
        let mut full = 0;
        loop {
            tokio::time::sleep(Duration::from_secs(5)).await;
            if !owned() && !gateway_up() {
                GAME.store(false, Ordering::Release);
                full = 0;
                continue;
            }
            let Ok(cfg) = Settings::load(&root) else {
                continue;
            };
            let game = !cfg.external
                && load(&root)["game"] == true
                && crate::companion_platform::desktop(false, false).fullscreen;
            GAME.store(game, Ordering::Release);
            if game {
                full += 1
            } else {
                full = 0
            }
            if full >= 3 && owned() && !agent_active() && !INFERENCE.load(Ordering::Acquire) {
                if let Ok(_g) = take(&BUSY) {
                    let _ = release(&root, OWN).await;
                    full = 0;
                }
            }
            if last.elapsed() >= Duration::from_secs(25) {
                let dir = cfg.dir();
                let Ok(mut hw) = tauri::async_runtime::spawn_blocking(move || hardware(&dir)).await
                else {
                    continue;
                };
                hw["time"] = json!(store::now());
                let _ = store::save(&root, "local-capacity.json", &hw);
                last = Instant::now();
            }
        }
    });
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preferences_preserve_bench_and_validate() {
        let d = tempfile::tempdir().unwrap();
        let r = d.path();
        update(r, |v| v["models"]["test:4b"]["bench"] = json!({"speed":21})).unwrap();
        let mut v = json!({"strategy":"eco","game":true,"models":{"test:4b":{"enabled":true,"role":"code"}}});
        preferences(r, v.clone()).unwrap();
        assert_eq!(load(r)["models"]["test:4b"]["bench"]["speed"], 21);
        v["maxTemp"] = json!(78);
        v["models"]["test:4b"]["limit"] = json!(131072);
        v["models"]["test:4b"]["effort"] = json!("high");
        preferences(r, v.clone()).unwrap();
        let saved = load(r);
        assert_eq!(saved["maxTemp"], 78);
        assert_eq!(saved["models"]["test:4b"]["limit"], 131072);
        assert_eq!(saved["models"]["test:4b"]["effort"], "high");
        for (field, value) in [("limit", json!(1)), ("effort", json!("bad"))] {
            let mut invalid = v.clone();
            invalid["models"]["test:4b"][field] = value;
            assert!(preferences(r, invalid).is_err());
        }
        v["keepMinutes"] = json!(0);
        v["learningModel"] = json!("test:4b");
        let saved = preferences(r, v.clone()).unwrap();
        assert_eq!(saved["keepMinutes"], 0);
        assert_eq!(saved["learningModel"], "test:4b");
        v["keepMinutes"] = json!(121);
        assert!(preferences(r, v.clone()).is_err());
        v["keepMinutes"] = json!(5);
        v["learningModel"] = json!("uninstalled:1b");
        assert!(preferences(r, v.clone()).is_err());
        v["models"]["test:4b"]["enabled"] = json!(false);
        assert!(preferences(r, v).is_err());
    }
}
