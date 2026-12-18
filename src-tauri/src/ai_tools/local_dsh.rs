use super::{
    providers::Client,
    storage::{self, read_config, Change},
    user_home,
};
use serde_json::{json, Value};
use serde_yaml::Value as Yaml;
use std::path::Path;
const ID: &str = "penguin-local";
const KEY: &str = "PENGUINPAL_LOCAL_GATEWAY";
pub(crate) fn gateway_key(root: &Path) -> Result<String, String> {
    let path = root.join("ai-tools").join("gateway.bin");
    if let Some(key) = storage::load_private::<String>(&path)? {
        return Ok(key);
    }
    let key = uuid::Uuid::new_v4().to_string();
    storage::save_private(&path, &key)?;
    Ok(key)
}
fn yaml(bytes: &Option<Vec<u8>>) -> Result<Yaml, String> {
    if let Some(bytes) = bytes {
        let s = std::str::from_utf8(bytes).map_err(|_| "DSH 文件并非 UTF-8")?;
        if !s.trim().is_empty() {
            return serde_yaml::from_str(s).map_err(|_| "无法解析 DSH 设置，未修改".to_string());
        }
    }
    Ok(Yaml::Null)
}
fn plan(home: &Path, link: Option<(&str, &[Value])>, key: &str) -> Result<Vec<Change>, String> {
    let path = home.join("profiles/desktop/cordis.patch.yml");
    let auth = home.join(".credentials.yaml");
    let prev = read_config(&path)?;
    // Preserve unrelated providers, including the desktop's current default.
    let secret = read_config(&auth)?;
    let mut patches = yaml(&prev)?;
    if patches.is_null() {
        patches = Yaml::Sequence(vec![])
    }
    let list = patches
        .as_sequence_mut()
        .ok_or("DSH 桌面设置格式不兼容，未修改")?;
    let mut credentials = yaml(&secret)?;
    if credentials.is_null() {
        credentials = Yaml::Mapping(Default::default())
    }
    let refs = credentials
        .as_mapping_mut()
        .ok_or("DSH 凭据格式不兼容")?
        .entry(Yaml::from("refs"))
        .or_insert_with(|| Yaml::Mapping(Default::default()))
        .as_mapping_mut()
        .ok_or("DSH 凭据引用异常")?;
    if refs.get(KEY).is_some_and(|v| v.as_str() != Some(key)) {
        return Err("发现不同的同名凭据，已停止。".into());
    }
    if list
        .iter()
        .filter(|v| v["id"].as_str() == Some("llm-pi-ai"))
        .count()
        > 1
    {
        return Err("DSH 有多个模型配置块，请先合并。".into());
    }
    if !list.iter().any(|v| v["id"].as_str() == Some("llm-pi-ai")) {
        if link.is_none() {
            return Err("未找到桌宠接入项，可在配置回滚中恢复。".into());
        }
        list.push(
            serde_yaml::to_value(json!({"id":"llm-pi-ai","config":{"providers":{}}})).unwrap(),
        )
    }
    let index = list
        .iter()
        .position(|v| v["id"].as_str() == Some("llm-pi-ai"))
        .unwrap();
    let entry = &mut list[index];
    let providers = entry["config"]
        .as_mapping_mut()
        .ok_or("DSH 模型配置不兼容")?
        .entry(Yaml::from("providers"))
        .or_insert_with(|| Yaml::Mapping(Default::default()))
        .as_mapping_mut()
        .ok_or("DSH 提供商表无效")?;
    if providers.get(ID).is_some_and(|p| {
        p["apiKeyEnv"].as_str() != Some(KEY)
            || p["baseURL"].as_str() != Some("http://127.0.0.1:11440/v1")
    }) {
        return Err("已有同名提供商，请先核对 DSH 配置。".into());
    }
    if let Some((_, installed)) = link {
        let window=|id:&str| installed.iter().filter(|v|id==crate::local_ai::AUTO||v["name"]==id).filter_map(|v|v["window"].as_u64()).min().unwrap_or(4096);
        let models:Vec<_>=std::iter::once(crate::local_ai::AUTO).chain(installed.iter().filter_map(|v|v["name"].as_str()))
           .map(|m|json!({"id":m,"name":if m==crate::local_ai::AUTO{"本地自动选择"}else{m},"contextWindow":window(m),"maxTokens":4096_u64.min(window(m)/2),"input":if installed.iter().any(|v|(m==crate::local_ai::AUTO||v["name"]==m)&&v["caps"].as_array().is_some_and(|a|a.iter().any(|v|v=="vision"))){vec!["text","image"]}else{vec!["text"]}})).collect();
        let provider = json!({"displayName":"PenguinPal 本地","api":"openai-completions","baseURL":"http://127.0.0.1:11440/v1","apiKeyEnv":KEY,"models":models});
        providers.insert(
            Yaml::from(ID),
            serde_yaml::to_value(provider).map_err(|_| "模型编码失败")?,
        );
        refs.insert(Yaml::from(KEY), Yaml::from(key));
    } else {
        providers.remove(ID);
        refs.remove(KEY);
        if list.iter().any(|v| {
            v["id"].as_str() == Some("agent-default-model")
                && v["config"]["provider"].as_str() == Some(ID)
        }) {
            return Err("请先在 DSH 改选其他默认模型。".into());
        }
    }
    Ok(vec![
        Change::new(
            auth,
            secret,
            serde_yaml::to_string(&credentials)
                .map_err(|_| "凭据编码失败")?
                .into_bytes(),
        ),
        Change::new(
            path,
            prev,
            serde_yaml::to_string(&patches)
                .map_err(|_| "设置编码失败")?
                .into_bytes(),
        ),
    ])
}
pub(crate) fn local_dsh(
    app: &tauri::AppHandle,
    root: &Path,
    link: Option<(&str, &[Value])>,
) -> Result<(), String> {
    super::accounts::ensure_stopped(Client::Dsh)?;
    let home = Client::Dsh.home(&user_home(app)?);
    if !home.is_dir() {
        return Err("请先启动一次 DeepSeek Harness。".into());
    }
    let key = gateway_key(root)?;
    let changes = plan(&home, link, &key)?;
    storage::commit(&root.join("ai-tools"), "DSH 桌面版本地模型接入", changes)?;
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preserves_user_provider_and_default() {
        let t = tempfile::tempdir().unwrap();
        let p = t.path().join("profiles/desktop");
        std::fs::create_dir_all(&p).unwrap();
        std::fs::write(p.join("cordis.patch.yml"),"- id: agent-default-model\n  config: {provider: previous, model: old}\n- id: llm-pi-ai\n  config: {providers: {previous: {name: left}}}").unwrap();
        let changes = plan(
            t.path(),
            Some(("mock", &[json!({"name":crate::local_ai::QWEN})])),
            "mock",
        )
        .unwrap();
        let v = yaml(&changes[1].after).unwrap();
        assert_eq!(v[0]["config"]["model"], Yaml::from("old"));
        assert!(v[1]["config"]["providers"][ID]["models"].is_sequence());
        for c in changes {
            std::fs::write(c.path, c.after.unwrap()).unwrap()
        }
        let changes = plan(t.path(), None, "mock").unwrap();
        let v = yaml(&changes[1].after).unwrap();
        assert!(v[1]["config"]["providers"][ID].is_null());
        assert_eq!(
            v[1]["config"]["providers"]["previous"]["name"],
            Yaml::from("left")
        );
    }
}
