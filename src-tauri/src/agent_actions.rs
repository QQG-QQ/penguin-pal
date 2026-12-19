use super::*;
use std::io::{BufRead, BufReader};
pub(super) fn home() -> R<PathBuf> {
    Ok(PathBuf::from(
        std::env::var_os("USERPROFILE").ok_or("用户目录不可用")?,
    ))
}
fn cfg() -> Value {
    home()
        .ok()
        .and_then(|h| fs::read(h.join(".penguin-pal/mcp.json")).ok())
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}
pub(super) fn catalog() -> Value {
    let skills: Vec<_> = home()
        .ok()
        .and_then(|h| fs::read_dir(h.join(".penguin-pal/skills")).ok())
        .into_iter()
        .flatten()
        .flatten()
        .filter(|d| d.path().join("SKILL.md").is_file())
        .map(|d| d.file_name().to_string_lossy().to_string())
        .collect();
    let servers: Vec<_> = cfg()
        .as_object()
        .into_iter()
        .flat_map(|m| m.keys().cloned())
        .collect();
    json!({"skills":skills,"servers":servers})
}
fn parse(arg: &str) -> R<Value> {
    serde_json::from_str(arg).map_err(|_| "工具参数必须为 JSON".into())
}
pub(super) fn mcp_config(arg: &str) -> R<Value> {
    let v = parse(arg)?;
    let c = cfg()[s(&v["server"])].clone();
    if !Path::new(s(&c["command"])).is_absolute() {
        return Err("未配置 MCP 可执行文件".into());
    }
    Ok(json!({"command":c["command"],"args":c["args"]}))
}
fn rpc(arg: &str, c: &Value, stop: &AtomicBool) -> R<Value> {
    let v = parse(arg)?;
    let mut cmd = Command::new(s(&c["command"]));
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut child = cmd
        .args(c["args"].as_array().into_iter().flatten().map(s))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "启动 MCP 失败")?;
    let mut input = child.stdin.take().unwrap();
    let out = child.stdout.take().unwrap();
    let worker = std::thread::spawn(move || -> R<Value> {
        let mut lines = BufReader::new(out).lines();
        let mut send =
            |body: Value| writeln!(input, "{body}").map_err(|_| "MCP 写入失败".to_string());
        send(
            json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"PenguinPal","version":"1"}}}),
        )?;
        for n in 1..=2 {
            loop {
                let row = parse(
                    &lines
                        .next()
                        .ok_or("MCP 已关闭")?
                        .map_err(|_| "读取 MCP 失败")?,
                )?;
                if row["id"] != n || row.get("method").is_some() {
                    continue;
                }
                if row.get("error").is_some() {
                    return Err("MCP 服务返回错误".into());
                }
                if n == 2 {
                    return Ok(
                        json!({"ok":row["result"]["isError"]!=true,"text":row["result"].to_string().chars().take(24000).collect::<String>()}),
                    );
                }
                send(json!({"jsonrpc":"2.0","method":"notifications/initialized"}))?;
                let call = v["tool"].is_string();
                send(
                    json!({"jsonrpc":"2.0","id":2,"method":if call{"tools/call"}else{"tools/list"},"params":if call{json!({"name":v["tool"],"arguments":v.get("arguments").cloned().unwrap_or(json!({}))})}else{json!({})}}),
                )?;
                break;
            }
        }
        Err("MCP 未响应".into())
    });
    let now = Instant::now();
    while !worker.is_finished()
        && !stop.load(Ordering::SeqCst)
        && now.elapsed() < Duration::from_secs(60)
    {
        std::thread::sleep(Duration::from_millis(60))
    }
    let _ = child.kill();
    let _ = child.wait();
    if !worker.is_finished() {
        return Err("MCP 超时或停止".into());
    }
    worker.join().map_err(|_| "MCP 中断")?
}
pub(super) fn text(path: &Path) -> R<String> {
    if !path.is_absolute() {
        return Err("需要本地文件的绝对路径".into());
    }
    let describe = |e: std::io::Error| {
        match e.kind() {
            std::io::ErrorKind::NotFound => "文件不存在",
            std::io::ErrorKind::PermissionDenied => "访问文件被拒绝",
            std::io::ErrorKind::InvalidData => "文件不是有效的 UTF-8 文本",
            _ => "无法读取文件",
        }
        .to_string()
    };
    let meta = path.metadata().map_err(describe)?;
    if !meta.is_file() {
        return Err("目标不是普通文件，请用列目录工具查看目录".into());
    }
    if meta.len() > 1024 * 1024 {
        return Err("文件超过 1 MiB 限制".into());
    }
    fs::read_to_string(path).map_err(describe)
}
pub(super) fn preview(arg: &str, undo: bool, j: &Value) -> R<Value> {
    let v = if undo {
        if let Some(rows) = j["backup"].as_array() {
            rows.iter()
                .find(|v| v["path"] == arg)
                .cloned()
                .ok_or("未找到此文件的回滚记录")?
        } else {
            j["backup"].clone()
        }
    } else {
        parse(arg)?
    };
    let path = Path::new(s(&v["path"]));
    if !path.is_absolute()
        || !matches!(path.components().next(),Some(std::path::Component::Prefix(pre)) if matches!(pre.kind(),std::path::Prefix::Disk(_)))
    {
        return Err("需本机绝对路径".into());
    }
    let old = text(path)?;
    let (before, after) = if undo {
        (s(&v["after"]), s(&v["before"]))
    } else {
        (s(&v["before"]), s(&v["after"]))
    };
    Ok(
        json!({"path":path,"before":before,"after":after,"digest":format!("{:x}",Sha256::digest(old.as_bytes()))}),
    )
}
pub(super) fn patch(arg: &str, undo: bool, j: &Value) -> R<Value> {
    let spec = if undo {
        if let Some(rows) = j["backup"].as_array() {
            rows.iter()
                .find(|v| v["path"] == arg)
                .cloned()
                .ok_or("未找到此文件的回滚记录")?
        } else {
            j["backup"].clone()
        }
    } else {
        parse(arg)?
    };
    let path = Path::new(s(&spec["path"]));
    let old = text(path)?;
    if !spec["digest"].is_null()
        && spec["digest"] != format!("{:x}", Sha256::digest(old.as_bytes()))
    {
        return Err("文件版本已变化".into());
    }
    let (new, backup) = if undo {
        if arg != s(&spec["path"]) || old != spec["after"] {
            return Err("文件已变化，无法撤销".into());
        }
        let mut remaining = j["backup"].as_array().cloned().unwrap_or_default();
        remaining.retain(|v| v["path"] != arg);
        (
            s(&spec["before"]).to_owned(),
            if remaining.is_empty() {
                Value::Null
            } else {
                json!(remaining)
            },
        )
    } else {
        let from = s(&spec["before"]);
        let to = spec["after"].as_str().ok_or("缺少替换内容")?;
        if from.is_empty() || old.matches(from).count() != 1 {
            return Err("需精确匹配唯一片段".into());
        }
        let new = old.replacen(from, to, 1);
        if new.len() > 1024 * 1024 {
            return Err("修改结果过大".into());
        }
        let b = json!({"path":path,"before":old,"after":new});
        (new, b)
    };
    let mut temp = tempfile::NamedTempFile::new_in(path.parent().ok_or("无父目录")?)
        .map_err(|_| "创建临时文件失败")?;
    temp.write_all(new.as_bytes()).map_err(|_| "写入失败")?;
    if text(path)? != old {
        return Err("文件已改变".into());
    }
    temp.persist(path).map_err(|_| "替换失败")?;
    Ok(json!({"backup":backup,"text":"已替换并回读校验","ok":text(path)?==new}))
}
pub(super) fn execute(k: &str, arg: &str, j: &Value, p: &Value, stop: &AtomicBool) -> R<Value> {
    let output = match k {
        "readFile" => text(Path::new(arg))?,
        "listFiles" if Path::new(arg).is_absolute() => fs::read_dir(arg)
            .map_err(|_| "目录不可读")?
            .flatten()
            .take(500)
            .map(|x| x.path().display().to_string())
            .collect::<Vec<_>>()
            .join("\n"),
        "patch" | "undo" => return patch(arg, k == "undo", j),
        "skill"
            if catalog()["skills"]
                .as_array()
                .unwrap()
                .contains(&json!(arg)) =>
        {
            text(
                &home()?
                    .join(".penguin-pal/skills")
                    .join(arg)
                    .join("SKILL.md"),
            )?
        }
        "mcp" => return rpc(arg, &p["server"], stop),
        "browser" => {
            let url = web_tools::page_url(arg)?;
            tauri::async_runtime::block_on(async {
                let ips = tokio::net::lookup_host((url.domain().unwrap(), 443))
                    .await
                    .map_err(|_| "域名解析失败")?
                    .collect::<Vec<_>>();
                if ips.is_empty() || ips.iter().any(|a| !web_tools::public(a.ip())) {
                    return Err("非公网地址");
                }
                Ok(())
            })?;
            let mut c = Command::new(
                PathBuf::from(std::env::var_os("SystemRoot").ok_or("Windows 目录缺失")?)
                    .join("explorer.exe"),
            )
            .arg(url.as_str())
            .spawn()
            .map_err(|_| "无法打开浏览器")?;
            std::thread::spawn(move || {
                let _ = c.wait();
            });
            "已发送打开链接请求，请检查页面".into()
        }
        "desktop" => return desktop(arg),
        _ => return Err("不支持此工具".into()),
    };
    Ok(
        json!({"text":output.chars().take(48000).collect::<String>(),"truncated":output.chars().count()>48000}),
    )
}
fn desktop(arg: &str) -> R<Value> {
    let script = concat!(
        include_str!("agent-ocr.ps1"),
        "
",
        include_str!("agent-desktop.ps1")
    );
    let mut cmd = Command::new(
        PathBuf::from(std::env::var_os("SystemRoot").ok_or("无系统目录")?)
            .join("System32/WindowsPowerShell/v1.0/powershell.exe"),
    );
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let out = cmd
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .env("PET_UI_ARG", arg)
        .output()
        .map_err(|_| "无法调用 UI 自动化")?;
    if !out.status.success() {
        return Err("控件不可用或目标不唯一".into());
    }
    Ok(json!({"text":String::from_utf8_lossy(&out.stdout).chars().take(24000).collect::<String>()}))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn local_agent_mcp_stdio() {
        let root = tempfile::tempdir().unwrap();
        let file = root.path().join("mock.cjs");
        fs::write(&file,r#"require('readline').createInterface({input:process.stdin}).on('line',line=>{
 const m=JSON.parse(line);if(m.id)console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{method:m.method}}))
 })"#).unwrap();
        let c = json!({"command":executable("node.exe").unwrap(),"args":[file]});
        for (arg, expected) in [
            (json!({}), "tools/list"),
            (json!({"tool":"demo"}), "tools/call"),
        ] {
            let out = rpc(&arg.to_string(), &c, &AtomicBool::new(false)).unwrap();
            assert!(s(&out["text"]).contains(expected));
        }
    }
}
