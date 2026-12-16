//! File management and interactive terminals use independent sessions.
#[cfg(test)]
mod acceptance;
mod filesystem;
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

#[derive(Clone, Deserialize, Serialize)]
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
    console: terminal::Console,
    stores: Arc<Mutex<HashMap<String, opendal::blocking::Operator>>>,
    writes: Arc<Mutex<()>>,
    sites: PathBuf,
    links: Arc<Mutex<HashMap<String, Arc<Link>>>>,
    active: Arc<Mutex<Option<(String, Arc<AtomicBool>)>>>,
    book_lock: Arc<Mutex<()>>,
}
impl ManagerState {
    pub(crate) fn new(root: &Path) -> Self {
        Self {
            sites: root.join("file-sites.json"),
            console: Default::default(),
            stores: Default::default(),
            writes: Default::default(),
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
        let _lock = self.book_lock.lock().map_err(|_| "站点列表忙。")?;
        site.server()?;
        let mut sites = self.book()?;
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
        match request {
            Request::Ports => terminal::ports(),
            Request::Terminal {
                key,
                port,
                site,
                password,
            } => self.console.open(window, key, port, site, password),
            Request::Send { key, bytes } if bytes.len() <= 65536 => self
                .console
                .input(&key, Some(terminal::Input::Bytes(bytes))),
            Request::Send { .. } => Err("一次发送不能超过 64 KiB。".into()),
            Request::Resize { key, cols, rows } => self.console.input(
                &key,
                Some(terminal::Input::Resize(
                    cols.clamp(2, 1024),
                    rows.clamp(1, 512),
                )),
            ),
            Request::Stop { key } => self.console.input(&key, None),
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
            Request::Read { id, path, name } => {
                reconcile::read_text(&self.link(&id)?.sftp, &path, &name)
            }
            Request::Save {
                id,
                path,
                name,
                body,
                revision,
            } => {
                let _guard = self.writes.try_lock().map_err(|_| "正在写入文件。")?;
                reconcile::save_text(&self.link(&id)?.sftp, &path, &name, &body, &revision)?;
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
                Ok(json!({"sites":self.book()?,"home":home}))
            }
            Request::Forget { site } => Ok(json!(self.update(&site, true)?)),
            Request::Probe { site } => {
                let (ssh, fingerprint, known) = session(&site.server()?)?;
                let _ = ssh.disconnect(None, "Host verification complete", None);
                Ok(json!({"fingerprint":fingerprint,"known":known}))
            }
            Request::Connect {
                site,
                password,
                remember,
            } => {
                let link = connect(&site, &password)?;
                let sites = if remember {
                    self.update(&site, false)?
                } else {
                    self.book()?
                };
                let id = Uuid::new_v4().to_string();
                let home = link.home.clone();
                let mut links = self.links.lock().map_err(|_| "会话忙。")?;
                if links.len() >= 12 {
                    return Err("最多连接 12 个站点，请先断开空闲连接。".into());
                }
                links.insert(id.clone(), Arc::new(link));
                Ok(json!({"id":id,"home":home,"sites":sites}))
            }
            Request::Disconnect { id } => {
                self.stores.lock().map_err(|_| "存储忙。")?.remove(&id);
                let removed = self.links.lock().map_err(|_| "会话忙。")?.remove(&id);
                drop(removed);
                Ok(Value::Null)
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
    Ports,
    Terminal {
        key: String,
        port: Option<terminal::Serial>,
        site: Option<Site>,
        password: String,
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
    },
    Disconnect {
        id: String,
    },
    Pick,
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
    if window.label() != WINDOW {
        return Err("此窗口无文件管理权限。".into());
    }
    let service = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || service.dispatch(window, request))
        .await
        .map_err(|_| "文件任务中断。")?
}
