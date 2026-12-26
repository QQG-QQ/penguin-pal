use super::*;
const FILE: &str = "agent-diagnostics.bin";

pub(super) fn read(root: &Path) -> R<Vec<Value>> {
    let data = match fs::read(root.join(FILE)) {
        Ok(b) => b,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(vec![]),
        _ => return Err("无法读取任务诊断".into()),
    };
    serde_json::from_slice(&dpapi::unprotect(&data).ok_or("无法解密任务诊断")?)
        .map_err(|_| "诊断格式异常".into())
}
pub(super) fn save(root: &Path, j: &Value) -> R<()> {
    if !j["id"].is_string() {
        return Ok(());
    }
    let mut records = read(root)?;
    records.retain(|v| v["id"] != j["id"]);
    let mut events = vec![];
    for step in j["steps"].as_array().into_iter().flatten().rev().take(100) {
        let arg = s(&step["command"]);
        let mut row = json!({"tool":step["id"],"ok":step["ok"],"at":step["at"],"approval":step["approval"],"argChars":arg.chars().count()});
        if step["id"] == "readFile" || step["id"] == "listFiles" {
            row["pathKind"] = json!(if arg.is_empty() {
                "空路径"
            } else if arg.contains("://") {
                "网址"
            } else if Path::new(arg).is_absolute() {
                "绝对路径"
            } else {
                "相对路径"
            });
        }
        if step["ok"] == false {
            row["reason"] = json!(if step["id"] == "readFile" {
                s(&step["text"])
            } else if step["noMatch"] == true {
                "无相关结果"
            } else if web(s(&step["id"])) {
                "联网请求失败"
            } else {
                "工具执行失败"
            });
        }
        events.push(row)
    }
    events.reverse();
    records.insert(0,json!({"id":j["id"],"at":chrono::Utc::now().timestamp_millis(),"state":j["state"],"provider":j["provider"],"usage":j["usage"],"thread":j["thread"],"model":j["model"],"userId":j["userId"],"replyId":j["replyId"],"generation":j["generation"],"memoryStatus":j["memoryStatus"],"events":events,"decisions":j["decisions"]}));
    records.truncate(30);
    let sealed = dpapi::protect(&serde_json::to_vec(&records).map_err(|_| "无法编码诊断")?)
        .ok_or("无法加密诊断")?;
    let mut tmp = tempfile::NamedTempFile::new_in(root).map_err(|_| "无法创建诊断文件")?;
    tmp.write_all(&sealed).map_err(|_| "无法写入诊断")?;
    tmp.persist(root.join(FILE)).map_err(|_| "无法保存诊断")?;
    Ok(())
}

pub(super) fn decision(j: &mut Value, tool: &str) {
    if !j["decisions"].is_array() {
        j["decisions"] = json!([])
    }
    let entries = j["decisions"].as_array_mut().unwrap();
    if entries.len() >= 100 {
        entries.remove(0);
    }
    entries.push(json!({"tool":tool,"at":chrono::Utc::now().timestamp_millis()}));
}

pub(super) fn finish(j: &Value, answer: &str) -> (String, String) {
    let steps = j["steps"].as_array().unwrap();
    let failures = steps.iter().filter(|v| v["ok"] == false).count();
    let mut note = String::new();
    if failures > 0 {
        note = format!("本轮有 {failures} 步失败，请查看操作明细。")
    }
    let mut links = vec![];
    for kind in ["readWeb", "search"] {
        for step in steps.iter().filter(|v| v["ok"] == true && v["id"] == kind) {
            for link in step["links"].as_array().into_iter().flatten() {
                if let Ok(url) = web_tools::page_url(s(link)) {
                    let host = url.domain().unwrap_or_default().to_owned();
                    if !links.iter().any(|(_, _, l)| l == s(link)) {
                        links.push((kind, host, s(link).to_string()))
                    }
                }
            }
        }
    }
    let mut reply = answer.to_owned();
    if steps.iter().any(|v| web(s(&v["id"]))) {
        let read = links.iter().any(|v| v.0 == "readWeb");
        let warning = if !read {
            "本轮未读取网页正文，联网信息未经原文核实。"
        } else {
            "已读取网页不代表来源已获官方认证。"
        };
        if !read || answer.contains("官方") {
            reply = format!("来源提示 · {warning}\n\n{reply}")
        }
        for (kind, host, url) in links.iter().take(5) {
            let label = if *kind == "readWeb" {
                "已读正文"
            } else {
                "仅搜索摘要"
            };
            reply.push_str(&format!("\n{label} · {host} · {url}"))
        }
    }
    (reply, note)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn local_agent_diagnostics() {
        let tmp = tempfile::tempdir().unwrap();
        let mut j = json!({"id":"1","input":"private","steps":[{"id":"readFile","ok":false,"command":"private.txt","text":"文件不存在"},{"id":"search","ok":true,"links":["https://example.org/"]},{"id":"readWeb","ok":true,"links":["https://example.com/"]}]});
        save(tmp.path(), &j).unwrap();
        j["id"] = json!("2");
        save(tmp.path(), &j).unwrap();
        let records = read(tmp.path()).unwrap();
        assert_eq!(records.len(), 2);
        assert!(!json!(records).to_string().contains("private"));
        assert_eq!(records[1]["events"][0]["reason"], "文件不存在");
        let (answer, note) = finish(&j, "官方数据");
        assert!(note.contains("1 步失败"));
        assert!(answer.contains("来源提示"));
        assert!(answer.find("已读正文").unwrap() < answer.find("仅搜索摘要").unwrap());
    }
}
