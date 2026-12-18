use super::*;

fn system_dir() -> Result<PathBuf, String> {
    let dir =
        PathBuf::from(std::env::var_os("SystemRoot").ok_or("无法定位 Windows")?).join("System32");
    if !dir.is_absolute() {
        return Err("系统目录无效".into());
    }
    Ok(dir)
}
fn program(id: &str) -> Option<&'static str> {
    match id {
        "taskmgr" => Some("Taskmgr.exe"),
        "calc" => Some("calc.exe"),
        "notepad" => Some("notepad.exe"),
        "cmd" => Some("cmd.exe"),
        "powershell" => Some("WindowsPowerShell/v1.0/powershell.exe"),
        _ => None,
    }
}
fn report() -> Result<String, String> {
    let dir = system_dir()?;
    let mut cmd = Command::new(dir.join("WindowsPowerShell/v1.0/powershell.exe"));
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut child = cmd
        .current_dir(dir)
        .args([
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            include_str!("pc-report.ps1"),
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "无法启动只读查询")?;
    let mut out = child.stdout.take().ok_or("读取失败")?;
    let reader = std::thread::spawn(move || {
        use std::io::Read;
        let mut bytes = Vec::new();
        out.read_to_end(&mut bytes).map(|_| bytes)
    });
    let start = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) if status.success() => break,
            Ok(Some(_)) => return Err("系统查询失败，请检查 PowerShell 是否可用。".into()),
            Ok(None) if start.elapsed() < Duration::from_secs(15) => {
                std::thread::sleep(Duration::from_millis(50))
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("系统查询超时或被阻止。".into());
            }
        }
    }
    let bytes = reader
        .join()
        .map_err(|_| "读取中断")?
        .map_err(|_| "读取失败")?;
    let text = String::from_utf8_lossy(&bytes)
        .trim()
        .chars()
        .take(2000)
        .collect::<String>();
    if text.is_empty() {
        return Err("未获取到硬件信息".into());
    }
    Ok(text)
}
pub(super) fn dispatch(
    service: &Service,
    chat: &ChatService,
    data: Value,
) -> Result<Value, String> {
    let id = data["id"].as_str().ok_or("请选择本机工具")?;
    if id == "report" {
        return Ok(json!({"text":report()?}));
    }
    if id == "analyze" {
        let question = data["question"].as_str().unwrap_or("").trim();
        let snapshot = data["report"]
            .as_str()
            .filter(|s| !s.is_empty() && s.chars().count() <= 2000)
            .ok_or("请先查询电脑配置")?;
        if question.chars().count() > 3000 {
            return Err("问题过长".into());
        }
        let _slot = chat
            .scheduler
            .acquire(Task::Reply, Duration::from_secs(30))?;
        let prompt = if question.is_empty() {
            "根据本机实测数据，简要分析配置、资源余量与瓶颈。"
        } else {
            question
        };
        let result = bridge(
            service,
            json!({"action":"reply","document":{},"prompt":prompt,"pcReport":snapshot,
            "sources":[{"role":"user","text":prompt,"id":"local-question","at":chrono::Utc::now().timestamp_millis()}]}),
        )?;
        return Ok(json!({"text":result["reply"],"model":result["localModel"]}));
    }
    let exe = program(id).ok_or("未支持此操作")?;
    if data["confirmed"] != true {
        return Err("请先确认打开程序".into());
    }
    let mut cmd = Command::new(system_dir()?.join(exe));
    if matches!(id, "cmd" | "powershell") {
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x00000010);
        }
        cmd.arg(if id == "cmd" { "/D" } else { "-NoProfile" });
    }
    if let Some(user) = std::env::var_os("USERPROFILE") {
        cmd.current_dir(user);
    }
    let mut child = cmd.spawn().map_err(|_| "系统未能打开该程序")?;
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(json!({"text":"已向 Windows 发送启动请求。"}))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn local_programs_are_exact() {
        assert_eq!(program("cmd"), Some("cmd.exe"));
        for input in [
            "cmd /c echo test",
            "powershell -Command whoami",
            "../calc.exe",
            "report;dir",
            "",
        ] {
            assert!(program(input).is_none());
        }
    }
    #[test]
    #[cfg(windows)]
    fn local_read_only_report() {
        let text = report().unwrap();
        assert!(text.contains("CPU  ") && text.contains("内存  ") && text.contains("GPU  "));
    }
}
