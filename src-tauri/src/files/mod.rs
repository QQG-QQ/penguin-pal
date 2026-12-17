//! File management and interactive terminals use independent sessions.
#[cfg(test)]
mod acceptance;
mod credentials;
mod filesystem;
mod opening;
mod reconcile;
mod storage;
mod terminal;
#[cfg(test)]
mod tests;
mod transfer;
use crate::companion_sync_transport::{session, Server};
use filesystem::{change, Side};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use ssh2::Sftp;
use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
};
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;

type Result<T> = std::result::Result<T, String>;
const WINDOW: &str = "files";

#[derive(Clone, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Site {
    name: String,
    host: String,
    port: u16,
    username: String,
    fingerprint: String,
}
impl Site {
    fn server(&self) -> Result<Server> {
        if self.name.trim().is_empty()
            || self.name.len() > 150
            || self.name.chars().any(char::is_control)
        {
            return Err("请填写站点名称。".into());
        }
        let server = Server {
            host: self.host.clone(),
            port: self.port,
            username: self.username.clone(),
            namespace: "files".into(),
            fingerprint: self.fingerprint.clone(),
        };
        server
            .validate()
            .map_err(|_| "请检查服务器、端口和用户名。")?;
        Ok(server)
    }
}

struct Link {
    sftp: Sftp,
    ssh: ssh2::Session,
    home: String,
}
impl Drop for Link {
    fn drop(&mut self) {
        let _ = self.sftp.shutdown();
        let _ = self.ssh.disconnect(None, "Session closed", None);
    }
}
fn authenticate(ssh: &ssh2::Session, username: &str, password: &str) -> Result<()> {
    if password.is_empty() {
        ssh.userauth_agent(username)
            .map_err(|_| "SSH Agent 登录失败，请检查密钥或改用密码。")?;
    } else {
        ssh.userauth_password(username, password)
            .map_err(|_| "SSH 登录失败，请检查用户名和密码。")?;
    }
    if !ssh.authenticated() {
        return Err("SSH 身份验证未完成。".into());
    }
    Ok(())
}
fn connect(site: &Site, password: &str) -> Result<Link> {
    let server = site.server()?;
    let (ssh, fingerprint, known) = session(&server)?;
    if !known && fingerprint != site.fingerprint {
        return Err("请先核对服务器指纹。".into());
    }
    authenticate(&ssh, &site.username, password)?;
    let sftp = ssh
        .sftp()
        .map_err(|_| "无法启动 SFTP，请确认服务器已启用 SFTP 子系统。")?;
    let home = sftp
        .realpath(Path::new("."))
        .map_err(|_| "无法获取远程主目录。")?;
    Ok(Link {
        sftp,
        ssh,
        home: filesystem::remote_text(&home)?,
    })
}

#[derive(Clone)]
pub(crate) struct ManagerState {
    consoles: Arc<Mutex<HashMap<String, terminal::SessionView>>>,
    stores: Arc<Mutex<HashMap<String, opendal::blocking::Operator>>>,
    writes: Arc<Mutex<()>>,
    copies: Arc<Mutex<HashMap<String, opening::Copy>>>,
    sites: PathBuf,
    links: Arc<Mutex<HashMap<String, Arc<Link>>>>,
    active: Arc<Mutex<Option<(String, Arc<AtomicBool>)>>>,
    book_lock: Arc<Mutex<()>>,
}
impl ManagerState {
    pub(crate) fn new(root: &Path) -> Self {
        Self {
            sites: root.join("file-sites.json"),
            consoles: Default::default(),
            stores: Default::default(),
            writes: Default::default(),
            copies: Default::default(),
            links: Default::default(),
            active: Default::default(),
            book_lock: Default::default(),
        }
    }
    fn book(&self) -> Result<Vec<Site>> {
        match fs::read(&self.sites) {
            Ok(bytes) => serde_json::from_slice(&bytes)
                .map_err(|_| "站点列表格式异常，已保留原文件。".into()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(vec![]),
            Err(_) => Err("无法读取站点列表。".into()),
        }
    }
    fn update(&self, site: &Site, forget: bool) -> Result<Vec<Site>> {
        self.update_book(site, forget, None)
    }
    fn update_book(&self, site: &Site, forget: bool, password: Option<&str>) -> Result<Vec<Site>> {
        let _lock = self.book_lock.lock().map_err(|_| "站点列表忙。")?;
        site.server()?;
        let mut sites = self.book()?;
        if let Some(old) = sites.iter().find(|v| v.name == site.name) {
            if !forget
                && (old.host != site.host
                    || old.port != site.port
                    || old.username != site.username
                    || (!old.fingerprint.is_empty() && old.fingerprint != site.fingerprint))
            {
                return Err("同名站点信息不同，请更换名称或先移除旧站点。".into());
            }
            if forget && old != site {
                return Err("站点已变化，请刷新后重试。".into());
            }
            if forget || old != site {
                old.delete_password()?;
            }
        }
        sites.retain(|v| v.name != site.name);
        if !forget {
            sites.push(site.clone())
        }
        let parent = self.sites.parent().ok_or("站点路径无效。")?;
        fs::create_dir_all(parent).map_err(|_| "无法创建站点目录。")?;
        let temp = tempfile::NamedTempFile::new_in(parent).map_err(|_| "无法创建站点文件。")?;
        serde_json::to_writer(temp.as_file(), &sites).map_err(|_| "无法保存站点。")?;
        temp.persist(&self.sites)
            .map_err(|_| "无法更新站点文件。")?;
        if let Some(password) = password {
            site.store_password(password)?;
        }
        Ok(sites)
    }
    fn link(&self, id: &str) -> Result<Arc<Link>> {
        self.links
            .lock()
            .map_err(|_| "会话忙。")?
            .get(id)
            .cloned()
            .ok_or("请先连接服务器。".into())
    }
    fn dispatch(&self, window: WebviewWindow, request: Request) -> Result<Value> {
        let input = |key: &str, data| {
            let console = self
                .consoles
                .lock()
                .map_err(|_| "终端忙。")?
                .get(key)
                .filter(|entry| entry.owner == window.label())
                .map(|entry| entry.console.clone());
            match console {
                Some(c) => c.input(key, data),
                None if data.is_none() => Ok(Value::Null),
                None => Err("该终端已断开或已移至其他窗口。".into()),
            }
        };
        match request {
            Request::Detach { key } => self.detach(&window, key),
            Request::Attach { key } => self.attach(&window, key.as_deref()),
            Request::Redock { key, point } => self.redock(&window, &key, point),
            Request::CloseEmpty => self.close_empty(&window),
            Request::Ports => terminal::ports(),
            Request::Terminal {
                key,
                port,
                site,
                password,
                use_saved,
                save_password,
            } => {
                let password = match &site {
                    Some(s) if port.is_none() => self.resolve_password(s, password, use_saved)?,
                    _ => String::new(),
                };
                if Uuid::parse_str(&key).is_err() || port.is_some() == site.is_some() {
                    return Err("终端参数无效。".into());
                }
                let console = terminal::Console::default();
                {
                    let mut map = self.consoles.lock().map_err(|_| "终端忙。")?;
                    if map.contains_key(&key) {
                        return Err("终端已存在。".into());
                    }
                    if map.len() >= 32 {
                        return Err("已达到 32 个终端上限。".into());
                    }
                    if window
                        .app_handle()
                        .get_webview_window(window.label())
                        .is_none()
                    {
                        return Err("窗口已关闭。".into());
                    }
                    map.insert(
                        key.clone(),
                        terminal::SessionView {
                            owner: window.label().to_owned(),
                            console: console.clone(),
                            pending: None,
                            info: json!({"key":key,"site":site,"port":port}),
                            history: Default::default(),
                        },
                    );
                }
                let result = console.open(window, key.clone(), port, site, password, save_password);
                if result.is_err() {
                    self.consoles.lock().map_err(|_| "终端忙。")?.remove(&key);
                }
                result
            }
            Request::Send { key, bytes } if bytes.len() <= 65536 => {
                input(&key, Some(terminal::Input::Bytes(bytes)))
            }
            Request::Send { .. } => Err("一次发送不能超过 64 KiB。".into()),
            Request::Resize { key, cols, rows } => input(
                &key,
                Some(terminal::Input::Resize(
                    cols.clamp(2, 1024),
                    rows.clamp(1, 512),
                )),
            ),
            Request::Stop { key } => input(&key, None),
            Request::Storage { config } => {
                let op = storage::connect(config)?;
                let listing = storage::list(&op, "/")?;
                let id = Uuid::new_v4().to_string();
                let mut stores = self.stores.lock().map_err(|_| "存储忙。")?;
                if stores.len() >= 12 {
                    return Err("最多连接 12 个存储站点。".into());
                }
                stores.insert(id.clone(), op);
                Ok(json!({"id":id,"listing":listing}))
            }
            Request::Open { id, path, name } => self.open_file(id, path, name),
            Request::FinishCopy { key, upload } => self.finish_copy(&key, upload),
            Request::Read { id, path, name } => {
                reconcile::read_text(Side(Some(&self.link(&id)?.sftp)), &path, &name)
            }
            Request::Save {
                id,
                path,
                name,
                body,
                revision,
            } => {
                let _guard = self.writes.try_lock().map_err(|_| "正在写入文件。")?;
                let link = (!id.is_empty()).then(|| self.link(&id)).transpose()?;
                let side = Side(link.as_ref().map(|l| &l.sftp));
                reconcile::save_text(side, &path, &name, &body, &revision)?;
                Ok(Value::Null)
            }
            Request::Compare { id, local, remote } => Ok(json!(reconcile::compare(
                &self.link(&id)?.sftp,
                &local,
                &remote
            )?)),
            Request::Apply {
                id,
                local,
                remote,
                row,
                upload,
                overwrite,
            } => {
                let _guard = self.writes.try_lock().map_err(|_| "正在写入文件。")?;
                reconcile::apply(
                    &self.link(&id)?.sftp,
                    &local,
                    &remote,
                    row,
                    upload,
                    overwrite,
                )?;
                Ok(Value::Null)
            }
            Request::Init => {
                let home = std::env::var("USERPROFILE")
                    .or_else(|_| std::env::var("HOME"))
                    .map_err(|_| "无法获取本地主目录。")?;
                let sites = self.book()?;
                Ok(json!({"sites":sites,"passwordSites":Self::password_sites(&sites),"home":home}))
            }
            Request::ForgetPassword { site } => {
                self.forget_password(&site)?;
                let _ = window.app_handle().emit("file-sites-changed", ());
                Ok(Value::Null)
            }
            Request::Forget { site } => {
                let sites = self.update(&site, true)?;
                let _ = window.app_handle().emit("file-sites-changed", ());
                Ok(json!(sites))
            }
            Request::Probe { site } => {
                let (ssh, fingerprint, known) = session(&site.server()?)?;
                let _ = ssh.disconnect(None, "Host verification complete", None);
                Ok(json!({"fingerprint":fingerprint,"known":known}))
            }
            Request::Connect {
                site,
                password,
                remember,
                save_password,
                use_saved,
            } => {
                if save_password
                    && (!remember || site.fingerprint.is_empty() || password.is_empty())
                {
                    return Err("保存密码需要保存站点并输入密码。".into());
                }
                let password = self.resolve_password(&site, password, use_saved)?;
                let link = connect(&site, &password)?;
                let sites = if remember {
                    let saved =
                        self.update_book(&site, false, save_password.then_some(password.as_str()))?;
                    let _ = window.app_handle().emit("file-sites-changed", ());
                    saved
                } else {
                    self.book()?
                };
                let password_sites = Self::password_sites(&sites);
                let id = Uuid::new_v4().to_string();
                let home = link.home.clone();
                let mut links = self.links.lock().map_err(|_| "会话忙。")?;
                if links.len() >= 12 {
                    return Err("最多连接 12 个站点，请先断开空闲连接。".into());
                }
                links.insert(id.clone(), Arc::new(link));
                Ok(json!({"id":id,"home":home,"sites":sites,"passwordSites":password_sites}))
            }
            Request::Disconnect { id } => {
                self.stores.lock().map_err(|_| "存储忙。")?.remove(&id);
                let removed = self.links.lock().map_err(|_| "会话忙。")?.remove(&id);
                drop(removed);
                Ok(Value::Null)
            }
            Request::PickFiles => {
                let paths = window
                    .dialog()
                    .file()
                    .blocking_pick_files()
                    .unwrap_or_default()
                    .into_iter()
                    .map(|p| p.into_path().map_err(|_| "无效的文件路径。"))
                    .collect::<std::result::Result<Vec<_>, _>>()?;
                Ok(json!(paths))
            }
            Request::Pick => {
                let path = window.dialog().file().blocking_pick_folder();
                Ok(json!(path.and_then(|p| p.into_path().ok())))
            }
            Request::List { id, path } => {
                if let Some(id) = &id {
                    let op = self.stores.lock().map_err(|_| "存储忙。")?.get(id).cloned();
                    if let Some(op) = op {
                        return storage::list(&op, &path);
                    }
                }
                let link = id.as_deref().map(|id| self.link(id)).transpose()?;
                let side = Side(link.as_ref().map(|l| &l.sftp));
                let path = side.directory(&path)?;
                Ok(json!({"path":path,"entries":side.list(&path)?}))
            }
            Request::Change {
                id,
                path,
                action,
                name,
                value,
                confirmed,
            } => {
                let link = id.as_deref().map(|id| self.link(id)).transpose()?;
                let side = Side(link.as_ref().map(|l| &l.sftp));
                let _guard = self.writes.try_lock().map_err(|_| "正在写入文件。")?;
                change(side, &path, &action, &name, &value, confirmed)?;
                Ok(Value::Null)
            }
            Request::Cancel { job } => {
                if let Some((id, cancel)) = &*self.active.lock().map_err(|_| "队列忙。")? {
                    if id == &job {
                        cancel.store(true, Ordering::Release);
                    }
                }
                Ok(Value::Null)
            }
            Request::Copy {
                id,
                job,
                upload,
                source,
                destination,
            } => {
                let op = self
                    .stores
                    .lock()
                    .map_err(|_| "存储忙。")?
                    .get(&id)
                    .cloned();
                let _guard = self.writes.try_lock().map_err(|_| "正在写入文件。")?;
                let cancel = Arc::new(AtomicBool::new(false));
                {
                    let mut active = self.active.lock().map_err(|_| "队列忙。")?;
                    if active.is_some() {
                        return Err("已有传输任务正在运行。".into());
                    }
                    *active = Some((job.clone(), cancel.clone()));
                }
                let app = window.app_handle();
                let mut notice = std::time::Instant::now();
                let progress = |done: u64, total: u64| {
                    let _ = window.emit(
                        "files-progress",
                        json!({"job":job,"done":done,"total":total}),
                    );
                    if notice.elapsed().as_secs() >= 15 && total > 0 {
                        let _ = app.emit_to(
                            "main",
                            "files-notice",
                            format!(
                                "文件传输中，已完成 {:.0}%。",
                                done as f64 * 100. / total as f64
                            ),
                        );
                        notice = std::time::Instant::now();
                    }
                };
                let result = match op {
                    Some(op) => {
                        storage::copy(&op, upload, &source, &destination, &cancel, progress)
                    }
                    None => self.link(&id).and_then(|link| {
                        transfer::copy(&link.sftp, upload, &source, &destination, &cancel, progress)
                    }),
                };
                self.active.lock().map_err(|_| "队列忙。")?.take();
                let notice = match &result {
                    Ok(_) => {
                        if upload {
                            "上传完成。"
                        } else {
                            "下载完成。"
                        }
                    }
                    Err(_) if cancel.load(Ordering::Acquire) => "传输已取消。",
                    Err(_) => "传输未完成，请查看远程文件管理的队列。",
                };
                let _ = app.emit_to("main", "files-notice", notice);
                result.map(|size| json!(size))
            }
        }
    }
}

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase", deny_unknown_fields)]
pub(crate) enum Request {
    Detach {
        key: String,
    },
    Attach {
        key: Option<String>,
    },
    Redock {
        key: String,
        point: Option<[i32; 2]>,
    },
    CloseEmpty,
    Ports,
    Terminal {
        key: String,
        port: Option<terminal::Serial>,
        site: Option<Site>,
        password: String,
        #[serde(default, rename = "savePassword")]
        save_password: bool,
        #[serde(default, rename = "useSaved")]
        use_saved: bool,
    },
    Send {
        key: String,
        bytes: Vec<u8>,
    },
    Resize {
        key: String,
        cols: u32,
        rows: u32,
    },
    Stop {
        key: String,
    },
    Storage {
        config: storage::Config,
    },
    Open {
        id: Option<String>,
        path: String,
        name: String,
    },
    FinishCopy {
        key: String,
        upload: bool,
    },
    Read {
        id: String,
        path: String,
        name: String,
    },
    Save {
        id: String,
        path: String,
        name: String,
        body: String,
        revision: String,
    },
    Compare {
        id: String,
        local: String,
        remote: String,
    },
    Apply {
        id: String,
        local: String,
        remote: String,
        row: reconcile::Diff,
        upload: bool,
        overwrite: bool,
    },
    Init,
    ForgetPassword {
        site: Site,
    },
    Forget {
        site: Site,
    },
    Probe {
        site: Site,
    },
    Connect {
        site: Site,
        password: String,
        remember: bool,
        #[serde(default, rename = "useSaved")]
        use_saved: bool,
        #[serde(default, rename = "savePassword")]
        save_password: bool,
    },
    Disconnect {
        id: String,
    },
    Pick,
    PickFiles,
    List {
        id: Option<String>,
        path: String,
    },
    Change {
        id: Option<String>,
        path: String,
        action: String,
        name: String,
        value: String,
        confirmed: bool,
    },
    Copy {
        id: String,
        job: String,
        upload: bool,
        source: String,
        destination: String,
    },
    Cancel {
        job: String,
    },
}

pub(crate) fn show(app: &AppHandle) -> Result<()> {
    if let Some(w) = app.get_webview_window(WINDOW) {
        w.show().map_err(|_| "无法显示文件管理。")?;
        let _ = w.unminimize();
        return w.set_focus().map_err(|_| "无法聚焦文件管理。".into());
    }
    WebviewWindowBuilder::new(app, WINDOW, WebviewUrl::App("files.html".into()))
        .title("PenguinPal · 远程文件管理")
        .inner_size(1140., 750.)
        .min_inner_size(820., 560.)
        .center()
        .build()
        .map_err(|_| "无法创建文件管理窗口。")?;
    Ok(())
}
#[tauri::command]
pub(crate) async fn open_files(window: WebviewWindow) -> Result<()> {
    if window.label() != "main" {
        return Err("仅允许桌宠打开文件管理。".into());
    }
    show(window.app_handle())
}
#[tauri::command]
pub(crate) async fn file_manager(
    window: WebviewWindow,
    state: State<'_, ManagerState>,
    request: Request,
) -> Result<Value> {
    if window.label() != WINDOW
        && !(window.label().starts_with("terminal-")
            && matches!(
                &request,
                Request::Init
                    | Request::Ports
                    | Request::Terminal { .. }
                    | Request::Send { .. }
                    | Request::Resize { .. }
                    | Request::Stop { .. }
                    | Request::Probe { .. }
                    | Request::Detach { .. }
                    | Request::Attach { .. }
                    | Request::Redock { .. }
                    | Request::CloseEmpty
                    | Request::ForgetPassword { .. }
            ))
    {
        return Err("此窗口无文件管理权限。".into());
    }
    let service = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || service.dispatch(window, request))
        .await
        .map_err(|_| "文件任务中断。")?
}
