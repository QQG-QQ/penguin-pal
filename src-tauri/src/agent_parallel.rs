use super::*;

fn targets(arg: &str) -> R<Vec<Value>> {
    let rows: Vec<Value> = serde_json::from_str(arg).map_err(|_| "并行任务应为数组")?;
    if !(2..=4).contains(&rows.len()) {
        return Err("每批需要 2 至 4 个文件".into());
    }
    let mut seen = std::collections::HashSet::new();
    for row in &rows {
        let path = Path::new(s(&row["path"]));
        if s(&row["task"]).trim().is_empty()
            || !path.is_absolute()
            || !matches!(path.components().next(),Some(std::path::Component::Prefix(pre)) if matches!(pre.kind(),std::path::Prefix::Disk(_)))
            || s(&row["path"])
                .chars()
                .skip(2)
                .any(|c| c == ':' || c.is_control())
        {
            return Err("请给出本机文件绝对路径和编辑要求".into());
        }
        let real = path.canonicalize().map_err(|_| "文件不存在")?;
        if path.is_symlink() || !seen.insert(real.to_string_lossy().to_lowercase()) {
            return Err("重复文件或符号链接，已停止".into());
        }
    }
    Ok(rows)
}
pub(super) fn prepare(service: &Service, chat: &ChatService, j: &Value, arg: &str) -> R<Value> {
    let rows = targets(arg)?;
    let mut files = vec![];
    for row in &rows {
        let text = actions::text(Path::new(s(&row["path"])))?;
        files.push(json!({"path":row["path"],"task":row["task"],"text":text,"startLine":row["startLine"],"endLine":row["endLine"]}));
    }
    let _slot = chat
        .scheduler
        .acquire(Task::Reply, Duration::from_secs(90))?;
    lock(chat)?.check()?;
    let mut doc = json!({});
    if j["provider"] == "codex" {
        doc["brain"]["config"]["model"] =
            service.status()?["document"]["brain"]["config"]["model"].clone()
    }
    let out = bridge(
        service,
        json!({"action":"agentPlan","files":files,"binding":j["binding"],"pinned":j["model"],"document":doc}),
    )?;
    let edits = out["edits"]
        .as_array()
        .filter(|e| e.len() == files.len())
        .ok_or("子任务未全部完成")?;
    let mut previews = vec![];
    for (edit, file) in edits.iter().zip(files) {
        if edit["path"] != file["path"] {
            return Err("子任务目标已变化".into());
        }
        let preview = actions::preview(&edit.to_string(), false, j)?;
        if preview["digest"] != format!("{:x}", Sha256::digest(s(&file["text"]).as_bytes())) {
            return Err("生成补丁期间文件已变化".into());
        }
        previews.push(preview);
    }
    Ok(json!({"proposal":"applyBatch","command":arg,"previews":previews,"nonce":id()}))
}
pub(super) fn apply(p: &Value, stop: &AtomicBool) -> R<Value> {
    let rows = targets(s(&p["command"]))?;
    let previews = p["previews"]
        .as_array()
        .filter(|v| v.len() == rows.len())
        .ok_or("批次无效")?;
    for (row, v) in rows.iter().zip(previews) {
        if row["path"] != v["path"] || actions::preview(&v.to_string(), false, &Value::Null)? != *v
        {
            return Err("审批后文件已变化，整批未写入".into());
        }
    }
    let results = std::thread::scope(|scope| {
        let workers: Vec<_> = previews
            .iter()
            .map(|v| {
                scope.spawn(move || {
                    if stop.load(Ordering::SeqCst) {
                        return Err("已取消".into());
                    }
                    actions::patch(&v.to_string(), false, &Value::Null)
                })
            })
            .collect();
        workers
            .into_iter()
            .map(|w| w.join().unwrap_or_else(|_| Err("工作线程中断".into())))
            .collect::<Vec<_>>()
    });
    let mut backups = vec![];
    let mut log = vec![];
    let mut ok = true;
    for (v, r) in previews.iter().zip(results) {
        match r {
            Ok(out) => {
                backups.push(out["backup"].clone());
                ok &= out["ok"] == true;
                log.push(format!("{} 回读校验 {}", s(&v["path"]), out["ok"]))
            }
            Err(e) => {
                ok = false;
                log.push(format!("{} 失败 {e}", s(&v["path"])))
            }
        }
    }
    if !ok {
        for b in &backups {
            let status = actions::patch(s(&b["path"]), true, &json!({"backup":b}));
            log.push(format!(
                "{} 回滚 {}",
                s(&b["path"]),
                status.is_ok_and(|x| x["ok"] == true)
            ));
        }
        return Ok(json!({"ok":false,"text":log.join("\n")}));
    }
    Ok(json!({"ok":true,"text":log.join("\n"),"backup":backups}))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn local_parallel_conflicts_apply_and_undo() {
        let root = tempfile::tempdir().unwrap();
        let mut specs = vec![];
        let mut previews = vec![];
        for name in ["a.txt", "b.txt"] {
            let path = root.path().join(name);
            fs::write(&path, "abc").unwrap();
            specs.push(json!({"path":path,"task":"capitalize"}));
            previews.push(
                actions::preview(
                    &json!({"path":path,"before":"b","after":"B"}).to_string(),
                    false,
                    &Value::Null,
                )
                .unwrap(),
            );
        }
        assert!(targets(&json!([specs[0], specs[0]]).to_string()).is_err());
        let p = json!({"command":json!(specs).to_string(),"previews":previews});
        let a = root.path().join("a.txt");
        let b = root.path().join("b.txt");
        fs::write(&b, "external").unwrap();
        let stop = AtomicBool::new(false);
        assert!(apply(&p, &stop).is_err());
        assert_eq!(fs::read_to_string(&a).unwrap(), "abc");
        fs::write(&b, "abc").unwrap();
        let mut bad = p.clone();
        bad["previews"][1]["before"] = json!("missing");
        assert_eq!(apply(&bad, &stop).unwrap()["ok"], false);
        assert_eq!(fs::read_to_string(&a).unwrap(), "abc");
        let mut state = apply(&p, &stop).unwrap();
        assert_eq!(state["ok"], true);
        for path in [&a, &b] {
            assert_eq!(fs::read_to_string(path).unwrap(), "aBc");
            state = actions::patch(path.to_str().unwrap(), true, &state).unwrap();
            assert_eq!(fs::read_to_string(path).unwrap(), "abc");
        }
    }
}
