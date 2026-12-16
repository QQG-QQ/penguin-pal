use super::{session, Result, Site};
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use std::{
    io::{ErrorKind, Read, Write},
    sync::{mpsc, Arc, Mutex},
    time::Duration,
};
use tauri::{Emitter, WebviewWindow};

#[derive(Deserialize)]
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
    ) -> Result<Value> {
        let mut current = self.0.lock().map_err(|_| "终端忙。")?;
        if current.is_some() {
            return Err("请先断开当前终端。".into());
        }
        let stream: Box<dyn Stream> = if let Some(cfg) = port {
            Box::new(serial(cfg)?)
        } else {
            Box::new(shell(site.ok_or("缺少站点")?, password)?)
        };
        let (tx, rx) = mpsc::sync_channel(128);
        let stopped = Arc::new(AtomicBool::new(false));
        *current = Some(Connection {
            key: key.clone(),
            tx,
            stopped: stopped.clone(),
        });
        let console = self.clone();
        std::thread::spawn(move || {
            let result = pump(stream, rx, &stopped, |bytes| {
                window
                    .emit("terminal-data", json!({"key":key,"bytes":bytes}))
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
            let _ = window.emit("terminal-end", json!({"key":key,"error":result.err()}));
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
}
#[cfg(test)]
mod tests {
    use super::*;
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
