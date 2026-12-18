//! Deterministic, small local capability probes; no execution of generated code or tools.
use super::*;
use std::collections::BTreeMap;
fn passes(key: &str, answer: &str, tool: bool) -> bool {
    let a = answer.trim().trim_matches(|c: char| "。.!".contains(c));
    match key {
        "writing" => a.contains("企鹅") && a.contains("月亮") && a.chars().count() <= 20,
        "thinking" => a == "391",
        "python" => a == "14",
        "cpp" => a == "42",
        "embedded" => a == "8" || a == "0x08",
        "vision" => a.contains("红") || a.eq_ignore_ascii_case("red"),
        "tools" => tool,
        "json" => {
            serde_json::from_str::<Value>(answer).is_ok_and(|v| v == json!({"ok":true,"n":7}))
        }
        _ => false,
    }
}
async fn probe(
    base: &str,
    name: &str,
    ctx: u64,
    thinking: bool,
    key: &str,
    prompt: &str,
) -> Result<Value, String> {
    let mut body = json!({"model":name,"messages":[{"role":"user","content":prompt}],"stream":true,"options":{"temperature":0,"num_ctx":ctx,"num_predict":128},"keep_alive":"5m"});
    if thinking {
        body["think"] = json!(false);
    }
    if key == "tools" {
        body["tools"] = json!([{"type":"function","function":{"name":"lookup","description":"查询编号","parameters":{"type":"object","properties":{"id":{"type":"integer"}},"required":["id"]}}}]);
    }
    if key == "vision" {
        body["messages"][0]["images"] = json!([include_str!("red-sample.txt").trim()])
    }
    let start = Instant::now();
    let mut res = http()
        .post(format!("{base}/api/chat"))
        .timeout(Duration::from_secs(120))
        .json(&body)
        .send()
        .await
        .map_err(error)?
        .error_for_status()
        .map_err(error)?;
    let mut first = None;
    let mut text = String::new();
    let mut buffer = Vec::new();
    let mut tool = false;
    while let Some(part) = res.chunk().await.map_err(error)? {
        cancelled()?;
        buffer.extend_from_slice(&part);
        while let Some(i) = buffer.iter().position(|&c| c == b'\n') {
            let row: Vec<u8> = buffer.drain(..=i).collect();
            if row.iter().all(u8::is_ascii_whitespace) {
                continue;
            }
            let v: Value = serde_json::from_slice(&row).map_err(error)?;
            let msg = &v["message"];
            let content = msg["content"].as_str().unwrap_or("");
            if !content.is_empty() || msg["tool_calls"].is_array() {
                first.get_or_insert(start.elapsed().as_millis() as u64);
            }
            text.push_str(content);
            tool |= msg["tool_calls"].as_array().into_iter().flatten().any(|c| {
                c["function"]["name"] == "lookup" && c["function"]["arguments"]["id"] == 7
            });
            if v["done"] == true {
                return Ok(
                    json!({"ok":passes(key,&text,tool),"ttft":first,"load":v["load_duration"].as_f64().unwrap_or(0.)/1e9,"tokens":v["eval_count"],"time":v["eval_duration"],"sample":text.chars().take(115).collect::<String>()}),
                );
            }
        }
        if buffer.len() > 256000 {
            return Err("评测数据异常".into());
        }
    }
    Err("评测数据中断".into())
}
pub(super) async fn run(base: &str, entry: &Value, ctx: u64) -> Result<Value, String> {
    let name = entry["name"].as_str().ok_or("未选择模型")?;
    let cases = [
        (
            "writing",
            "写一句包含「企鹅」和「月亮」的句子，不超过20个汉字。只输出句子。",
        ),
        ("thinking", "17×23 等于多少？只输出十进制数字。"),
        (
            "python",
            "Python 表达式 sum(i*i for i in range(4)) 的值是多少？只输出数字。",
        ),
        (
            "cpp",
            "C++ 中 int a=6; int &b=a; b*=7; 执行后 a 是多少？只输出数字。",
        ),
        (
            "embedded",
            "某微控制器寄存器初值为 0，执行 REG |= (1U << 3) 后，REG 十进制值是多少？只输出数字。",
        ),
        (
            "json",
            "只返回一个 JSON 对象，包含两个字段。ok 为布尔真，n 为数字 7。不得包含其他内容。",
        ),
        ("vision", "这张纯色图片是什么颜色？只输出颜色名称。"),
        ("tools", "请使用 lookup 工具查询编号 7，不要自行回答。"),
    ];
    let mut scores = BTreeMap::new();
    let mut tokens = 0.;
    let mut time = 0.;
    let mut peak = 0u64;
    let mut ttft = Value::Null;
    let mut load = Value::Null;
    for (i, (key, prompt)) in cases.iter().enumerate() {
        cancelled()?;
        if matches!(*key, "tools" | "vision")
            && !entry["caps"]
                .as_array()
                .is_some_and(|v| v.iter().any(|c| c == *key))
        {
            continue;
        }
        progress(
            &format!("本机评测 · {name} · {key}"),
            i as u64,
            cases.len() as u64,
        );
        let task = probe(
            base,
            name,
            ctx,
            entry["caps"]
                .as_array()
                .is_some_and(|a| a.iter().any(|c| c == "thinking")),
            key,
            prompt,
        );
        tokio::pin!(task);
        let mut ticker = tokio::time::interval(Duration::from_millis(800));
        let r = loop {
            tokio::select! {
              res=&mut task=>break res,
              _=ticker.tick()=>{cancelled()?;
                 if let Ok(ps)=get(base,"ps").await{
                    if let Some(m)=ps["models"].as_array().and_then(|v|v.iter().find(|v|v["name"]==name)){
                       let bytes=vram::sample().await.unwrap_or_else(||m["size_vram"].as_u64().unwrap_or(0));
                       peak=peak.max(bytes);
                    }
                 }
              }
            }
        };
        cancelled()?;
        let row = r.unwrap_or_else(|_| json!({"ok":false,"error":"请求失败或超时"}));
        if ttft.is_null() && row["ttft"].is_number() {
            ttft = row["ttft"].clone();
            load = row["load"].clone()
        }
        tokens += row["tokens"].as_f64().unwrap_or(0.);
        time += row["time"].as_f64().unwrap_or(0.);
        scores.insert(*key, row);
    }
    if time == 0. {
        return Err("评测没有收到有效输出，请检查本机引擎。".into());
    }
    Ok(
        json!({"at":store::now(),"speed":tokens*1e9/time,"peak":peak,"ttft":ttft,"load":load,"scores":scores}),
    )
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn streaming_probe_preserves_utf8_and_times() {
        use std::io::{BufRead, BufReader, Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let mock = std::thread::spawn(move || {
            let (socket, _) = listener.accept().unwrap();
            let mut r = BufReader::new(socket);
            let mut n = 0;
            loop {
                let mut line = String::new();
                r.read_line(&mut line).unwrap();
                if line.trim().is_empty() {
                    break;
                }
                if let Some(v) = line.to_lowercase().strip_prefix("content-length:") {
                    n = v.trim().parse().unwrap()
                }
            }
            let mut body = vec![0; n];
            r.read_exact(&mut body).unwrap();
            let request: Value = serde_json::from_slice(&body).unwrap();
            assert_eq!(request["stream"], true);
            assert_eq!(request["think"], false);
            let output = format!(
                "{}\n{}\n",
                json!({"message":{"content":"企鹅"}}),
                json!({"message":{"content":"看月亮"},"done":true,"eval_count":5,"eval_duration":300000000,"load_duration":1200000000})
            );
            let mut w = r.into_inner();
            write!(
                w,
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                output.len()
            )
            .unwrap();
            for chunk in output.as_bytes().chunks(5) {
                w.write_all(chunk).unwrap()
            }
        });
        let row = tauri::async_runtime::block_on(probe(
            &base,
            "example:3b",
            8192,
            true,
            "writing",
            "中文",
        ))
        .unwrap();
        mock.join().unwrap();
        assert_eq!(row["ok"], true);
        assert_eq!(row["sample"], "企鹅看月亮");
        assert_eq!(row["tokens"], 5);
        assert_eq!(row["load"], 1.2);
        assert!(row["ttft"].is_number());
    }
    #[test]
    fn evaluate_without_executing() {
        assert!(passes("json", r#"{"n":7,"ok":true}"#, false));
        assert!(!passes("cpp", "42+0", false));
        assert!(!passes("tools", "lookup", false));
        assert!(passes("writing", "企鹅看月亮", false))
    }
}
