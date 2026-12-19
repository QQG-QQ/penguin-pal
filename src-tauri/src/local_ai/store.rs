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
    let mut v = read(root, "model-store.json")
        .filter(|v| v["families"].is_array() && v["versions"].is_object())
        .unwrap_or_else(initial);
    // Older catalogs could list a DSpark draft as a standalone model.
    for (id, rows) in v["versions"].as_object_mut().unwrap() {
        if id.starts_with("hf.co/") {
            if let Some(rows) = rows.as_array_mut() {
                rows.retain(|r| !r["file"].as_str().is_some_and(auxiliary));
            }
        }
    }
    v
}
fn supported(id: &str, v: &Value) -> bool {
    let name = v["name"].as_str().unwrap_or_default();
    local(name)
        && name.split_once(':').is_some_and(|(f, _)| f == id)
        && v["blocked"].is_null()
        && v["parts"].as_u64().unwrap_or(1) == 1
        && (!id.starts_with("hf.co/")
            || v["file"].as_str().is_some_and(|file| {
                file.to_ascii_lowercase().ends_with(".gguf")
                    && !file.contains('/')
                    && !auxiliary(file)
            }))
}
pub(super) fn allowed(root: &Path, name: &str) -> bool {
    let id = name.split(':').next().unwrap_or_default();
    cache(root)["versions"][id]
        .as_array()
        .is_some_and(|rows| rows.iter().any(|v| v["name"] == name && supported(id, v)))
}
pub(super) fn compatible(mut data: Value) -> Value {
    let catalog = if data["catalog"].is_object() {
        &mut data["catalog"]
    } else {
        &mut data
    };
    if let Some(versions) = catalog["versions"].as_object_mut() {
        for (id, rows) in versions {
            if let Some(rows) = rows.as_array_mut() {
                rows.retain(|v| supported(id, v))
            }
        }
    }
    data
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
fn hf_family(v: &Value) -> Option<Value> {
    let id = format!("hf.co/{}", v["id"].as_str()?);
    if !family(&id)
        || v["private"] == true
        || v["gated"] == true
        || v["gated"].is_string()
        || !matches!(
            v["pipeline_tag"].as_str(),
            None | Some("text-generation" | "image-text-to-text" | "any-to-any")
        )
    {
        return None;
    }
    let labels = v["tags"].as_array()?.iter().filter_map(Value::as_str);
    let license = labels.clone().find_map(|l| l.strip_prefix("license:"));
    let base = labels
        .filter_map(|l| l.strip_prefix("base_model:"))
        .map(|s| s.strip_prefix("quantized:").unwrap_or(s))
        .find(|s| family(&format!("hf.co/{s}")));
    let caps: Vec<_> = ["vision", "code", "thinking", "tools"]
        .into_iter()
        .filter(|c| {
            id.to_lowercase().contains(c)
                || (*c == "vision" && v["pipeline_tag"] == "image-text-to-text")
        })
        .collect();
    Some(
        json!({"id":id,"source":"Hugging Face","publisher":id.split('/').nth(1),"base":base,
        "summary":"社区 GGUF 量化 · 请核对基础模型、许可和引擎兼容性","license":license,
        "caps":caps,"popularity":v["downloads"],"date":v["createdAt"].as_str().and_then(|s|s.get(..10)),"revision":v["sha"]}),
    )
}
fn hf_families(text: &str) -> Vec<Value> {
    let data: Vec<Value> = serde_json::from_str(text).unwrap_or_default();
    data.iter().filter_map(hf_family).collect()
}

fn auxiliary(file: &str) -> bool {
    let path = file.to_ascii_lowercase();
    path.contains("mmproj")
        || path.split(['/', '-', '_', '.']).any(|x| {
            matches!(
                x,
                "dspark" | "draft" | "mtp" | "lora" | "adapter" | "projector" | "imatrix" | "vocab"
            )
        })
}

#[derive(Default)]
struct Weights {
    first: String,
    split: bool,
    pieces: BTreeMap<u32, u64>,
    invalid: bool,
}

fn hf_tags(text: &str, id: &str) -> Vec<Value> {
    let Ok(v) = serde_json::from_str::<Value>(text) else {
        return vec![];
    };
    if v["private"] == true || v["gated"].is_string() || v["gated"] == true {
        return vec![];
    }
    let shard = Regex::new(r"(?i)^(.+)-([0-9]{1,6})-of-([0-9]{1,6})$").unwrap();
    let quant =
        Regex::new(r"(?i)(?:^|[-.])((?:I?Q[0-9](?:_[a-z0-9]+)*|BF16|F16|F32)(?:-[a-z0-9_.-]+)?)$")
            .unwrap();
    let mut sets = BTreeMap::<(&str, u32), Weights>::new();
    for f in v["siblings"].as_array().into_iter().flatten() {
        let Some(file) = f["rfilename"].as_str() else {
            continue;
        };
        let Some((stem, ext)) = file.rsplit_once('.') else {
            continue;
        };
        if !ext.eq_ignore_ascii_case("gguf") || auxiliary(file) {
            continue;
        }
        let (stem, n, count, split) = match shard.captures(stem) {
            Some(m) => (
                m.get(1).unwrap().as_str(),
                m[2].parse().unwrap(),
                m[3].parse().unwrap(),
                true,
            ),
            None if stem.to_ascii_lowercase().contains("-of-") => continue,
            None => (stem, 1, 1, false),
        };
        let set = sets.entry((stem, count)).or_default();
        if n == 1 || set.first.is_empty() {
            set.first = file.to_owned();
        }
        set.split |= split;
        let size = f["size"].as_u64().unwrap_or_default();
        if n == 0 || count == 0 || n > count || size == 0 || set.pieces.insert(n, size).is_some() {
            set.invalid = true;
        }
    }
    let mut rows = Vec::new();
    let mut labels = BTreeMap::new();
    for ((stem, count), set) in sets {
        let filename = stem.rsplit('/').next().unwrap();
        let Some(m) = quant.captures(filename) else {
            continue;
        };
        let label = m[1].to_ascii_uppercase();
        let Some(bytes) = set.pieces.values().try_fold(0u64, |s, n| s.checked_add(*n)) else {
            continue;
        };
        let complete = !set.invalid && count > 0 && set.pieces.len() == count as usize;
        let blocked = if !complete {
            Some(format!(
                "分卷不完整或大小无效（已识别 {}/{} 卷），请核对仓库。",
                set.pieces.len(),
                count
            ))
        } else if set.split {
            Some(format!("共 {count} 卷，当前引擎接入仅支持单文件安装。"))
        } else if stem.contains('/') || label.contains('-') {
            Some("无法通过单一量化标签定位此文件。".to_owned())
        } else {
            None
        };
        *labels.entry(label.clone()).or_insert(0) += 1;
        rows.push(json!({"label":label,"size":if complete {bytes} else {0},
            "file":set.first,"parts":count,"blocked":blocked,
            "revision":v["sha"],"license":v["cardData"]["license"]}));
    }
    for row in &mut rows {
        let label = row["label"].as_str().unwrap().to_owned();
        let name = format!("{id}:{label}");
        if row["blocked"].is_null() && (labels[&label] > 1 || !local(&name)) {
            row["blocked"] = json!("量化标签冲突或不受支持，请在来源仓库核对文件。");
        }
        // View-only rows must never be valid Ollama model names.
        row["name"] = if row["blocked"].is_null() {
            json!(name)
        } else {
            json!(format!("{id}:~{}", row["file"].as_str().unwrap()))
        };
    }
    rows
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
        return Err(match r.status().as_u16() {
            404 => "未找到该模型，请检查系列名或仓库地址，也可以用关键词联网搜索。".into(),
            401 | 403 => "仓库未公开或需要授权，当前仅支持公开模型。".into(),
            429 => "目录访问频繁，请稍后重试。".into(),
            code => format!("目录暂时不可用（HTTP {code}），请稍后重试。"),
        });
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
    let rows = if id.starts_with("hf.co/") {
        hf_detail(id).await?.1
    } else {
        tags(
            &fetch(format!("https://ollama.com/library/{id}/tags")).await?,
            id,
        )
    };
    if rows.is_empty() {
        return Err(if id.starts_with("hf.co/") {
            "该仓库没有可识别的 GGUF 主权重，请搜索基础模型或其他量化仓库。"
        } else {
            "该系列暂无可识别的本地对话版本，可能仅提供云端服务。"
        }
        .into());
    }
    Ok(rows)
}

fn resolve_query(input: &str) -> Result<(String, bool), String> {
    let q = input.trim();
    if q.is_empty() || q.len() > 300 || q.chars().any(char::is_control) {
        return Err("请输入有效的模型关键词或仓库地址。".into());
    }
    let text = q
        .strip_prefix("https://")
        .unwrap_or(q)
        .trim_end_matches('/');
    let hf = text
        .strip_prefix("huggingface.co/")
        .or_else(|| text.strip_prefix("hf.co/"));
    let ollama = text.strip_prefix("ollama.com/library/");
    let direct = if let Some(repo) = hf {
        let repo = repo.strip_suffix("/tree/main").unwrap_or(repo);
        Some(format!("hf.co/{repo}"))
    } else if let Some(name) = ollama {
        Some(
            name.strip_suffix("/tags")
                .unwrap_or(name)
                .to_ascii_lowercase(),
        )
    } else if q.contains("://") {
        None
    } else if text.contains('/') {
        Some(format!("hf.co/{text}"))
    } else if text.contains(':') {
        Some(text.to_ascii_lowercase())
    } else if q.len() <= 128
        && q.chars()
            .all(|c| c.is_alphanumeric() || " ._-+".contains(c))
    {
        return Ok((q.to_owned(), false));
    } else {
        None
    };
    if let Some(value) = direct {
        let id = value.split(':').next().unwrap();
        if family(id) && (!value.contains(':') || local(&value)) {
            return Ok((id.to_owned(), true));
        }
    }
    Err("请使用关键词、Ollama 系列名或 huggingface.co/作者/仓库 格式的公开地址。".into())
}

async fn lookup(q: &str, hf: bool) -> Result<Vec<Value>, String> {
    let endpoint = if hf {
        "https://huggingface.co/api/models?filter=gguf&sort=downloads&direction=-1&limit=80"
    } else {
        "https://ollama.com/library"
    };
    let mut url = reqwest::Url::parse(endpoint).unwrap();
    if hf {
        url.query_pairs_mut().append_pair("search", q);
    } else {
        url.query_pairs_mut()
            .append_pair("q", &q.to_ascii_lowercase());
    }
    let text = fetch(url.to_string()).await?;
    if hf {
        let data = serde_json::from_str::<Vec<Value>>(&text).map_err(|_| "模型列表格式异常")?;
        Ok(data.iter().filter_map(hf_family).collect())
    } else {
        Ok(families(&text))
    }
}

async fn hf_detail(id: &str) -> Result<(Value, Vec<Value>), String> {
    let repo = id
        .strip_prefix("hf.co/")
        .filter(|_| family(id))
        .ok_or("仓库标识无效")?;
    let body = fetch(format!(
        "https://huggingface.co/api/models/{repo}?blobs=true"
    ))
    .await?;
    let data: Value = serde_json::from_str(&body).map_err(|_| "仓库信息格式异常")?;
    let info = hf_family(&data).ok_or("该仓库未公开、受限或未声明支持对话。")?;
    if !info["id"]
        .as_str()
        .is_some_and(|n| n.eq_ignore_ascii_case(id))
    {
        return Err("仓库标识已变化，请重新搜索。".into());
    }
    let rows = hf_tags(&body, info["id"].as_str().unwrap());
    Ok((info, rows))
}

fn remember(index: &mut Value, info: Value, rows: Vec<Value>) {
    let id = info["id"].as_str().unwrap().to_owned();
    let list = index["families"].as_array_mut().unwrap();
    if let Some(prev) = list.iter_mut().find(|r| r["id"] == id) {
        if info["source"] == "Hugging Face" {
            *prev = info;
        }
    } else {
        list.push(info);
    }
    index["versions"][&id] = json!(rows);
}

pub(super) async fn search(root: &Path, input: &str, source: &str) -> Result<Value, String> {
    if offline(root) {
        return Err("离线模式下只能搜索已有缓存。".into());
    }
    let (query, direct) = resolve_query(input)?;
    let hf = source.is_empty() || source == "Hugging Face";
    let ollama = source.is_empty() || source == "Ollama";
    let from_hf = query.starts_with("hf.co/");
    if (!hf && !ollama) || direct && (from_hf && !hf || !from_hf && !ollama) {
        return Err("标识与所选来源不符，请切换到全部来源。".into());
    }
    let _lock = take(&FETCH).map_err(|_| "正在同步目录，请稍后重试。")?;
    let mut hits = vec![];
    let mut warnings = vec![];
    let mut loaded = None;
    if direct && from_hf {
        let (info, rows) = hf_detail(&query).await?;
        if rows.is_empty() {
            let base = info["id"].as_str().unwrap().trim_start_matches("hf.co/");
            let mut related = lookup(base.split_once('/').unwrap().1, true).await?;
            related.retain(|r| {
                r["base"]
                    .as_str()
                    .is_some_and(|b| b.eq_ignore_ascii_case(base))
            });
            warnings.push(
                "原仓库没有可识别的 GGUF 主权重，以下为声明该基础模型的社区仓库。".to_owned(),
            );
            hits = related;
        } else {
            loaded = Some((info.clone(), rows));
            hits.push(info);
        }
    } else if direct {
        let info = json!({"id":query,"source":"Ollama","caps":[],"summary":"按标识查询"});
        loaded = Some((info.clone(), variants(&query).await?));
        hits.push(info);
    } else {
        let (o, h) = tokio::join!(
            async {
                if ollama {
                    lookup(&query, false).await
                } else {
                    Ok(vec![])
                }
            },
            async {
                if hf {
                    lookup(&query, true).await
                } else {
                    Ok(vec![])
                }
            }
        );
        for (label, result) in [("Ollama", o), ("Hugging Face", h)] {
            match result {
                Ok(rows) => hits.extend(rows),
                Err(e) => warnings.push(format!("{label} · {e}")),
            }
        }
        if let Some(info) = hits.iter().find(|r| {
            r["id"]
                .as_str()
                .is_some_and(|id| id.eq_ignore_ascii_case(&query))
        }) {
            match variants(info["id"].as_str().unwrap()).await {
                Ok(rows) => loaded = Some((info.clone(), rows)),
                Err(e) => warnings.push(format!("Ollama · {e}")),
            }
        }
    }
    if offline(root) {
        return Err("已切换离线模式。".into());
    }
    let mut index = cache(root);
    if let Some((info, rows)) = loaded {
        remember(&mut index, info, rows);
        save(root, "model-store.json", &index)?;
    }
    // Search hits are transient. A keyword must never replace the daily catalog.
    Ok(json!({"catalog":index,"hits":hits,"warnings":warnings}))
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
        let (info, rows) = if id.starts_with("hf.co/") {
            hf_detail(id).await?
        } else {
            (
                json!({"source":"Ollama","id":id,"summary":"按标识添加","caps":[]}),
                variants(id).await?,
            )
        };
        if rows.is_empty() {
            return Err("没有可识别的 GGUF 主权重，请换一个量化仓库。".into());
        }
        if offline(root) {
            return Err("已切换离线模式。".into());
        }
        remember(&mut index, info, rows);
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
    fn keyword_and_address_routing() {
        for q in [
            "DeepSeek",
            "deepseek",
            "DeepSeek-V4.1-Flash-1214",
            "Qwen 3.5",
            "中文",
        ] {
            assert_eq!(resolve_query(q).unwrap(), (q.into(), false));
        }
        for q in [
            "owner/A",
            "hf.co/owner/A:Q4_K_M",
            "https://huggingface.co/owner/A/tree/main/",
        ] {
            assert_eq!(resolve_query(q).unwrap(), ("hf.co/owner/A".into(), true));
        }
        for q in [
            "https://ollama.com/library/DeepSeek-R1/tags",
            "deepseek-r1:7b",
        ] {
            assert_eq!(resolve_query(q).unwrap(), ("deepseek-r1".into(), true));
        }
        for q in [
            "",
            "https://elsewhere.test/x",
            "hf.co/owner/../x",
            "file:///tmp/test",
            "a/b?key=secret",
            "http://localhost:1",
            "a:b:c",
            "https://hf.co@invalid.example/a/b",
            "hf.co/owner/",
        ] {
            assert!(resolve_query(q).is_err(), "{q}");
        }
    }

    #[test]
    fn weights_and_install_boundary() {
        let root = tempfile::tempdir().unwrap();
        let id = "hf.co/owner/A";
        let body = json!({"id":"owner/A","tags":["base_model:quantized:org/Model","license:mit"],"siblings":[
            {"rfilename":"A-IQ1_M-00002-of-00002.gguf","size":20},
            {"rfilename":"A-IQ1_M-00001-of-00002.gguf","size":30},
            {"rfilename":"A-IQ2_XS-Engram-Q2_K-00001-of-00002.gguf","size":10},
            {"rfilename":"sub/A-Q3_K_M.gguf","size":18},
            {"rfilename":"A-Q4_K_M.gguf","size":35},
            {"rfilename":"dspark-A-Q8_0.gguf","size":5},
            {"rfilename":"mmproj-A-F16.gguf","size":2},
            {"rfilename":"lora/A-Q8_0.gguf","size":3},
            {"rfilename":"A-Draft-BF16.gguf","size":5}
        ]});
        let info = hf_family(&body).unwrap();
        assert_eq!(info["base"], "org/Model");
        let rows = hf_tags(&body.to_string(), id);
        assert_eq!(rows.len(), 4);
        let find = |q: &str| rows.iter().find(|r| r["label"] == q).unwrap();
        assert_eq!(find("IQ1_M")["size"], 50);
        assert_eq!(find("IQ1_M")["parts"], 2);
        assert_eq!(find("IQ2_XS-ENGRAM-Q2_K")["size"], 0);
        assert!(find("Q4_K_M")["blocked"].is_null());
        let mut index = initial();
        remember(&mut index, info, rows.clone());
        save(root.path(), "model-store.json", &index).unwrap();
        assert!(allowed(root.path(), "hf.co/owner/A:Q4_K_M"));
        let shown = compatible(json!({"catalog":index}));
        assert_eq!(
            shown["catalog"]["versions"]["hf.co/owner/A"]
                .as_array()
                .unwrap()
                .len(),
            1
        );
        assert!(!allowed(root.path(), "hf.co/owner/A:IQ1_M"));
        for row in rows.iter().filter(|r| !r["blocked"].is_null()) {
            assert!(!local(row["name"].as_str().unwrap()));
        }
        assert!(allowed(root.path(), GEMMA));
    }

    #[test]
    fn offline_and_legacy_catalog() {
        let root = tempfile::tempdir().unwrap();
        let id = "hf.co/owner/A";
        let mut old = initial();
        old["versions"][id] = json!([
            {"file":"dspark-A-Q8_0.gguf","name":"hf.co/owner/A:Q8_0","size":20},
            {"file":"A-Q4_K_M.gguf","name":"hf.co/owner/A:Q4_K_M","size":40}
        ]);
        save(root.path(), "model-store.json", &old).unwrap();
        assert!(!allowed(root.path(), "hf.co/owner/A:Q8_0"));
        assert!(allowed(root.path(), "hf.co/owner/A:Q4_K_M"));
        Settings {
            offline: true,
            ..Settings::default()
        }
        .save(root.path())
        .unwrap();
        tauri::async_runtime::block_on(async {
            assert!(search(root.path(), "DeepSeek", "")
                .await
                .unwrap_err()
                .contains("离线"));
            assert_eq!(
                market(root.path(), "store", "").await.unwrap()["versions"][id]
                    .as_array()
                    .unwrap()
                    .len(),
                1
            );
        });
    }

    #[test]
    fn duplicate_or_malformed_parts_never_install() {
        let fixture = json!({"siblings":[
            {"rfilename":"A-Q4_K.gguf","size":10},{"rfilename":"B-Q4_K.gguf","size":11},
            {"rfilename":"A-Q3_K-01-of-02.gguf","size":7},{"rfilename":"A-Q3_K-01-of-02.gguf","size":7},
            {"rfilename":"A-Q3_K-02-of-02.gguf","size":7},{"rfilename":"A-Q6_K-00-of-01.gguf","size":7},
            {"rfilename":"A-Q5_K-01-of-01.gguf","size":0}
        ]});
        let rows = hf_tags(&fixture.to_string(), "hf.co/test/A");
        assert_eq!(rows.len(), 5);
        assert!(rows.iter().all(|r| r["blocked"].is_string()));
        assert!(rows
            .iter()
            .filter(|r| r["parts"] == 2)
            .all(|r| r["size"] == 0));
    }

    #[test]
    #[ignore = "queries public catalog metadata only"]
    fn live_model_search() {
        let root = tempfile::tempdir().unwrap();
        tauri::async_runtime::block_on(async {
            let index = cache(root.path());
            let data = search(root.path(), "DeepSeek", "").await.unwrap();
            let rows = data["hits"].as_array().unwrap();
            println!("DeepSeek hits {} warnings {}", rows.len(), data["warnings"]);
            assert!(rows.iter().any(|r| r["id"] == "deepseek-r1"));
            assert!(rows.iter().any(|r| r["source"] == "Hugging Face"));
            assert_eq!(cache(root.path()), index);
            let base = "deepseek-ai/DeepSeek-V4.1-Flash-1214";
            let related = search(root.path(), base, "Hugging Face").await.unwrap();
            let hits = related["hits"].as_array().unwrap();
            println!("base model matches {}", hits.len());
            assert!(!hits.is_empty() && hits.iter().all(|r| r["base"] == base));
            let repo = "hf.co/ghoncha/DeepSeek-V4.1-Flash-1214-Uncensored-GSQ-RCO-GGUF";
            let data = search(root.path(), repo, "").await.unwrap();
            let split = data["catalog"]["versions"][repo].as_array().unwrap();
            println!("split variants {}", split.len());
            assert!(split.iter().any(|r| r["label"] == "IQ1_M"
                && r["parts"] == 7
                && r["size"].as_u64().unwrap() > 230_000_000_000));
            assert!(split.iter().all(|r| r["blocked"].is_string()));
            let single = "hf.co/OpenferenceLabs/DeepSeek-V4.1-Flash-1214-GGUF";
            let data = market(root.path(), "versions", single).await.unwrap();
            assert!(data["versions"][single]
                .as_array()
                .unwrap()
                .iter()
                .any(|r| r["label"] == "Q2_K" && r["blocked"].is_null()));
            assert!(allowed(root.path(), &format!("{single}:Q2_K")));
            assert!(!allowed(root.path(), &format!("{repo}:IQ1_M")));
        });
    }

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
        assert!(hf_tags(&fixture(9), "hf.co/unsloth/Qwen4-35B-A3B-GGUF")
            .iter()
            .all(|row| !row["blocked"].is_null()));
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
