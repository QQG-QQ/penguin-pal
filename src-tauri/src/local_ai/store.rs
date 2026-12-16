//! Public catalog metadata. Never execute remote templates or follow user-provided URLs.
use super::*;
use regex::Regex;
use std::collections::{BTreeMap, HashSet};
const SEED: &str = include_str!("featured.json");
static FETCH: AtomicBool = AtomicBool::new(false);
pub(super) fn now() -> i64 {
    chrono::Utc::now().timestamp()
}
pub(super) fn save(root: &Path, file: &str, v: &Value) -> Result<(), String> {
    fs::create_dir_all(root).map_err(error)?;
    let tmp = tempfile::NamedTempFile::new_in(root).map_err(error)?;
    serde_json::to_writer(tmp.as_file(), v).map_err(error)?;
    tmp.persist(root.join(file)).map_err(error)?;
    Ok(())
}
pub(super) fn read(root: &Path, file: &str) -> Option<Value> {
    serde_json::from_slice(&fs::read(root.join(file)).ok()?).ok()
}
fn part(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 128
        && s.as_bytes()[0].is_ascii_alphanumeric()
        && !s.contains("..")
        && !s.ends_with('.')
        && s.bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"-_.".contains(&c))
}
fn family(s: &str) -> bool {
    if let Some(repo) = s.strip_prefix("hf.co/") {
        return repo
            .split_once('/')
            .is_some_and(|(a, b)| part(a) && part(b));
    }
    part(s)
}
pub fn local(s: &str) -> bool {
    let Some((id, tag)) = s.split_once(':') else {
        return false;
    };
    family(id)
        && part(tag)
        && !s.to_ascii_lowercase().contains("cloud")
        && !s.to_ascii_lowercase().contains("remote")
}
fn initial() -> Value {
    let mut v = json!({"updated":0,"families":[],"warnings":[],"versions":{}});
    for mut item in serde_json::from_str::<Vec<Value>>(SEED).unwrap() {
        let id = item["id"].as_str().unwrap().to_owned();
        v["versions"][&id] = item.as_object_mut().unwrap().remove("versions").unwrap();
        v["families"].as_array_mut().unwrap().push(item)
    }
    v
}
pub(super) fn cache(root: &Path) -> Value {
    read(root, "model-store.json")
        .filter(|v| v["families"].is_array() && v["versions"].is_object())
        .unwrap_or_else(initial)
}
pub(super) fn allowed(root: &Path, name: &str) -> bool {
    local(name)
        && cache(root)["versions"][name.split(':').next().unwrap_or_default()]
            .as_array()
            .is_some_and(|a| a.iter().any(|v| v["name"] == name))
}
fn clean(s: &str) -> String {
    static TAGS: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
    TAGS.get_or_init(|| Regex::new("<[^>]*>").unwrap())
        .replace_all(s, " ")
        .replace("&nbsp;", " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .replace("&#39;", "'")
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
}
fn families(s: &str) -> Vec<Value> {
    let name = Regex::new(r#"href="/library/([a-zA-Z0-9._-]+)""#).unwrap();
    let desc = Regex::new(r"(?s)<p[^>]*>(.*?)</p>").unwrap();
    let stat = Regex::new(r"(?i)([\d.]+)([KMB]?) Pulls").unwrap();
    let date = Regex::new(r#"title="([A-Z][a-z]+ \d+, \d{4}) "#).unwrap();
    let mut result = vec![];
    for row in s
        .split("<li ")
        .skip(1)
        .map(|s| s.split("</li>").next().unwrap_or(""))
        .take(1600)
    {
        let Some(m) = name.captures(row) else {
            continue;
        };
        let id = &m[1];
        let t = clean(row);
        if !part(id)
            || t.contains(" embedding ")
            || id.contains("embed")
            || t.contains(" decision ")
        {
            continue;
        }
        let caps: Vec<_> = ["vision", "thinking", "tools", "audio", "code"]
            .into_iter()
            .filter(|x| t.to_lowercase().contains(x))
            .collect();
        let pulls = stat
            .captures(&t)
            .map(|c| {
                (c[1].parse::<f64>().unwrap_or_default()
                    * match &c[2] {
                        "B" => 1e9,
                        "M" => 1e6,
                        "K" => 1e3,
                        _ => 1.,
                    }) as u64
            })
            .unwrap_or_default();
        let updated = date
            .captures(row)
            .and_then(|c| chrono::NaiveDate::parse_from_str(&c[1], "%b %e, %Y").ok())
            .map(|d| d.to_string());
        let summary = desc
            .captures(row)
            .map(|c| clean(&c[1]).chars().take(220).collect::<String>())
            .unwrap_or_default();
        result.push(json!({"source":"Ollama","id":id,"summary":summary,"caps":caps,"popularity":pulls,"date":updated}))
    }
    result
}
fn tags(s: &str, id: &str) -> Vec<Value> {
    let name = Regex::new(r#"^([^"]+:[^"]+)""#).unwrap();
    let data =
        Regex::new(r"(?i)\b([a-f0-9]{12})\s*•\s*([\d.]+)\s*([gmk])b\s*•\s*([\w.]+)").unwrap();
    let mut out = vec![];
    let mut seen = HashSet::new();
    for row in s.split("href=\"/library/").skip(1).take(3000) {
        let Some(m) = name.captures(row) else {
            continue;
        };
        let key = &m[1];
        if !local(key) || key.split(':').next() != Some(id) || seen.contains(key) {
            continue;
        }
        let t = clean(row.split("</a>").next().unwrap_or_default());
        if let Some(v) = data.captures(&t) {
            let size = (v[2].parse::<f64>().unwrap_or(0.)
                * match v[3].to_lowercase().as_str() {
                    "g" => 1e9,
                    "m" => 1e6,
                    _ => 1e3,
                }) as u64;
            if size > 0 {
                out.push(json!({"name":key,"size":size,"digest":&v[1],"context":&v[4]}));
                seen.insert(key.to_string());
            }
        }
    }
    out
}
fn hf_families(text: &str) -> Vec<Value> {
    let data: Vec<Value> = serde_json::from_str(text).unwrap_or_default();
    data.into_iter().filter_map(|v|{
    let id=format!("hf.co/{}",v["id"].as_str()?);
    if !family(&id)||v["private"]==true||v["gated"]==true||v["gated"].is_string()||!matches!(v["pipeline_tag"].as_str(),None|Some("text-generation"|"image-text-to-text"|"any-to-any")){return None}
    let labels=v["tags"].as_array()?;
    let license=labels.iter().find_map(|l|l.as_str()?.strip_prefix("license:"));
    let caps:Vec<_>=["vision","code","thinking","tools"].into_iter().filter(|c|id.to_lowercase().contains(c)||(*c=="vision"&&v["pipeline_tag"]=="image-text-to-text")).collect();
    Some(json!({"id":id,"source":"Hugging Face","publisher":id.split('/').nth(1),"summary":"社区 GGUF 量化 · 请核对基础模型、许可和引擎兼容性","license":license,"caps":caps,"popularity":v["downloads"],"date":v["createdAt"].as_str().and_then(|s|s.get(..10)),"revision":v["sha"]}))
 }).collect()
}
fn hf_tags(text: &str, id: &str) -> Vec<Value> {
    let Ok(v) = serde_json::from_str::<Value>(text) else {
        return vec![];
    };
    if v["private"] == true || v["gated"].is_string() || v["gated"] == true {
        return vec![];
    }
    let quant =
        Regex::new(r"(?i)(?:^|[-.])((?:IQ|Q)[0-9](?:_[a-z0-9]+)*|BF16|F16|F32)\.gguf$").unwrap();
    let mut files = BTreeMap::new();
    for f in v["siblings"].as_array().into_iter().flatten() {
        let file = f["rfilename"].as_str().unwrap_or("");
        if file.to_lowercase().contains("mmproj") || file.contains('/') || file.contains("-of-") {
            continue;
        }
        let Some(m) = quant.captures(file) else {
            continue;
        };
        let q = m[1].to_uppercase();
        let name = format!("{id}:{q}");
        if !local(&name) || f["size"].as_u64().unwrap_or_default() == 0 {
            continue;
        }
        let row = json!({"name":name,"size":f["size"],"revision":v["sha"],"file":file,"license":v["cardData"]["license"]});
        files
            .entry(q)
            .and_modify(|v| *v = Value::Null)
            .or_insert(row);
    }
    files.into_values().filter(|x| !x.is_null()).collect()
}
async fn fetch(url: String) -> Result<String, String> {
    let mut builder = reqwest::Client::builder()
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(22))
        .user_agent("PenguinPal/1.4");
    if let Some(proxy) = download::windows_proxy() {
        builder = builder.proxy(reqwest::Proxy::https(proxy).map_err(error)?)
    }
    let mut r = builder
        .build()
        .map_err(error)?
        .get(&url)
        .send()
        .await
        .map_err(|_| "连接失败，请检查网络或代理")?;
    if r.status() != 200 {
        return Err(format!("目录返回 HTTP {}", r.status().as_u16()));
    }
    let mut raw = Vec::new();
    while let Some(b) = r.chunk().await.map_err(|_| "目录连接中断")? {
        if raw.len() + b.len() > 6_000_000 {
            return Err("目录过大".into());
        }
        raw.extend_from_slice(&b);
    }
    String::from_utf8(raw).map_err(error)
}
async fn variants(id: &str) -> Result<Vec<Value>, String> {
    if !family(id) {
        return Err("模型标识无效".into());
    }
    let rows = if let Some(repo) = id.strip_prefix("hf.co/") {
        hf_tags(
            &fetch(format!(
                "https://huggingface.co/api/models/{repo}?blobs=true"
            ))
            .await?,
            id,
        )
    } else {
        tags(
            &fetch(format!("https://ollama.com/library/{id}/tags")).await?,
            id,
        )
    };
    if rows.is_empty() {
        return Err("该系列没有可识别的本地对话版本，可能仅支持云端、分卷或暂不兼容。".into());
    }
    Ok(rows)
}

fn merge(index: &mut Value, rows: Vec<Value>, source: &str) {
    if rows.is_empty() {
        return;
    }
    let tracked = index["versions"]
        .as_object()
        .unwrap()
        .keys()
        .cloned()
        .collect::<HashSet<_>>();
    let list = index["families"].as_array_mut().unwrap();
    let mut fresh: HashSet<String> = HashSet::new();
    let mut combined = Vec::new();
    for mut row in rows {
        let key = row["id"].as_str().unwrap().to_owned();
        if !fresh.insert(key.clone()) {
            continue;
        }
        if let Some(prev) = list
            .iter()
            .find(|p| p["id"] == key && !p["publisher"].is_null() && source == "Ollama")
        {
            for field in ["summary", "publisher", "caps"] {
                row[field] = prev[field].clone()
            }
        }
        combined.push(row);
    }
    list.retain(|r| {
        r["source"] != source
            || (!fresh.contains(r["id"].as_str().unwrap_or(""))
                && tracked.contains(r["id"].as_str().unwrap_or("")))
    });
    list.extend(combined);
}
pub async fn market(root: &Path, op: &str, id: &str) -> Result<Value, String> {
    if op == "store" {
        return Ok(cache(root));
    }
    if offline(root) {
        return Err("陪伴离线模式下只能浏览已有缓存。".into());
    }
    let _lock = take(&FETCH).map_err(|_| "正在同步目录，请稍后重试。")?;
    let mut index = cache(root);
    if op == "versions" {
        let rows = variants(id).await?;
        if !index["families"]
            .as_array()
            .unwrap()
            .iter()
            .any(|v| v["id"] == id)
        {
            index["families"].as_array_mut().unwrap().push(json!({"source":if id.starts_with("hf.co/"){"Hugging Face"}else{"Ollama"},"id":id,"summary":"按标识添加","caps":[]}))
        }
        index["versions"][id] = json!(rows);
    } else if op == "license" {
        if !local(id) || id.contains('/') {
            return Err("请在对应仓库查看许可。".into());
        }
        let text = clean(&fetch(format!("https://ollama.com/library/{id}")).await?);
        let excerpt = text
            .split_once(" license ")
            .map(|(_, tail)| {
                tail.split(" params ")
                    .next()
                    .unwrap_or(tail)
                    .chars()
                    .take(460)
                    .collect::<String>()
            })
            .unwrap_or_else(|| "未识别许可，请查阅模型原页。".into());
        return Ok(json!({"text":excerpt}));
    } else {
        let (o,h,n)=tokio::join!(fetch("https://ollama.com/library?sort=newest".into()),fetch("https://huggingface.co/api/models?filter=gguf&sort=downloads&direction=-1&limit=45".into()),fetch("https://huggingface.co/api/models?filter=gguf&sort=createdAt&direction=-1&limit=45".into()));
        let mut warnings = vec![];
        let entries = o.as_deref().map(families).unwrap_or_default();
        let mut hf = h.as_deref().map(hf_families).unwrap_or_default();
        hf.extend(n.as_deref().map(hf_families).unwrap_or_default());
        if entries.is_empty() {
            warnings.push("Ollama 列表不可用，保留缓存")
        }
        if hf.is_empty() {
            warnings.push("Hugging Face 列表不可用，保留缓存")
        }
        if !entries.is_empty() || !hf.is_empty() {
            index["updated"] = json!(now())
        }
        // Include newly discovered releases and popular families in hardware ranking.
        let mut picks: Vec<_> = entries.iter().take(3).collect();
        let mut popular = entries.iter().collect::<Vec<_>>();
        popular.sort_by_key(|m| std::cmp::Reverse(m["popularity"].as_u64().unwrap_or(0)));
        picks.extend(popular.into_iter().take(3));
        picks.extend(hf.iter().take(2));
        let promoted: Vec<_> = picks
            .iter()
            .filter_map(|m| m["id"].as_str().map(str::to_owned))
            .collect();
        merge(&mut index, entries, "Ollama");
        merge(&mut index, hf, "Hugging Face");
        index["warnings"] = json!(warnings);
        // Refresh previously used families too. No model weights are fetched.
        let mut names: Vec<String> = index["versions"]
            .as_object()
            .unwrap()
            .keys()
            .cloned()
            .collect();
        names.splice(0..0, promoted);
        if let Some(models) = read(root, "installed-local.json").and_then(|v| v.as_array().cloned())
        {
            for m in models {
                if let Some(name) = m["name"].as_str().and_then(|s| s.split_once(':')) {
                    // Do not send private, locally-created model names to a catalog.
                    if !index["versions"][name.0].is_null() {
                        names.insert(0, name.0.to_string());
                    }
                }
            }
        }
        let mut seen = HashSet::new();
        names.retain(|k| seen.insert(k.clone()));
        use futures_util::StreamExt;
        let mut failed = 0;
        let mut jobs = futures_util::stream::iter(names.into_iter().take(20))
            .map(|id| async move {
                let versions = variants(&id).await;
                (id, versions)
            })
            .buffer_unordered(4);
        while let Some((id, result)) = jobs.next().await {
            if offline(root) {
                return Err("已切换离线模式".into());
            }
            if let Ok(rows) = result {
                index["versions"][id] = json!(rows)
            } else if index["versions"][&id].is_array() {
                failed += 1;
            }
        }
        if failed > 0 {
            index["warnings"]
                .as_array_mut()
                .unwrap()
                .push(json!(format!("{failed} 个系列的版本查询失败，仍显示缓存")));
        }
        index["checked"] = json!(now());
    }
    save(root, "model-store.json", &index)?;
    Ok(index)
}
pub(super) fn sync_background(root: PathBuf) {
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(25)).await;
            if !offline(&root)
                && super::policy::load(&root)["daily"] != false
                && now() - cache(&root)["checked"].as_i64().unwrap_or(0) >= 86400
            {
                let _ = market(&root, "refreshStore", "").await;
            }
            tokio::time::sleep(Duration::from_secs(3540)).await;
        }
    });
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn safe_tags_and_catalog() {
        for name in ["other:4b", "hf.co/author/my-GGUF:Q4_K_M", GEMMA, QWEN] {
            assert!(local(name))
        }
        for name in [
            "foo:cloud",
            "hf.co/foo/../a:x",
            "http://localhost:44",
            "file:../../x",
            "org/model:tag",
            "a:remote",
            "a:b:c",
        ] {
            assert!(!local(name))
        }
        let root = tempfile::tempdir().unwrap();
        assert!(allowed(root.path(), GEMMA) && allowed(root.path(), QWEN));
        assert!(!allowed(root.path(), "unlisted:latest"));
    }
    #[test]
    fn public_metadata_formats() {
        let s = r#"<li class="a"><a href="/library/new"><p>Text</p>tools 1.2M &nbsp;Pulls 3 Tags</a></li>"#;
        assert_eq!(families(s)[0]["popularity"], 1200000);
        let rows = tags(
            r#"<a href="/library/new:7b">new:7b 0123456789ab • 4.5GB • 32K context</a><a href="/library/new:cloud">0123456789ab • 12GB • 32K</a>"#,
            "new",
        );
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0]["size"], 4500000000u64);
        let hf = hf_tags(
            r#"{"siblings":[{"rfilename":"A-Q4_K_M.gguf","size":20},{"rfilename":"mmproj-F16.gguf","size":10}]}"#,
            "hf.co/owner/A",
        );
        assert_eq!(hf[0]["name"], "hf.co/owner/A:Q4_K_M");
    }
    #[test]
    #[ignore = "public metadata, requires internet"]
    fn live_catalog() {
        let root = tempfile::tempdir().unwrap();
        tauri::async_runtime::block_on(async {
            let index = market(root.path(), "refreshStore", "").await.unwrap();
            for source in ["Ollama", "Hugging Face"] {
                let n = index["families"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .filter(|r| r["source"] == source)
                    .count();
                println!("Live metadata {source} {n} {:?}", index["warnings"]);
                assert!(n > 6)
            }
            let rows = variants("hf.co/unsloth/Qwen3-0.6B-GGUF").await.unwrap();
            println!("HF variants {}", rows.len());
            assert!(!rows.is_empty())
        });
    }
    #[test]
    fn verify_supplied_catalog_metadata() {
        let Some(dir) = std::env::var_os("PP_METADATA_TEST") else {
            return;
        };
        let fixture =
            |i| fs::read_to_string(PathBuf::from(&dir).join(format!("meta140-{i}.txt"))).unwrap();
        let o = families(&fixture(0));
        let h = hf_families(&fixture(2));
        assert!(o
            .iter()
            .any(|row| row["popularity"].as_u64().unwrap_or(0) > 10000 && row["date"].is_string()));
        let g = tags(&fixture(1), "gemma4");
        assert!(hf_tags(&fixture(9), "hf.co/unsloth/Qwen4-35B-A3B-GGUF").is_empty());
        let t = hf_tags(&fixture(12), "hf.co/unsloth/Qwen3-0.6B-GGUF");
        println!(
            "Metadata parsed {} {} {} {}",
            o.len(),
            h.len(),
            g.len(),
            t.len()
        );
        assert!(
            o.len() > 100 && !h.is_empty() && g.iter().any(|v| v["name"] == GEMMA) && !t.is_empty()
        );
    }
}
