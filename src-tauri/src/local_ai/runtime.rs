use super::*;
use std::{
    io::{BufRead, BufReader},
    net::TcpStream,
    thread,
};
static SERVER: Mutex<Option<Child>> = Mutex::new(None);
static GATE: Mutex<Option<Child>> = Mutex::new(None);
static AGENT: AtomicBool = AtomicBool::new(false);
pub(super) fn hidden(bin: &Path) -> Command {
    let mut c = Command::new(bin);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x08000000);
    }
    c.stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    c
}
fn open(port: u16) -> bool {
    TcpStream::connect_timeout(&([127, 0, 0, 1], port).into(), Duration::from_millis(350)).is_ok()
}
fn alive(child: &mut Option<Child>) -> bool {
    child
        .as_mut()
        .is_some_and(|c| matches!(c.try_wait(), Ok(None)))
}
fn kill(child: &mut Child) {
    let _ = child.kill();
    let _ = child.wait();
}
fn close(state: &Mutex<Option<Child>>) {
    if let Some(mut c) = state.lock().ok().and_then(|mut c| c.take()) {
        kill(&mut c)
    }
}
pub(super) fn agent_active() -> bool {
    AGENT.load(Ordering::Acquire) && gateway_up()
}
pub(super) fn gateway_up() -> bool {
    GATE.lock().is_ok_and(|mut c| alive(&mut c))
}
pub(super) fn owned() -> bool {
    SERVER.lock().is_ok_and(|mut c| alive(&mut c))
}
pub(super) fn stop_gateway() {
    close(&GATE);
    AGENT.store(false, Ordering::Release)
}
pub(super) fn stop() {
    close(&SERVER)
}
pub(super) fn ensure_up(cfg: &Settings) -> Result<(), String> {
    if cfg.external {
        return if open(11434) {
            Ok(())
        } else {
            Err("请启动你自己的 Ollama 服务。".into())
        };
    }
    cfg.verify()
        .map_err(|_| "请在 AI 工具 → 本地 AI 中部署模型。")?;
    let mut proc = SERVER.lock().map_err(|_| "本地服务忙")?;
    if alive(&mut proc) && open(11439) {
        return Ok(());
    }
    if open(11439) {
        return Err("端口 11439 已被占用，未接管外部服务。".into());
    }
    if let Some(mut old) = proc.take() {
        kill(&mut old)
    }
    let dir = cfg.dir();
    let runtime = dir.join("runtime");
    if !runtime.join(".penguin-runtime").is_file() {
        return Err("请先安装 Ollama 引擎。".into());
    }
    let mut child = hidden(&runtime.join("ollama.exe"))
        .arg("serve")
        .current_dir(&runtime)
        .env("OLLAMA_MODELS", dir.join("models"))
        .env("OLLAMA_HOST", "127.0.0.1:11439")
        .env("OLLAMA_KEEP_ALIVE", "5m")
        .env("OLLAMA_NUM_PARALLEL", "1")
        .env("OLLAMA_CONTEXT_LENGTH", "16384")
        .env("OLLAMA_MAX_LOADED_MODELS", "1")
        .env("OLLAMA_NO_CLOUD", "1")
        .spawn()
        .map_err(error)?;
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(25) {
        if child.try_wait().map_err(error)?.is_some() {
            return Err("启动失败，请检查 Ollama 运行库和端口。".into());
        }
        if open(11439) {
            *proc = Some(child);
            return Ok(());
        }
        thread::sleep(Duration::from_millis(200));
    }
    kill(&mut child);
    Err("启动 Ollama 超时".into())
}
pub(super) fn start_gateway(root: &Path, base: &str) -> Result<String, String> {
    let mut gate = GATE.lock().map_err(|_| "DSH 网关忙")?;
    let key = crate::ai_tools::gateway_key(root)?;
    if alive(&mut gate) {
        return Ok(key);
    }
    if open(11440) {
        return Err("网关端口 11440 已占用。".into());
    }
    let script = root.join("local-router.mjs");
    fs::write(&script, ROUTER).map_err(error)?;
    let bin =
        crate::companion_chat::executable("node.exe").ok_or("请安装 Node.js 22 或更高版本。")?;
    let mut child = hidden(&bin)
        .arg(script)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .env(
            "PENGUIN_GATEWAY",
            json!({"base":base,"token":key,"port":11440}).to_string(),
        )
        .spawn()
        .map_err(error)?;
    let mut stdout = BufReader::new(child.stdout.take().ok_or("网关进程没有输出")?);
    let (tx, rx) = std::sync::mpsc::channel();
    thread::spawn(move || {
        let mut line = String::new();
        if stdout.read_line(&mut line).is_err() || line.trim() != "ready" {
            return;
        }
        let _ = tx.send(());
        for s in stdout.lines().map_while(Result::ok) {
            AGENT.store(s.trim().starts_with("active "), Ordering::Release);
        }
        AGENT.store(false, Ordering::Release);
    });
    if rx.recv_timeout(Duration::from_secs(6)).is_err() {
        kill(&mut child);
        return Err("本地 DSH 网关启动失败，请检查 Node.js 与端口。".into());
    }
    *gate = Some(child);
    Ok(key)
}

pub(super) fn remove_owned(cfg: &Settings, purge: bool) -> Result<(), String> {
    cfg.verify()?;
    let dir = cfg.dir();
    if dir.join("runtime").exists() {
        if !dir.join("runtime/.penguin-runtime").is_file() {
            return Err("缺失安装标记，未删除。".into());
        }
        fs::remove_dir_all(dir.join("runtime")).map_err(error)?;
    }
    if purge {
        if dir.join("models").exists() {
            fs::remove_dir_all(dir.join("models")).map_err(error)?
        }
        let marker = dir.join(".penguin-owner");
        if fs::read_dir(&dir)
            .map_err(error)?
            .any(|e| e.map_or(true, |f| f.path() != marker))
        {
            return Err("已清理专属引擎和模型，目录还有其他文件，已保留。".into());
        }
        fs::remove_file(marker).map_err(error)?;
        fs::remove_dir(dir).map_err(error)?;
    }
    Ok(())
}
#[cfg(windows)]
#[link(name = "kernel32")]
extern "system" {
    fn GetDiskFreeSpaceExW(
        path: *const u16,
        available: *mut u64,
        total: *mut u64,
        free: *mut u64,
    ) -> i32;
    fn GlobalMemoryStatusEx(data: *mut u64) -> i32;
}
#[cfg(windows)]
pub(super) fn free_space(dir: &Path) -> Option<u64> {
    use std::os::windows::ffi::OsStrExt;
    let path: Vec<u16> = dir
        .ancestors()
        .find(|p| p.is_dir())?
        .as_os_str()
        .encode_wide()
        .chain(Some(0))
        .collect();
    let mut n = 0;
    // Win32 accepts a null-terminated path and two optional output pointers.
    (unsafe {
        GetDiskFreeSpaceExW(
            path.as_ptr(),
            &mut n,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        )
    } != 0)
        .then_some(n)
}
#[cfg(not(windows))]
pub(super) fn free_space(_: &Path) -> Option<u64> {
    None
}
pub(super) fn hardware(dir: &Path) -> Value {
    let mut info = json!({"free":free_space(dir)});
    #[cfg(windows)]
    {
        // MEMORYSTATUSEX starts with two DWORDs, followed by seven DWORD64s.
        let mut data = [0u64; 8];
        data[0] = 64;
        if unsafe { GlobalMemoryStatusEx(data.as_mut_ptr()) } != 0 {
            info["ram"] = json!(data[1]);
            info["available"] = json!(data[2]);
        }
        if let Some(system) = std::env::var_os("SystemRoot") {
            if let Ok(out) = hidden(&PathBuf::from(system).join("System32/nvidia-smi.exe"))
                .args([
                    "--query-gpu=name,memory.total,memory.free",
                    "--format=csv,noheader,nounits",
                ])
                .output()
            {
                let s = String::from_utf8_lossy(&out.stdout);
                let fields: Vec<_> = s
                    .lines()
                    .next()
                    .unwrap_or("")
                    .split(',')
                    .map(str::trim)
                    .collect();
                if let [name, total, free] = fields.as_slice() {
                    info["gpu"] = json!(name);
                    info["vram"] = json!(total.parse::<u64>().unwrap_or(0) * 1048576);
                    info["vfree"] = json!(free.parse::<u64>().unwrap_or(0) * 1048576)
                }
            }
        }
    }
    info
}
