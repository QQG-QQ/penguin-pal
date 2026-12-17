use super::{session, Result, Site, WINDOW};
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use std::{
    io::{ErrorKind, Read, Write},
    sync::{mpsc, Arc, Mutex},
    time::{Duration, Instant},
};
use tauri::{Emitter, Manager, WebviewWindow};

#[derive(Deserialize, serde::Serialize)]
pub(crate) struct Serial {
    port: String,
    baud: u32,
    bits: u8,
    stop: u8,
    parity: String,
    flow: String,
}
pub(crate) enum Input {
    Bytes(Vec<u8>),
    Resize(u32, u32),
}
struct Connection {
    key: String,
    tx: mpsc::SyncSender<Input>,
    stopped: Arc<AtomicBool>,
}
#[derive(Clone, Default)]
pub(crate) struct Console(Arc<Mutex<Option<Connection>>>);
pub(super) struct SessionView {
    pub owner: String,
    pub console: Console,
    pub pending: Option<Pending>,
    pub info: Value,
    pub history: std::collections::VecDeque<u8>,
}
pub(super) struct Pending {
    target: String,
    since: Instant,
}
impl SessionView {
    fn reserve(&mut self, source: &str, target: &str) -> Result<()> {
        if self.owner != source
            || source == target
            || self
                .pending
                .as_ref()
                .is_some_and(|p| p.since.elapsed() < Duration::from_secs(15))
        {
            return Err("终端不在此窗口或正在移动。".into());
        }
        self.pending = Some(Pending {
            target: target.into(),
            since: Instant::now(),
        });
        Ok(())
    }
    fn waiting_for(&self, label: &str) -> bool {
        self.pending.as_ref().is_some_and(|p| p.target == label)
    }
    fn handoff(&mut self, target: &str, notify: impl FnOnce(&str) -> Result<()>) -> Result<Value> {
        if !self.waiting_for(target) {
            return Err("该终端未移至此窗口。".into());
        }
        // The caller holds the same lock as the output pump until ownership changes.
        let data = json!({"session":self.info,"bytes":self.history});
        self.pending = None;
        notify(&self.owner)?;
        self.owner = target.into();
        Ok(data)
    }
}

fn dropped_on(source: &WebviewWindow, target: &WebviewWindow, [x, y]: [i32; 2]) -> Result<bool> {
    if !target.is_visible().unwrap_or(false) || target.is_minimized().unwrap_or(true) {
        return Ok(false);
    }
    let origin = source
        .inner_position()
        .map_err(|_| "无法获取终端窗口位置。")?;
    let x = origin.x.saturating_add(x);
    let y = origin.y.saturating_add(y);
    #[cfg(windows)]
    {
        use windows::Win32::{
            Foundation::POINT,
            UI::WindowsAndMessaging::{GetAncestor, WindowFromPoint, GA_ROOT},
        };
        let hwnd = target.hwnd().map_err(|_| "无法获取主窗口。")?;
        // The hit can be a WebView2 child. Reject obscured parts of the main window.
        Ok(unsafe { GetAncestor(WindowFromPoint(POINT { x, y }), GA_ROOT) } == hwnd)
    }
    #[cfg(not(windows))]
    {
        let pos = target
            .inner_position()
            .map_err(|_| "无法获取主窗口位置。")?;
        let size = target.inner_size().map_err(|_| "无法获取主窗口大小。")?;
        Ok(x >= pos.x
            && y >= pos.y
            && x.abs_diff(pos.x) < size.width
            && y.abs_diff(pos.y) < size.height)
    }
}

impl super::ManagerState {
    pub(super) fn detach(&self, window: &WebviewWindow, key: String) -> Result<Value> {
        use tauri::{WebviewUrl, WebviewWindowBuilder, WindowEvent};
        let label = format!("terminal-{}", uuid::Uuid::new_v4());
        let title = {
            let mut map = self.consoles.lock().map_err(|_| "终端忙。")?;
            let entry = map.get_mut(&key).ok_or("终端已关闭。")?;
            entry.reserve(window.label(), &label)?;
            if entry.info["port"].is_null() {
                "SSH"
            } else {
                "串口"
            }
        };
        let builder = WebviewWindowBuilder::new(
            window.app_handle(),
            label.clone(),
            WebviewUrl::App("files.html".into()),
        )
        .title(format!("PenguinPal · {title}"))
        .inner_size(1000., 660.)
        .min_inner_size(650., 400.);
        let win = builder.build().map_err(|_| {
            self.release_window(&label);
            "无法创建终端窗口。"
        })?;
        let service = self.clone();
        win.on_window_event(move |event| {
            if matches!(event, WindowEvent::Destroyed) {
                service.release_window(&label)
            }
        });
        Ok(Value::Null)
    }
    pub(super) fn redock(
        &self,
        window: &WebviewWindow,
        key: &str,
        point: Option<[i32; 2]>,
    ) -> Result<Value> {
        if !window.label().starts_with("terminal-") {
            return Err("只能从独立窗口移回标签。".into());
        }
        let app = window.app_handle();
        let main = app
            .get_webview_window(WINDOW)
            .ok_or("请先打开远程文件管理。")?;
        if let Some(point) = point {
            if !dropped_on(window, &main, point)? {
                return Ok(json!(false));
            }
        }
        {
            let mut map = self.consoles.lock().map_err(|_| "终端忙。")?;
            let entry = map.get_mut(key).ok_or("终端已关闭。")?;
            entry.reserve(window.label(), WINDOW)?;
            if app.emit_to(WINDOW, "terminal-return", key).is_err() {
                entry.pending = None;
                return Err("无法通知主窗口接收终端。".into());
            }
        }
        let _ = main.show();
        let _ = main.unminimize();
        let _ = main.set_focus();
        Ok(json!(true))
    }
    pub(super) fn close_empty(&self, window: &WebviewWindow) -> Result<Value> {
        let label = window.label();
        if !label.starts_with("terminal-")
            || self
                .consoles
                .lock()
                .map_err(|_| "终端忙。")?
                .values()
                .any(|view| view.owner == label || view.waiting_for(label))
        {
            return Err("此窗口还有终端连接。".into());
        }
        window.close().map_err(|_| "无法关闭空窗口。")?;
        Ok(Value::Null)
    }
    fn release_window(&self, label: &str) {
        let mut removed = Vec::new();
        if let Ok(mut map) = self.consoles.lock() {
            map.retain(|_, entry| {
                if entry.waiting_for(label) {
                    entry.pending = None
                }
                if entry.owner == label {
                    removed.push(entry.console.clone());
                    false
                } else {
                    true
                }
            });
        }
        for console in removed {
            tauri::async_runtime::spawn_blocking(move || console.close());
        }
    }
    pub(super) fn attach(&self, window: &WebviewWindow, key: Option<&str>) -> Result<Value> {
        let mut map = self.consoles.lock().map_err(|_| "终端忙。")?;
        let label = window.label();
        let (key, entry) = match (label, key) {
            (WINDOW, Some(key)) => map.get_mut(key).map(|entry| (key, entry)),
            (WINDOW, None) | (_, Some(_)) => None,
            (_, None) => map
                .iter_mut()
                .find(|(_, e)| e.waiting_for(label))
                .map(|(k, e)| (k.as_str(), e)),
        }
        .ok_or("没有等待接管的会话。")?;
        entry.handoff(label, |source| {
            window
                .app_handle()
                .emit_to(source, "terminal-moved", key)
                .map_err(|_| "无法移出原标签。".into())
        })
    }
}
pub fn ports() -> Result<Value> {
    Ok(json!(serialport::available_ports()
        .map_err(|_| "无法枚举串口。")?
        .iter()
        .map(|p| p.port_name.clone())
        .collect::<Vec<_>>()))
}
trait Stream: Read + Write + Send {
    fn resize(&mut self, _width: u32, _height: u32) {}
    fn serial(&self) -> bool {
        false
    }
}
pub(super) struct Shell(ssh2::Channel, ssh2::Session);
impl Read for Shell {
    fn read(&mut self, b: &mut [u8]) -> std::io::Result<usize> {
        self.0.read(b)
    }
}
impl Write for Shell {
    fn write(&mut self, b: &[u8]) -> std::io::Result<usize> {
        self.0.write(b)
    }
    fn flush(&mut self) -> std::io::Result<()> {
        self.0.flush()
    }
}
impl Stream for Shell {
    fn resize(&mut self, w: u32, h: u32) {
        let _ = self.0.request_pty_size(w, h, None, None);
    }
}
impl Drop for Shell {
    fn drop(&mut self) {
        self.1.set_blocking(true);
        self.1.set_timeout(1500);
        let _ = self.0.close();
        let _ = self.1.disconnect(None, "Closed", None);
    }
}
impl Stream for Box<dyn serialport::SerialPort> {
    fn serial(&self) -> bool {
        true
    }
}
fn serial(s: Serial) -> Result<Box<dyn serialport::SerialPort>> {
    use serialport::{DataBits, FlowControl, Parity, StopBits};
    if !(50..=4000000).contains(&s.baud)
        || !serialport::available_ports()
            .map_err(|_| "串口不可用。")?
            .iter()
            .any(|p| p.port_name == s.port)
    {
        return Err("请检查端口与波特率。".into());
    }
    serialport::new(s.port, s.baud)
        .data_bits(match s.bits {
            5 => DataBits::Five,
            6 => DataBits::Six,
            7 => DataBits::Seven,
            8 => DataBits::Eight,
            _ => return Err("无效数据位".into()),
        })
        .stop_bits(match s.stop {
            1 => StopBits::One,
            2 => StopBits::Two,
            _ => return Err("无效停止位".into()),
        })
        .parity(match s.parity.as_str() {
            "none" => Parity::None,
            "odd" => Parity::Odd,
            "even" => Parity::Even,
            _ => return Err("无效校验位".into()),
        })
        .flow_control(match s.flow.as_str() {
            "none" => FlowControl::None,
            "hardware" => FlowControl::Hardware,
            "software" => FlowControl::Software,
            _ => return Err("无效流控".into()),
        })
        .timeout(Duration::from_millis(30))
        .open()
        .map_err(|_| "无法打开串口，请检查占用和参数。".into())
}
fn shell(site: Site, password: String) -> Result<Shell> {
    let (ssh, pin, known) = session(&site.server()?)?;
    if !known && pin != site.fingerprint {
        return Err("请先确认指纹。".into());
    }
    super::authenticate(&ssh, &site.username, &password)?;
    interactive(ssh)
}
pub(super) fn interactive(ssh: ssh2::Session) -> Result<Shell> {
    let mut ch = ssh.channel_session().map_err(|_| "无法打开 SSH 会话。")?;
    ch.request_pty("xterm-256color", None, Some((100, 28, 0, 0)))
        .map_err(|_| "服务器不允许交互终端。")?;
    ch.shell().map_err(|_| "无法启动交互终端。")?;
    ssh.set_blocking(false);
    Ok(Shell(ch, ssh))
}
fn pump(
    mut io: Box<dyn Stream>,
    rx: mpsc::Receiver<Input>,
    stopped: &AtomicBool,
    mut send: impl FnMut(&[u8]) -> bool,
) -> Result<()> {
    let mut buf = [0; 16384];
    let mut pending = std::collections::VecDeque::new();
    loop {
        if stopped.load(Ordering::Acquire) {
            return Ok(());
        }
        if pending.is_empty() {
            match rx.try_recv() {
                Ok(Input::Bytes(bytes)) => pending.extend(bytes),
                Ok(Input::Resize(w, h)) => io.resize(w, h),
                Err(mpsc::TryRecvError::Disconnected) => return Ok(()),
                _ => (),
            }
        }
        if !pending.is_empty() {
            match io.write(pending.make_contiguous()) {
                Ok(0) => return Err("终端写入中断。".into()),
                Ok(n) => {
                    pending.drain(..n);
                }
                Err(e) if e.kind() == ErrorKind::WouldBlock => (),
                Err(_) => return Err("终端写入失败。".into()),
            }
        }
        match io.read(&mut buf) {
            Ok(0) if !io.serial() => return Ok(()),
            Ok(0) => std::thread::sleep(Duration::from_millis(10)),
            Ok(n) => {
                if !send(&buf[..n]) {
                    return Ok(());
                }
            }
            Err(e) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut) => {
                std::thread::sleep(Duration::from_millis(6))
            }
            Err(_) => return Err("终端连接已中断。".into()),
        }
    }
}
impl Console {
    pub fn open(
        &self,
        window: WebviewWindow,
        key: String,
        port: Option<Serial>,
        site: Option<Site>,
        password: String,
        save_password: bool,
    ) -> Result<Value> {
        let mut current = self.0.lock().map_err(|_| "终端忙。")?;
        if current.is_some() {
            return Err("请先断开当前终端。".into());
        }
        let stream: Box<dyn Stream> = if let Some(cfg) = port {
            Box::new(serial(cfg)?)
        } else {
            let s = site.ok_or("缺少站点")?;
            if s.fingerprint.is_empty() {
                return Err("请先核对服务器指纹。".into());
            }
            let stream = shell(s.clone(), password.clone())?;
            let state = window.state::<super::ManagerState>();
            state.update_book(&s, false, save_password.then_some(password.as_str()))?;
            let _ = window.app_handle().emit("file-sites-changed", ());
            Box::new(stream)
        };
        let (tx, rx) = mpsc::sync_channel(128);
        let stopped = Arc::new(AtomicBool::new(false));
        *current = Some(Connection {
            key: key.clone(),
            tx,
            stopped: stopped.clone(),
        });
        let console = self.clone();
        let app = window.app_handle().clone();
        let consoles = app.state::<super::ManagerState>().consoles.clone();
        std::thread::spawn(move || {
            let result = pump(stream, rx, &stopped, |bytes| {
                let Ok(mut map) = consoles.lock() else {
                    return false;
                };
                let Some(view) = map.get_mut(&key) else {
                    return false;
                };
                view.history.extend(bytes);
                let trim = view.history.len().saturating_sub(512 * 1024);
                view.history.drain(..trim);
                app.emit_to(
                    view.owner.as_str(),
                    "terminal-data",
                    json!({"key":key,"bytes":bytes}),
                )
                .is_ok()
            });
            if let Ok(mut slot) = console.0.lock() {
                if slot
                    .as_ref()
                    .is_some_and(|s| Arc::ptr_eq(&s.stopped, &stopped))
                {
                    slot.take();
                }
            }
            let removed = consoles.lock().ok().and_then(|mut map| map.remove(&key));
            if let Some(view) = removed {
                let _ = app.emit_to(
                    view.owner.as_str(),
                    "terminal-end",
                    json!({"key":key,"error":result.err()}),
                );
            }
        });
        Ok(Value::Null)
    }
    pub fn input(&self, key: &str, input: Option<Input>) -> Result<Value> {
        let cur = self.0.lock().map_err(|_| "终端忙。")?;
        if let Some(conn) = cur
            .as_ref()
            .filter(|v| v.key == key && !v.stopped.load(Ordering::Acquire))
        {
            if let Some(data) = input {
                conn.tx
                    .try_send(data)
                    .map_err(|_| "发送队列已满或终端已断开。")?;
            } else {
                conn.stopped.store(true, Ordering::Release);
            }
        } else if input.is_some() {
            return Err("请先连接终端。".into());
        }
        Ok(Value::Null)
    }
    pub fn close(&self) {
        if let Ok(lock) = self.0.lock() {
            if let Some(conn) = lock.as_ref() {
                conn.stopped.store(true, Ordering::Release)
            }
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn returning_a_session_requires_its_owner_and_the_reserved_window() {
        for port in [Value::Null, json!({"port":"test","baud":1500000})] {
            let mut view = SessionView {
                owner: WINDOW.into(),
                pending: None,
                console: Console::default(),
                info: json!({"key":"active","port":port}),
                history: Vec::from(&b"before"[..]).into(),
            };
            let connection = view.console.clone();
            let child = "terminal-test";
            assert!(view.reserve(child, WINDOW).is_err());
            view.reserve(WINDOW, child).unwrap();
            assert!(view.handoff("terminal-other", |_| Ok(())).is_err());
            view.handoff(child, |_| Ok(())).unwrap();
            view.reserve(child, WINDOW).unwrap();
            assert!(view.reserve(child, WINDOW).is_err());
            assert!(view
                .handoff(WINDOW, |_| Err("delivery failed".into()))
                .is_err());
            assert_eq!(view.owner, child);
            view.reserve(child, WINDOW).unwrap();
            view.history.extend(b"after");
            let data = view
                .handoff(WINDOW, |old| {
                    assert_eq!(old, child);
                    Ok(())
                })
                .unwrap();
            assert_eq!(data["session"]["port"], port);
            assert_eq!(data["bytes"], json!(b"beforeafter"));
            assert!(Arc::ptr_eq(&connection.0, &view.console.0));
            assert!(view.handoff(WINDOW, |_| Ok(())).is_err());
            assert_eq!(view.owner, WINDOW);
        }
    }

    struct Mock(std::io::Cursor<Vec<u8>>, Arc<Mutex<Vec<u8>>>);
    impl Stream for Mock {}
    impl Read for Mock {
        fn read(&mut self, b: &mut [u8]) -> std::io::Result<usize> {
            self.0.read(b)
        }
    }
    impl Write for Mock {
        fn write(&mut self, b: &[u8]) -> std::io::Result<usize> {
            self.1.lock().unwrap().extend_from_slice(b);
            Ok(b.len())
        }
        fn flush(&mut self) -> std::io::Result<()> {
            Ok(())
        }
    }
    #[test]
    fn binary_roundtrip() {
        let (tx, rx) = mpsc::sync_channel(4);
        let written = Arc::new(Mutex::new(vec![]));
        tx.send(Input::Bytes(vec![0, 255, 13])).unwrap();
        let mut got = vec![];
        pump(
            Box::new(Mock(std::io::Cursor::new(vec![128, 0, 3]), written.clone())),
            rx,
            &false.into(),
            |bytes| {
                got.extend_from_slice(bytes);
                true
            },
        )
        .unwrap();
        assert_eq!(got, [128, 0, 3]);
        assert_eq!(*written.lock().unwrap(), [0, 255, 13]);
    }
    #[test]
    fn stop_discards_queued_input() {
        let (tx, rx) = mpsc::sync_channel(4);
        let written = Arc::new(Mutex::new(vec![]));
        tx.send(Input::Bytes(vec![13])).unwrap();
        pump(
            Box::new(Mock(std::io::Cursor::new(vec![]), written.clone())),
            rx,
            &true.into(),
            |_| true,
        )
        .unwrap();
        assert!(written.lock().unwrap().is_empty());
    }
}
#[cfg(test)]
pub(super) fn test_shell(ssh: ssh2::Session) -> Result<()> {
    let (tx, rx) = mpsc::sync_channel(4);
    tx.send(Input::Resize(97, 29)).unwrap();
    tx.send(Input::Bytes(
        b"printf '\\120\\120\\137\\117\\113\\012'\nexit\n".to_vec(),
    ))
    .unwrap();
    let stop = Arc::new(AtomicBool::new(false));
    let deadline = stop.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(15));
        deadline.store(true, Ordering::Release);
    });
    let mut output = Vec::new();
    pump(Box::new(interactive(ssh)?), rx, &stop, |data| {
        output.extend_from_slice(data);
        output.len() < 65536
    })?;
    if stop.load(Ordering::Acquire) || !output.windows(5).any(|w| w == b"PP_OK") {
        return Err("terminal output missing or timed out".into());
    }
    Ok(())
}
