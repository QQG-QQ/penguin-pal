use super::{check, get};
use crate::companion_llm::dpapi;
use md5::{Digest, Md5};
use reqwest::{
    header::{COOKIE, SET_COOKIE},
    Client, Url,
};
use serde_json::{json, Value};
use std::{fs, io::Write, path::Path, sync::Mutex};

const SESSION: &str = "bili-session.dpapi";
const QR: &str = "https://passport.bilibili.com/x/passport-login/web/qrcode";
#[derive(Default)]
pub(crate) struct Login(Mutex<Option<String>>);

fn session(root: &Path) -> Option<String> {
    let sealed = fs::read(root.join(SESSION)).ok()?;
    let value = String::from_utf8(dpapi::unprotect(&sealed)?).ok()?;
    valid(&value).then_some(value)
}

fn valid(s: &str) -> bool {
    !s.is_empty() && s.len() <= 4096 && s.bytes().all(|b| b.is_ascii_graphic() && b != b';')
}

fn save(root: &Path, value: &str) -> Result<(), String> {
    let sealed = dpapi::protect(value.as_bytes()).ok_or("无法加密登录状态")?;
    let mut tmp = tempfile::NamedTempFile::new_in(root).map_err(|_| "无法创建登录文件")?;
    tmp.write_all(&sealed).map_err(|_| "无法保存登录状态")?;
    tmp.persist(root.join(SESSION))
        .map_err(|_| "无法更新登录状态")?;
    Ok(())
}

impl Login {
    fn replace(&self, key: Option<String>) -> Result<(), String> {
        *self.0.lock().map_err(|_| "登录状态忙")? = key;
        Ok(())
    }
    pub(super) async fn dispatch(
        &self,
        root: &Path,
        client: &Client,
        action: &str,
    ) -> Result<Value, String> {
        match action {
            "biliAuthStatus" => return Ok(json!(session(root).is_some())),
            "biliAuthCancel" | "biliAuthForget" => {
                self.replace(None)?;
                if action == "biliAuthForget" {
                    if let Err(e) = fs::remove_file(root.join(SESSION)) {
                        if e.kind() != std::io::ErrorKind::NotFound {
                            return Err("清除登录状态失败".into());
                        }
                    }
                }
                return Ok(Value::Null);
            }
            "biliAuthStart" => {
                check(root)?;
                let ticket = uuid::Uuid::new_v4().to_string();
                self.replace(Some(ticket.clone()))?;
                let reply = client
                    .get(format!("{QR}/generate"))
                    .send()
                    .await
                    .map_err(|_| "二维码申请失败")?
                    .json::<Value>()
                    .await
                    .map_err(|_| "二维码响应无效")?;
                let data = &reply["data"];
                let url = data["url"]
                    .as_str()
                    .and_then(|s| Url::parse(s).ok())
                    .filter(|u| {
                        u.scheme() == "https"
                            && matches!(
                                u.host_str(),
                                Some("passport.bilibili.com" | "account.bilibili.com")
                            )
                            && u.port().is_none()
                            && u.username().is_empty()
                            && u.password().is_none()
                    })
                    .ok_or("二维码来源无效")?;
                let key = data["qrcode_key"]
                    .as_str()
                    .filter(|k| valid(k))
                    .ok_or("缺少扫码标识")?;
                check(root)?;
                let mut pending = self.0.lock().map_err(|_| "登录状态忙")?;
                if pending.as_ref() != Some(&ticket) {
                    return Err("扫码已取消".into());
                }
                *pending = Some(key.to_owned());
                Ok(json!(url.as_str()))
            }
            "biliAuthPoll" => self.poll(root, client).await,
            _ => Err("无效登录操作".into()),
        }
    }
    async fn poll(&self, root: &Path, client: &Client) -> Result<Value, String> {
        check(root)?;
        let key = self
            .0
            .lock()
            .map_err(|_| "登录状态忙")?
            .clone()
            .ok_or("请重新获取二维码")?;
        let response = client
            .get(format!("{QR}/poll"))
            .query(&[("qrcode_key", &key)])
            .send()
            .await
            .map_err(|_| "查询扫码状态失败")?;
        let cookie = response
            .headers()
            .get_all(SET_COOKIE)
            .iter()
            .filter_map(|h| h.to_str().ok())
            .find_map(|line| line.split(';').next()?.strip_prefix("SESSDATA="))
            .filter(|s| valid(s))
            .map(str::to_owned);
        let reply = response.json::<Value>().await.map_err(|_| "扫码响应无效")?;
        check(root)?;
        let mut pending = self.0.lock().map_err(|_| "登录状态忙")?;
        if pending.as_ref() != Some(&key) {
            return Err("扫码已取消".into());
        }
        match reply["data"]["code"].as_i64() {
            Some(86101) => Ok(json!("waiting")),
            Some(86090) => Ok(json!("confirm")),
            Some(86038) => {
                *pending = None;
                Ok(json!("expired"))
            }
            Some(0) if reply["code"] == 0 => {
                *pending = None;
                save(root, cookie.as_deref().ok_or("未收到有效登录状态")?)?;
                Ok(json!("saved"))
            }
            _ => Err("扫码失败，请刷新二维码".into()),
        }
    }
}

fn wbi_query(nav: &Value, id: &str, cid: u64) -> Option<String> {
    let mut keys = String::new();
    for name in ["img_url", "sub_url"] {
        let stem = nav["wbi_img"][name]
            .as_str()?
            .rsplit('/')
            .next()?
            .split('.')
            .next()?;
        if stem.len() != 32 || !stem.bytes().all(|b| b.is_ascii_hexdigit()) {
            return None;
        }
        keys.push_str(stem);
    }
    let order = [
        46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49, 33, 9, 42, 19,
        29, 28, 14, 39, 12, 38, 41, 13,
    ];
    let mix: String = order
        .into_iter()
        .map(|i: usize| keys.as_bytes()[i] as char)
        .collect();
    let q = format!("bvid={id}&cid={cid}&wts={}", chrono::Utc::now().timestamp());
    Some(format!("{q}&w_rid={:x}", Md5::digest(format!("{q}{mix}"))))
}

async fn signed_get(client: &Client, path: &str, token: &str) -> Result<Value, String> {
    let mut cookie = reqwest::header::HeaderValue::from_str(&format!("SESSDATA={token}"))
        .map_err(|_| "登录状态无效")?;
    cookie.set_sensitive(true);
    let mut v = client
        .get(format!("https://api.bilibili.com/x/{path}"))
        .header(COOKIE, cookie)
        .header("Referer", "https://www.bilibili.com/")
        .send()
        .await
        .map_err(|_| "字幕服务连接失败")?
        .json::<Value>()
        .await
        .map_err(|_| "字幕接口响应无效")?;
    if v["code"] == -101 {
        return Err("登录已过期，请重新扫码".into());
    }
    if v["code"] != 0 {
        return Err("字幕暂不可用".into());
    }
    Ok(v["data"].take())
}

fn subtitle_url(s: &str) -> Option<Url> {
    let mut u = Url::parse("https://api.bilibili.com").ok()?.join(s).ok()?;
    if !matches!(
        u.host_str()?,
        "aisubtitle.hdslb.com" | "i0.hdslb.com" | "subtitle.bilibili.com"
    ) || !matches!(u.scheme(), "https" | "http")
        || u.port().is_some()
        || u.password().is_some()
        || !u.username().is_empty()
    {
        return None;
    }
    u.set_scheme("https").ok()?;
    Some(u)
}

fn near_frames(body: &[Value], times: &[f64]) -> Vec<String> {
    let mut out = Vec::new();
    for &time in times {
        let Some(row) = body.iter().rev().find(|v| {
            v["from"]
                .as_f64()
                .is_some_and(|t| t <= time && time - t <= 6.0)
        }) else {
            continue;
        };
        let text = crate::companion_sync::scrub(row["content"].as_str().unwrap_or("").trim(), 120);
        if !text.is_empty() && !out.contains(&text) {
            out.push(text)
        }
        if out.len() == 8 {
            break;
        }
    }
    out
}

pub(super) async fn subtitles(
    root: &Path,
    client: &Client,
    id: &str,
    cid: u64,
    times: &[f64],
) -> Result<Vec<String>, String> {
    let token = session(root).ok_or("未登录")?;
    check(root)?;
    let nav = signed_get(client, "web-interface/nav", &token).await?;
    if nav["isLogin"] != true {
        return Err("登录已过期，请重新扫码".into());
    }
    let query = wbi_query(&nav, id, cid).ok_or("字幕参数不可用")?;
    check(root)?;
    if session(root).as_ref() != Some(&token) {
        return Err("登录已清除".into());
    }
    let info = signed_get(client, &format!("player/wbi/v2?{query}"), &token).await?;
    let tracks = info["subtitle"]["subtitles"]
        .as_array()
        .ok_or("没有可用字幕")?;
    let url = tracks
        .iter()
        .filter_map(|t| {
            let u = ["subtitle_url", "subtitle_url_v2"]
                .iter()
                .find_map(|k| subtitle_url(t[*k].as_str()?))?;
            Some((t["lan"].as_str().unwrap_or("").contains("zh"), u))
        })
        .max_by_key(|p| p.0)
        .ok_or("没有可用字幕")?
        .1;
    let bytes = get(root, client, url, 4 * 1024 * 1024).await?;
    let data: Value = serde_json::from_slice(&bytes).map_err(|_| "字幕格式无效")?;
    let lines = near_frames(data["body"].as_array().ok_or("没有可用字幕")?, times);
    if lines.is_empty() {
        return Err("分镜附近无字幕".into());
    }
    Ok(lines)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn timed_subtitles_and_session_boundaries() {
        let body = json!([{"from":1,"content":"片段一"},{"from":30,"content":"片段二"}]);
        assert_eq!(
            near_frames(body.as_array().unwrap(), &[0., 1., 2., 23., 31.]),
            vec!["片段一", "片段二"]
        );
        assert!(near_frames(body.as_array().unwrap(), &[8.]).is_empty());
        assert!(subtitle_url("//aisubtitle.hdslb.com/a").is_some());
        assert!(subtitle_url("https://aisubtitle.hdslb.com.invalid/a").is_none());
        assert!(subtitle_url("https://localhost/a").is_none());
        assert!(!valid("bad;other=1"));
        assert!(wbi_query(&json!({}), "id", 1).is_none());
    }
    #[test]
    #[cfg(windows)]
    fn protected_session_roundtrip() {
        let d = tempfile::tempdir().unwrap();
        save(d.path(), "test-only").unwrap();
        assert_ne!(fs::read(d.path().join(SESSION)).unwrap(), b"test-only");
        assert_eq!(session(d.path()).as_deref(), Some("test-only"));
        let login = Login::default();
        tauri::async_runtime::block_on(login.dispatch(d.path(), &Client::new(), "biliAuthForget"))
            .unwrap();
        assert!(session(d.path()).is_none());
    }
    #[test]
    #[ignore = "requires access to Bilibili QR service, never confirms a login"]
    fn qr_wait_and_cancel() {
        let d = tempfile::tempdir().unwrap();
        fs::write(d.path().join("bili-enabled"), b"1").unwrap();
        let login = Login::default();
        tauri::async_runtime::block_on(async {
            let client = Client::builder()
                .redirect(reqwest::redirect::Policy::none())
                .timeout(std::time::Duration::from_secs(15))
                .build()
                .unwrap();
            login
                .dispatch(d.path(), &client, "biliAuthStart")
                .await
                .unwrap();
            let status = login
                .dispatch(d.path(), &client, "biliAuthPoll")
                .await
                .unwrap();
            assert!(status == "waiting");
            login
                .dispatch(d.path(), &client, "biliAuthCancel")
                .await
                .unwrap();
            assert!(login
                .dispatch(d.path(), &client, "biliAuthPoll")
                .await
                .is_err());
            assert!(!d.path().join(SESSION).exists());
        });
    }
}
