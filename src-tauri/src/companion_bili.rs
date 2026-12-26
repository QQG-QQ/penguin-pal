#[path = "companion_bili_auth.rs"]
pub(super) mod auth;
use base64::{engine::general_purpose::STANDARD, Engine};
use reqwest::{redirect::Policy, Client, Url};
use serde_json::{json, Value};
use std::{fs, path::Path, time::Duration};

pub(super) fn check(root: &Path) -> Result<(), String> {
    if !root.join("bili-enabled").is_file() || crate::local_ai::offline(root) {
        return Err("浏览已关闭或当前处于离线模式".into());
    }
    Ok(())
}

async fn get(root: &Path, client: &Client, url: Url, limit: usize) -> Result<Vec<u8>, String> {
    check(root)?;
    let mut response = client
        .get(url)
        .header("Referer", "https://www.bilibili.com/")
        .send()
        .await
        .map_err(|_| "连接 B 站失败")?;
    if !response.status().is_success() {
        return Err(format!("B 站暂不可用（{}）", response.status()));
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "接收中断")? {
        if bytes.len() + chunk.len() > limit {
            return Err("返回数据超出限制".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    check(root)?;
    Ok(bytes)
}

async fn api(root: &Path, client: &Client, path: &str) -> Result<Value, String> {
    let url =
        Url::parse(&format!("https://api.bilibili.com/x/{path}")).map_err(|_| "接口地址无效")?;
    let bytes = get(root, client, url, 32 * 1024 * 1024).await?;
    let mut reply: Value = serde_json::from_slice(&bytes).map_err(|_| "B 站未返回可用数据")?;
    if reply["code"] != 0 {
        return Err("B 站暂未开放匿名访问".into());
    }
    Ok(reply["data"].take())
}

fn sheet_url(raw: &str) -> Option<Url> {
    let full = raw.strip_prefix("//").map(|s| format!("https://{s}"));
    let mut url = Url::parse(full.as_deref().unwrap_or(raw)).ok()?;
    if !matches!(url.scheme(), "http" | "https")
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
        || !url.host_str()?.ends_with(".hdslb.com")
        || !url.path().starts_with("/videoshot")
    {
        return None;
    }
    url.set_scheme("https").ok()?;
    Some(url)
}

fn sample_indices(times: &[Value], count: usize) -> Vec<usize> {
    let duration = times.last().and_then(Value::as_f64).unwrap_or_default();
    let seed = uuid::Uuid::new_v4();
    let mut indices = Vec::new();
    for i in 0..count {
        let jitter = f64::from(seed.as_bytes()[i % 16]) / 256.0;
        let target = duration * (0.04 + 0.92 * (i as f64 + 0.2 + jitter * 0.6) / count as f64);
        let index = times
            .partition_point(|v| v.as_f64().unwrap_or_default() <= target)
            .saturating_sub(1);
        if indices.last() != Some(&index) {
            indices.push(index);
        }
    }
    indices
}

async fn storyboard(root: &Path, client: &Client, data: Value) -> Result<Value, String> {
    let id = data["id"]
        .as_str()
        .filter(|s| {
            s.starts_with("BV") && s.len() == 12 && s.bytes().all(|b| b.is_ascii_alphanumeric())
        })
        .ok_or("视频编号无效")?;
    let cid = data["cid"].as_u64().ok_or("分段编号无效")?;
    let count = data["frames"].as_u64().unwrap_or(9).clamp(4, 30) as usize;
    let shot = api(
        root,
        client,
        &format!("player/videoshot?bvid={id}&cid={cid}&index=1"),
    )
    .await?;
    let times = shot["index"]
        .as_array()
        .filter(|t| t.len() > 1)
        .ok_or("这个视频没有可用分镜")?;
    let dim = |key: &str| {
        shot[key]
            .as_u64()
            .filter(|n| (1..=4096).contains(n))
            .ok_or("分镜尺寸无效")
    };
    let (cols, rows, w, h) = (
        dim("img_x_len")?,
        dim("img_y_len")?,
        dim("img_x_size")?,
        dim("img_y_size")?,
    );
    let cells = (cols * rows) as usize;
    let mut sheets = Vec::new();
    let mut frames = Vec::new();
    let mut last = None;
    let mut budget = 32 * 1024 * 1024;
    let mut stamps = Vec::new();
    for index in sample_indices(times, count) {
        stamps.push(times[index].as_f64().unwrap_or_default());
        let n = index / cells;
        if last != Some(n) {
            let url = shot["image"][n]
                .as_str()
                .and_then(sheet_url)
                .ok_or("分镜地址无效")?;
            let bytes = get(root, client, url, budget).await?;
            budget -= bytes.len();
            sheets.push(STANDARD.encode(bytes));
            last = Some(n);
        }
        frames.push(json!([sheets.len() - 1, index % cells]));
    }
    let (lines, status) = match auth::subtitles(root, client, id, cid, &stamps).await {
        Ok(lines) => (lines, String::from("已读取字幕")),
        Err(note) => (vec![], note),
    };
    Ok(
        json!({"subtitles":lines,"subtitleStatus":status,"frames":frames,"cols":cols,"width":w,"height":h,"sheets":sheets}),
    )
}

pub async fn handle(
    root: &Path,
    action: &str,
    data: Value,
    login: &auth::Login,
) -> Result<Value, String> {
    let marker = root.join("bili-enabled");
    match action {
        "biliBlock" => {
            check(root)?;
            return Ok(json!(if crate::local_ai::memory_pressure() { "可用内存不足，暂停观影" } else { "" }));
        }
        "biliReady" => return check(root).map(|_| json!(true)),
        "biliStatus" => return Ok(json!(marker.is_file())),
        "biliSet" => {
            if data.as_bool().ok_or("浏览开关无效")? {
                fs::write(marker, b"1").map_err(|_| "无法开启浏览")?;
            } else if marker.try_exists().map_err(|_| "无法读取开关")? {
                fs::remove_file(marker).map_err(|_| "无法关闭浏览")?;
            }
            return Ok(data);
        }
        "biliList" | "biliClip" => {}
        s if s.starts_with("biliAuth") => {}
        _ => return Err("不支持的浏览操作".into()),
    }
    let client = Client::builder()
        .redirect(Policy::none())
        .timeout(Duration::from_secs(25))
        .user_agent("PenguinPal/1.0")
        .build()
        .map_err(|_| "网络初始化失败")?;
    if action.starts_with("biliAuth") {
        return login.dispatch(root, &client, action).await;
    }
    if action == "biliList" {
        let page = api(root, &client, "web-interface/popular?pn=1&ps=40").await?;
        let list = page["list"].as_array().ok_or("暂无公开视频")?;
        return Ok(Value::Array(
            list.iter()
                .take(40)
                .map(|v| {
                    json!({
                        "id":v["bvid"],"cid":v["cid"],"title":v["title"],"category":v["tname"],"creator":v["owner"]["name"]
                    })
                })
                .collect(),
        ));
    }
    tokio::time::timeout(Duration::from_secs(180), storyboard(root, &client, data))
        .await
        .map_err(|_| "取帧超时")?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    #[ignore = "requires anonymous public Bilibili access"]
    fn public_clip() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let login = auth::Login::default();
        tauri::async_runtime::block_on(async {
            handle(root, "biliSet", json!(true), &login).await.unwrap();
            let list = handle(root, "biliList", Value::Null, &login).await.unwrap();
            let clip = handle(root, "biliClip", list[0].clone(), &login)
                .await
                .unwrap();
            assert!(clip["frames"].as_array().unwrap().len() >= 2);
            assert!(!clip["sheets"][0].as_str().unwrap().is_empty());
            handle(root, "biliSet", json!(false), &login).await.unwrap();
            assert!(handle(root, "biliList", Value::Null, &login).await.is_err());
        });
    }

    #[test]
    fn frames_span_the_video_and_short_videos_deduplicate() {
        let times: Vec<Value> = (0..=1000).map(Value::from).collect();
        for n in [4, 9, 30] {
            let indices = sample_indices(&times, n);
            assert_eq!(indices.len(), n);
            assert!(
                indices[0] >= 40
                    && indices[0] < 250
                    && indices[n - 1] > 750
                    && indices[n - 1] < 960
            );
        }
        assert_eq!(sample_indices(&times[..2], 9), vec![0]);
    }

    #[test]
    fn closed_by_default_and_only_bili_video_hosts() {
        let dir = tempfile::tempdir().unwrap();
        assert!(check(dir.path()).is_err());
        assert_eq!(
            sheet_url("//bimp.hdslb.com/videoshot/a.jpg")
                .unwrap()
                .scheme(),
            "https"
        );
        for url in [
            "https://hdslb.com.invalid/x",
            "https://evilhdslb.com",
            "https://localhost",
            "https://x.hdslb.com:8080",
            "file:///tmp/foo",
        ] {
            assert!(sheet_url(url).is_none());
        }
    }
}
