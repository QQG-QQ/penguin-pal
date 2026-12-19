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
pub(super) fn validated_command(raw: &str) -> Result<&str, String> {
    let line = raw.trim();
    if line.is_empty() || line.chars().count()>480 || line.chars().any(|c|
        c.is_control() || matches!(c, '\u{061c}' | '\u{200b}'..='\u{200f}' | '\u{2028}'..='\u{202e}' | '\u{2060}'..='\u{206f}' | '\u{feff}')) {
        return Err("只能审阅一条不含隐藏控制字符、最多 480 字的命令。请拆分任务。".into());
    }
    Ok(line)
}

#[cfg(windows)]
fn confirm_command(
    window: &WebviewWindow,
    command: &str,
    dir: &std::path::Path,
) -> Result<bool, String> {
    use windows::{
        core::{w, HSTRING},
        Win32::{Foundation::HWND, UI::WindowsAndMessaging::*},
    };
    let owner = window.hwnd().map_err(|_| "无法定位聊天窗口")?;
    let msg=HSTRING::from(format!("仅批准本次 PowerShell 操作？\n工作目录：{}\n\n{}\n\n命令以当前用户权限运行，可能读写文件或访问网络。请核对完整命令，不理解时选“否”。执行结果将交给本机模型继续分析。",dir.display(),command));
    // The visible native dialog and the child process use the same immutable string.
    Ok(unsafe {
        MessageBoxW(
            Some(HWND(owner.0)),
            &msg,
            w!("PenguinPal · 审批 PowerShell 命令"),
            MB_YESNO | MB_ICONWARNING | MB_DEFBUTTON2 | MB_SETFOREGROUND,
        )
    } == IDYES)
}
#[cfg(not(windows))]
fn confirm_command(_: &WebviewWindow, _: &str, _: &std::path::Path) -> Result<bool, String> {
    Err("仅支持 Windows".into())
}

fn run_once(line: &str, dir: &std::path::Path) -> Result<Value, String> {
    controlled(line,dir,&AtomicBool::new(false),60)
}
pub(super) fn controlled(line:&str,dir:&std::path::Path,stop:&AtomicBool,seconds:u64)->Result<Value,String>{
    use std::io::Read;
    let line = validated_command(line)?;
    let mut cmd = Command::new(system_dir()?.join("WindowsPowerShell/v1.0/powershell.exe"));
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    // Never use a shell to interpolate a file path, previous output or chat history.
    let script=format!("[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)\n$ErrorActionPreference='Stop'\n{}\nif (!$?) {{ exit 1 }}",line);
    let mut child = cmd
        .current_dir(dir)
        .args([
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            &script,
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|_| "PowerShell 未能启动")?;
    #[cfg(windows)]
    let job = crate::local_ai::bind_lifetime(&child).map_err(|_| {
        let _ = child.kill();
        let _ = child.wait();
        "无法管理命令子进程，已停止"
    })?;
    fn capture(mut pipe: impl Read + Send + 'static) -> std::thread::JoinHandle<String> {
        std::thread::spawn(move || {
            let mut buf = Vec::new();
            let _ = pipe.by_ref().take(16385).read_to_end(&mut buf);
            let _ = std::io::copy(&mut pipe, &mut std::io::sink());
            let mut text = String::from_utf8_lossy(&buf).trim().to_owned();
            if buf.len() > 16384 {
                text.push_str("\n…输出已截断")
            }
            text
        })
    }
    let out = capture(child.stdout.take().ok_or("无法读取输出")?);
    let err = capture(child.stderr.take().ok_or("无法读取错误")?);
    let start = Instant::now();
    let status = loop {
        match child.try_wait() {
            Ok(Some(s)) => break s,
            Ok(None) if !stop.load(Ordering::SeqCst) && start.elapsed() < Duration::from_secs(seconds) => {
                std::thread::sleep(Duration::from_millis(80))
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("命令超时或执行中断，已停止。已发生的更改不会自动撤销。".into());
            }
        }
    };
    #[cfg(windows)]
    drop(job);
    let output = out.join().unwrap_or_default();
    let errors = err.join().unwrap_or_default();
    Ok(
        json!({"ok":status.success(),"text":format!("退出码 {}\n{}\n{}",status.code().unwrap_or(-1),output,errors).trim()}),
    )
}

fn approved_command(window: &WebviewWindow, data: &Value) -> Result<Value, String> {
    static ACTIVE: Mutex<()> = Mutex::new(());
    let _guard = ACTIVE.try_lock().map_err(|_| "已有命令正在审批或执行。")?;
    let line = validated_command(data["command"].as_str().unwrap_or_default())?;
    let dir = PathBuf::from(std::env::var_os("USERPROFILE").ok_or("用户目录不可用")?);
    if !dir.is_absolute() || !dir.is_dir() {
        return Err("用户目录无效".into());
    }
    if !confirm_command(window, line, &dir)? {
        return Ok(json!({"declined":true}));
    }
    run_once(line, &dir)
}

pub(super) fn dispatch(
    window: &WebviewWindow,
    service: &Service,
    chat: &ChatService,
    data: Value,
) -> Result<Value, String> {
    let id = data["id"].as_str().ok_or("请选择本机工具")?;
    if id == "command" {
        return approved_command(window, &data);
    }
    if id == "plan" {
        let prompt = data["question"]
            .as_str()
            .filter(|v| !v.trim().is_empty() && v.chars().count() <= 3000)
            .ok_or("问题无效")?;
        let _slot = chat
            .scheduler
            .acquire(Task::Reply, Duration::from_secs(30))?;
        let steps = data["steps"].as_array().cloned().unwrap_or_default();
        let history = data["history"].as_array().cloned().unwrap_or_default();
        if steps.len() > 6 || history.len() > 8 || data.to_string().len() > 120000 {
            return Err("任务过长，请拆分操作。".into());
        }
        let web = data["web"]!=false && !crate::local_ai::offline(&service.chat_root()?);
        let plan = bridge(
            service,
            json!({"action":"pcPlan","document":{},"prompt":prompt,"steps":steps,"history":history,"web":web}),
        )?;
        if matches!(plan["proposal"].as_str(), Some("search"|"readWeb")) {
            if !web {return Err("联网已关闭。".into())}
            let cfg=web_tools::settings(&service.chat_root()?,None)?;
            let label=if plan["proposal"]=="search"{"searchLabel"}else{"readLabel"};
            return Ok(json!({"proposal":plan["proposal"],"command":plan["command"],"routes":cfg[label],"revision":cfg["revision"]}));
        }
        if plan["proposal"] == "answer" {
            return Ok(plan);
        }
        if plan["proposal"] == "command" {
            let line = validated_command(plan["command"].as_str().unwrap_or_default())?;
            return Ok(json!({"proposal":"command","command":line}));
        }
        let action = plan["proposal"].as_str().unwrap_or("none");
        return Ok(
            json!({"proposal":if action=="report"||program(action).is_some(){action}else{"none"}}),
        );
    }
    simple(service,chat,data)
}
pub(super) fn simple(service:&Service,chat:&ChatService,data:Value)->Result<Value,String>{
    let id=data["id"].as_str().ok_or("请选择工具")?;
    if id == "report" {
        if data["confirmed"] != true {
            return Err("请先批准本机只读查询".into());
        }
        return Ok(json!({"text":report()?}));
    }
    if id == "analyze" {
        let question = data["question"].as_str().unwrap_or("").trim();
        let snapshot = data["report"]
            .as_str()
            .filter(|s| !s.is_empty() && s.chars().count() <= 4000)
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
            json!({"action":"pcAnalysis","document":{},"prompt":prompt,"pcReport":snapshot,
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
    fn local_command_display_is_unambiguous() {
        for invalid in ["", "dir\nwhoami", "abc\u{202e}txt", &"x".repeat(481)] {
            assert!(validated_command(invalid).is_err())
        }
    }
    #[cfg(windows)]
    #[test]
    fn local_command_reads_test_folder() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join("demo.txt"), "hello").unwrap();
        let r = run_once("Get-Content -LiteralPath .\\demo.txt", dir.path()).unwrap();
        assert_eq!(r["ok"], true);
        assert!(r["text"].as_str().unwrap().contains("hello"));
    }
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
