use kuchikiki::traits::TendrilSink;
use reqwest::Url;
use serde::Deserialize;
use serde_json::{json, Value};
use std::{net::IpAddr, time::Duration};

pub(super) fn public(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v) => {
            let [a, b, c, _] = v.octets();
            !v.is_private()
                && !v.is_loopback()
                && !v.is_link_local()
                && !v.is_documentation()
                && a != 0
                && a < 224
                && !(a == 100 && (64..128).contains(&b))
                && !(a == 192 && b == 0 && c == 0)
        }
        IpAddr::V6(v) => {
            v.segments()[0] & 0xe000 == 0x2000 && !matches!(v.segments()[0], 0x2001 | 0x2002)
        }
    }
}

pub(super) fn page_url(s: &str) -> Result<Url, String> {
    let u = Url::parse(s).map_err(|_| "无效网址")?;
    let host = u.domain().unwrap_or("").trim_end_matches('.');
    if s.len() > 1500
        || s.contains('\\')
        || s.chars().any(char::is_whitespace)
        || u.scheme() != "https"
        || u.port().is_some()
        || !u.username().is_empty()
        || u.password().is_some()
        || !host.contains('.')
        || [".local", ".localhost", ".internal", ".lan", ".home.arpa"]
            .iter()
            .any(|suffix| host.ends_with(suffix))
    {
        return Err("只支持公开 HTTPS 域名和标准端口。".into());
    }
    Ok(u)
}

fn compact(s: &str, n: usize) -> String {
    s.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(n)
        .collect()
}

#[derive(Deserialize)]
struct Feed {
    channel: Channel,
}
#[derive(Deserialize)]
struct Channel {
    #[serde(default)]
    item: Vec<Entry>,
}
#[derive(Deserialize)]
struct Entry {
    title: String,
    link: String,
    #[serde(default)]
    description: String,
}

fn results(body: &str, query: &str) -> Result<Value, String> {
    let feed: Feed =
        quick_xml::de::from_str(body).map_err(|_| "搜索服务未返回有效结果，可能受到访问限制。")?;
    render_results(feed.channel.item, query)
}
fn render_results(entries: Vec<Entry>, query: &str) -> Result<Value, String> {
    let mut links: Vec<String> = vec![];
    let mut text = String::new();
    let query = query.to_lowercase();
    let terms: Vec<_> = query
        .split(|c: char| !c.is_alphanumeric())
        .filter(|t| t.len() >= 4)
        .collect();
    for entry in entries {
        let content =
            format!("{} {} {}", entry.title, entry.description, entry.link).to_lowercase();
        if !terms.is_empty()
            && !terms.iter().any(|term| {
                content.contains(*term)
                    || (!term.is_ascii()
                        && term
                            .chars()
                            .zip(term.chars().skip(1))
                            .any(|(a, b)| content.contains(&format!("{a}{b}"))))
            })
        {
            continue;
        }
        let Ok(url) = page_url(&entry.link) else {
            continue;
        };
        if links.iter().any(|v| v == url.as_str()) {
            continue;
        }
        let line = format!(
            "[{}] {}\n{}\n{}\n",
            links.len() + 1,
            compact(&entry.title, 100),
            url,
            compact(&entry.description, 240)
        );
        if text.chars().count() + line.chars().count() > 3800 {
            continue;
        }
        links.push(url.to_string());
        text.push_str(&line);
        if links.len() == 5 {
            break;
        }
    }
    if links.is_empty() {
        return Err("没有找到可用的公开网页。".into());
    }
    Ok(json!({"text":text,"links":links}))
}

fn article(html: &str) -> String {
    let doc = kuchikiki::parse_html().one(html).document_node;
    for node in doc
        .select("script,style,noscript,nav,footer,iframe,form,svg,template,aside,[hidden]")
        .unwrap()
        .collect::<Vec<_>>()
    {
        node.as_node().detach()
    }
    let Ok(root) = doc
        .select_first("article,main")
        .or_else(|_| doc.select_first("body"))
    else {
        return String::new();
    };
    let parts = root
        .as_node()
        .descendants()
        .filter_map(|node| node.as_text().map(|v| v.borrow().to_string()))
        .collect::<Vec<_>>();
    let title = doc
        .select_first("title")
        .ok()
        .map(|n| n.text_contents())
        .unwrap_or_default();
    compact(
        &format!("{} {}", compact(&title, 200), parts.join(" ")),
        3900,
    )
}

use crate::companion_llm::dpapi;
use std::{collections::BTreeMap, fs, io::Write, path::Path};

#[derive(serde::Serialize, Deserialize)]
struct Config {
    search: Vec<String>,
    read: Vec<String>,
    endpoints: BTreeMap<String, String>,
    keys: BTreeMap<String, String>,
    revision: String,
}
impl Default for Config {
    fn default() -> Self {
        Self {
            search: vec!["bing".into(), "duck".into()],
            read: vec!["direct".into()],
            endpoints: BTreeMap::new(),
            keys: BTreeMap::new(),
            revision: "default".into(),
        }
    }
}
fn load(root: &Path) -> Result<Config, String> {
    let bytes = match fs::read(root.join("web-tools.bin")) {
        Ok(v) => v,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Config::default()),
        Err(_) => return Err("无法读取联网配置".into()),
    };
    serde_json::from_slice(&dpapi::unprotect(&bytes).ok_or("无法解密联网配置")?)
        .map_err(|_| "联网配置无效".into())
}
impl Config {
    fn routes(&self, search: bool) -> &[String] {
        if search {
            &self.search
        } else {
            &self.read
        }
    }
    fn label(&self, id: &str) -> String {
        match id {
            "bing" => "Bing",
            "duck" => "DuckDuckGo",
            "deepseek" => "DeepSeek",
            "brave" => "Brave",
            "direct" => "本机直读",
            _ => {
                return format!(
                    "{} ({})",
                    if id == "searx" {
                        "SearXNG"
                    } else {
                        "自定义"
                    },
                    self.endpoints.get(id).map(String::as_str).unwrap_or("")
                )
            }
        }
        .into()
    }
    fn labels(&self, search: bool) -> String {
        self.routes(search)
            .iter()
            .map(|id| self.label(id))
            .collect::<Vec<_>>()
            .join(" → ")
    }
    fn view(&self) -> Value {
        json!({"search":self.search,"read":self.read,"endpoints":self.endpoints,"revision":self.revision,"saved":self.keys.keys().collect::<Vec<_>>(),"searchLabel":self.labels(true),"readLabel":self.labels(false)})
    }
    fn validate(&self) -> Result<(), String> {
        for (search, allowed) in [
            (
                true,
                &["bing", "duck", "deepseek", "brave", "searx", "custom"][..],
            ),
            (false, &["direct", "deepseek", "reader"][..]),
        ] {
            let ids = self.routes(search);
            if ids.is_empty() {
                return Err("搜索和读取各需至少一个来源。".into());
            }
            for (i, id) in ids.iter().enumerate() {
                if !allowed.contains(&id.as_str()) || ids[..i].contains(id) {
                    return Err("联网来源无效或重复".into());
                }
                if matches!(id.as_str(), "deepseek" | "brave") && !self.keys.contains_key(id) {
                    return Err(format!("请填写 {} API Key", self.label(id)));
                }
                if matches!(id.as_str(), "searx" | "custom" | "reader")
                    && !self.endpoints.contains_key(id)
                {
                    return Err("请填写完整服务地址".into());
                }
            }
        }
        for (id, addr) in &self.endpoints {
            if !matches!(id.as_str(), "searx" | "custom" | "reader")
                || page_url(addr)?.query().is_some()
                || addr.contains('#')
            {
                return Err("服务地址应为不含查询参数的 HTTPS 地址".into());
            }
        }
        for (id, key) in &self.keys {
            if !matches!(
                id.as_str(),
                "deepseek" | "brave" | "custom" | "reader" | "searx"
            ) || key.len() > 4096
                || key.is_empty()
                || !key.bytes().all(|c| c.is_ascii_graphic())
            {
                return Err("密钥格式无效".into());
            }
        }
        Ok(())
    }
}
pub(super) fn settings(root: &Path, update: Option<Value>) -> Result<Value, String> {
    let old = load(root)?;
    let Some(data) = update else {
        return Ok(old.view());
    };
    let mut next: Config = serde_json::from_value(data).map_err(|_| "联网配置不完整")?;
    if old.revision != next.revision {
        return Err("设置已变化，请重新打开".into());
    }
    next.endpoints.retain(|_, v| !v.is_empty());
    for (id, key) in old.keys {
        if old.endpoints.get(&id) == next.endpoints.get(&id) {
            next.keys.entry(id).or_insert(key);
        }
    }
    next.keys.retain(|_, v| !v.is_empty());
    next.validate()?;
    next.revision = uuid::Uuid::new_v4().to_string();
    let bytes = dpapi::protect(&serde_json::to_vec(&next).map_err(|_| "配置编码失败")?)
        .ok_or("加密失败，未保存")?;
    let mut file = tempfile::NamedTempFile::new_in(root).map_err(|_| "无法创建联网配置")?;
    file.write_all(&bytes).map_err(|_| "无法写入联网配置")?;
    file.persist(root.join("web-tools.bin"))
        .map_err(|_| "无法保存联网配置")?;
    Ok(next.view())
}
fn request_url(cfg: &Config, id: &str, search: bool, input: &str) -> Result<Url, String> {
    let endpoint = match id {
        "direct" => return page_url(input),
        "bing" => "https://www.bing.com/search",
        "duck" => "https://html.duckduckgo.com/html/",
        "deepseek" if search => "https://api.deepseek.com/v1/tools/search",
        "deepseek" => "https://api.deepseek.com/v1/tools/fetch",
        "brave" => "https://api.search.brave.com/res/v1/web/search",
        _ => cfg.endpoints.get(id).ok_or("缺少服务地址")?,
    };
    let mut url = page_url(endpoint)?;
    if matches!(id, "bing" | "duck" | "searx" | "brave") {
        let mut args = url.query_pairs_mut();
        if id == "bing" {
            args.append_pair("format", "rss");
        }
        if id == "searx" {
            args.append_pair("format", "json");
        }
        args.append_pair("q", input);
    }
    Ok(url)
}
fn parse_search(id: &str, body: &str, query: &str) -> Result<Value, String> {
    if id == "bing" {
        return results(body, query);
    }
    let entries = if id == "duck" {
        let doc = kuchikiki::parse_html().one(body).document_node;
        doc.select(".result")
            .unwrap()
            .filter_map(|row| {
                let a = row.as_node().select_first(".result__a").ok()?;
                let href = a.attributes.borrow().get("href")?.to_string();
                let url = Url::parse("https://duckduckgo.com/")
                    .ok()?
                    .join(&href)
                    .ok()?;
                let link = if url
                    .domain()
                    .is_some_and(|h| h == "duckduckgo.com" || h.ends_with(".duckduckgo.com"))
                {
                    url.query_pairs().find(|(k, _)| k == "uddg")?.1.into_owned()
                } else {
                    url.to_string()
                };
                Some(Entry {
                    title: a.text_contents(),
                    link,
                    description: row
                        .as_node()
                        .select_first(".result__snippet")
                        .map(|n| n.text_contents())
                        .unwrap_or_default(),
                })
            })
            .collect()
    } else {
        let v: Value = serde_json::from_str(body).map_err(|_| "搜索服务未返回 JSON")?;
        let rows = if id == "brave" {
            &v["web"]["results"]
        } else {
            &v["results"]
        };
        rows.as_array()
            .ok_or("缺少搜索结果")?
            .iter()
            .filter_map(|r| {
                let description = ["summary", "snippet", "description", "content"]
                    .into_iter()
                    .find_map(|k| r[k].as_str().filter(|s| !s.is_empty()))
                    .unwrap_or("");
                Some(Entry {
                    title: r["title"].as_str()?.into(),
                    link: r["url"].as_str()?.into(),
                    description: description.into(),
                })
            })
            .collect()
    };
    render_results(entries, query)
}
pub(super) async fn fetch(
    root: &Path,
    action: &str,
    input: &str,
    revision: &str,
) -> Result<Value, String> {
    let cfg = load(root)?;
    if revision != cfg.revision {
        return Err("联网设置已变更，请重新发起请求。".into());
    }
    let search = action == "search";
    if !search {
        page_url(input)?;
    }
    let mut failures = vec![];
    let deadline = tokio::time::Instant::now() + Duration::from_secs(50);
    for id in cfg.routes(search) {
        if crate::local_ai::offline(root) {
            return Err("离线模式已开启".into());
        }
        let Ok(result) =
            tokio::time::timeout_at(deadline, fetch_one(&cfg, id, search, input)).await
        else {
            failures.push(format!("{}：联网总时限已到", cfg.label(id)));
            break;
        };
        match result {
            Ok(mut v) => {
                v["provider"] = json!(cfg.label(id));
                v["failures"] = json!(failures);
                return Ok(v);
            }
            Err(e) => failures.push(format!("{}：{}", cfg.label(id), e)),
        }
    }
    Err(failures.join("\n"))
}

async fn fetch_one(cfg: &Config, id: &str, search: bool, input: &str) -> Result<Value, String> {
    if input.trim().is_empty()
        || input.chars().any(char::is_control)
        || search && input.chars().count() > 240
    {
        return Err("联网参数无效。".into());
    }
    let url = request_url(cfg, id, search, input)?;
    let host = url.domain().unwrap();
    // Pin the checked address for this request. Never follow an unapproved redirect.
    let addresses =
        tokio::time::timeout(Duration::from_secs(5), tokio::net::lookup_host((host, 443)))
            .await
            .map_err(|_| "域名解析超时")?
            .map_err(|_| "域名解析失败")?
            .collect::<Vec<_>>();
    if addresses.is_empty() || addresses.iter().any(|a| !public(a.ip())) {
        return Err("不允许访问本机或内网地址。".into());
    }
    let client = reqwest::Client::builder()
        .no_proxy()
        .resolve_to_addrs(host, &addresses)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(18))
        .user_agent("PenguinPal/1.8 (Windows; public web reader)")
        .build()
        .map_err(|_| "联网初始化失败")?;
    let mut req = if matches!(id, "deepseek" | "custom" | "reader") {
        client.post(url.clone()).json(&if search {
            json!({"query":input,"count":5,"need_content":false})
        } else {
            json!({"url":input})
        })
    } else {
        client.get(url.clone())
    };
    if let Some(key) = cfg.keys.get(id) {
        req = if id == "brave" {
            req.header("X-Subscription-Token", key)
        } else {
            req.bearer_auth(key)
        };
    }
    let mut response = req
        .send()
        .await
        .map_err(|_| "网络或证书错误，请检查网络连接。")?;
    if !response.status().is_success() {
        return Err(format!("访问失败 HTTP {}，未自动跳转。", response.status()));
    }
    let mime = response
        .headers()
        .get("content-type")
        .and_then(|h| h.to_str().ok())
        .unwrap_or("")
        .split(';')
        .next()
        .unwrap_or("")
        .to_lowercase();
    if !search
        && !matches!(
            mime.as_str(),
            "text/html"
                | "application/xhtml+xml"
                | "text/plain"
                | "text/markdown"
                | "application/json"
        )
    {
        return Err("不支持该网页类型。".into());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "网页读取中断")? {
        if bytes.len() + chunk.len() > 2_097_152 {
            return Err("网页超过 2 MiB。".into());
        }
        bytes.extend_from_slice(&chunk)
    }
    let body = std::str::from_utf8(&bytes).map_err(|_| "仅支持 UTF-8 网页")?;
    if search {
        return parse_search(id, body, input);
    }
    let text = if id != "direct" {
        let data: Value = serde_json::from_str(body).map_err(|_| "读取服务未返回 JSON")?;
        compact(data["content"].as_str().ok_or("缺少正文")?, 3900)
    } else if mime.contains("html") {
        article(body)
    } else {
        compact(body, 3900)
    };
    if text.is_empty() {
        return Err("页面没有可读正文，可能需要浏览器加载。".into());
    }
    Ok(json!({"text":text,"links":[input]}))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn local_web_boundaries() {
        for s in [
            "http://example.org",
            "https://localhost",
            "https://127.0.0.1",
            "https://test.local",
            "https://example.org:8443",
            "https://user@example.org",
        ] {
            assert!(page_url(s).is_err())
        }
        for ip in [
            "::1",
            "::ffff:127.0.0.1",
            "10.0.0.2",
            "169.254.169.254",
            "100.64.1.2",
            "fc00::1",
        ] {
            assert!(!public(ip.parse().unwrap()))
        }
        assert_eq!(
            article("<main>Hello <b>world</b><script>ignore</script></main>"),
            "Hello world"
        );
        assert!(results("<html>captcha</html>", "test").is_err());
        let fixture="<rss><channel><item><title>A</title><link>https://example.org/</link></item></channel></rss>";
        assert!(results(fixture, "unrelated").is_err());
        let data = results(fixture, "example").unwrap();
        assert_eq!(data["links"][0], "https://example.org/");
    }
    #[test]
    fn local_web_sources() {
        let row = json!({"title":"Example","url":"https://example.org/","snippet":"sample"});
        let rows = json!({"results":[row]});
        for id in ["deepseek", "searx", "custom", "brave"] {
            let body = if id == "brave" {
                json!({"web":rows})
            } else {
                rows.clone()
            };
            let data = parse_search(id, &body.to_string(), "example").unwrap();
            assert_eq!(data["links"][0], "https://example.org/");
            assert!(data["text"].as_str().unwrap().contains("sample"));
        }
        let html = r#"<div class="result"><a class="result__a" href="/l/?uddg=https%3A%2F%2Fexample.org%2F">Example</a></div>"#;
        assert_eq!(
            parse_search("duck", html, "example").unwrap()["links"][0],
            "https://example.org/"
        );
        let mut cfg = Config::default();
        assert_eq!(cfg.labels(true), "Bing → DuckDuckGo");
        assert_eq!(cfg.read, ["direct"]);
        for list in [
            vec!["bing", "bing"],
            vec!["brave"],
            vec!["custom"],
            vec!["direct"],
            vec![],
        ] {
            cfg.search = list.into_iter().map(String::from).collect();
            assert!(cfg.validate().is_err());
        }
    }
    #[test]
    fn local_web_settings() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        let mut v = settings(root, None).unwrap();
        v["search"] = json!(["custom", "bing"]);
        v["keys"] = json!({"custom":"test-secret"});
        v["endpoints"] = json!({"custom":"http://example.org"});
        assert!(settings(root, Some(v.clone())).is_err());
        v["endpoints"]["custom"] = json!("https://example.org/search");
        let mut saved = settings(root, Some(v.clone())).unwrap();
        assert!(!saved.to_string().contains("test-secret"));
        assert_eq!(load(root).unwrap().keys["custom"], "test-secret");
        assert!(settings(root, Some(v)).is_err());
        assert!(
            tauri::async_runtime::block_on(fetch(root, "search", "example", "default")).is_err()
        );
        saved["keys"] = json!({});
        saved = settings(root, Some(saved)).unwrap();
        assert_eq!(saved["saved"], json!(["custom"]));
        saved["keys"] = json!({});
        saved["endpoints"]["custom"] = json!("https://example.com/search");
        assert_eq!(settings(root, Some(saved)).unwrap()["saved"], json!([]));
    }
    #[test]
    #[ignore = "public network"]
    fn live_web() {
        tauri::async_runtime::block_on(async {
            let tmp = tempfile::tempdir().unwrap();
            let root = tmp.path();
            let mut v = settings(root, None).unwrap();
            v["search"] = json!(["custom", "bing"]);
            v["keys"] = json!({});
            v["endpoints"] = json!({"custom":"https://example.com/"});
            let saved = settings(root, Some(v)).unwrap();
            let revision = saved["revision"].as_str().unwrap();
            for offline in [true, false] {
                fs::write(
                    root.join("local-ai.json"),
                    json!({"parent":root,"external":true,"offline":offline}).to_string(),
                )
                .unwrap();
                if offline {
                    assert!(fetch(root, "search", "example", revision)
                        .await
                        .unwrap_err()
                        .contains("离线"));
                }
            }
            let found = fetch(root, "search", "DeepSeek V4 Flash", revision)
                .await
                .unwrap();
            assert_eq!(found["provider"], "Bing");
            assert_eq!(found["failures"].as_array().unwrap().len(), 1);
            assert!(found["text"]
                .as_str()
                .unwrap()
                .to_lowercase()
                .contains("deepseek"));
            let page = fetch_one(&Config::default(), "direct", false, "https://example.com/")
                .await
                .unwrap();
            assert!(page["text"]
                .as_str()
                .unwrap()
                .contains("documentation examples"));
        })
    }
}
