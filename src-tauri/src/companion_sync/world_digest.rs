use super::{scrub, Service};
use chrono::{Datelike, FixedOffset, TimeZone};
use serde_json::Value;

const REGIONS: [(&str, i64, i64); 12] = [
    ("溪谷家园", 252, 192),
    ("榆灯镇", 182, 118),
    ("远杉林", 84, 72),
    ("雾菇谷", 72, 168),
    ("芦花泽", 120, 254),
    ("赤铜岭", 326, 76),
    ("霜冠雪山", 214, 40),
    ("流金沙丘", 436, 84),
    ("星门遗迹", 414, 170),
    ("风车原", 366, 248),
    ("潮汐湾", 244, 282),
    ("珊瑚岛", 244, 348),
];

fn action_label(act: &str) -> &'static str {
    match act {
        "farm" => "打理菜园",
        "fish" => "河边垂钓",
        "mine" => "深入矿洞",
        "wood" => "采伐木材",
        "forage" => "林间采集",
        "build" => "动手建造",
        "cook" => "生火做饭",
        "feed" => "照顾动物",
        "craft" => "锻造工具",
        "explore" => "探索自然",
        "visit" => "拜访邻居",
        "trade" => "赶集交易",
        "rest" => "歇一会儿",
        "sleep" => "回家睡觉",
        "decorate" => "布置家园",
        _ => "自由活动",
    }
}

fn wish_label(wish: &str) -> &'static str {
    match wish {
        "garden" => "丰收菜园",
        "angler" => "收集各地鱼类",
        "builder" => "扩建家园",
        "wander" => "寻找宝藏",
        "friends" => "结交伙伴",
        "ranch" => "经营牧场",
        _ => "",
    }
}

fn transit_mode(mode: u64) -> &'static str {
    match mode {
        0 => "班车",
        1 => "渡轮",
        2 => "列车",
        3 => "飞艇",
        _ => "交通班次",
    }
}

fn region_name_for_tile(tile: u64) -> &'static str {
    let x = (tile % 512) as i64;
    let y = (tile / 512) as i64;
    REGIONS
        .iter()
        .min_by_key(|(_, rx, ry)| (x - *rx).pow(2) + (y - *ry).pow(2))
        .map(|(name, _, _)| *name)
        .unwrap_or("溪谷家园")
}

fn season_label(time_ms: i64, offset_minutes: i32) -> Option<&'static str> {
    if time_ms <= 0 {
        return None;
    }
    let tz = FixedOffset::east_opt(-offset_minutes * 60).unwrap_or_else(|| FixedOffset::east_opt(8 * 3600).unwrap());
    let dt = tz.timestamp_millis_opt(time_ms).single()?;
    Some(match dt.month() {
        3..=5 => "春季",
        6..=8 => "夏季",
        9..=11 => "秋季",
        _ => "冬季",
    })
}

fn active_mount_nick(data: &Value) -> Option<String> {
    let animals = data.get("animals")?;
    let mount_id = animals["mount"].as_u64()?;
    animals["tamed"]
        .as_array()?
        .iter()
        .find(|t| t["id"].as_u64() == Some(mount_id) && t["role"] == "mount")
        .and_then(|t| t["nick"].as_str())
        .map(|s| scrub(s, 16))
        .filter(|s| !s.is_empty())
}

fn abyss_summary(data: &Value) -> Option<String> {
    let a = data.get("abyss")?;
    let stage_key = a["stage"].as_str()?;
    let stage = match stage_key {
        "dormant" => "潜伏期",
        "gestation" => "孕育期",
        "emergence" => "涌现期",
        "erosion" => "侵蚀期",
        "warfare" => "战争期",
        "civilization" => "文明对抗期",
        "endgame" => "最终演化期",
        _ => return None,
    };
    let discovered_nests = a["sites"]
        .as_array()
        .map(|arr| arr.iter().filter(|s| s["discovered"] == true).count())
        .unwrap_or(0);
    let nests = a["surfaceNests"].as_u64().unwrap_or(0);
    let sieges = a["towns"]
        .as_array()
        .map(|arr| arr.iter().filter(|t| t["underSiege"] == true || t["fallen"] == true).count())
        .unwrap_or(0);
    let injury = a["pet"]["injuryDays"].as_u64().unwrap_or(0);
    let exiled = a["pet"]["exiled"] == true || a["pet"]["ranchDestroyed"] == true;
    let fallen = a["pet"]["fallenFriends"].as_array().map(|v| v.len()).unwrap_or(0);
    let tamed = a["pet"]["tamed"].as_array().map(|v| v.len()).unwrap_or(0);
    let known = stage_key != "dormant"
        || discovered_nests > 0
        || nests > 0
        || sieges > 0
        || injury > 0
        || exiled
        || fallen > 0
        || tamed > 0;
    if !known {
        return None;
    }
    let path = match a["pet"]["path"].as_str().unwrap_or("ranch") {
        "adventurer" => "冒险探渊",
        "crafter" => "军需工匠",
        "defender" => "协防救援",
        "tamer" => "驯养地底生物",
        "refugee" => "流亡寻址",
        "diplomat" => "异族交涉",
        _ => "守卫牧场",
    };
    let mut notes = vec![format!("深渊处于{stage}")];
    if nests > 0 {
        notes.push(format!("地表巢穴{nests}处"));
    }
    if injury > 0 {
        notes.push(format!("正负伤休养(余{injury}天)"));
    } else if exiled {
        notes.push("因牧场被毁流亡避难中".into());
    } else {
        notes.push(format!("我当前选择{path}"));
    }
    if tamed > 0 {
        notes.push(format!("收养地底生物{tamed}只"));
    }
    Some(notes.join("，"))
}

fn civ_summary(data: &Value) -> Option<String> {
    let civ = data.get("civ")?;
    let pet = civ.get("pet")?;
    let weapon = scrub(pet["weapon"].as_str().unwrap_or(""), 24);
    let armor = scrub(pet["armor"].as_str().unwrap_or(""), 24);
    let pop = civ["totalMacroPop"].as_u64().unwrap_or(0);
    let units = civ["units"].as_array().map(|a| a.len()).unwrap_or(0);
    let active_battles = civ["battles"]
        .as_array()
        .map(|a| a.iter().filter(|b| b["status"] == "active").count())
        .unwrap_or(0);
    let mut notes = Vec::new();
    if !weapon.is_empty() && !armor.is_empty() {
        notes.push(format!("随身装备{weapon}与{armor}"));
    }
    if let Some(vid) = pet.get("vehicleId").and_then(Value::as_str) {
        let vname = match vid {
            "canoe" => "独木舟",
            "wagon" => "双轮篷马车",
            "bicycle" => "自行车",
            "motorbike" => "燃油摩托",
            "ev_pickup" => "电动皮卡",
            "hoverbike" => "悬浮摩托",
            "shuttle" => "个人穿梭艇",
            _ => "个人载具",
        };
        notes.push(format!("拥有个人载具「{vname}」"));
    }
    if pop > 0 {
        notes.push(format!("周边文明总人口约{pop}人"));
    }
    if active_battles > 0 {
        notes.push(format!("各地有{active_battles}处实景交火、{units}支在途编队"));
    }
    if let Some(chains) = civ.get("chaos").and_then(|ch| ch["chains"].as_array()) {
        if let Some(last_title) = chains
            .first()
            .and_then(|c| c["steps"].as_array())
            .and_then(|s| s.last())
            .and_then(|st| st["title"].as_str())
            .map(|s| scrub(s, 24))
            .filter(|s| !s.is_empty())
        {
            notes.push(format!("近来各地出现连锁异动（如「{last_title}」）"));
        }
    }
    if notes.is_empty() { None } else { Some(notes.join("，")) }
}

fn animals_summary(data: &Value) -> Option<String> {
    let animals = data.get("animals")?;
    let mut items: Vec<String> = Vec::new();
    if let Some(nick) = active_mount_nick(data) {
        items.push(format!("坐骑「{nick}」"));
    }
    if let Some(tamed) = animals["tamed"].as_array() {
        let pets: Vec<String> = tamed
            .iter()
            .filter(|t| t["role"] == "pet")
            .filter_map(|t| t["nick"].as_str())
            .map(|s| scrub(s, 16))
            .filter(|s| !s.is_empty())
            .take(2)
            .collect();
        if !pets.is_empty() {
            items.push(format!("驯养伙伴{}", pets.join("、")));
        }
    }
    let livestock = animals["livestock"].as_array().map(|a| a.len()).unwrap_or(0);
    if livestock > 0 {
        items.push(format!("牧场家畜{livestock}只"));
    }
    (!items.is_empty()).then(|| format!("动物：{}", items.join("、")))
}

fn travel_summary(data: &Value) -> Option<String> {
    let job = &data["job"];
    let time = data["time"].as_u64().unwrap_or(0);
    if let Some(ride_id) = job["ride"].as_u64() {
        let line = data["society"]["civic"]["lines"]
            .as_array()
            .and_then(|rows| rows.iter().find(|l| l["id"].as_u64() == Some(ride_id)));
        if let Some(line) = line {
            let mode = transit_mode(line["mode"].as_u64().unwrap_or(0));
            let depart = line["depart"].as_u64().unwrap_or(0);
            let held = line["held"] == true;
            let to_idx = line["to"].as_u64().unwrap_or(0) as usize;
            let dest = REGIONS
                .get(to_idx)
                .map(|(name, _, _)| *name)
                .unwrap_or("远方城镇");
            let state = if held {
                "暂停通行等待中"
            } else if time < depart {
                "候车中"
            } else {
                "乘坐中"
            };
            return Some(format!("当前{mode}{state}，前往{dest}"));
        }
        return Some("当前乘车在途中".into());
    }
    if job.get("march").is_some() {
        if job["survey"] == true {
            return Some("当前野外考察在途（热气球）".into());
        }
        let dest = job["route"]
            .as_array()
            .and_then(|r| r.last())
            .and_then(Value::as_u64)
            .map(region_name_for_tile)
            .unwrap_or("远方");
        let act = action_label(job["act"].as_str().unwrap_or(""));
        if let Some(nick) = active_mount_nick(data) {
            return Some(format!("当前骑乘「{nick}」在途（{act}），前往{dest}"));
        }
        return Some(format!("当前步行在途（{act}），前往{dest}"));
    }
    None
}

pub(crate) fn summarize_world(data: &Value) -> Option<String> {
    if !data.is_object() {
        return None;
    }
    let mut parts: Vec<String> = Vec::new();
    let job = &data["job"];
    let act = action_label(job["act"].as_str().unwrap_or(""));
    let thought = scrub(job["thought"].as_str().unwrap_or(""), 72);
    let traveling = travel_summary(data);
    let mut current = traveling.clone().unwrap_or_else(|| format!("当前：{act}"));
    if !thought.is_empty() {
        current.push('，');
        current.push_str(&thought);
    }
    if traveling.is_some() {
        if let Some(pack) = data.get("pack").and_then(Value::as_object) {
            let food = pack.get("food").and_then(Value::as_u64).unwrap_or(0);
            let water = pack.get("water").and_then(Value::as_u64).unwrap_or(0);
            let tent = pack.get("tent").and_then(Value::as_u64).unwrap_or(0);
            if tent > 0 {
                current.push_str(&format!("（行囊：口粮{food}、饮水{water}、露营余量{tent}）"));
            } else {
                current.push_str(&format!("（行囊：口粮{food}、饮水{water}）"));
            }
        }
    }
    parts.push(current);

    let offset = job["march"]["offset"].as_i64().unwrap_or(-480) as i32;
    let season = season_label(data["time"].as_i64().unwrap_or(0), offset);
    let wish = wish_label(data["wish"].as_str().unwrap_or(""));
    match (season, !wish.is_empty()) {
        (Some(s), true) => parts.push(format!("季节：{s}，心愿：{wish}")),
        (Some(s), false) => parts.push(format!("季节：{s}")),
        (None, true) => parts.push(format!("心愿：{wish}")),
        (None, false) => {}
    }

    let built = data["built"].as_array().map(|a| a.len()).unwrap_or(0);
    let lands = data["lands"]
        .as_array()
        .map(|a| a.iter().filter(|l| l["visits"].as_u64().unwrap_or(0) > 0).count())
        .unwrap_or(0);
    let wild = data["wild"].as_array().map(|a| a.len()).unwrap_or(0);
    let collection = data["collection"].as_array().map(|a| a.len()).unwrap_or(0);
    let friends = data["friends"]
        .as_array()
        .map(|a| a.iter().filter(|v| v.as_u64().unwrap_or(0) > 0).count())
        .unwrap_or(0);
    parts.push(format!(
        "进度：已建{built}座建筑、走过{lands}处区域、发现{wild}种动物、收藏{collection}件、结识{friends}位邻居"
    ));

    if let Some(animals) = animals_summary(data) {
        parts.push(animals);
    }
    if let Some(civ_line) = civ_summary(data) {
        parts.push(civ_line);
    }
    if let Some(abyss) = abyss_summary(data) {
        parts.push(abyss);
    }

    if let Some(thought) = data["aiPlan"]["thought"].as_str().map(|s| scrub(s, 60)).filter(|s| !s.is_empty()) {
        parts.push(format!("最新思路：{thought}"));
    }

    if let Some(journal) = data["journal"].as_array() {
        let entries: Vec<String> = journal
            .iter()
            .filter_map(|e| e["text"].as_str())
            .map(|s| scrub(s, 52))
            .filter(|s| !s.is_empty())
            .take(4)
            .collect();
        if !entries.is_empty() {
            parts.push(format!("近期日记：{}", entries.join("；")));
        }
    }

    if let Some(heard) = data["events"]["heard"].as_array() {
        let notes: Vec<String> = heard
            .iter()
            .filter_map(|h| h["detail"].as_str())
            .map(|s| scrub(s, 48))
            .filter(|s| !s.is_empty())
            .take(2)
            .collect();
        if !notes.is_empty() {
            parts.push(format!("听闻见闻：{}", notes.join("；")));
        }
    }

    let text = scrub(&parts.join("。"), 480);
    (!text.is_empty()).then_some(text)
}

impl Service {
    pub fn world_digest(&self) -> Option<String> {
        let state = self.inner.lock().ok()?;
        let data = state.disk.world_data()?;
        summarize_world(data)
    }
}

#[cfg(test)]
mod tests {
    use super::summarize_world;
    use serde_json::json;

    #[test]
    fn summarize_world_includes_travel_progress_and_journal_within_bounds() {
        let data = json!({
            "time": 1771200000000_i64,
            "wish": "wander",
            "built": ["house", "pier"],
            "lands": [{"visits": 3}, {"visits": 1}, {"visits": 0}],
            "wild": ["白鹭", "蓝狐"],
            "collection": ["星砂"],
            "friends": [6, 0, 12],
            "pack": {"food": 5, "water": 4, "tent": 2},
            "job": {
                "act": "explore",
                "thought": "去雾菇谷看看新的小路",
                "route": [192 * 512 + 252, 168 * 512 + 72],
                "march": {"speed": 20, "offset": -480, "arrival": 2000}
            },
            "journal": [
                {"at": 4, "text": "买好班车票，准备去北岸镇。", "important": false},
                {"at": 3, "text": "在河边钓到了一条大鲈鱼。", "important": false},
                {"at": 2, "text": "第一次发现了「蓝狐」！", "important": true}
            ],
            "events": {
                "heard": [{"id": 1, "phase": 1, "detail": "北岸市集今天格外热闹"}]
            }
        });
        let text = summarize_world(&data).expect("digest");
        assert!(text.contains("当前步行在途（探索自然），前往雾菇谷"));
        assert!(text.contains("口粮5、饮水4、露营余量2"));
        assert!(text.contains("冬季"));
        assert!(text.contains("已建2座建筑、走过2处区域、发现2种动物、收藏1件、结识2位邻居"));
        assert!(text.contains("买好班车票"));
        assert!(text.contains("北岸市集今天格外热闹"));
        assert!(text.chars().count() <= 480);
    }

    #[test]
    fn summarize_world_reports_transit_mode_destination_and_hold_status() {
        let data = json!({
            "time": 1775000000000_i64,
            "job": {
                "act": "trade",
                "thought": "坐列车去市集",
                "ride": 9,
                "march": {"speed": 20, "offset": -480, "arrival": 1774990000000_i64, "paid": 3}
            },
            "society": {
                "civic": {
                    "lines": [{"id": 9, "mode": 2, "from": 0, "to": 1, "depart": 1774995000000_i64, "held": true}]
                }
            }
        });
        let text = summarize_world(&data).expect("digest");
        assert!(text.contains("当前列车暂停通行等待中，前往榆灯镇"));
        assert!(text.contains("春季"));
    }

    #[test]
    fn summarize_world_ignores_non_object_and_truncates_long_text() {
        assert!(summarize_world(&json!(null)).is_none());
        let long = "这是一段很长的日记内容".repeat(40);
        let data = json!({
            "job": {"act": "farm", "thought": long},
            "journal": [{"at": 1, "text": long}, {"at": 2, "text": long}]
        });
        let text = summarize_world(&data).expect("digest");
        assert!(text.chars().count() <= 480);
    }

    #[test]
    fn summarize_world_includes_mount_pets_and_livestock() {
        let data = json!({
            "time": 1775000000000_i64,
            "animals": {
                "next": 4,
                "mount": 1,
                "huntedAt": 0,
                "huntedCount": 0,
                "tamed": [
                    {"id": 1, "kind": "deer", "name": "骡鹿", "nick": "踏雪", "role": "mount", "bond": 45, "at": 10},
                    {"id": 2, "kind": "fox", "name": "赤狐", "nick": "火尾", "role": "pet", "bond": 35, "at": 20}
                ],
                "livestock": [
                    {"id": 3, "kind": "sheep", "name": "云朵", "born": 0, "fedAt": 10, "mood": 80}
                ]
            },
            "job": {
                "act": "explore",
                "thought": "去风车原看看",
                "route": [192 * 512 + 252, 248 * 512 + 366],
                "march": {"speed": 28, "offset": -480, "arrival": 1775005000000_i64}
            }
        });
        let text = summarize_world(&data).expect("digest");
        assert!(text.contains("当前骑乘「踏雪」在途（探索自然），前往风车原"));
        assert!(text.contains("动物：坐骑「踏雪」、驯养伙伴火尾、牧场家畜1只"));
    }

    #[test]
    fn summarize_world_hides_undiscovered_dormant_abyss_from_chat() {
        let dormant = json!({
            "time": 1775000000000_i64,
            "job": {"act": "farm", "thought": "给番茄浇水"},
            "abyss": {
                "stage": "dormant",
                "surfaceNests": 0,
                "sites": [{"id": 1, "discovered": false}],
                "towns": [{"underSiege": false, "fallen": false}],
                "pet": {"path": "crafter", "injuryDays": 0, "exiled": false, "ranchDestroyed": false, "fallenFriends": [], "tamed": []}
            }
        });
        let hidden = summarize_world(&dormant).expect("digest");
        assert!(!hidden.contains("深渊"));
        assert!(!hidden.contains("潜伏期"));
        assert!(!hidden.contains("军需工匠"));

        let discovered = json!({
            "time": 1775000000000_i64,
            "job": {"act": "explore", "thought": "看看洞口动静"},
            "abyss": {
                "stage": "gestation",
                "surfaceNests": 0,
                "sites": [{"id": 1, "discovered": true}],
                "towns": [{"underSiege": false, "fallen": false}],
                "pet": {"path": "adventurer", "injuryDays": 0, "exiled": false, "ranchDestroyed": false, "fallenFriends": [], "tamed": []}
            }
        });
        let visible = summarize_world(&discovered).expect("digest");
        assert!(visible.contains("深渊处于孕育期"));
        assert!(visible.contains("冒险探渊"));
    }
}
