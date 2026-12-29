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

pub(super) fn model_block(root: &Path, llm: &crate::companion_llm::LlmConfig) -> &'static str {
    if llm.provider == "ollama" {
        if llm.local_model.starts_with("strata:") { return "当前本地引擎暂不支持观影"; }
        return "";
    }
    if root.join("bili-cloud").is_file() { "" } else { "请先允许云端观影，或选择本机 Ollama" }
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
    if reply["code"] == -404 {
        return Err("该视频暂无公开播放源".into());
    }
    if reply["code"] != 0 {
        return Err("B 站暂未开放匿名访问".into());
    }
    Ok(reply["data"].take())
}

#[path = "companion_stream.rs"]
pub(super) mod stream;

pub async fn handle(
    root: &Path,
    action: &str,
    data: Value,
    login: &auth::Login,
) -> Result<Value, String> {
    let cloud = matches!(action, "biliCloud" | "biliCloudSet");
    let marker = root.join(if cloud { "bili-cloud" } else { "bili-enabled" });
    match action {
        "biliBlock" => {
            check(root)?;
            return Ok(json!(if crate::local_ai::memory_pressure() {
                "可用内存不足，暂停观影"
            } else if data == false {
                ""
            } else {
                model_block(root, &crate::companion_llm::load(root))
            }));
        }
        "biliReady" => return check(root).map(|_| json!(true)),
        "biliStatus" | "biliCloud" => return Ok(json!(marker.is_file())),
        "biliSet" | "biliCloudSet" => {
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
                        "id":v["bvid"],"cid":v["cid"],"title":v["title"],"category":v["tname"],"creator":v["owner"]["name"],"published":v["pubdate"]
                    })
                })
                .collect(),
        ));
    }
    tokio::time::timeout(
        Duration::from_secs(180),
        stream::segment(root, &client, data),
    )
    .await
    .map_err(|_| "视频分段请求超时")?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cloud_viewing_requires_separate_permission() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let login = auth::Login::default();
        let mut llm = crate::companion_llm::LlmConfig::default();
        tauri::async_runtime::block_on(async {
            handle(root, "biliSet", json!(true), &login).await.unwrap();
            for provider in ["codex", "deepseek"] {
                llm.provider = provider.into();
                assert!(!model_block(root, &llm).is_empty());
                handle(root, "biliCloudSet", json!(true), &login).await.unwrap();
                assert_eq!(model_block(root, &llm), "");
                handle(root, "biliCloudSet", json!(false), &login).await.unwrap();
                assert!(!model_block(root, &llm).is_empty());
            }
            llm.provider = "ollama".into();
            assert_eq!(model_block(root, &llm), "");
            assert!(root.join("bili-enabled").is_file());
        });
    }

    #[test]
    #[ignore = "requires anonymous public Bilibili access"]
    fn public_clip() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let login = auth::Login::default();
        tauri::async_runtime::block_on(async {
            handle(root, "biliSet", json!(true), &login).await.unwrap();
            let list = handle(root, "biliList", Value::Null, &login).await.unwrap();
            let mut playable = None;
            for v in list
                .as_array()
                .unwrap()
                .iter()
                .filter(|v| v["category"] != "音乐")
                .take(5)
            {
                match handle(root, "biliClip", v.clone(), &login).await {
                    Ok(clip) => {
                        playable = Some((v.clone(), clip));
                        break;
                    }
                    Err(e) if e.contains("暂无公开播放源") => continue,
                    Err(e) => panic!("{e}"),
                }
            }
            let (mut selected, clip) = playable.expect("无可用公开视频");
            assert!(clip["video"]["bytes"].as_str().unwrap().len() > 100);
            assert_eq!(clip["video"]["start"], 0);
            if clip["video"]["end"] != clip["video"]["total"] {
                selected["from"] = clip["video"]["end"].clone();
                let next = handle(root, "biliClip", selected, &login).await.unwrap();
                assert_eq!(next["video"]["start"], clip["video"]["end"]);
            }
            handle(root, "biliSet", json!(false), &login).await.unwrap();
            assert!(handle(root, "biliList", Value::Null, &login).await.is_err());
        });
    }

    #[test]
    fn closed_by_default() {
        let dir = tempfile::tempdir().unwrap();
        assert!(check(dir.path()).is_err());
    }
}
