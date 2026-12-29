use chrono::{NaiveTime, Timelike};
use serde_json::{json, Value};
use std::time::Duration;

fn solar_minutes(value: &Value) -> Option<u32> {
    let time = NaiveTime::parse_from_str(value.as_str()?, "%I:%M %p").ok()?;
    Some(time.hour() * 60 + time.minute())
}

fn observation(data: &Value) -> Result<Value, String> {
    let current = &data["current_condition"][0];
    let city = data["nearest_area"][0]["areaName"][0]["value"]
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty() && s.len() <= 160 && !s.contains(char::is_control))
        .ok_or("未识别城市")?;
    let number = |field: &str| {
        current[field].as_str().and_then(|s| s.parse::<i32>().ok())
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

async fn fetch() -> Result<Value, String> {
    let client = reqwest::Client::builder()
        .user_agent(concat!("PenguinPal/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(15))
        .redirect(reqwest::redirect::Policy::none())
        .build().map_err(|_| "无法初始化天气服务")?;
    let mut response = client.get("https://wttr.in/?format=j1&lang=zh")
        .send().await.map_err(|_| "天气服务暂不可用")?;
    if !response.status().is_success() {
        return Err(format!("天气服务暂不可用（{}）", response.status().as_u16()));
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "天气接收中断")? {
        if bytes.len() + chunk.len() > 256 * 1024 {
            return Err("天气数据过大".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    observation(&serde_json::from_slice(&bytes).map_err(|_| "天气数据格式无效")?)
}

#[tauri::command]
pub(super) async fn companion_weather(
    window: tauri::WebviewWindow,
    service: tauri::State<'_, crate::companion_sync::Service>,
) -> Result<Value, String> {
    super::main_only(&window)?;
    if crate::local_ai::offline(&service.chat_root()?) {
        return Err("离线模式".into());
    }
    fetch().await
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
    }

    #[test]
    #[ignore = "contacts wttr.in using the public network address"]
    fn live_weather() {
        let result = tauri::async_runtime::block_on(fetch()).unwrap();
        assert!(result["city"].is_string() && result["temperature"].is_number());
        assert!(result["sky"].as_u64().is_some_and(|v| v <= 6));
    }
}
