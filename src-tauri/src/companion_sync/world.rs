use super::{digest, id, now, valid_id, write, Disk, Runtime, Service};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;

const INVALID: &str = "小世界存档无效，已保留原进度。";
const STALE: &str = "小世界进度已变化，请先同步再重试。";
type Changes = BTreeMap<String, BTreeMap<usize, Value>>;
const PARTS: [&str; 2] = ["beds", "lands"];

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Replica {
    revision: u64,
    base: String,
    token: String,
    data: Value,
    #[serde(skip)]
    changes: Option<Changes>,
}

#[derive(Deserialize)]
pub(super) struct Reply {
    revision: u64,
    token: String,
    data: Option<Value>,
    changes: Option<Changes>,
}

fn valid_exploration(data: &Value, built: &[Value]) -> bool {
    if let Some(n) = data.get("surveys") {
        if n.as_u64().is_none_or(|n| n >= (1 << 53)) {
            return false;
        }
    }
    if let Some(names) = data.get("wild") {
        if !names.as_array().is_some_and(|a| {
            a.len() <= 512
                && a.iter()
                    .all(|v| v.as_str().is_some_and(|s| !s.is_empty() && s.len() <= 96))
        }) {
            return false;
        }
    }
    let job = &data["job"];
    if let Some(id) = job.get("surveyId") {
        if job["survey"] != true || id.as_u64().is_none_or(|n| n >= (1 << 53)) {
            return false;
        }
    }
    if let Some(tracks) = data.get("tracks") {
        if !tracks.as_array().is_some_and(|a| {
            a.len() as u64 <= data["surveys"].as_u64().unwrap_or(0).min(128)
                && a.iter().all(|n| n.as_u64().is_some_and(|i| i < (1 << 53)))
        }) {
            return false;
        }
    }
    job.get("survey").is_none()
        || (job["survey"] == true && job["act"] == "explore" && built.iter().any(|v| v == "pier"))
}

fn valid_city(c: &Value) -> bool {
    let Some(city) = c.get("city") else {
        return true;
    };
    let (Some(levels), Some(site), Some(progress)) = (
        city["levels"].as_array(),
        city["site"].as_i64(),
        city["progress"].as_u64(),
    ) else {
        return false;
    };
    if !levels.iter().all(|v| v.as_u64().is_some_and(|n| n >= 1 && n < (1 << 53)))
        || !(site == -1 && progress == 0
            || site >= 0 && site as usize <= levels.len() && progress < 100)
    {
        return false;
    }
    if let Some(kinds) = city.get("kinds") {
        let Some(obj) = kinds.as_object() else { return false };
        for (k, v) in obj {
            let Ok(idx) = k.parse::<usize>() else { return false };
            if idx >= levels.len()
                || idx.to_string() != *k
                || !v.as_str().is_some_and(|s| !s.is_empty() && s.encode_utf16().count() <= 24)
            {
                return false;
            }
        }
    }
    if let Some(ruins) = city.get("ruins") {
        let Some(obj) = ruins.as_object() else { return false };
        for (k, v) in obj {
            let Ok(idx) = k.parse::<usize>() else { return false };
            if idx >= levels.len() || idx.to_string() != *k || v.as_u64().is_none_or(|hp| hp >= 100) {
                return false;
            }
        }
    }
    if let Some(removed) = city.get("removed") {
        let Some(arr) = removed.as_array() else { return false };
        let mut seen = std::collections::HashSet::with_capacity(arr.len());
        for v in arr {
            if v.as_u64().is_none_or(|idx| idx as usize >= levels.len() || !seen.insert(idx)) {
                return false;
            }
        }
    }
    if let Some(extra) = city.get("extra") {
        let Some(arr) = extra.as_array() else { return false };
        let mut seen = std::collections::HashSet::with_capacity(arr.len());
        for e in arr {
            if !e.is_object()
                || e["p"].as_u64().is_none_or(|p| p >= 196_608 || !seen.insert(p))
                || !e["kind"].as_str().is_some_and(|s| !s.is_empty() && s.encode_utf16().count() <= 24)
                || e["level"].as_u64().is_none_or(|l| l < 1 || l >= (1 << 53))
                || e.get("hp").is_some_and(|v| v.as_u64().is_none_or(|hp| hp >= 100))
            {
                return false;
            }
        }
    }
    true
}

fn valid_registry(s: &Value, counts: &[Value], day: u64) -> bool {
    let Some(book) = s.get("registry") else {
        return true;
    };
    let (Some(rows), Some(memorials), Some(next)) = (
        book["rows"].as_array(),
        book["memorials"].as_array(),
        book["next"].as_u64(),
    ) else {
        return false;
    };
    if !(24..=1800).contains(&rows.len()) || memorials.len() > 80
        || !book["births"].is_u64() || !book["deaths"].is_u64() || next >= (1 << 53)
    {
        return false;
    }
    let mut totals = vec![0u64; counts.len()];
    let mut seen = std::collections::BTreeSet::new();
    for (i, row) in rows.iter().chain(memorials).enumerate() {
        let living = i < rows.len();
        if !row.as_array().is_some_and(|a| {
            a.len() == (if living { 6 } else { 7 }) && a.iter().all(Value::is_i64)
        }) {
            return false;
        }
        let town = row[3].as_u64().unwrap_or(u64::MAX);
        if row[0].as_u64().is_none_or(|id| id >= next)
            || row[1].as_i64().is_none_or(|n| !(-50000..=day as i64).contains(&n))
            || row[2].as_u64().is_none_or(|n| n >= counts.len() as u64)
            || town >= counts.len() as u64
            || row[4].as_i64().is_none_or(|n| n < -1 || n >= row[0].as_i64().unwrap())
        {
            return false;
        }
        if !living {
            if row[5].as_i64() < row[1].as_i64() || row[5].as_u64().is_none_or(|n| n > day) || !row[6].is_u64() {
                return false;
            }
            continue;
        }
        if !seen.insert(row[0].as_i64()) || i < 24 && row[3] != s["homes"][i]
            || row[5].as_i64().is_none_or(|v| v < (if i < 24 { -1 } else { 0 }) || v > day as i64 + 30)
        {
            return false;
        }
        if row[5] != -1 {
            totals[town as usize] += 1;
        }
    }
    counts.iter().zip(totals).all(|(c, n)| c["people"] == n)
}

fn valid_society(data: &Value) -> bool {
    let Some(s) = data.get("society") else {
        return true;
    };
    let (Some(day), Some(counts), Some(history)) = (
        s["day"].as_u64(),
        s["counts"].as_array(),
        s["history"].as_array(),
    ) else {
        return false;
    };
    let bounded = |v: &Value, max: u64| v.as_u64().is_some_and(|n| n <= max);
    let residents = |k: &str, limit: u64| {
        s[k].as_array()
            .is_some_and(|a| a.len() == 24 && a.iter().all(|v| bounded(v, limit)))
    };
    if data["mapWidth"] != 512
        || day > 100_000_000
        || !(1..=8).contains(&counts.len())
        || !bounded(&s["protectedDays"], day)
        || !bounded(&s["traded"], (1 << 53) - 1)
        || !residents("homes", counts.len() as u64 - 1)
        || !residents("bonds", 1000)
    {
        return false;
    }
    let Some(m) = s.get("moving") else {
        return false;
    };
    if !m.is_null()
        && (!m["id"].as_u64().is_some_and(|n| (2..24).contains(&n))
            || !bounded(&m["to"], counts.len() as u64 - 1))
    {
        return false;
    }
    counts.iter().all(|c| {
        bounded(&c["people"], 5000)
            && valid_city(c)
            && bounded(&c["stores"], 200)
            && bounded(&c["farms"], 512)
            && matches!(c["event"].as_str(), Some("平年" | "洪水" | "干旱" | "丰收"))
    }) && valid_registry(s, counts, day)
        && history.len() <= 180
        && history.iter().enumerate().all(|(i, e)| {
            bounded(&e["day"], day)
                && (i == 0 || history[i - 1]["day"].as_u64() < e["day"].as_u64())
                && e["text"]
                    .as_str()
                    .is_some_and(|t| t.encode_utf16().count() <= 96)
        })
}

fn valid_map(data: &Value) -> bool {
    let Some(beds) = data["beds"].as_array() else {
        return false;
    };
    let Some(friends) = data["friends"].as_array() else {
        return false;
    };
    let Some(route) = data["job"]["route"].as_array() else {
        return false;
    };
    let modern = data["version"] == 3;
    let (limit, cells) = match (modern, data.get("mapWidth")) {
        (true, Some(width)) if width == 512 => (2048, 196608),
        (true, None) => (2048, 49152),
        (false, None) => (782, 782),
        _ => return false,
    };
    if route.is_empty()
        || route.len() > limit
        || route.iter().any(|p| p.as_u64().is_none_or(|n| n >= cells))
    {
        return false;
    }
    if !modern {
        return data["version"] == 2 && beds.len() == 12 && friends.len() == 2;
    }
    let Some(built) = data["built"].as_array() else {
        return false;
    };
    let expanded = ["terrace", "mill", "glasshouse"]
        .iter()
        .filter(|k| built.iter().any(|v| v == **k))
        .count();
    beds.len() == 12 + 64 * expanded
        && valid_exploration(data, built)
        && friends.len() == 24
        && data["nextTrip"].is_u64()
        && data["nextBuild"].is_u64()
        && data["home"].as_u64().is_some_and(|n| n < cells)
        && data["lands"].as_array().is_some_and(|lands| {
            lands.len() == 12
                && lands
                    .iter()
                    .all(|l| ["visits", "last", "cut"].iter().all(|k| l[k].is_u64()))
        })
}

fn valid_spaces(data: &Value) -> bool {
    let number = |v: &Value| v.as_u64().is_some_and(|n| n < 1 << 53);
    let job = &data["job"];
    if job.get("visitKey").is_some_and(|k| job["act"] != "visit" || !number(k))
        || job.get("replan").is_some_and(|v| v != true || job["act"] != "rest"
            || job["route"].as_array().is_none_or(|a| a.len() != 1)
            || ["stay", "march", "ride", "eventId"].iter().any(|k| job.get(*k).is_some()))
        || data["journal"].as_array().is_some_and(|a| a.iter().any(|e| e.get("visitKey").is_some_and(|k| !number(k))))
    {
        return false;
    }
    let valid_id = |s: &str| {
        (1..=24).contains(&s.len())
            && s.as_bytes()[0].is_ascii_lowercase()
            && s.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
    };
    if let Some(stay) = data["job"].get("stay") {
        if !stay["id"].as_str().is_some_and(valid_id)
            || stay["object"].as_u64().is_none_or(|n| n >= 64)
            || stay["entry"].as_u64().is_none_or(|n| n > 1)
            || stay.get("host").is_some_and(|v| v.as_u64().is_none_or(|n| n >= 24))
        {
            return false;
        }
    }
    let Some(book) = data.get("spaces") else {
        return true;
    };
    let counters = |v: &Value| {
        v.as_object().is_some_and(|map| {
            map.iter().all(|(k, n)| k.parse::<u8>().is_ok_and(|id| id < 64) && number(n))
        })
    };
    number(&book["day"])
        && ["wear", "pass"].iter().all(|k| book.get(*k).is_none_or(number))
        && book["places"].as_object().is_some_and(|places| {
            places.len() <= 2048 && places.iter().all(|(id, row)| {
                valid_id(id)
                    && ["stock", "day", "visits", "seen"].iter().all(|key| number(&row[*key]))
                    && ["growth", "mail", "nest", "staff", "last"].iter().all(|key| row.get(*key).is_none_or(number))
                    && counters(&row["used"])
                    && row.get("moved").is_none_or(|v| counters(v) && v.as_object().is_some_and(|map| {
                        map.values().all(|n| matches!(n.as_u64(), Some(145 | 154)))
                    }))
            })
        })
}

fn valid_escrow(book: &Value) -> bool {
    let (Some(lines), Some(contracts)) = (book["lines"].as_array(), book["contracts"].as_array()) else {
        return false;
    };
    let mut held = std::collections::HashMap::new();
    for contract in contracts {
        if contract["kind"] != "运输" || contract["state"] != "有效" {
            continue;
        }
        let (Some(id), Some(sum)) = (contract["id"].as_u64(), contract["sum"].as_u64()) else {
            return false;
        };
        if sum == 0 || held.insert(id, sum).is_some() {
            return false;
        }
    }
    let mut total = 0_u64;
    for line in lines {
        let Some(cargo) = line["cargo"].as_object() else { return false };
        let cargo_sum: u64 = cargo.values().filter_map(Value::as_u64).sum();
        let mut bulk_sum = 0_u64;
        if let Some(bulk) = line.get("bulk") {
            let Some(bm) = bulk.as_object() else { return false };
            if line.get("foot").is_some()
                || line.get("withdrawing").is_some()
                || !matches!(line["mode"].as_u64(), Some(0 | 2))
                || bm.is_empty()
                || bm.len() > 8
            {
                return false;
            }
            for (k, v) in bm {
                let Some(n) = v.as_u64() else { return false };
                if !matches!(
                    k.as_str(),
                    "煤炭" | "铁矿" | "原油" | "钢材" | "砖瓦水泥" | "化肥" | "机械零件" | "电子芯片"
                ) || !(1..=64).contains(&n)
                {
                    return false;
                }
                bulk_sum = bulk_sum.saturating_add(n);
            }
            let max_cap = line["capacity"].as_u64().unwrap_or(if line["mode"].as_u64() == Some(2) { 40 } else { 12 });
            if bulk_sum == 0 || bulk_sum > 32 || cargo_sum.saturating_add(bulk_sum) > max_cap {
                return false;
            }
        }
        if let Some(aid) = line.get("aid") {
            if aid.as_u64().is_none_or(|n| n > 10) || line.get("contract").is_some() || line.get("foot").is_some()
                || cargo.len() != 1 || cargo.get("粮食").and_then(Value::as_u64) != Some(6)
            {
                return false;
            }
            continue;
        }
        if cargo.is_empty() && line.get("contract").is_none() {
            continue;
        }
        let Some(id) = line["contract"].as_u64() else { return false };
        let Some(next) = held.remove(&id).and_then(|sum| total.checked_add(sum)) else { return false };
        if cargo.is_empty() {
            return false;
        }
        total = next;
    }
    held.is_empty() && book["cash"]["escrow"] == total
}

fn valid_civic(data: &Value) -> bool {
    let Some(b) = data["society"].get("civic") else {
        return data["job"].get("ride").is_none();
    };
    let Some(cash) = b["cash"].as_object() else { return false };
    let total = cash.values().try_fold(0_u64, |sum, v| sum.checked_add(v.as_u64()?));
    let Some(regions) = data["society"]["counts"].as_array() else { return false };
    let bounded = |(key, cap): (&str, usize)| b[key].as_array().is_some_and(|a| a.len() <= cap);
    b["version"] == 1 && b["day"] == data["society"]["day"]
        && b["mode"].as_u64().is_some_and(|m| m <= 2)
        && b["serial"].as_u64().is_some_and(|n| n < 1 << 53)
        && total.is_some_and(|n| n < 1 << 53 && b["supply"] == n)
        && cash.len() <= 2100 && b["cash"]["pet"] == data["bag"]["coin"]
        && b["regions"].as_array().is_some_and(|a| a.len() == regions.len())
        && b["workers"].as_object().is_some_and(|v| v.len() <= 1800)
        && b["titles"].as_object().is_some_and(|v| v.len() <= 65536)
        && [("lines", 40), ("post", 48), ("contracts", 180), ("cases", 48),
            ("entries", 96), ("history", 128), ("years", 100), ("policies", 128)].into_iter().all(bounded)
        && b["settlements"].is_array()
        && valid_escrow(b)
        && data["job"].get("ride").is_none_or(|id| id.is_u64()
            && b["lines"].as_array().is_some_and(|a| a.iter().any(|l| l["id"] == *id)))
}

fn valid_events(data: &Value) -> bool {
    let Some(book) = data.get("events") else {
        return data["job"].get("eventId").is_none();
    };
    let number = |v: &Value| v.as_u64().is_some_and(|n| n < 1 << 53);
    let bounded = |(key, cap): (&str, usize)| {
        book[key].as_array().is_some_and(|a| a.len() <= cap)
    };
    let route = |v: &Value| {
        v.as_array().is_some_and(|a| !a.is_empty() && a.len() <= 768
            && a.iter().all(|p| p.as_u64().is_some_and(|n| n < 196608)))
    };
    number(&book["serial"]) && number(&book["revision"]) && number(&book["next"])
        && book["next"].as_u64() > data["stamp"].as_u64()
        && ["density", "disaster", "conflict", "setback"].iter()
            .all(|k| book["settings"][*k].as_u64().is_some_and(|n| n <= 2))
        && [("active", 24), ("history", 100), ("months", 60), ("log", 128), ("reports", 120),
            ("heard", 24), ("bonds", 24), ("returns", 24), ("habitat", 13)]
            .into_iter().all(bounded)
        && [("cool", 512), ("service", 96)].into_iter().all(|(key, cap)| {
            book[key].as_object().is_some_and(|a| a.len() <= cap && a.values().all(number))
        })
        && book["routes"].as_object().is_some_and(|a| a.len() <= 16 && a.values().all(route))
        && book["active"].as_array().is_some_and(|a| a.iter().all(|e| {
            number(&e["id"]) && e["id"].as_u64() <= book["serial"].as_u64()
                && number(&e["due"]) && e["due"].as_u64() > data["stamp"].as_u64()
                && e["phase"].as_u64().is_some_and(|n| n < 4)
                && e["help"].as_u64().is_some_and(|n| n <= 1)
                && e["kind"].as_str().is_some_and(|s| !s.is_empty() && s.len() <= 24)
                && e["crew"].as_array().is_some_and(|crew| crew.len() <= 3)
        }))
}

fn valid_clock(data: &Value) -> bool {
    let Some(clock) = data.get("clock") else { return true };
    clock.as_object().is_some_and(|fields| fields.len() == 7)
        && clock["dayStart"].as_i64().is_some_and(|day| day.unsigned_abs() <= 100_000_000)
        && clock["realAt"].as_u64().is_some_and(|at| at < 8_640_000_000_000_000)
        && clock["paused"].is_boolean()
        && ["rate", "foreground", "background", "offline"].iter().all(|field| {
            matches!(clock[*field].as_u64(), Some(1 | 12 | 24 | 60 | 120 | 360))
        })
}

fn valid_scars(data: &Value) -> bool {
    let Some(scars) = data.get("scars") else {
        return true;
    };
    let Some(rows) = scars.as_array() else {
        return false;
    };
    if rows.len() > 256 {
        return false;
    }
    let mut seen = std::collections::HashSet::with_capacity(rows.len());
    rows.iter().all(|row| {
        row.as_array().is_some_and(|a| {
            a.len() == 4
                && a[0].as_u64().is_some_and(|p| p < 196_608 && seen.insert(p))
                && a[1].as_u64().is_some_and(|k| k <= 6)
                && a[2].as_u64().is_some_and(|at| at < 8_640_000_000_000_000)
                && a[3].as_u64().is_some_and(|lv| (1..=3).contains(&lv))
        })
    })
}

fn valid_animals(data: &Value) -> bool {
    let Some(book) = data.get("animals") else {
        return true;
    };
    let (Some(next), Some(hunted_at), Some(hunted_count), Some(tamed), Some(livestock)) = (
        book["next"].as_u64(),
        book["huntedAt"].as_u64(),
        book["huntedCount"].as_u64(),
        book["tamed"].as_array(),
        book["livestock"].as_array(),
    ) else {
        return false;
    };
    if next >= (1 << 53)
        || hunted_at >= 8_640_000_000_000_000
        || hunted_count >= (1 << 53)
    {
        return false;
    }
    let short_str = |v: &Value| {
        v.as_str()
            .is_some_and(|s| !s.is_empty() && s.encode_utf16().count() <= 32)
    };
    let mut ids = std::collections::HashSet::with_capacity(tamed.len() + livestock.len());
    let mut mount_ids = std::collections::HashSet::new();
    for t in tamed {
        let (Some(id), Some(kind), Some(role), Some(bond), Some(at)) = (
            t["id"].as_u64(),
            t["kind"].as_str(),
            t["role"].as_str(),
            t["bond"].as_u64(),
            t["at"].as_u64(),
        ) else {
            return false;
        };
        if id >= next
            || !ids.insert(id)
            || !matches!(
                kind,
                "horse"
                    | "deer"
                    | "reindeer"
                    | "camel"
                    | "goat"
                    | "alpaca"
                    | "yak"
                    | "fox"
                    | "arctic_fox"
                    | "fennec"
                    | "cat"
                    | "dog"
                    | "hare"
                    | "squirrel"
                    | "red_panda"
                    | "panda"
                    | "otter"
                    | "hedgehog"
                    | "duck"
                    | "owl"
                    | "parrot"
                    | "seal"
                    | "turtle"
            )
            || !short_str(&t["name"])
            || !short_str(&t["nick"])
            || !matches!(role, "mount" | "pet")
            || bond > 100
            || at >= 8_640_000_000_000_000
        {
            return false;
        }
        if role == "mount" {
            mount_ids.insert(id);
        }
    }
    if let Some(m) = book.get("mount") {
        if m.as_u64().is_none_or(|id| !mount_ids.contains(&id)) {
            return false;
        }
    }
    for a in livestock {
        let (Some(id), Some(kind), Some(born), Some(fed_at), Some(mood)) = (
            a["id"].as_u64(),
            a["kind"].as_str(),
            a["born"].as_u64(),
            a["fedAt"].as_u64(),
            a["mood"].as_u64(),
        ) else {
            return false;
        };
        if id >= next
            || !ids.insert(id)
            || !matches!(
                kind,
                "chicken" | "duck" | "goose" | "cow" | "sheep" | "goat" | "pig" | "rabbit"
            )
            || !short_str(&a["name"])
            || born >= 8_640_000_000_000_000
            || fed_at >= 8_640_000_000_000_000
            || mood > 100
        {
            return false;
        }
    }
    true
}

fn valid_abyss(data: &Value) -> bool {
    let Some(a) = data.get("abyss") else {
        return true;
    };
    let Some(counts) = data["society"]["counts"].as_array() else {
        return false;
    };
    let Some(next_id) = a["nextId"].as_u64() else {
        return false;
    };
    let Some(stage) = a["stage"].as_str() else {
        return false;
    };
    let Some(outcome) = a["outcome"].as_str() else {
        return false;
    };
    let (Some(sites), Some(groups), Some(_relations), Some(towns), Some(_history)) = (
        a["sites"].as_array(),
        a["groups"].as_array(),
        a["relations"].as_array(),
        a["towns"].as_array(),
        a["history"].as_array(),
    ) else {
        return false;
    };
    if a["version"] != 1
        || next_id == 0
        || !matches!(
            stage,
            "dormant"
                | "gestation"
                | "emergence"
                | "erosion"
                | "warfare"
                | "civilization"
                | "endgame"
        )
        || !matches!(
            outcome,
            "evolving"
                | "surface_suppressed"
                | "protracted_war"
                | "dead_zones"
                | "underground_refuge"
                | "continental_grid"
                | "collapsed_rebirth"
                | "monster_kingdom"
                | "coexistence"
        )
        || !a["day"].is_u64()
        || a["seismic"].as_u64().is_none_or(|n| n > 100)
        || towns.len() != counts.len()
    {
        return false;
    }
    let valid_mats = |m: &Value| {
        ["chitin", "core", "spore", "ectoplasm"]
            .iter()
            .all(|k| m[*k].is_u64())
    };
    let mut site_ids = std::collections::HashSet::new();
    for s in sites {
        let Some(id) = s["id"].as_u64() else { return false };
        if id == 0
            || id >= next_id
            || !site_ids.insert(id)
            || !s["name"].as_str().is_some_and(|v| !v.is_empty() && v.len() <= 256)
            || !matches!(
                s["habitat"].as_str(),
                Some("burrow" | "mine" | "dungeon" | "subriver" | "volcanic" | "ruin")
            )
            || s["p"].as_u64().is_none_or(|n| n >= 196_608)
            || s["depth"].as_u64().is_none_or(|n| n > 5)
            || !s["surface"].is_boolean()
            || !s["discovered"].is_boolean()
            || s["links"]
                .as_array()
                .is_none_or(|l| l.iter().any(|v| v.as_u64().is_none_or(|n| n == 0 || n >= next_id)))
        {
            return false;
        }
    }
    for g in groups {
        if g["id"].as_u64().is_none_or(|id| id == 0 || id >= next_id)
            || !matches!(
                g["clade"].as_str(),
                Some("swarm" | "mineral" | "fungal" | "behemoth" | "spectral" | "sapient")
            )
            || g["siteId"].as_u64().is_none_or(|sid| !site_ids.contains(&sid))
            || g["tier"].as_u64().is_none_or(|n| !(1..=10).contains(&n))
            || !g["traits"].is_array()
        {
            return false;
        }
    }
    for (idx, t) in towns.iter().enumerate() {
        if t["town"].as_u64() != Some(idx as u64)
            || t["techEra"].as_u64().is_none_or(|n| n > 6)
            || t["techPeak"].as_u64().is_none_or(|n| n > 6)
            || !t["roles"].is_object()
            || !valid_mats(&t["materials"])
        {
            return false;
        }
    }
    let pet = &a["pet"];
    matches!(
        pet["path"].as_str(),
        Some("ranch" | "adventurer" | "crafter" | "defender" | "tamer" | "refugee" | "diplomat")
    ) && pet["ranchIntegrity"].as_u64().is_some_and(|n| n <= 100)
        && pet["injuryDays"].is_u64()
        && valid_mats(&pet["materials"])
        && pet["tamed"].is_array()
        && pet["fallenFriends"].is_array()
}

fn valid_expansion(data: &Value) -> bool {
    if let Some(plots) = data.get("customPlots") {
        let Some(rows) = plots.as_array() else { return false };
        let mut seen = std::collections::HashSet::with_capacity(rows.len());
        for b in rows {
            if b["p"].as_u64().is_none_or(|p| p >= 196_608 || !seen.insert(p))
                || b["kind"].as_u64().is_none_or(|k| k >= 40)
                || b["watered"].as_u64().is_none_or(|w| w > 10)
                || !b["planted"].is_u64()
                || b.get("ruined").is_some_and(|r| r != true)
            {
                return false;
            }
        }
    }
    let mut build_ids = std::collections::HashSet::new();
    if let Some(builds) = data.get("customBuilds") {
        let Some(rows) = builds.as_array() else { return false };
        for b in rows {
            let Some(id) = b["id"].as_u64() else { return false };
            if id == 0
                || !build_ids.insert(id)
                || !b["kind"].as_str().is_some_and(|s| !s.is_empty() && s.encode_utf16().count() <= 48)
                || !b["name"].as_str().is_some_and(|s| !s.is_empty() && s.encode_utf16().count() <= 64)
                || b["p"].as_u64().is_none_or(|p| p >= 196_608)
                || b["level"].as_u64().is_none_or(|lv| lv == 0 || lv >= (1 << 53))
                || !b["at"].is_u64()
                || b["hp"].as_u64().is_none_or(|hp| hp > 100)
            {
                return false;
            }
        }
    }
    if let Some(mods) = data.get("landmarkMods") {
        let Some(obj) = mods.as_object() else { return false };
        let built = data["built"].as_array();
        for (k, m) in obj {
            if built.is_none_or(|arr| !arr.iter().any(|x| x.as_str() == Some(k.as_str())))
                || !m.is_object()
                || m["hp"].as_u64().is_none_or(|hp| hp > 100)
                || m.get("p").is_some_and(|v| v.as_u64().is_none_or(|p| p >= 196_608))
                || m.get("kind").is_some_and(|v| !v.as_str().is_some_and(|s| !s.is_empty() && s.encode_utf16().count() <= 48))
                || m.get("name").is_some_and(|v| !v.as_str().is_some_and(|s| !s.is_empty() && s.encode_utf16().count() <= 64))
                || m.get("level").is_some_and(|v| v.as_u64().is_none_or(|lv| lv == 0 || lv >= (1 << 53)))
                || m.get("demolished").is_some_and(|v| v != true)
            {
                return false;
            }
        }
    }
    let job = &data["job"];
    if let Some(tile) = job.get("customTile") {
        if job["act"] != "farm" || tile.as_u64().is_none_or(|p| p >= 196_608) {
            return false;
        }
    }
    if let Some(plan) = data.get("aiPlan") {
        let valid_focus = |s: &str| {
            matches!(
                s,
                "farm" | "fish" | "mine" | "wood" | "forage" | "build" | "cook" | "feed" | "craft" | "explore" | "visit" | "trade" | "rest" | "decorate"
            )
        };
        let Some(focus) = plan["focus"].as_array() else {
            return false;
        };
        let mut seen = std::collections::HashSet::new();
        if !plan.is_object()
            || !plan["day"].is_u64()
            || plan["at"].as_u64().is_none_or(|n| n >= 8_640_000_000_000_000)
            || plan["stepsLeft"].as_u64().is_none_or(|n| n > 8)
            || !matches!(plan["wish"].as_str(), Some("garden" | "angler" | "builder" | "wander" | "friends" | "ranch"))
            || focus.is_empty()
            || focus.len() > 3
            || !focus.iter().all(|v| v.as_str().is_some_and(|s| valid_focus(s) && seen.insert(s)))
            || plan.get("region").is_some_and(|v| v.as_u64().is_none_or(|n| n >= 12))
            || plan.get("buildFocus").is_some_and(|v| !matches!(v.as_str(), Some("home" | "farm" | "craft" | "trade" | "culture" | "defense" | "medical")))
            || plan.get("ruinPolicy").is_some_and(|v| !matches!(v.as_str(), Some("repair" | "repurpose" | "demolish")))
            || plan.get("abyssPath").is_some_and(|v| !matches!(v.as_str(), Some("ranch" | "adventurer" | "crafter" | "defender" | "tamer" | "refugee" | "diplomat")))
            || plan.get("goal").is_some_and(|v| !v.as_str().is_some_and(|s| !s.is_empty() && s.encode_utf16().count() <= 48 && !s.contains('\r') && !s.contains('\n')))
            || plan["thought"].as_str().is_none_or(|t| t.encode_utf16().count() > 60 || t.contains('\r') || t.contains('\n'))
        {
            return false;
        }
    }
    if let Some(chron) = data.get("chronicle") {
        let Some(arr) = chron.as_array() else { return false };
        if arr.len() > 48 { return false; }
        let valid_kind = |s: &str| matches!(
            s,
            "home_built" | "home_damaged" | "home_destroyed" | "home_rebuilt" | "exiled" | "injured"
            | "friend_lost" | "friend_bond" | "region_first" | "monster_seen" | "monster_fought"
            | "monster_tamed" | "animal_tamed" | "disaster_lived" | "milestone"
        );
        for m in arr {
            let (Some(day), Some(last_day)) = (m["day"].as_u64(), m["lastDay"].as_u64()) else { return false };
            if !m.is_object()
                || last_day < day
                || !m["kind"].as_str().is_some_and(valid_kind)
                || m["region"].as_u64().is_none_or(|r| r >= 12)
                || m["weight"].as_u64().is_none_or(|w| !(1..=5).contains(&w))
                || m["count"].as_u64().is_none_or(|c| !(1..=9999).contains(&c))
            {
                return false;
            }
        }
    }
    if let Some(o) = data.get("aiOrder") {
        let short_ok = |v: &Value, max: usize| v.as_str().is_some_and(|s| !s.is_empty() && s.encode_utf16().count() <= max && !s.contains('\r') && !s.contains('\n'));
        if !o.is_object()
            || !o["day"].is_u64()
            || o["at"].as_u64().is_none_or(|n| n >= 8_640_000_000_000_000)
            || !matches!(o["act"].as_str(), Some("farm" | "fish" | "mine" | "wood" | "forage" | "build" | "cook" | "feed" | "craft" | "explore" | "tame" | "livestock" | "visit" | "trade" | "rest" | "sleep" | "decorate" | "event"))
            || o.get("region").is_some_and(|v| v.as_u64().is_none_or(|n| n >= 12))
            || o.get("exploreUnknown").is_some_and(|v| v != true)
            || o.get("balloon").is_some_and(|v| v != true)
            || o.get("buildOp").is_some_and(|v| !matches!(v.as_str(), Some("none" | "new" | "upgrade" | "repair" | "repurpose" | "demolish")))
            || o.get("buildTarget").is_some_and(|v| !short_ok(v, 48))
            || o.get("buildTo").is_some_and(|v| !short_ok(v, 48))
            || o.get("buildPlace").is_some_and(|v| !matches!(v.as_str(), Some("home" | "water" | "woods" | "town" | "outpost" | "here")))
            || o.get("civBuy").is_some_and(|v| !matches!(v.as_str(), Some("none" | "gear" | "vehicle" | "refill")))
            || o.get("animalKind").is_some_and(|v| !short_ok(v, 24))
            || o.get("mountId").is_some_and(|v| !v.is_u64())
            || o.get("visitKey").is_some_and(|v| o["act"] != "visit" || v.as_u64().is_none_or(|n| n >= 1 << 53))
            || o.get("eventId").is_some_and(|v| v.as_u64().is_none_or(|n| n == 0))
            || o.get("eventResponse").is_some_and(|v| !matches!(v.as_str(), Some("观察" | "帮忙" | "调查" | "记录" | "社交" | "避险")))
            || o.get("wish").is_some_and(|v| !matches!(v.as_str(), Some("garden" | "angler" | "builder" | "wander" | "friends" | "ranch")))
            || o.get("abyssPath").is_some_and(|v| !matches!(v.as_str(), Some("ranch" | "adventurer" | "crafter" | "defender" | "tamer" | "refugee" | "diplomat")))
            || o.get("goal").is_some_and(|v| !short_ok(v, 48))
            || o["thought"].as_str().is_none_or(|t| t.encode_utf16().count() > 60 || t.contains('\r') || t.contains('\n'))
        {
            return false;
        }
    }
    if let Some(tk) = job.get("tameKind") {
        if job["act"] != "forage" || !tk.as_str().is_some_and(|s| !s.is_empty() && s.encode_utf16().count() <= 24) {
            return false;
        }
    }
    if let Some(lk) = job.get("livestockKind") {
        if job["act"] != "feed" || !lk.as_str().is_some_and(|s| !s.is_empty() && s.encode_utf16().count() <= 24) {
            return false;
        }
    }
    if let Some(cb) = job.get("customBuild") {
        if job["act"] != "build"
            || !matches!(
                cb["op"].as_str(),
                Some("new" | "upgrade" | "repair" | "repurpose" | "demolish" | "repairLandmark" | "repurposeLandmark" | "upgradeLandmark" | "demolishLandmark")
            )
            || cb["p"].as_u64().is_none_or(|p| p >= 196_608)
            || cb.get("id").is_some_and(|id| id.as_u64().is_none_or(|n| !build_ids.contains(&n)))
        {
            return false;
        }
    }
    true
}

fn valid_civ(data: &Value) -> bool {
    let Some(c) = data.get("civ") else {
        return true;
    };
    let Some(counts) = data["society"]["counts"].as_array() else {
        return false;
    };
    let ok_u64 = |v: &Value, hi: u64| v.as_u64().is_some_and(|n| n <= hi);
    if !c.is_object()
        || c["version"] != 1
        || !c["day"].is_u64()
        || c["nextId"].as_u64().is_none_or(|n| n < 1)
        || !c["exiles"].is_u64()
        || !c["totalMacroPop"].is_u64()
        || c["towns"].as_array().is_none_or(|a| a.len() != counts.len())
        || !c["facilities"].is_array()
        || !c["energyLinks"].is_array()
        || !c["zones"].is_array()
        || !c["gangs"].is_array()
        || !c["units"].is_array()
        || !c["battles"].is_array()
        || !c["groupAdapt"].is_object()
        || !c["logs"].is_array()
    {
        return false;
    }
    let pet = &c["pet"];
    if !pet.is_object()
        || !ok_u64(&pet["knownEra"], 6)
        || !ok_u64(&pet["gearEra"], 6)
        || !pet["weapon"].as_str().is_some_and(|s| !s.is_empty() && s.encode_utf16().count() <= 48)
        || !pet["armor"].as_str().is_some_and(|s| !s.is_empty() && s.encode_utf16().count() <= 48)
        || pet.get("vehicleId").is_some_and(|v| !v.as_str().is_some_and(|s| !s.is_empty() && s.encode_utf16().count() <= 32))
        || !ok_u64(&pet["vehicleFuel"], 100)
        || !pet["battlesSeen"].is_u64()
        || !pet["bounties"].is_u64()
        || !ok_u64(&pet["wanted"], 100)
    {
        return false;
    }
    for (idx, t) in c["towns"].as_array().unwrap().iter().enumerate() {
        if !t.is_object()
            || t["town"].as_u64() != Some(idx as u64)
            || !t["demo"].is_object()
            || !ok_u64(&t["demo"]["stage"], 4)
            || !t["stock"].is_object()
            || !t["forces"].is_object()
            || !t["gov"].is_object()
            || !t["gov"]["prison"].is_object()
            || !ok_u64(&t["gov"]["prison"]["p"], 196_607)
            || !ok_u64(&t["gov"]["prison"]["era"], 6)
        {
            return false;
        }
        if let Some(env) = t.get("env") {
            if !env.is_object()
                || !ok_u64(&env["air"], 100)
                || !ok_u64(&env["water"], 100)
                || !ok_u64(&env["soil"], 100)
                || !ok_u64(&env["aqi"], 100)
            {
                return false;
            }
        }
        if let Some(dm) = t.get("domains") {
            if !dm.is_object()
                || !ok_u64(&dm["civEra"], 6)
                || ![
                    "science", "industry", "agro", "urban", "energy", "transit",
                    "military", "medical", "education", "info", "automation", "living",
                ]
                .iter()
                .all(|k| ok_u64(&dm[*k], 100))
            {
                return false;
            }
        }
        if let Some(a) = t.get("assets") {
            if !a.is_object()
                || ![
                    "tractors", "locomotives", "trucks", "machines", "robots",
                    "spacecraft", "orbitalCollectors",
                ]
                .iter()
                .all(|k| a[*k].is_u64())
            {
                return false;
            }
        }
        if let Some(o) = t.get("assetOps") {
            if !o.is_object()
                || ![
                    "brokenTractors", "brokenLocomotives", "brokenTrucks", "brokenMachines", "brokenRobots", "brokenSpacecraft",
                    "activeTractors", "activeLocomotives", "activeTrucks", "activeMachines", "activeRobots", "activeSpacecraft",
                    "drivers", "agroCrew", "techCrew",
                ]
                .iter()
                .all(|k| o[*k].is_u64())
            {
                return false;
            }
        }
        if let Some(q) = t.get("queue") {
            let zones = c["zones"].as_array();
            let mut seen_q_ids = std::collections::HashSet::new();
            if q.as_array().is_none_or(|arr| {
                arr.len() > 16
                    || !arr.iter().all(|item| {
                        let Some(qid) = item["id"].as_u64().filter(|&n| n >= 1) else {
                            return false;
                        };
                        if !seen_q_ids.insert(qid) {
                            return false;
                        }
                        let kind_ok = match (item["category"].as_str(), item["kind"].as_str()) {
                            (Some("facility"), Some(k)) => matches!(
                                k,
                                "woodyard" | "charcoal_kiln" | "waterwheel" | "windmill"
                                    | "coal_shallow" | "coal_deep" | "oil_rig" | "refinery"
                                    | "hydro_dam" | "thermal_plant" | "solar_farm" | "wind_farm"
                                    | "tidal_plant" | "geothermal" | "uranium_mine" | "nuclear_plant"
                                    | "battery_station" | "fusion_plant" | "crystal_reactor"
                                    | "orbital_receiver" | "antimatter_core"
                            ),
                            (Some("zone"), Some(k)) => matches!(
                                k,
                                "farm_belt" | "pasture" | "greenhouse" | "vertical_farm"
                                    | "processing_park" | "protein_lab"
                            ),
                            (Some("zone_upgrade"), Some(k)) => {
                                matches!(
                                    k,
                                    "farm_belt" | "pasture" | "greenhouse" | "vertical_farm"
                                        | "processing_park" | "protein_lab"
                                ) && item["targetId"].as_u64().is_some_and(|tid| {
                                    tid >= 1
                                        && zones.is_some_and(|zs| {
                                            zs.iter().any(|z| {
                                                z["id"].as_u64() == Some(tid)
                                                    && z["town"].as_u64() == Some(idx as u64)
                                            })
                                        })
                                })
                            }
                            (Some("rail"), Some(k)) => {
                                matches!(k, "steam" | "electric" | "maglev")
                                    && item["targetId"].as_u64().is_some_and(|n| n < 32)
                            }
                            _ => false,
                        };
                        let (max_cash, allowed_primary, allowed_fallback): (
                            u64,
                            &[(&str, u64)],
                            &[(&str, u64)],
                        ) = match (item["category"].as_str(), item["kind"].as_str()) {
                            (Some("facility"), Some("woodyard")) => (4, &[("原木", 6)], &[]),
                            (Some("facility"), Some("charcoal_kiln")) => (6, &[("石材", 6), ("黏土砂石", 4)], &[]),
                            (Some("facility"), Some("waterwheel")) => (8, &[("原木", 8), ("石材", 4)], &[]),
                            (Some("facility"), Some("windmill")) => (8, &[("原木", 8), ("石材", 4)], &[]),
                            (Some("facility"), Some("coal_shallow")) => (12, &[("原木", 8), ("石材", 6), ("基础工具", 2)], &[]),
                            (Some("facility"), Some("coal_deep")) => (20, &[("砖瓦水泥", 10), ("钢材", 6), ("机械零件", 2)], &[]),
                            (Some("facility"), Some("oil_rig")) => (24, &[("钢材", 10), ("机械零件", 3)], &[]),
                            (Some("facility"), Some("refinery")) => (26, &[("砖瓦水泥", 10), ("钢材", 8), ("机械零件", 3)], &[]),
                            (Some("facility"), Some("hydro_dam")) => (28, &[("砖瓦水泥", 12), ("钢材", 8)], &[("原木", 8), ("石材", 6)]),
                            (Some("facility"), Some("thermal_plant")) => (22, &[("砖瓦水泥", 10), ("钢材", 8)], &[]),
                            (Some("facility"), Some("solar_farm")) => (28, &[("钢材", 6), ("铜材线缆", 6), ("电子芯片", 2)], &[("原木", 8), ("石材", 6)]),
                            (Some("facility"), Some("wind_farm")) => (26, &[("钢材", 8), ("铜材线缆", 4), ("机械零件", 3)], &[("原木", 8), ("石材", 6)]),
                            (Some("facility"), Some("tidal_plant")) => (28, &[("砖瓦水泥", 10), ("钢材", 8), ("铜材线缆", 4)], &[("原木", 8), ("石材", 6)]),
                            (Some("facility"), Some("geothermal")) => (30, &[("钢材", 10), ("机械零件", 4), ("铜材线缆", 4)], &[]),
                            (Some("facility"), Some("uranium_mine")) => (32, &[("钢材", 10), ("机械零件", 4), ("电子芯片", 1)], &[]),
                            (Some("facility"), Some("nuclear_plant")) => (48, &[("砖瓦水泥", 16), ("钢材", 14), ("电子芯片", 4)], &[]),
                            (Some("facility"), Some("battery_station")) => (22, &[("钢材", 6), ("铜材线缆", 6), ("电子芯片", 2)], &[]),
                            (Some("facility"), Some("fusion_plant")) => (68, &[("特种合金", 14), ("电子芯片", 8), ("机械零件", 6)], &[]),
                            (Some("facility"), Some("crystal_reactor")) => (58, &[("特种合金", 10), ("电子芯片", 6)], &[]),
                            (Some("facility"), Some("orbital_receiver")) => (90, &[("特种合金", 16), ("电子芯片", 10), ("高能晶胞", 4)], &[]),
                            (Some("facility"), Some("antimatter_core")) => (110, &[("特种合金", 20), ("电子芯片", 12), ("高能晶胞", 6)], &[]),
                            (Some("zone" | "zone_upgrade"), Some("farm_belt")) => (6, &[("原木", 6), ("基础工具", 1)], &[]),
                            (Some("zone" | "zone_upgrade"), Some("pasture")) => (6, &[("原木", 6), ("基础工具", 1)], &[]),
                            (Some("zone" | "zone_upgrade"), Some("processing_park")) => (14, &[("原木", 8), ("石材", 6), ("基础工具", 2)], &[]),
                            (Some("zone" | "zone_upgrade"), Some("greenhouse")) => (24, &[("钢材", 8), ("砖瓦水泥", 6), ("电子芯片", 2)], &[]),
                            (Some("zone" | "zone_upgrade"), Some("vertical_farm")) => (40, &[("特种合金", 10), ("电子芯片", 4), ("机械零件", 4)], &[]),
                            (Some("zone" | "zone_upgrade"), Some("protein_lab")) => (36, &[("特种合金", 8), ("电子芯片", 4), ("机械零件", 4)], &[]),
                            (Some("rail"), Some("steam")) => (120, &[("钢材", 24), ("原木", 24), ("石材", 16)], &[]),
                            (Some("rail"), Some("electric")) => (120, &[("钢材", 16), ("铜材线缆", 12)], &[]),
                            (Some("rail"), Some("maglev")) => (120, &[("特种合金", 16), ("电子芯片", 8)], &[]),
                            _ => (0, &[], &[]),
                        };
                        let fits_spec = |m: &serde_json::Map<String, Value>, spec: &[(&str, u64)]| {
                            !spec.is_empty()
                                && m.iter().all(|(k, n)| {
                                    spec.iter().any(|(sk, cap)| {
                                        *sk == k.as_str()
                                            && n.as_u64().is_some_and(|x| x >= 1 && x <= *cap)
                                    })
                                })
                        };
                        let is_firm_acc = |s: &str, require_town: Option<usize>| {
                            s.strip_prefix('f').is_some_and(|rest| {
                                rest.split_once('_').is_some_and(|(a, b)| {
                                    !a.is_empty()
                                        && a.bytes().all(|c| c.is_ascii_digit())
                                        && matches!(b, "0" | "1" | "2" | "3" | "4" | "5")
                                        && require_town
                                            .is_none_or(|t_idx| a.parse::<usize>().ok() == Some(t_idx))
                                })
                            })
                        };
                        let req_town = if item["category"].as_str() == Some("rail") {
                            None
                        } else {
                            Some(idx)
                        };
                        let payer_ok = item
                            .get("paidPayer")
                            .is_none_or(|v| v.as_str().is_some_and(|s| is_firm_acc(s, req_town)))
                            && item.get("paidShares").is_none_or(|v| {
                                v.as_object().is_some_and(|m| {
                                    let mut sum = 0u64;
                                    m.len() <= 4
                                        && m.iter().all(|(k, n)| {
                                            is_firm_acc(k, req_town)
                                                && n.as_u64().is_some_and(|x| {
                                                    x >= 1 && x <= max_cash && {
                                                        sum = sum.saturating_add(x);
                                                        sum <= max_cash
                                                    }
                                                })
                                        })
                                })
                            });
                        let paid_ok = payer_ok
                            && item.get("paidCash").is_none_or(|v| ok_u64(v, max_cash))
                            && item.get("paidYuan").is_none_or(|v| ok_u64(v, 1_000_000_000_000_000))
                            && item.get("paidCost").is_none_or(|v| {
                                v.as_object().is_some_and(|m| {
                                    m.len() <= 8
                                        && (fits_spec(m, allowed_primary)
                                            || fits_spec(m, allowed_fallback))
                                })
                            });
                        let prog_ok = item["progress"].as_u64().is_some_and(|pr| {
                            item["totalWork"].as_u64().is_some_and(|tw| tw >= 1 && pr <= tw)
                        });
                        item.is_object()
                            && item["id"].as_u64().is_some_and(|n| n >= 1)
                            && kind_ok
                            && paid_ok
                            && prog_ok
                            && ok_u64(&item["p"], 196_607)
                            && ok_u64(&item["era"], 6)
                            && item.get("targetId").is_none_or(|v| v.is_u64())
                    })
            }) {
                return false;
            }
        }
        if let Some(pr_list) = t.get("pendingRefunds") {
            let is_firm_any = |s: &str| {
                s.strip_prefix('f').is_some_and(|rest| {
                    rest.split_once('_').is_some_and(|(a, b)| {
                        !a.is_empty()
                            && a.bytes().all(|c| c.is_ascii_digit())
                            && matches!(b, "0" | "1" | "2" | "3" | "4" | "5")
                    })
                })
            };
            let is_firm_local = |s: &str| {
                s.strip_prefix('f').is_some_and(|rest| {
                    rest.split_once('_').is_some_and(|(a, b)| {
                        a.parse::<usize>().ok() == Some(idx)
                            && matches!(b, "0" | "1" | "2" | "3" | "4" | "5")
                    })
                })
            };
            if pr_list.as_array().is_none_or(|arr| {
                arr.len() > 16
                    || !arr.iter().all(|pr| {
                        pr.is_object()
                            && pr["payer"].as_str().is_some_and(is_firm_any)
                            && pr["from"].as_str().is_some_and(is_firm_local)
                            && pr["amount"].as_u64().is_some_and(|x| (1..=10_000).contains(&x))
                    })
            }) {
                return false;
            }
        }
        if let Some(gr) = t.get("grid") {
            let (Some(st), Some(cap)) = (gr["storage"].as_u64(), gr["storageCap"].as_u64()) else {
                return false;
            };
            if !gr.is_object()
                || st > cap
                || !gr["hospitalPowered"].is_boolean()
                || !gr["priorityCut"].is_u64()
                || !ok_u64(&gr["lossPct"], 100)
            {
                return false;
            }
        }
        if let Some(ec) = t.get("econ") {
            const MAX_ECON: u64 = 1_000_000_000_000_000;
            const MAX_ECON_I: i64 = 1_000_000_000_000_000;
            let ok_m = |v: &Value| v.as_u64().is_some_and(|n| n <= MAX_ECON);
            let ok_s = |v: &Value, lo: i64, hi: i64| v.as_i64().is_some_and(|n| n >= lo && n <= hi);
            if !ec.is_object()
                || ec["version"].as_u64() != Some(1)
                || !ok_u64(&ec["currencyEra"], 6)
                || !ok_u64(&ec["macroPop"], 12_000_000)
                || ec["cpi"].as_u64().is_none_or(|n| !(2000..=500_000).contains(&n))
                || !ok_s(&ec["inflationBps"], -5000, 20000)
                || !ok_u64(&ec["policyRateBps"], 3000)
                || !ok_m(&ec["landPrice"])
                || !ok_m(&ec["avgWageMonthly"])
                || !ok_m(&ec["householdConsumption"])
                || !ok_u64(&ec["unemploymentBps"], 10000)
                || ec["giniBps"].as_u64().is_none_or(|n| !(1000..=9000).contains(&n))
                || !ok_m(&ec["gdpAnnual"])
                || !ok_m(&ec["gdpPerCapita"])
                || !ok_m(&ec["fiscalRevenue"])
                || !ok_m(&ec["fiscalExpense"])
                || !ok_s(&ec["fiscalDeficit"], -MAX_ECON_I, MAX_ECON_I)
                || !ok_m(&ec["treasury"])
                || !ok_m(&ec["govDebt"])
                || !ok_m(&ec["militaryBudget"])
                || !ok_m(&ec["publicServiceCost"])
                || !ok_m(&ec["monetaryBase"])
                || !ok_m(&ec["bankDeposits"])
                || !ok_m(&ec["bankLoans"])
                || !ok_m(&ec["m2"])
                || !ok_m(&ec["writeOffs"])
            {
                return false;
            }
            if ec["prices"].as_object().is_none_or(|m| {
                m.len() > 64
                    || !m.iter().all(|(k, v)| {
                        !k.is_empty()
                            && k.encode_utf16().count() <= 32
                            && v.as_u64().is_some_and(|n| (1..=1_000_000_000).contains(&n))
                    })
            }) {
                return false;
            }
            if ec["cpiHistory"].as_array().is_none_or(|arr| {
                arr.is_empty()
                    || arr.len() > 24
                    || !arr
                        .iter()
                        .all(|v| v.as_u64().is_some_and(|n| (2000..=500_000).contains(&n)))
            }) {
                return false;
            }
            let mut sum_debt: u64 = 0;
            let mut sum_firm_cash: u64 = 0;
            if ec["firms"].as_array().is_none_or(|arr| {
                arr.len() != 6
                    || !arr.iter().enumerate().all(|(fidx, f)| {
                        let (Some(cash), Some(inv), Some(fix), Some(debt), Some(eq)) = (
                            f["cash"].as_u64(),
                            f["inventoryVal"].as_u64(),
                            f["fixedAssets"].as_u64(),
                            f["debt"].as_u64(),
                            f["equity"].as_i64(),
                        ) else {
                            return false;
                        };
                        let calc_eq = (cash as i128) + (inv as i128) + (fix as i128) - (debt as i128);
                        sum_debt = sum_debt.saturating_add(debt);
                        sum_firm_cash = sum_firm_cash.saturating_add(cash);
                        f.is_object()
                            && f["sector"].as_u64() == Some(fidx as u64)
                            && cash <= MAX_ECON
                            && inv <= MAX_ECON
                            && fix <= MAX_ECON
                            && debt <= MAX_ECON
                            && (-MAX_ECON_I..=MAX_ECON_I).contains(&eq)
                            && calc_eq == eq as i128
                            && ok_m(&f["revenue"])
                            && ok_m(&f["cost"])
                            && ok_s(&f["profit"], -MAX_ECON_I, MAX_ECON_I)
                            && f["bankrupt"].is_boolean()
                    })
            }) {
                return false;
            }
            let (Some(b_loans), Some(b_dep), Some(m_base), Some(m2_val), Some(f_rev), Some(f_exp), Some(f_def)) = (
                ec["bankLoans"].as_u64(),
                ec["bankDeposits"].as_u64(),
                ec["monetaryBase"].as_u64(),
                ec["m2"].as_u64(),
                ec["fiscalRevenue"].as_u64(),
                ec["fiscalExpense"].as_u64(),
                ec["fiscalDeficit"].as_i64(),
            ) else {
                return false;
            };
            if b_loans != sum_debt
                || b_dep < sum_firm_cash
                || (f_exp as i128) - (f_rev as i128) != f_def as i128
                || m2_val != b_dep.saturating_add(m_base / 4)
                || ec.get("monthExports").is_some_and(|v| !ok_m(v))
                || ec.get("monthImports").is_some_and(|v| !ok_m(v))
                || ec.get("monthProjectSpend").is_some_and(|v| !ok_m(v))
            {
                return false;
            }
            if ec["householdTiers"]
                .as_array()
                .is_none_or(|arr| arr.len() != 3 || !arr.iter().all(ok_m))
            {
                return false;
            }
            if ec["ledger"].as_array().is_none_or(|arr| {
                arr.len() > 24
                    || !arr.iter().all(|row| {
                        row.as_array().is_some_and(|a| {
                            a.len() == 6
                                && ok_s(&a[0], -50_000, 10_000_000)
                                && matches!(
                                    a[1].as_str(),
                                    Some("issue" | "loan" | "repay" | "tax" | "fiscal" | "writeoff" | "project" | "wage")
                                )
                                && a[2].as_str().is_some_and(|s| !s.is_empty() && s.encode_utf16().count() <= 48)
                                && a[3].as_str().is_some_and(|s| !s.is_empty() && s.encode_utf16().count() <= 48)
                                && a[4].as_u64().is_some_and(|n| (1..=MAX_ECON).contains(&n))
                                && a[5].as_str().is_some_and(|s| s.encode_utf16().count() <= 128)
                        })
                    })
            }) {
                return false;
            }
        }
    }
    if c.get("econVersion").is_some_and(|v| v.as_u64() != Some(1)) {
        return false;
    }
    if let Some(rails) = c.get("railways") {
        if rails.as_array().is_none_or(|arr| {
            arr.len() > 32
                || !arr.iter().all(|rl| {
                    rl.is_object()
                        && rl["link"].as_u64().is_some_and(|n| n < 32)
                        && matches!(rl["gauge"].as_str(), Some("steam" | "electric" | "maglev"))
                        && ok_u64(&rl["hp"], 100)
                        && ok_u64(&rl["builtPct"], 100)
                        && rl["freightTotal"].is_u64()
                })
        }) {
            return false;
        }
    }
    if let Some(ch) = c.get("chaos") {
        let ok_unit = |v: &Value| v.as_f64().is_some_and(|n| n.is_finite() && (0.0..=1.0).contains(&n));
        let valid_chain = |bc: &Value| {
            bc.is_object()
                && bc["id"].as_u64().is_some_and(|n| n >= 1)
                && ok_u64(&bc["originTown"], counts.len().saturating_sub(1) as u64)
                && matches!(bc["originKind"].as_str(), Some("pet" | "npc" | "wildlife" | "infra"))
                && matches!(bc["status"].as_str(), Some("active" | "settled" | "fizzled"))
                && bc["intensity"].as_u64().is_some_and(|n| (1..=3).contains(&n))
                && bc["nextDay"].is_u64()
                && bc["steps"].as_array().is_some_and(|arr| {
                    !arr.is_empty()
                        && arr.len() <= 6
                        && arr.iter().all(|st| {
                            st.is_object()
                                && st["day"].is_u64()
                                && ok_u64(&st["town"], counts.len().saturating_sub(1) as u64)
                                && matches!(st["domain"].as_str(), Some("grid" | "supply" | "market" | "tech" | "order" | "route" | "geo" | "ecology"))
                                && ok_u64(&st["p"], 196_607)
                                && st["title"].as_str().is_some_and(|s| !s.is_empty() && s.encode_utf16().count() <= 64)
                                && st["effect"].as_str().is_some_and(|s| !s.is_empty() && s.encode_utf16().count() <= 256)
                        })
                })
        };
        if !ch.is_object()
            || !ok_unit(&ch["x"])
            || !ok_unit(&ch["y"])
            || !ok_u64(&ch["tension"], 100)
            || !ch["lastDay"].is_u64()
            || ch["chains"].as_array().is_none_or(|a| a.len() > 8 || !a.iter().all(valid_chain))
            || ch["history"].as_array().is_none_or(|a| a.len() > 24 || !a.iter().all(valid_chain))
        {
            return false;
        }
    }
    true
}

fn valid_tectonics(data: &Value) -> bool {
    let Some(t) = data.get("tectonics") else {
        return true;
    };
    let ok_u64 = |v: &Value, hi: u64| v.as_u64().is_some_and(|n| n <= hi);
    let ok_i64 = |v: &Value, lo: i64, hi: i64| v.as_i64().is_some_and(|n| (lo..=hi).contains(&n));
    let ok_num = |v: &Value, lo: f64, hi: f64| v.as_f64().is_some_and(|n| n.is_finite() && (lo..=hi).contains(&n));
    let short_ok = |v: &Value, max: usize| v.as_str().is_some_and(|s| !s.is_empty() && s.encode_utf16().count() <= max);
    if !t.is_object()
        || t["version"] != 1
        || !t["day"].is_u64()
        || !ok_u64(&t["ashDays"], 365)
        || !t["quakes"].is_u64()
        || !t["eruptions"].is_u64()
        || !t["tsunamis"].is_u64()
    {
        return false;
    }
    let Some(plates) = t["plates"].as_array() else { return false };
    if !(2..=8).contains(&plates.len()) { return false; }
    let mut plate_ids = std::collections::HashSet::with_capacity(plates.len());
    for pl in plates {
        let Some(pid) = pl["id"].as_u64() else { return false };
        if !pl.is_object()
            || pid > 15
            || !plate_ids.insert(pid)
            || !short_ok(&pl["name"], 32)
            || !matches!(pl["kind"].as_str(), Some("continental" | "oceanic"))
            || !ok_num(&pl["cx"], 0.0, 512.0)
            || !ok_num(&pl["cy"], 0.0, 384.0)
            || !ok_num(&pl["vx"], -2.0, 2.0)
            || !ok_num(&pl["vy"], -2.0, 2.0)
            || !ok_num(&pl["driftX"], -500.0, 500.0)
            || !ok_num(&pl["driftY"], -500.0, 500.0)
            || !ok_u64(&pl["stress"], 100)
        {
            return false;
        }
    }
    let Some(boundaries) = t["boundaries"].as_array() else { return false };
    if boundaries.len() > 24 { return false; }
    for b in boundaries {
        let (Some(a), Some(pb)) = (b["a"].as_u64(), b["b"].as_u64()) else { return false };
        if !b.is_object()
            || b["id"].as_u64().is_none_or(|n| n < 1)
            || !plate_ids.contains(&a)
            || !plate_ids.contains(&pb)
            || a == pb
            || !matches!(b["kind"].as_str(), Some("convergent" | "divergent" | "transform"))
            || !ok_u64(&b["p"], 196_607)
            || b["points"].as_array().is_none_or(|pts| pts.len() > 24 || !pts.iter().all(|pt| ok_u64(pt, 196_607)))
            || !ok_u64(&b["stress"], 100)
            || !b["activity"].is_u64()
            || !b["lastDay"].is_u64()
        {
            return false;
        }
    }
    let Some(mods) = t["mods"].as_array() else { return false };
    if mods.len() > 320 { return false; }
    let mut seen_p = std::collections::HashSet::with_capacity(mods.len());
    for m in mods {
        let Some(row) = m.as_array() else { return false };
        if row.len() != 5 { return false; }
        let Some(p) = row[0].as_u64() else { return false };
        if p > 196_607
            || !seen_p.insert(p)
            || !matches!(row[1].as_str(), Some("ridge" | "volcano" | "lava" | "rift" | "lake" | "fault" | "ash"))
            || !ok_i64(&row[2], -12, 12)
            || !row[3].is_u64()
            || !ok_u64(&row[4], 3)
            || row[4].as_u64().unwrap_or(0) < 1
        {
            return false;
        }
    }
    let Some(logs) = t["logs"].as_array() else { return false };
    if logs.len() > 96 { return false; }
    for l in logs {
        if !l.is_object()
            || !l["day"].is_u64()
            || !matches!(l["kind"].as_str(), Some("earthquake" | "eruption" | "tsunami" | "rift_collapse" | "uplift"))
            || !ok_num(&l["magnitude"], 1.0, 10.0)
            || !ok_u64(&l["p"], 196_607)
            || !short_ok(&l["text"], 256)
        {
            return false;
        }
    }
    true
}

fn validate(data: &Value) -> Result<(), String> {
    let fields = data.as_object().ok_or(INVALID)?;
    let job = &data["job"];
    let stamp = data["stamp"].as_u64().ok_or(INVALID)?;
    let legacy_limit = data["version"] != 3;
    if !valid_map(data)
        || !valid_society(data)
        || !valid_spaces(data)
        || !valid_events(data)
        || !valid_civic(data)
        || !valid_scars(data)
        || !valid_animals(data)
        || !valid_abyss(data)
        || !valid_civ(data)
        || !valid_tectonics(data)
        || !valid_expansion(data)
        || data["time"] != stamp
        || stamp >= 8_640_000_000_000_000
        || !valid_clock(data)
        || ["weather", "city", "provider"]
            .iter()
            .any(|key| fields.contains_key(*key))
        || ![
            "seed",
            "rng",
            "energy",
            "home",
            "modelAt",
            "sharedAt",
            "village",
            "depth",
            "tool",
            "harvest",
            "renovations",
            "failedFish",
        ]
        .iter()
        .all(|key| data[key].is_u64())
        || !data["feeling"].is_number()
        || !data["wish"].is_string()
        || !["bag", "affinity"].iter().all(|key| data[key].is_object())
        || !["built", "decor", "collection"]
            .iter()
            .all(|key| data[key].is_array())
        || data["journal"].as_array().is_none_or(|a| a.len() > 80)
        || !job["act"].is_string()
        || !job["thought"].is_string()
        || job["start"].as_u64().is_none_or(|n| n > stamp)
        || job["end"].as_u64().is_none_or(|n| n <= stamp)
        || (legacy_limit && serde_json::to_vec(data).map_err(|_| INVALID)?.len() > 65536)
    {
        return Err(INVALID.into());
    }
    Ok(())
}

impl Replica {
    fn track(&self, next: &Value) -> Option<Changes> {
        if self.revision == 0
            || self.data["version"] != 3
            || next["version"] != 3
            || self.data["seed"] != next["seed"]
            || self.data["mapWidth"] != next["mapWidth"]
        {
            return None;
        }
        let mut changes = if self.pending() {
            self.changes.clone()?
        } else {
            Changes::new()
        };
        for key in PARTS {
            let old = self.data[key].as_array()?;
            let new = next[key].as_array()?;
            if old.len() != new.len() {
                return None;
            }
            let edits = changes.entry(key.into()).or_default();
            for (i, item) in new.iter().enumerate() {
                if old[i] != *item {
                    edits.insert(i, item.clone());
                }
            }
        }
        Some(changes)
    }

    fn update(&self) -> Value {
        let mut value = json!({"token":self.token,"data":self.data});
        if let Some(changes) = &self.changes {
            for key in PARTS {
                value["data"].as_object_mut().unwrap().remove(key);
            }
            value["changes"] = json!(changes);
        }
        value
    }

    pub(super) fn check(&self) -> Result<(), String> {
        if !valid_id(&self.token)
            || !(self.revision == 0 && self.base.is_empty()
                || self.revision > 0 && valid_id(&self.base))
        {
            return Err(INVALID.into());
        }
        validate(&self.data)
    }

    fn pending(&self) -> bool {
        self.token != self.base
    }

    fn backup(&self, pet: &str) -> Value {
        let payload = json!({"petId":pet, "data":self.data});
        json!({"sha256":digest(&serde_json::to_vec(&payload).unwrap()), "payload":payload})
    }
}

pub(super) fn decode(block: &Value, pet: &str) -> Result<Value, String> {
    let payload = &block["payload"];
    if payload["petId"] != pet || block["sha256"] != digest(&serde_json::to_vec(payload).unwrap()) {
        return Err("小世界备份校验失败。".into());
    }
    validate(&payload["data"])?;
    Ok(payload["data"].clone())
}

impl Runtime {
    pub(super) fn owns_world(&self) -> bool {
        self.disk.server.is_none() || self.active && now().saturating_sub(self.last_sync) < 45000
    }
}

impl Disk {
    pub(super) fn backup(&self) -> Value {
        let mut bundle = super::backup(&self.document);
        if let Some(world) = &self.world {
            bundle["world"] = world.backup(&self.document.pet_id);
        }
        bundle
    }

    pub(super) fn world_pending(&self) -> bool {
        self.server.is_some() && self.world.as_ref().is_some_and(Replica::pending)
    }

    pub(super) fn world_request(&self, same_server: bool) -> Value {
        let world = self.world.as_ref().filter(|_| same_server);
        let update = world.filter(|w| w.pending()).map(Replica::update);
        json!({"revision":world.map_or(0, |w| w.revision), "base":world.map_or("", |w| w.base.as_str()), "update":update,
            "parts":world.is_some_and(|w| !w.pending() && w.data["version"]==3)})
    }

    pub(super) fn set_world(&mut self, data: Value) -> Result<(), String> {
        validate(&data)?;
        let current = self.world.as_ref();
        if self.server.is_some()
            && current.is_some_and(|w| {
                w.data["stamp"].as_u64() > data["stamp"].as_u64()
                    || (w.data.get("clock").is_some() || data.get("clock").is_some())
                        && w.data["clock"]["realAt"].as_u64().or_else(|| w.data["stamp"].as_u64())
                            > data["clock"]["realAt"].as_u64()
                    || w.data["version"] == 3 && data["version"] == 2
                    || w.data["mapWidth"] == 512 && data["mapWidth"] != 512
                    || w.data["society"]["civic"]["supply"].as_u64()
                        .is_some_and(|n| data["society"]["civic"]["supply"] != n)
                    || w.data["society"]["civic"]["serial"].as_u64()
                        > data["society"]["civic"]["serial"].as_u64()
                    || w.data["events"]["serial"].as_u64() > data["events"]["serial"].as_u64()
                    || w.data["society"]["day"].as_u64() > data["society"]["day"].as_u64()
                    || w.data["society"]["registry"]["next"].as_u64()
                        > data["society"]["registry"]["next"].as_u64()
            })
        {
            return Err("不能覆盖较新的共享世界。请切换到本地保存后恢复旧档。".into());
        }
        self.world = Some(Replica {
            revision: current.map_or(0, |w| w.revision),
            base: current.map_or_else(String::new, |w| w.base.clone()),
            token: id(),
            changes: current.and_then(|w| w.track(&data)),
            data,
        });
        Ok(())
    }

    pub(super) fn world_data(&self) -> Option<&Value> {
        self.world.as_ref().map(|w| &w.data)
    }

    pub(super) fn detach_world(&mut self) {
        if let Some(w) = &mut self.world {
            w.revision = 0;
            w.base.clear();
            w.changes = None;
        }
    }
}

impl Service {
    pub(super) fn store_world(&self, payload: &Value) -> Result<String, String> {
        let _running = super::acquire_sync(&self.running, std::time::Duration::from_secs(30))?;
        let mut state = self.inner.lock().map_err(|_| "同步状态忙。")?;
        let disk = &state.disk;
        if !state.owns_world()
            || payload["petId"] != disk.document.pet_id
            || payload["token"] != disk.world.as_ref().map_or("", |w| w.token.as_str())
        {
            return Err(STALE.into());
        }
        let mut next = disk.clone();
        next.set_world(payload["data"].clone())?;
        let token = next.world.as_ref().ok_or(INVALID)?.token.clone();
        self.save(&next)?;
        state.disk = next;
        Ok(token)
    }

    pub(super) fn keep_world_backup(&self, disk: &Disk) -> Result<(), String> {
        let bytes = serde_json::to_vec_pretty(&disk.backup()).map_err(|_| INVALID)?;
        write(&self.root.join("world-conflict.json"), &bytes)
    }

    pub(super) fn accept_world(
        &self,
        next: &mut Disk,
        sent: Option<&Replica>,
        reply: Option<Reply>,
        active: bool,
    ) -> Result<(), String> {
        let reply = reply.ok_or("服务器未返回小世界状态。")?;
        let revision = sent.map_or(0, |w| w.revision);
        let base = sent.map_or("", |w| w.base.as_str());
        if reply.revision < revision
            || (reply.revision == revision && reply.token != base)
            || (reply.revision > revision && (!valid_id(&reply.token) || reply.token == base))
        {
            return Err(STALE.into());
        }
        if reply.revision == revision
            && (active || !next.world.as_ref().is_some_and(Replica::pending))
        {
            return Ok(());
        }
        // Repeated uploads after a lost acknowledgement return the original token.
        if sent.is_some_and(|w| w.pending() && reply.token == w.token) {
            let local = next.world.as_mut().ok_or(STALE)?;
            local.revision = reply.revision;
            local.base = reply.token;
            local.changes = None;
            return Ok(());
        }
        let replacement = if reply.revision == 0 {
            None
        } else {
            let mut data = reply.data.ok_or(INVALID)?;
            if let Some(changes) = reply.changes {
                let old = sent
                    .filter(|w| !w.pending() && w.revision.checked_add(1) == Some(reply.revision))
                    .ok_or(STALE)?;
                apply_parts(&mut data, &old.data, changes)?;
            }
            let world = Replica {
                revision: reply.revision,
                base: reply.token.clone(),
                token: reply.token,
                data,
                changes: None,
            };
            world.check()?;
            Some(world)
        };
        if next.world.as_ref().is_some_and(|w| {
            w.pending()
                && replacement
                    .as_ref()
                    .is_none_or(|remote| remote.data != w.data)
        }) {
            self.keep_world_backup(next)?;
        }
        next.world = replacement;
        Ok(())
    }
}

fn apply_parts(data: &mut Value, base: &Value, mut changes: Changes) -> Result<(), String> {
    if !data.is_object()
        || data["version"] != 3
        || base["version"] != 3
        || data["seed"] != base["seed"]
        || data["mapWidth"] != base["mapWidth"]
        || changes.len() != PARTS.len()
    {
        return Err(INVALID.into());
    }
    for key in PARTS {
        if data.get(key).is_some() {
            return Err(INVALID.into());
        }
        let mut items = base[key].as_array().ok_or(INVALID)?.clone();
        for (index, item) in changes.remove(key).ok_or(INVALID)? {
            *items.get_mut(index).ok_or(INVALID)? = item;
        }
        data[key] = Value::Array(items);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::companion_sync::{decode_backup_with_ai_tools, Server};

    fn snapshot(at: u64) -> Value {
        json!({"version":2,"stamp":at,"time":at,"seed":10,"rng":1,"home":249,
            "energy":70,"feeling":0,"wish":"garden","modelAt":0,"sharedAt":0,
            "village":1,"depth":0,"tool":0,"harvest":12,"renovations":0,"failedFish":0,
            "bag":{"fish":2},"affinity":{},"friends":[0,0],"built":[],"decor":[],"collection":[],
            "beds":vec![json!({"kind":0,"watered":0,"planted":0});12],"journal":[],
            "job":{"act":"rest","thought":"歇一会儿","start":at,"end":at+30000,"route":[249]}})
    }

    #[test]
    fn visit_state_distinguishes_a_guest_from_replanning() {
        let mut data = snapshot(1000);
        data["job"]["replan"] = json!(true);
        assert!(valid_spaces(&data));
        data["job"]["visitKey"] = json!(0);
        assert!(!valid_spaces(&data));
        data["job"] = json!({"act":"visit","visitKey":0,"route":[249]});
        data["journal"] = json!([{"visitKey":1}]);
        assert!(valid_spaces(&data));
        data["journal"][0]["visitKey"] = json!(-1);
        assert!(!valid_spaces(&data));
    }

    #[test]
    fn relief_supplies_cannot_bypass_freight_escrow() {
        let mut b = json!({"lines":[{"aid":0,"cargo":{"粮食":6}}],"contracts":[],"cash":{"escrow":0}});
        assert!(valid_escrow(&b));
        b["lines"][0]["aid"] = json!(11);
        assert!(!valid_escrow(&b));
        b["lines"][0]["aid"] = json!(10);
        assert!(valid_escrow(&b));
        b["lines"][0]["cargo"]["粮食"] = json!(7);
        assert!(!valid_escrow(&b));
        b["lines"][0]["cargo"]["粮食"] = json!(6);
        b["lines"][0]["contract"] = json!(1);
        assert!(!valid_escrow(&b));
    }

    #[test]
    fn world_clock_accepts_legacy_and_rejects_invalid_rates_and_private_fields() {
        let mut data = snapshot(1000);
        validate(&data).unwrap();
        data["clock"] = json!({"realAt":99,"dayStart":0,"paused":false,"rate":60,"foreground":60,"background":12,"offline":1});
        validate(&data).unwrap();
        for (key, value) in [("rate", json!(0)), ("paused", json!(1)), ("offline", json!(3)),
            ("realAt", json!(-1)), ("city", json!("private"))] {
            let mut broken = data.clone();
            broken["clock"][key] = value;
            assert!(validate(&broken).is_err());
        }
        data["animals"] = json!({
            "next": 3,
            "mount": 1,
            "huntedAt": 100,
            "huntedCount": 1,
            "tamed": [{"id": 1, "kind": "deer", "name": "骡鹿", "nick": "踏雪", "role": "mount", "bond": 40, "at": 500}],
            "livestock": [{"id": 2, "kind": "chicken", "name": "花羽", "born": 0, "fedAt": 500, "mood": 85}]
        });
        validate(&data).unwrap();
        let mut bad_mount = data.clone();
        bad_mount["animals"]["mount"] = json!(2);
        assert!(validate(&bad_mount).is_err());
        let mut dup_id = data.clone();
        dup_id["animals"]["livestock"][0]["id"] = json!(1);
        assert!(validate(&dup_id).is_err());
    }

    fn exchange(path: &std::path::Path, request: Value) -> super::super::delta::Response {
        use std::io::Write;
        use std::process::{Command, Stdio};
        let script = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("resources/companion/sync-server.py");
        let mut child = Command::new("python")
            .args(["-I", "-B", "-X", "utf8", "-c",
                "import json,runpy,sys; sync=runpy.run_path(sys.argv[1])['sync']; print(json.dumps(sync(sys.argv[2],json.load(sys.stdin))))"])
            .arg(script).arg(path).stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
        child
            .stdin
            .take()
            .unwrap()
            .write_all(&serde_json::to_vec(&request).unwrap())
            .unwrap();
        let output = child.wait_with_output().unwrap();
        assert!(output.status.success());
        serde_json::from_slice(&output.stdout).unwrap()
    }

    #[test]
    fn continent_changes_accumulate_across_saves_and_round_trip_after_retry() {
        let dir = tempfile::tempdir().unwrap();
        let service = Service::new(dir.path(), json!({})).unwrap();
        let mut main = service.inner.lock().unwrap().disk.clone();
        let mut request = json!({"protocol":2,"namespace":"parts","device":"main","claim":true,
            "seed":main.document,"base":null,"operations":[],"world":main.world_request(false)});
        let mut initial = exchange(dir.path(), request.clone());
        main.adopt(initial.take_document(None).unwrap(), initial.cursor)
            .unwrap();
        request["base"] = main.sync_base();
        request["seed"] = Value::Null;
        let mut data = snapshot(now());
        data["version"] = json!(3);
        data["nextTrip"] = json!(0);
        data["nextBuild"] = json!(0);
        data["friends"] = json!(vec![0; 24]);
        data["lands"] = json!(vec![json!({"visits":0,"last":0,"cut":0}); 12]);
        data["mapWidth"] = json!(512);
        data["home"] = json!(196608);
        assert!(validate(&data).is_err());
        data["home"] = json!(95994);
        data["surveys"] = json!(-1);
        assert!(validate(&data).is_err());
        data["surveys"] = json!(2);
        data["tracks"] = json!([45,88,99]);
        assert!(validate(&data).is_err());
        data["tracks"] = json!([45,88]);
        data["wild"] = json!(["绿头鸭"]);
        data["society"] = json!({"day":100,"protectedDays":2,"traded":3,
            "homes":vec![0;24],"bonds":vec![0;24],"moving":null,"history":[],
            "counts":[{"people":51,"stores":45,"farms":5,"event":"平年"}]});
        data["society"]["homes"][2] = json!(1);
        assert!(validate(&data).is_err());
        data["society"]["homes"][2] = json!(0);
        data["job"]["route"] = json!([95994, 95995]);
        main.set_world(data.clone()).unwrap();
        request["world"] = main.world_request(true);
        let initial = exchange(dir.path(), request.clone());
        let sent = main.world.clone();
        service
            .accept_world(&mut main, sent.as_ref(), initial.world, true)
            .unwrap();
        let mut watcher = main.clone();
        data["society"]["day"] = json!(101);
        data["society"]["history"] = json!([{"day":101,"text":"丰收"}]);
        data["lands"][7]["visits"] = json!(4);
        main.set_world(data.clone()).unwrap();
        data["beds"][5]["planted"] = json!(7);
        main.set_world(data.clone()).unwrap();
        request["world"] = main.world_request(true);
        let update = &request["world"]["update"];
        assert!(update["data"].get("beds").is_none());
        assert_eq!(update["changes"]["lands"]["7"]["visits"], 4);
        assert_eq!(update["changes"]["beds"]["5"]["planted"], 7);
        let _lost = exchange(dir.path(), request.clone());
        let restarted: Replica =
            serde_json::from_value(serde_json::to_value(main.world.as_ref().unwrap()).unwrap())
                .unwrap();
        request["world"]["update"] = restarted.update();
        assert!(request["world"]["update"].get("changes").is_none());
        let ack = exchange(dir.path(), request.clone());
        let sent = main.world.clone();
        service
            .accept_world(&mut main, sent.as_ref(), ack.world, true)
            .unwrap();
        request["device"] = json!("watcher");
        request["world"] = watcher.world_request(true);
        let reply = exchange(dir.path(), request).world.unwrap();
        assert!(reply.changes.is_some());
        let old = watcher.world.clone();
        service
            .accept_world(&mut watcher, old.as_ref(), Some(reply), false)
            .unwrap();
        assert_eq!(watcher.world.as_ref().unwrap().data, data);
        assert_eq!(watcher.backup(), main.backup());
    }

    #[test]
    fn bundled_endpoint_round_trips_world_separately_from_pet_delta() {
        let dir = tempfile::tempdir().unwrap();
        let service = Service::new(dir.path(), json!({})).unwrap();
        let mut main = service.inner.lock().unwrap().disk.clone();
        let mut spectator = main.clone();
        let mut request = json!({"protocol":2,"namespace":"test","device":"main","claim":true,
            "seed":main.document,"base":null,"operations":[],"world":main.world_request(false)});
        let mut initial = exchange(dir.path(), request.clone());
        assert!(initial.active);
        main.adopt(initial.take_document(None).unwrap(), initial.cursor)
            .unwrap();
        main.set_world(snapshot(now())).unwrap();
        request["base"] = main.sync_base();
        request["seed"] = Value::Null;
        request["world"] = main.world_request(true);
        let _lost_reply = exchange(dir.path(), request.clone());
        let mut ack = exchange(dir.path(), request.clone());
        let doc = ack.take_document(main.delta_base()).unwrap();
        assert_eq!(doc.revision, main.document.revision);
        let sent = main.world.clone();
        service
            .accept_world(&mut main, sent.as_ref(), ack.world, ack.active)
            .unwrap();
        assert_eq!(main.world.as_ref().unwrap().revision, 1);
        assert!(main.world_request(true)["update"].is_null());
        request["device"] = json!("observer");
        request["base"] = Value::Null;
        request["world"] = spectator.world_request(false);
        let reply = exchange(dir.path(), request);
        assert!(!reply.active);
        service
            .accept_world(&mut spectator, None, reply.world, reply.active)
            .unwrap();
        assert_eq!(spectator.backup()["world"], main.backup()["world"]);
    }

    #[test]
    fn world_backup_restores_without_leaking_into_document_or_other_pets() {
        let dir = tempfile::tempdir().unwrap();
        let service = Service::new(dir.path(), json!({})).unwrap();
        let doc = service.status().unwrap()["document"].clone();
        let payload = json!({"petId":doc["petId"],"token":"","data":snapshot(100)});
        let token = service.store_world(&payload).unwrap();
        assert!(service.store_world(&payload).is_err());
        let bundle = service.inner.lock().unwrap().disk.backup();
        assert!(bundle["data"].get("world").is_none());
        assert!(!bundle.to_string().contains(&token));
        let decode = |v: &Value| decode_backup_with_ai_tools(&serde_json::to_vec(v).unwrap());
        let (document, _, world) = decode(&bundle).unwrap();
        let mut bad = bundle.clone();
        bad["world"]["payload"]["data"]["harvest"] = json!(2000);
        assert!(decode(&bad).is_err());
        bad["world"]["payload"]["petId"] = json!("wrong-pet");
        assert!(decode(&bad).is_err());
        let other = tempfile::tempdir().unwrap();
        let restored = Service::new(other.path(), json!({})).unwrap();
        let original = restored.status().unwrap()["document"].clone();
        restored
            .record_with_world("restore", json!({"document":document}), world)
            .unwrap();
        restored.record("restore", json!({"document":doc})).unwrap();
        drop(restored);
        let restored = Service::new(other.path(), json!({})).unwrap();
        assert_eq!(restored.status().unwrap()["world"]["data"], snapshot(100));
        restored
            .record("restore", json!({"document":original}))
            .unwrap();
        assert!(restored.status().unwrap()["world"].is_null());
    }

    #[test]
    fn lease_replay_conflict_and_server_rollback_preserve_progress() {
        let dir = tempfile::tempdir().unwrap();
        let service = Service::new(dir.path(), json!({})).unwrap();
        let doc = service.status().unwrap()["document"].clone();
        let payload = json!({"petId":doc["petId"], "token":"", "data":snapshot(100)});
        {
            let mut state = service.inner.lock().unwrap();
            state.disk.server = Some(Server {
                host: "sync.example.invalid".into(),
                port: 22,
                username: "fixture".into(),
                namespace: "pet".into(),
                fingerprint: String::new(),
            });
            state.active = true;
            state.last_sync = now() - 46000;
        }
        assert!(service.store_world(&payload).is_err());
        service.inner.lock().unwrap().last_sync = now();
        let token = service.store_world(&payload).unwrap();
        drop(service);
        let service = Service::new(dir.path(), json!({})).unwrap();
        let mut next = service.inner.lock().unwrap().disk.clone();
        assert_eq!(next.world_request(true)["update"]["token"], token);
        assert!(next.world_request(false)["update"].is_null());
        let accept = |disk: &mut Disk, rev, key: &str, data: Option<Value>, active| {
            let sent = disk.world.clone();
            service.accept_world(
                disk,
                sent.as_ref(),
                Some(Reply {
                    revision: rev,
                    token: key.into(),
                    data,
                    changes: None,
                }),
                active,
            )
        };
        accept(&mut next, 0, "", None, true).unwrap();
        assert!(next.world_pending());
        accept(&mut next, 1, &token, None, true).unwrap();
        assert!(!next.world_pending());
        assert!(next.world_request(true)["update"].is_null());
        assert!(next.set_world(snapshot(99)).is_err());
        let mut private = snapshot(200);
        private["weather"] = json!({"city":"private"});
        assert!(next.set_world(private).is_err());
        next.set_world(snapshot(200)).unwrap();
        accept(&mut next, 2, "remote", Some(snapshot(300)), false).unwrap();
        assert_eq!(next.world.as_ref().unwrap().data, snapshot(300));
        let backup = std::fs::read(service.root.join("world-conflict.json")).unwrap();
        assert_eq!(
            decode_backup_with_ai_tools(&backup).unwrap().2,
            Some(snapshot(200))
        );
        assert!(accept(&mut next, 1, "older", Some(snapshot(100)), true).is_err());
        assert!(accept(&mut next, 2, "different", None, true).is_err());
        next.detach_world();
        assert_eq!(next.world_request(true)["revision"], 0);
        assert!(next.world_pending());
    }
}
