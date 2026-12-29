use chrono::{NaiveTime, Timelike};
use serde_json::{json, Value};
use std::time::Duration;

#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct WeatherError {
    reason: String,
    retryable: bool,
    retry_after: Option<u64>,
}

impl WeatherError {
    fn new(reason: impl Into<String>, retryable: bool) -> Self {
        Self { reason: reason.into(), retryable, retry_after: None }
    }

    fn network(err: reqwest::Error) -> Self {
        Self::new(crate::companion_chat::network_error(err), true)
    }

    fn http(status: reqwest::StatusCode, retry: Option<&str>) -> Self {
        let label = match status.as_u16() {
            429 => "天气服务限流",
            403 => "天气服务拒绝访问",
            500..=599 => "天气服务暂不可用",
            _ => "天气请求未成功",
        };
        let retry_after = retry.and_then(|s| {
            s.trim().parse::<u64>().ok().or_else(|| {
                let at = chrono::DateTime::parse_from_rfc2822(s).ok()?;
                u64::try_from(at.timestamp() - chrono::Utc::now().timestamp()).ok()
            })
        });
        Self {
            reason: format!("{label}（HTTP {}）", status.as_u16()),
            retryable: status.is_server_error() || status == reqwest::StatusCode::REQUEST_TIMEOUT,
            retry_after: if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
                Some(retry_after.unwrap_or(300).max(300))
            } else {
                retry_after
            },
        }
    }
}

fn solar_minutes(value: &Value) -> Option<u32> {
    let raw = value.as_str()?.trim();
    let time = NaiveTime::parse_from_str(raw, "%I:%M %p")
        .or_else(|_| NaiveTime::parse_from_str(raw, "%H:%M")).ok()?;
    Some(time.hour() * 60 + time.minute())
}

fn observation(data: &Value) -> Result<Value, String> {
    let current = &data["current_condition"][0];
    let city = data["nearest_area"][0]["areaName"][0]["value"]
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty() && s.len() <= 160 && !s.contains(char::is_control))
        .ok_or("未识别城市")?;
    let number = |field: &str| match &current[field] {
        Value::String(s) => s.trim().parse::<i32>().ok(),
        n => i32::try_from(n.as_i64()?).ok(),
    };
    let temperature = number("temp_C").filter(|t| (-100..=70).contains(t)).ok_or("气温无效")?;
    let sky = match number("weatherCode").ok_or("天气数据无效")? {
        113 => 0,
        116 | 119 => 2,
        122 => 6,
        143 | 248 | 260 => 4,
        200 | 386 | 389 => 5,
        179 | 182 | 227 | 230 | 317 | 320 | 323 | 326 | 329 | 332 | 335 | 338
        | 350 | 362 | 365 | 368 | 371 | 374 | 377 | 392 | 395 => 3,
        176 | 185 | 263 | 266 | 281 | 284
        | 293 | 296 | 299 | 302 | 305 | 308 | 311 | 314 | 353 | 356 | 359 => 1,
        _ => return Err("无法识别天气类型".into()),
    };
    let sun = &data["weather"][0]["astronomy"][0];
    Ok(json!({"city":city, "temperature":temperature, "sky":sky,
              "rise":solar_minutes(&sun["sunrise"]), "set":solar_minutes(&sun["sunset"])}))
}

async fn fetch(backup: bool) -> Result<Value, WeatherError> {
    let url = if backup {
        "https://wttr.in/?format=j1&lang=zh"
    } else {
        "https://wttr.in/?format=j2"
    };
    let client = reqwest::Client::builder()
        .user_agent(concat!("PenguinPal/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(8))
        .timeout(Duration::from_secs(15))
        .redirect(reqwest::redirect::Policy::none())
        .build().map_err(|_| WeatherError::new("无法初始化天气服务", false))?;
    let mut response = client.get(url)
        .header(reqwest::header::ACCEPT, "application/json")
        .header(reqwest::header::ACCEPT_ENCODING, "identity")
        .send().await.map_err(WeatherError::network)?;
    if !response.status().is_success() {
        let retry = response.headers().get(reqwest::header::RETRY_AFTER).and_then(|v| v.to_str().ok());
        return Err(WeatherError::http(response.status(), retry));
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(WeatherError::network)? {
        if bytes.len() + chunk.len() > 256 * 1024 {
            return Err(WeatherError::new("天气数据过大", false));
        }
        bytes.extend_from_slice(&chunk);
    }
    let data = serde_json::from_slice(&bytes).map_err(|_| WeatherError::new("天气数据格式无效", true))?;
    observation(&data).map_err(|reason| WeatherError::new(reason, true))
}

#[tauri::command]
pub(super) async fn companion_weather(
    window: tauri::WebviewWindow,
    service: tauri::State<'_, crate::companion_sync::Service>,
    backup: Option<bool>,
) -> Result<Value, WeatherError> {
    super::main_only(&window).map_err(|_| WeatherError::new("仅主窗口可查询天气", false))?;
    let root = service.chat_root().map_err(|_| WeatherError::new("无法读取离线设置", false))?;
    if crate::local_ai::offline(&root) {
        return Err(WeatherError::new("离线模式", false));
    }
    fetch(backup.unwrap_or(false)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_weather_fields_leave_the_client() {
        let mut data = json!({"nearest_area":[{"areaName":[{"value":"Example"}],"latitude":"unused"}],
            "current_condition":[{"temp_C":"-2","weatherCode":"326"}],
            "weather":[{"astronomy":[{"sunrise":"06:30 AM","sunset":"05:45 PM"}]}]});
        let result = observation(&data).unwrap();
        assert_eq!(result, json!({"city":"Example","temperature":-2,"sky":3,"rise":390,"set":1065}));
        data["current_condition"][0]["weatherCode"] = json!("389");
        assert_eq!(observation(&data).unwrap()["sky"], 5);
        data["current_condition"][0]["weatherCode"] = json!("0");
        assert!(observation(&data).is_err());
        assert!(observation(&Value::Null).is_err());
        data["current_condition"][0] = json!({"temp_C":-4,"weatherCode":" 113 "});
        data["weather"][0]["astronomy"][0]["sunset"] = json!("18:15");
        let result = observation(&data).unwrap();
        assert_eq!(result["temperature"], -4);
        assert_eq!(result["set"], 1095);
        data["current_condition"][0] = json!({"temp_C":" 22 ","weatherCode":296});
        assert_eq!(observation(&data).unwrap()["sky"], 1);
        data["current_condition"][0]["temp_C"] = json!(i64::MAX);
        assert!(observation(&data).is_err());
    }

    #[test]
    fn weather_http_errors_preserve_backoff_without_response_data() {
        use reqwest::StatusCode;
        let e = WeatherError::http(StatusCode::TOO_MANY_REQUESTS, Some("900"));
        assert_eq!(WeatherError::http(StatusCode::TOO_MANY_REQUESTS, None).retry_after, Some(300));
        assert_eq!(json!(e), json!({"reason":"天气服务限流（HTTP 429）","retryable":false,"retryAfter":900}));
        let e = WeatherError::http(StatusCode::SERVICE_UNAVAILABLE, Some("untrusted"));
        assert!(e.retryable && e.retry_after.is_none());
        assert!(!e.reason.contains("untrusted"));
        assert!(!WeatherError::http(StatusCode::FORBIDDEN, None).retryable);
        let later = (chrono::Utc::now() + chrono::Duration::minutes(20)).to_rfc2822();
        let e = WeatherError::http(StatusCode::SERVICE_UNAVAILABLE, Some(&later));
        assert!(matches!(e.retry_after, Some(1190..=1200)));
    }

    #[test]
    #[ignore = "contacts wttr.in using the public network address"]
    fn live_weather() {
        for backup in [false, true] {
            let result = tauri::async_runtime::block_on(fetch(backup)).unwrap();
            assert!(result["city"].is_string() && result["temperature"].is_number());
            assert!(result["sky"].as_u64().is_some_and(|v| v <= 6));
            assert_eq!(result.as_object().unwrap().len(), 5);
        }
    }
}
