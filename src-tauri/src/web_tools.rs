use kuchikiki::traits::TendrilSink;
use reqwest::Url;
use serde::Deserialize;
use serde_json::{json, Value};
use std::{net::IpAddr, time::Duration};

fn public(ip: IpAddr) -> bool {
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

fn page_url(s: &str) -> Result<Url, String> {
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
    let mut links: Vec<String> = vec![];
    let mut text = String::new();
    let query = query.to_lowercase();
    let terms: Vec<_> = query
        .split(|c: char| !c.is_alphanumeric())
        .filter(|t| t.len() >= 4)
        .collect();
    for entry in feed.channel.item {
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

pub(super) async fn fetch(action: &str, input: &str) -> Result<Value, String> {
    if input.trim().is_empty() || input.chars().any(char::is_control) {
        return Err("联网参数为空或包含控制字符。".into());
    }
    let search = action == "search";
    let url = if search {
        if input.chars().count() > 240 {
            return Err("请缩短搜索词。".into());
        }
        let mut url = Url::parse("https://www.bing.com/search").unwrap();
        url.query_pairs_mut()
            .append_pair("format", "rss")
            .append_pair("q", input);
        url
    } else {
        page_url(input)?
    };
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
    let mut response = client
        .get(url.clone())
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
        return results(body, input);
    }
    let text = if mime.contains("html") {
        article(body)
    } else {
        compact(body, 3900)
    };
    if text.is_empty() {
        return Err("页面没有可读正文，可能需要浏览器加载。".into());
    }
    Ok(json!({"text":text,"links":[url.as_str()]}))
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
    #[ignore = "public network"]
    fn live_web() {
        tauri::async_runtime::block_on(async {
            let found = fetch("search", "DeepSeek V4 Flash").await.unwrap();
            assert!(found["text"]
                .as_str()
                .unwrap()
                .to_lowercase()
                .contains("deepseek"));
            let page = fetch("readWeb", "https://example.com/").await.unwrap();
            assert!(page["text"]
                .as_str()
                .unwrap()
                .contains("documentation examples"));
        })
    }
}
