use super::{api, auth, check, json, Client, Engine, Path, Url, Value, STANDARD};

fn cdn(raw: &str) -> Option<Url> {
    let url = Url::parse(raw).ok()?;
    let host = url.host_str()?;
    (url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && matches!(url.port(), None | Some(8082))
        && (host.ends_with(".bilivideo.com") || host.ends_with(".bilivideo.cn")))
    .then_some(url)
}

async fn range(
    root: &Path,
    c: &Client,
    url: &Url,
    start: u64,
    end: u64,
) -> Result<Vec<u8>, String> {
    check(root)?;
    let size = end
        .checked_sub(start)
        .filter(|n| *n < 12 * 1024 * 1024)
        .ok_or("分段过大")?
        + 1;
    let mut r = c
        .get(url.clone())
        .header("Referer", "https://www.bilibili.com/")
        .header("Range", format!("bytes={start}-{end}"))
        .send()
        .await
        .map_err(|_| "连接视频节点失败")?;
    if r.status() != 206
        || !r
            .headers()
            .get("content-range")
            .and_then(|s| s.to_str().ok())
            .is_some_and(|s| s.starts_with(&format!("bytes {start}-{end}/")))
    {
        return Err("视频节点未提供指定分段".into());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = r.chunk().await.map_err(|_| "视频流中断")? {
        if bytes.len() + chunk.len() > size as usize {
            return Err("视频分段长度异常".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    check(root)?;
    if bytes.len() != size as usize {
        return Err("视频分段不完整".into());
    }
    Ok(bytes)
}

// One SIDX entry spans an independently decodable fragment. Keep byte and time
// boundaries together so a resumed analysis cannot silently skip a fragment.
fn index(b: &[u8], offset: u64) -> Option<Vec<(u64, u64)>> {
    let word = |i: usize| Some(u32::from_be_bytes(b.get(i..i + 4)?.try_into().ok()?) as u64);
    if b.get(4..8)? != b"sidx" || word(0)? != b.len() as u64 {
        return None;
    }
    let scale = word(16)?;
    let (mut i, skip) = match b[8] {
        0 => (28, word(24)?),
        1 => (36, (word(28)? << 32) | word(32)?),
        _ => return None,
    };
    let n = word(i)? as usize & 65535;
    i += 4;
    if n == 0 || n > 20000 || i + n * 12 != b.len() {
        return None;
    }
    let mut pos = offset.checked_add(skip)?;
    let mut ticks = 0u64;
    let mut spans = vec![(0, pos)];
    for _ in 0..n {
        let bytes = word(i)?;
        let len = word(i + 4)?;
        if bytes == 0 || bytes >= 1 << 31 || len == 0 {
            return None;
        }
        ticks += len;
        pos = pos.checked_add(bytes)?;
        spans.push(((ticks * 1000).checked_div(scale)?, pos));
        i += 12;
    }
    Some(spans)
}

fn segment_end(spans: &[(u64, u64)], from: u64, until: Option<u64>) -> usize {
    let end = spans.len() - 1;
    let stop = until.unwrap_or(from + 30000);
    let last = spans.partition_point(|s| s.0 < stop).min(end);
    // Include the real final frames instead of making a separate sub-second model call.
    if until.is_none() && spans[end].0 - spans[last].0 <= 1000
        && spans[end].0 - from <= 60000 {
        end
    } else {
        last
    }
}

async fn track(
    root: &Path,
    c: &Client,
    t: &Value,
    from: u64,
    until: Option<u64>,
) -> Result<Value, String> {
    let (lo, hi) = t["SegmentBase"]["indexRange"]
        .as_str()
        .and_then(|s| s.split_once('-'))
        .ok_or("无视频索引")?;
    let lo = lo.parse::<usize>().map_err(|_| "索引错误")?;
    let hi = hi
        .parse::<u64>()
        .ok()
        .filter(|v| *v < 512000)
        .ok_or("索引过大")?;
    let mut error = "没有可用播放节点".to_owned();
    let backup = t["backupUrl"].as_array().into_iter().flatten();
    for u in backup
        .chain(std::iter::once(&t["baseUrl"]))
        .filter_map(|s| cdn(s.as_str()?))
        .take(3)
    {
        let mut init = match range(root, c, &u, 0, hi).await {
            Ok(b) => b,
            Err(e) => {
                error = e;
                continue;
            }
        };
        let spans = init
            .get(lo..)
            .and_then(|b| index(b, hi + 1))
            .ok_or("分段时间索引无效")?;
        let total = spans.last().unwrap().0;
        let first = spans.partition_point(|s| s.0 <= from).saturating_sub(1);
        if first + 1 >= spans.len() || until.is_none() && spans[first].0 != from {
            return Err("播放时间轴已变化，请重新选片".into());
        }
        let last = segment_end(&spans, from, until);
        if last <= first || spans[last].0 - from > 60000 {
            return Err("分段时间异常".into());
        }
        let body = match range(root, c, &u, spans[first].1, spans[last].1 - 1).await {
            Ok(b) => b,
            Err(e) => {
                error = e;
                continue;
            }
        };
        init.truncate(lo);
        init.extend(body);
        return Ok(
            json!({"bytes":STANDARD.encode(init),"codec":t["codecs"],"start":spans[first].0,"end":spans[last].0,"total":total}),
        );
    }
    Err(error)
}

pub(super) async fn segment(root: &Path, c: &Client, data: Value) -> Result<Value, String> {
    if crate::local_ai::memory_pressure() {
        return Err("可用内存不足，暂停观影".into());
    }
    let id = data["id"]
        .as_str()
        .filter(|id| {
            id.starts_with("BV") && id.len() == 12 && id.bytes().all(|b| b.is_ascii_alphanumeric())
        })
        .ok_or("视频编号无效")?;
    let cid = data["cid"].as_u64().ok_or("分段编号无效")?;
    let from = data["from"].as_u64().unwrap_or(0);
    let info = api(root, c, &format!("web-interface/view?bvid={id}")).await?;
    if !info["pages"]
        .as_array()
        .is_some_and(|a| a.iter().any(|p| p["cid"] == cid))
    {
        return Err("分P信息不匹配".into());
    }
    let aid = info["aid"].as_u64().ok_or("视频不可用")?;
    let play = api(
        root,
        c,
        &format!("player/playurl?avid={aid}&cid={cid}&fnval=16&qn=16"),
    )
    .await?;
    let dash = &play["dash"];
    let select = |kind: &str, codec: &str| {
        dash[kind]
            .as_array()?
            .iter()
            .filter(|t| t["codecs"].as_str().is_some_and(|s| s.starts_with(codec)))
            .min_by_key(|t| t["bandwidth"].as_u64().unwrap_or(u64::MAX))
    };
    let video = track(
        root,
        c,
        select("video", "avc1").ok_or("没有可用的公开视频流")?,
        from,
        None,
    )
    .await?;
    let total = video["total"].as_u64().unwrap();
    let end = video["end"].as_u64().unwrap();
    let declared = play["timelength"].as_u64().ok_or("未知视频时长")?;
    if total.abs_diff(declared) > 1500
        || total.abs_diff(
            info["pages"]
                .as_array()
                .unwrap()
                .iter()
                .find(|p| p["cid"] == cid)
                .and_then(|p| p["duration"].as_u64())
                .unwrap_or(0)
                .saturating_mul(1000),
        ) > 2000
    {
        return Err("播放源时长不符，可能仅提供预览".into());
    }
    let (lines, mut note) = match auth::subtitles(root, c, id, cid, from, end).await {
        Ok(lines) => (lines, "已读取该段字幕".to_string()),
        Err(e) => (vec![], e),
    };
    let mut audio = Value::Null;
    if lines.is_empty() && data["speech"] == true && info["tid"] != 3 && info["tname"] != "音乐" {
        if let Some(t) = select("audio", "mp4a") {
            match track(root, c, t, from, Some(end)).await {
                Ok(a) => audio = a,
                Err(e) => note.push_str(&format!(" · {e}")),
            }
        }
    }
    check(root)?;
    Ok(json!({"video":video,"audio":audio,"subtitles":lines,"subtitleStatus":note}))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn short_tail_is_covered_once_without_extending_audio_boundaries() {
        let spans = [(0,0),(30000,1),(60000,2),(90000,3),(90533,4)];
        assert_eq!(segment_end(&spans, 30000, None), 2);
        assert_eq!(segment_end(&spans, 60000, None), 4);
        assert_eq!(segment_end(&spans, 60000, Some(90000)), 3);
        assert_eq!(segment_end(&spans, 90000, None), 4);
    }
    #[test]
    fn contiguous_index_and_bounds() {
        let mut b = vec![0u8; 56];
        b[4..8].copy_from_slice(b"sidx");
        for (i, w) in [
            (0, 56u32),
            (16, 1000),
            (28, 2),
            (32, 400),
            (36, 3000),
            (44, 200),
            (48, 1500),
        ] {
            b[i..i + 4].copy_from_slice(&w.to_be_bytes())
        }
        assert_eq!(
            index(&b, 90).unwrap(),
            vec![(0, 90), (3000, 490), (4500, 690)]
        );
        assert!(index(&b[..55], 90).is_none());
        b[32] = 128;
        assert!(index(&b, 90).is_none());
        assert!(cdn("https://x.bilivideo.com.evil.com/a").is_none());
    }
}

#[cfg(windows)]
pub(crate) fn speech(root: &Path, data: Value) -> Result<Value, String> {
    use std::{
        io::Write,
        os::windows::process::CommandExt,
        process::{Command, Stdio},
        time::Instant,
    };
    check(root)?;
    let pcm = data
        .as_str()
        .filter(|s| s.len() <= 2600000)
        .ok_or("语音片段无效")?
        .to_owned();
    let script = r#"
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Speech
[Console]::OutputEncoding=[Text.UTF8Encoding]::new()
$s=[System.Speech.Recognition.SpeechRecognitionEngine]::new([Globalization.CultureInfo]::GetCultureInfo('zh-CN'))
$s.LoadGrammar([System.Speech.Recognition.DictationGrammar]::new())
$pcm=[Convert]::FromBase64String([Console]::In.ReadToEnd())
$fmt=[System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
$s.SetInputToAudioStream([IO.MemoryStream]::new($pcm),$fmt)
$s.InitialSilenceTimeout=[TimeSpan]::FromSeconds(60)
while($true){
  try {$r=$s.Recognize()} catch [InvalidOperationException] {break}
  if(!$r){break}
  if($r.Confidence -ge 0.25){[Console]::WriteLine($r.Text)}
}
$s.Dispose()
"#;
    let exe = std::path::PathBuf::from(std::env::var_os("SystemRoot").ok_or("无法定位系统目录")?)
        .join(r"System32\WindowsPowerShell\v1.0\powershell.exe");
    let mut child = Command::new(exe)
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .creation_flags(0x08000000)
        .spawn()
        .map_err(|_| "无法启动系统听写")?;
    let mut input = child.stdin.take().unwrap();
    std::thread::spawn(move || {
        let _ = input.write_all(pcm.as_bytes());
    });
    let start = Instant::now();
    while let Ok(None) = child.try_wait() {
        if start.elapsed().as_secs() > 50
            || check(root).is_err()
            || crate::local_ai::memory_pressure()
        {
            let _ = child.kill();
            let _ = child.wait();
            return Err("语音识别已暂停".into());
        }
        std::thread::sleep(std::time::Duration::from_millis(150));
    }
    let out = child.wait_with_output().map_err(|_| "听写中断")?;
    if !out.status.success() {
        return Err("本机中文语音识别不可用".into());
    }
    Ok(json!(String::from_utf8_lossy(&out.stdout).trim()))
}
#[cfg(not(windows))]
pub(crate) fn speech(_: &Path, _: Value) -> Result<Value, String> {
    Err("需要 Windows 中文听写".into())
}
