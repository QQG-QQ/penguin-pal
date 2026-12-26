use super::*;
use std::{
    io::{BufRead, BufReader},
    net::TcpStream,
    thread,
};
// Keep a separate non-inheritable job per service. Windows closes these handles
// even when an updater or a crash bypasses Tauri's normal exit callback.
struct ManagedChild {
    process: Child,
    #[cfg(windows)]
    _job: std::os::windows::io::OwnedHandle,
}

#[cfg(windows)]
pub(crate) fn bind_lifetime(
    child: &Child,
) -> windows::core::Result<std::os::windows::io::OwnedHandle> {
    use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
    use windows::{
        core::PCWSTR,
        Win32::{
            Foundation::HANDLE,
            System::JobObjects::{
                AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
                SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
                JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
            },
        },
    };
    let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
    limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    // SAFETY: the unnamed job is created with a single, non-inheritable handle.
    // OwnedHandle closes it exactly once. The process handle and limits are
    // borrowed only for the duration of these synchronous calls.
    unsafe {
        let handle = CreateJobObjectW(None, PCWSTR::null())?;
        let job = OwnedHandle::from_raw_handle(handle.0);
        SetInformationJobObject(
            handle,
            JobObjectExtendedLimitInformation,
            std::ptr::from_ref(&limits).cast(),
            std::mem::size_of_val(&limits) as u32,
        )?;
        AssignProcessToJobObject(handle, HANDLE(child.as_raw_handle()))?;
        Ok(job)
    }
}
impl ManagedChild {
    fn spawn(command: &mut Command) -> Result<Self, String> {
        let mut process = command.spawn().map_err(error)?;
        #[cfg(windows)]
        let job = bind_lifetime(&process).map_err(|e| {
            kill(&mut process);
            format!("无法为桌宠专用服务设置退出清理，已停止本次启动。{e}")
        })?;
        Ok(Self {
            process,
            #[cfg(windows)]
            _job: job,
        })
    }
}
impl Drop for ManagedChild {
    fn drop(&mut self) {
        kill(&mut self.process);
    }
}
static SERVER: Mutex<Option<ManagedChild>> = Mutex::new(None);
static GATE: Mutex<Option<ManagedChild>> = Mutex::new(None);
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
fn alive(child: &mut Option<ManagedChild>) -> bool {
    if child
        .as_mut()
        .is_some_and(|c| matches!(c.process.try_wait(), Ok(None)))
    {
        true
    } else {
        child.take();
        false
    }
}
fn kill(child: &mut Child) {
    let _ = child.kill();
    let _ = child.wait();
}
fn close(state: &Mutex<Option<ManagedChild>>) {
    if let Ok(mut service) = state.lock() {
        service.take();
    }
}
// Use the job's kernel-maintained member list so unrelated Ollama instances
// and games never contribute to PenguinPal's process memory counter.
#[cfg(windows)]
pub(super) fn server_members() -> Option<Vec<u32>> {
    use std::os::windows::io::AsRawHandle;
    use windows::Win32::{
        Foundation::HANDLE,
        System::JobObjects::{JobObjectBasicProcessIdList, QueryInformationJobObject},
    };
    #[repr(C)]
    struct Members {
        assigned: u32,
        count: u32,
        pids: [usize; 128],
    }
    let server = SERVER.lock().ok()?;
    let job = &server.as_ref()?._job;
    let mut list = Members {
        assigned: 0,
        count: 0,
        pids: [0; 128],
    };
    // SAFETY: the guard keeps the handle alive. The fixed buffer has the
    // JOBOBJECT_BASIC_PROCESS_ID_LIST layout, including its trailing array.
    unsafe {
        QueryInformationJobObject(
            Some(HANDLE(job.as_raw_handle())),
            JobObjectBasicProcessIdList,
            std::ptr::addr_of_mut!(list).cast(),
            std::mem::size_of::<Members>() as u32,
            None,
        )
        .ok()?;
    }
    if list.count != list.assigned {
        return None;
    }
    Some(
        list.pids
            .get(..list.count as usize)?
            .iter()
            .map(|id| *id as u32)
            .collect(),
    )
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
pub(super) static DEFAULT_CTX: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
pub(super) fn ensure_up(cfg: &Settings, root: &Path) -> Result<(), String> {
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
        return Err("端口 11439 被其他进程占用。若刚升级桌宠，请先退出旧版专用引擎或重启电脑后重试。其他服务未被关闭。".into());
    }
    proc.take();
    let dir = cfg.dir();
    let runtime = dir.join("runtime");
    if !runtime.join(".penguin-runtime").is_file() {
        return Err("请先安装 Ollama 引擎。".into());
    }
    let mut command = hidden(&runtime.join("ollama.exe"));
    if let Some(proxy) = download::windows_proxy() {
        command.env("HTTPS_PROXY", proxy);
    }
    // The OpenAI-compatible gateway shares one Ollama process default.
    let hw = hardware(&dir);
    let default_ctx = policy::cached(root, cfg)
        .iter()
        .map(|m| context::window(m, &hw))
        .min()
        .unwrap_or(4096);
    DEFAULT_CTX.store(default_ctx, Ordering::Relaxed);
    let mut child = ManagedChild::spawn(
        command
            .arg("serve")
            .current_dir(&runtime)
            .env("OLLAMA_MODELS", dir.join("models"))
            .env("OLLAMA_HOST", "127.0.0.1:11439")
            .env("OLLAMA_KEEP_ALIVE", "5m")
            .env("OLLAMA_NUM_PARALLEL", "1")
            .env("OLLAMA_CONTEXT_LENGTH", default_ctx.to_string())
            .env("OLLAMA_MAX_LOADED_MODELS", "1")
            .env("OLLAMA_NO_CLOUD", "1"),
    )?;
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(25) {
        if child.process.try_wait().map_err(error)?.is_some() {
            return Err("启动失败，请检查 Ollama 运行库和端口。".into());
        }
        if open(11439) {
            *proc = Some(child);
            return Ok(());
        }
        thread::sleep(Duration::from_millis(200));
    }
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
    let mut child = ManagedChild::spawn(
        hidden(&bin)
            .arg(script)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .env(
                "PENGUIN_GATEWAY",
                json!({"base":base,"token":key,"port":11440,"root":root}).to_string(),
            ),
    )?;
    let mut stdout = BufReader::new(child.process.stdout.take().ok_or("网关进程没有输出")?);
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
#[cfg(any(windows, test))]
fn gpu_memory(csv: &str) -> Option<(&str, u64, u64)> {
    csv.lines()
        .filter_map(|line| {
            let mut fields = line.rsplitn(3, ',').map(str::trim);
            let free = fields.next()?.parse::<u64>().ok()?;
            let total = fields.next()?.parse::<u64>().ok()?;
            let name = fields.next()?;
            if name.is_empty() || total == 0 || free > total {
                return None;
            }
            Some((
                name,
                total.checked_mul(1048576)?,
                free.checked_mul(1048576)?,
            ))
        })
        .max_by_key(|entry| entry.1)
}
// This cheap path is also used while Node is running. No process launch or disk I/O.
pub(super) fn available_ram() -> Option<u64> {
    #[cfg(windows)]
    {
        let mut memory = [0u64; 8];
        memory[0] = 64;
        // SAFETY: MEMORYSTATUSEX is 64 bytes with the first DWORD set to its size.
        if unsafe { GlobalMemoryStatusEx(memory.as_mut_ptr()) } != 0 {
            return Some(memory[2]);
        }
    }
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
                .stdout(Stdio::piped())
                .args([
                    "--query-gpu=name,memory.total,memory.free,temperature.gpu,power.draw",
                    "--format=csv,noheader,nounits",
                ])
                .output()
            {
                let s = String::from_utf8_lossy(&out.stdout);
                let mut rows = vec![];
                for line in s.lines() {
                    let mut parts = line.rsplitn(3, ',').map(str::trim);
                    let power = parts.next().and_then(|v| v.parse::<f64>().ok());
                    let temp = parts.next().and_then(|v| v.parse::<u64>().ok());
                    if let Some(row) = parts.next() {
                        rows.push(row);
                        if temp > info["temperature"].as_u64() {
                            info["temperature"] = json!(temp)
                        }
                        if power > info["watts"].as_f64() {
                            info["watts"] = json!(power)
                        }
                    }
                }
                let memory = rows.join("\n");
                if let Some((name, total, free)) =
                    gpu_memory(&memory).filter(|_| out.status.success())
                {
                    info["gpu"] = json!(name);
                    info["vram"] = json!(total);
                    info["vfree"] = json!(free)
                }
            }
        }
    }
    info
}

#[cfg(test)]
mod tests {
    use super::*;
    // The test runner re-executes only this test in an isolated parent process.
    // Exit without destructors to exercise the Windows job, not the normal Drop path.
    #[cfg(windows)]
    #[test]
    fn managed_service_releases_port_on_normal_and_abrupt_exit() {
        use std::net::TcpListener;
        const ROLE: &str = "PENGUINPAL_JOB_TEST_ROLE";
        const PORT: &str = "PENGUINPAL_JOB_TEST_PORT";
        let address = |port: u16| std::net::SocketAddr::from(([127, 0, 0, 1], port));
        let exe = std::env::current_exe().unwrap();
        let fixture = || {
            let mut cmd = hidden(&exe);
            cmd.args([
                "--exact",
                "local_ai::runtime::tests::managed_service_releases_port_on_normal_and_abrupt_exit",
                "--nocapture",
            ]);
            cmd
        };
        if let Ok(role) = std::env::var(ROLE) {
            let port = std::env::var(PORT).unwrap().parse::<u16>().unwrap();
            if role == "listener" {
                let _socket = TcpListener::bind(address(port)).unwrap();
                thread::sleep(Duration::from_secs(20));
                return;
            }
            let mut cmd = if let Some(bin) = std::env::var_os("PENGUINPAL_TEST_OLLAMA_EXE") {
                let mut cmd = hidden(Path::new(&bin));
                let root = std::env::current_dir().unwrap();
                cmd.arg("serve")
                    .env("OLLAMA_HOST", format!("127.0.0.1:{port}"))
                    .env("OLLAMA_MODELS", root.join("models"))
                    .env("OLLAMA_NO_CLOUD", "1")
                    .env("USERPROFILE", &root)
                    .env("HOME", &root)
                    .env("LOCALAPPDATA", &root)
                    .env("APPDATA", &root)
                    .env("TEMP", &root)
                    .env("TMP", &root);
                cmd
            } else {
                fixture()
            };
            let child = ManagedChild::spawn(cmd.env(ROLE, "listener")).unwrap();
            let pid = child.process.id();
            *SERVER.lock().unwrap() = Some(child);
            let members = server_members().expect("managed job should be queryable");
            assert!(members.contains(&pid));
            assert!(!members.contains(&std::process::id()));
            let mut child = SERVER.lock().unwrap().take().unwrap();
            let start = Instant::now();
            while !open(port) {
                assert!(start.elapsed() < Duration::from_secs(12));
                assert!(child.process.try_wait().unwrap().is_none());
                thread::sleep(Duration::from_millis(50));
            }
            if role == "abrupt" {
                std::process::exit(0);
            }
            drop(child);
            return;
        }
        let independent = TcpListener::bind(address(0)).unwrap();
        for role in ["normal", "abrupt"] {
            let root = tempfile::tempdir().unwrap();
            let port = TcpListener::bind(address(0))
                .unwrap()
                .local_addr()
                .unwrap()
                .port();
            let output = fixture()
                .env(ROLE, role)
                .env(PORT, port.to_string())
                .current_dir(root.path())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .output()
                .unwrap();
            assert!(output.status.success(), "{role}: {output:?}");
            let deadline = Instant::now() + Duration::from_secs(5);
            while TcpListener::bind(address(port)).is_err() {
                assert!(
                    Instant::now() < deadline,
                    "{role}: port {port} still occupied"
                );
                thread::sleep(Duration::from_millis(50));
            }
            assert!(open(independent.local_addr().unwrap().port()));
            println!("{role} exit released port {port}, independent listener preserved");
        }
    }
    #[test]
    fn gpu_memory_ignores_headers_and_invalid_rows() {
        let csv =
            "Driver warning\r\nGPU, 4096, 4000\r\nNVIDIA GeForce RTX 4060 Ti, 16380, 14062\r\n";
        assert_eq!(
            gpu_memory(csv),
            Some((
                "NVIDIA GeForce RTX 4060 Ti",
                16380 * 1048576u64,
                14062 * 1048576u64
            ))
        );
        assert!(gpu_memory("GPU, N/A, N/A\nGPU, 42, 99").is_none());
    }
    #[cfg(windows)]
    #[test]
    fn hidden_nvidia_query_returns_hardware_if_available() {
        let exe =
            PathBuf::from(std::env::var_os("SystemRoot").unwrap()).join("System32/nvidia-smi.exe");
        if !exe.is_file() {
            return;
        }
        let report = Command::new(exe)
            .args([
                "--query-gpu=name,memory.total,memory.free",
                "--format=csv,noheader,nounits",
            ])
            .output()
            .unwrap();
        if report.status.success() {
            if let Some((name, total, _)) = gpu_memory(&String::from_utf8_lossy(&report.stdout)) {
                let info = hardware(Path::new("."));
                assert_eq!(info["gpu"], name);
                assert_eq!(info["vram"], total);
                assert!(info["vfree"].is_u64());
                println!("{} {}", info["gpu"], info["vram"]);
            }
        }
    }
}
