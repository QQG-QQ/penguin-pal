//! Shared companion state. Optional on old documents; never contains connection profiles.
use crate::companion_sync::{scrub, valid_id};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;

const DAY_MS: u64 = 86_400_000;
const MAX_EXPERIENCES: usize = 96;
const MAX_IMPORTANT_EXPERIENCES: usize = 24;
pub const SCENES: [&str; 3] = ["working", "idle", "after_work"];
const ACTIONS: [&str; 3] = ["wait", "greet", "play"];

pub const EMOTIONS: [&str; 7] = [
    "happy",
    "calm",
    "sweet",
    "heartache",
    "worry",
    "sad",
    "jealous",
];
fn emotions() -> BTreeMap<String, f64> {
    EMOTIONS.iter().map(|s| (s.to_string(), 0.0)).collect()
}

#[derive(Clone, Serialize, Deserialize, PartialEq)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct Config {
    pub interval_minutes: u32,
    pub cooldown_minutes: u32,
    pub daily_limit: u32,
    pub probability: f64,
    pub miss_bonus: f64,
    pub bonus_cap: f64,
    pub quiet_start: u32,
    pub quiet_end: u32,
    pub dry_run: bool,
    pub motive: String,
    pub recent_minutes: u32,
    pub distant_minutes: u32,
    pub memory_half_days: f64,
    pub max_recall: u32,
    pub recall_chars: u32,
    pub facts_max: u32,
    pub daily_memories: u32,
    pub evidence: f64,
    pub freshness_weight: f64,
    pub importance_weight: f64,
    pub emotion_weight: f64,
    pub user_name: String,
    pub pet_name: String,
    pub pronoun: String,
    pub mood_enabled: bool,
    pub inject_mode: String,
    pub confidence: f64,
    pub baseline: f64,
    pub mood_floor: f64,
    pub mood_half_hours: f64,
    pub emotion_half_minutes: f64,
    pub romance: bool,
    pub model: String,
    pub animations: bool,
    pub badge: bool,
}
impl Default for Config {
    fn default() -> Self {
        Self {
            interval_minutes: 30,
            cooldown_minutes: 45,
            daily_limit: 4,
            probability: 60.0,
            miss_bonus: 10.0,
            bonus_cap: 40.0,
            quiet_start: 22,
            quiet_end: 8,
            dry_run: false,
            motive: "围绕共同记忆或近期事情，自然说一两句话，只开一个话题。".into(),
            recent_minutes: 20,
            distant_minutes: 360,
            memory_half_days: 30.0,
            max_recall: 8,
            recall_chars: 1600,
            facts_max: 3,
            daily_memories: 30,
            evidence: 0.25,
            freshness_weight: 0.3,
            importance_weight: 0.2,
            emotion_weight: 0.1,
            user_name: "你".into(),
            pet_name: "企鹅".into(),
            pronoun: "ta".into(),
            mood_enabled: true,
            inject_mode: "event".into(),
            confidence: 60.0,
            baseline: 70.0,
            mood_floor: 0.0,
            mood_half_hours: 12.0,
            emotion_half_minutes: 90.0,
            romance: false,
            model: String::new(),
            animations: true,
            badge: true,
        }
    }
}
fn in_range(n: f64, lo: f64, hi: f64) -> bool {
    n.is_finite() && (lo..=hi).contains(&n)
}
impl Config {
    pub fn valid(&self) -> bool {
        (1..=1440).contains(&self.interval_minutes)
            && self.cooldown_minutes <= 1440
            && (1..=100).contains(&self.daily_limit)
            && self.quiet_start < 24
            && self.quiet_end < 24
            && self.recent_minutes <= 1440
            && self.distant_minutes <= 10080
            && in_range(self.probability, 0.0, 100.0)
            && in_range(self.miss_bonus, 0.0, 100.0)
            && in_range(self.bonus_cap, 0.0, 100.0)
            && in_range(self.memory_half_days, 1.0, 3650.0)
            && (1..=24).contains(&self.max_recall)
            && (200..=12000).contains(&self.recall_chars)
            && self.facts_max <= 24
            && (1..=1000).contains(&self.daily_memories)
            && in_range(self.evidence, 0.0, 1.0)
            && [
                self.freshness_weight,
                self.importance_weight,
                self.emotion_weight,
            ]
            .iter()
            .all(|n| in_range(*n, 0.0, 1.0))
            && [
                self.user_name.as_str(),
                self.pet_name.as_str(),
                self.pronoun.as_str(),
            ]
            .iter()
            .all(|s| !s.trim().is_empty() && s.chars().count() <= 40)
            && self.motive.chars().count() <= 400
            && self.model.chars().count() <= 100
            && ["off", "state", "event"].contains(&self.inject_mode.as_str())
            && in_range(self.confidence, 0.0, 100.0)
            && in_range(self.baseline, 30.0, 100.0)
            && in_range(self.mood_floor, 0.0, self.baseline)
            && in_range(self.mood_half_hours, 1.0, 168.0)
            && in_range(self.emotion_half_minutes, 1.0, 1440.0)
    }
}
#[derive(Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct Version {
    pub text: String,
    pub at: u64,
}
#[derive(Clone, Serialize, Deserialize, PartialEq)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct Meta {
    pub kind: String,
    pub key: String,
    pub importance: f64,
    pub emotion: f64,
    pub tags: Vec<String>,
    pub reinforced_at: u64,
    pub strength: f64,
    pub created_at: u64,
    pub historical: bool,
    pub versions: Vec<Version>,
}
impl Default for Meta {
    fn default() -> Self {
        Self {
            kind: "recent".into(),
            key: String::new(),
            importance: 0.5,
            emotion: 0.0,
            tags: vec![],
            reinforced_at: 0,
            strength: 1.0,
            created_at: 0,
            historical: false,
            versions: vec![],
        }
    }
}
#[derive(Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct Event {
    pub id: String,
    pub at: u64,
    pub source: String,
    pub reason: String,
    pub confidence: f64,
    pub delta: f64,
    pub dims: BTreeMap<String, f64>,
}
#[derive(Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct Decision {
    pub at: u64,
    pub reason: String,
    pub chance: f64,
    pub roll: f64,
    pub next_at: u64,
}
#[derive(Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Experience {
    pub id: String,
    pub at: u64,
    pub scene: String,
    pub action: String,
    pub feedback: i8,
    pub important: bool,
    pub gist: String,
    pub detail: String,
    pub cues: Vec<String>,
}
impl Experience {
    fn valid(&self) -> bool {
        valid_id(&self.id)
            && SCENES.contains(&self.scene.as_str())
            && ((self.action == "none" && self.feedback == 0)
                || (ACTIONS.contains(&self.action.as_str()) && matches!(self.feedback, -1 | 1)))
            && !self.gist.trim().is_empty()
            && self.gist.chars().count() <= 120
            && self.detail.chars().count() <= 160
            && self.cues.len() <= 4
            && self.cues.iter().all(|cue| cue.chars().count() <= 24)
    }
    fn sanitize(&mut self) {
        self.gist = scrub(&self.gist, 120);
        self.detail = scrub(&self.detail, 160);
        for cue in &mut self.cues {
            *cue = scrub(cue, 24);
        }
    }
}

#[derive(Clone, Serialize, Deserialize, PartialEq)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct Brain {
    pub config: Config,
    pub memories: BTreeMap<String, Meta>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub experiences: Vec<Experience>,
    pub emotions: BTreeMap<String, f64>,
    pub emotion_at: u64,
    pub event: Option<Event>,
    pub consumed: String,
    pub consumed_ids: Vec<String>,
    pub injection: String,
    pub injected_at: u64,
    pub timeline: Vec<Event>,
    pub traits: BTreeMap<String, f64>,
    pub traits_at: u64,
    pub decisions: Vec<Decision>,
    pub next_check_at: u64,
    pub misses: u32,
    pub manual: bool,
}
impl Default for Brain {
    fn default() -> Self {
        Self {
            config: Config::default(),
            memories: BTreeMap::new(),
            experiences: Vec::new(),
            emotions: emotions(),
            emotion_at: 0,
            event: None,
            consumed: String::new(),
            consumed_ids: vec![],
            injection: String::new(),
            injected_at: 0,
            timeline: vec![],
            traits: emotions(),
            traits_at: 0,
            decisions: vec![],
            next_check_at: 0,
            misses: 0,
            manual: false,
        }
    }
}
impl Brain {
    pub fn is_default(&self) -> bool {
        self == &Self::default()
    }
    pub fn valid(&self) -> bool {
        self.config.valid()
            && self.experiences.len() <= MAX_EXPERIENCES
            && self.experiences.iter().filter(|event| event.important).count() <= MAX_IMPORTANT_EXPERIENCES
            && self.experiences.iter().enumerate().all(|(index, event)| {
                event.valid() && !self.experiences[..index].iter().any(|old| old.id == event.id)
            })
            && self.timeline.len() <= 200
            && self.decisions.len() <= 60
            && self.emotions.len() == 7
            && EMOTIONS.iter().all(|k| {
                self.emotions
                    .get(*k)
                    .is_some_and(|n| in_range(*n, 0.0, 100.0))
            })
            && self.traits.len() == 7
            && EMOTIONS.iter().all(|k| {
                self.traits
                    .get(*k)
                    .is_some_and(|n| in_range(*n, 0.0, 100.0))
            })
            && self.misses <= 1000
            && self.injection.chars().count() <= 600
            && (self.consumed.is_empty() || valid_id(&self.consumed))
            && self.consumed_ids.len() <= 200
            && self.consumed_ids.iter().all(|s| valid_id(s))
            && self.memories.iter().all(|(id, m)| {
                valid_id(id)
                    && ["preference", "agreement", "recent"].contains(&m.kind.as_str())
                    && m.key.chars().count() <= 60
                    && in_range(m.importance, 0.0, 1.0)
                    && in_range(m.emotion, 0.0, 1.0)
                    && in_range(m.strength, 0.0, 1.0)
                    && m.tags.len() <= 12
                    && m.tags.iter().all(|t| t.chars().count() <= 40)
                    && m.versions.len() <= 8
                    && m.versions.iter().all(|v| v.text.chars().count() <= 2000)
            })
            && self.timeline.iter().chain(self.event.iter()).all(|e| {
                valid_id(&e.id)
                    && e.reason.chars().count() <= 400
                    && ["user", "speak-up", "manual", "decay"].contains(&e.source.as_str())
                    && in_range(e.confidence, 0.0, 100.0)
                    && in_range(e.delta, -10.0, 10.0)
                    && e.dims.len() <= 7
                    && e.dims
                        .iter()
                        .all(|(k, n)| EMOTIONS.contains(&k.as_str()) && in_range(*n, 0.0, 100.0))
            })
            && self.decisions.iter().all(|d| {
                d.reason.chars().count() <= 200
                    && in_range(d.chance, 0.0, 100.0)
                    && in_range(d.roll, 0.0, 100.0)
            })
    }
    pub fn sanitize(&mut self) {
        self.config.user_name = scrub(&self.config.user_name, 40);
        self.config.pet_name = scrub(&self.config.pet_name, 40);
        self.config.pronoun = scrub(&self.config.pronoun, 40);
        self.config.motive = scrub(&self.config.motive, 400);
        self.config.model = scrub(&self.config.model, 100);
        for m in self.memories.values_mut() {
            m.key = scrub(&m.key, 60);
            for t in &mut m.tags {
                *t = scrub(t, 40)
            }
            for v in &mut m.versions {
                v.text = scrub(&v.text, 2000)
            }
        }
        for event in &mut self.experiences {
            event.sanitize();
        }
        for e in self.timeline.iter_mut().chain(self.event.iter_mut()) {
            e.reason = scrub(&e.reason, 400)
        }
        self.injection = scrub(&self.injection, 600);
        for d in &mut self.decisions {
            d.reason = scrub(&d.reason, 200)
        }
    }
    pub fn advance(&mut self, at: u64) {
        self.compact_experiences(at);
        if self.emotion_at == 0 {
            return;
        }
        if self.emotion_at > 0 {
            let minutes = at.saturating_sub(self.emotion_at) as f64 / 60000.0;
            let factor = 0.5_f64.powf(minutes / self.config.emotion_half_minutes);
            for (name, value) in self.emotions.iter_mut() {
                let base = self.traits.get(name).copied().unwrap_or(0.0);
                *value = base + (*value - base) * factor;
            }
        }
        self.emotion_at = at.max(self.emotion_at);
    }

    fn compact_experiences(&mut self, at: u64) {
        for event in &mut self.experiences {
            let days = if event.important { 90 } else { 14 };
            if at.saturating_sub(event.at) >= days * DAY_MS {
                event.detail.clear();
                if !event.important {
                    event.gist = event.gist.chars().take(60).collect();
                    event.cues.truncate(2);
                }
            }
        }
    }

    pub fn merge_experience(&mut self, mut event: Experience, at: u64) -> Result<(), String> {
        if !event.valid() {
            return Err("陪伴经历格式无效。".into());
        }
        event.at = event.at.min(at);
        event.sanitize();
        if !self.experiences.iter().any(|old| old.id == event.id) {
            self.experiences.push(event);
            self.experiences.sort_by(|a, b| {
                (b.important, b.at, &b.id).cmp(&(a.important, a.at, &a.id))
            });
            let mut important = 0;
            self.experiences.retain(|event| {
                important += usize::from(event.important);
                !event.important || important <= MAX_IMPORTANT_EXPERIENCES
            });
            self.experiences.truncate(MAX_EXPERIENCES);
        }
        self.compact_experiences(at);
        Ok(())
    }

    pub fn reflections(&self) -> Vec<Reflection<'_>> {
        let mut rows = Vec::new();
        for scene in SCENES {
            for action in ACTIONS {
                let events = self.experiences.iter().filter(|e| {
                    e.scene == scene && e.action == action && matches!(e.feedback, -1 | 1)
                });
                // Storage prioritizes important events. For simultaneous feedback, prefer caution.
                let Some(last) = events.clone().max_by_key(|e| (e.at, -e.feedback, &e.id)) else {
                    continue;
                };
                let previous = events.clone().filter(|e| e.feedback != last.feedback)
                    .max_by_key(|e| (e.at, &e.id));
                let count = events.filter(|e| e.feedback == last.feedback && previous.is_none_or(|old| {
                    e.at > old.at || (last.feedback < 0 && e.at == old.at)
                })).count();
                rows.push(Reflection {
                    scene, action, count,
                    stance: if last.feedback < 0 { "avoid" } else if count >= 2 { "supported" } else { "tentative" },
                    evidence: &last.id, previous: previous.map(|e| e.id.as_str()),
                });
            }
        }
        rows
    }

    pub fn habits(&self) -> BTreeMap<&'static str, &'static str> {
        learned_habits(&self.reflections())
    }
}

#[derive(Serialize)]
pub struct Reflection<'a> {
    scene: &'static str,
    action: &'static str,
    stance: &'static str,
    count: usize,
    evidence: &'a str,
    previous: Option<&'a str>,
}

pub fn learned_habits(rows: &[Reflection<'_>]) -> BTreeMap<&'static str, &'static str> {
    let mut habits = BTreeMap::new();
    for scene in SCENES {
        let supported = rows.iter().filter(|r| r.scene == scene && r.stance == "supported");
        if let Some(best) = supported.max_by_key(|r| (r.count, r.action == "wait", r.action)) {
            habits.insert(scene, best.action);
        }
    }
    habits
}

pub(crate) fn learn_experience(doc: &mut Value, source: &Value, candidate: &Value, at: u64) -> Result<(), String> {
    let Some(quote) = candidate["quote"].as_str() else { return Ok(()) };
    let mut record = candidate.clone();
    let Some(fields) = record.as_object_mut() else { return Ok(()) };
    fields.remove("quote");
    fields.insert("detail".into(), json!(quote));
    fields.insert("id".into(), source["id"].clone());
    fields.insert("at".into(), json!(source["at"].as_u64().unwrap_or(at).min(at)));
    let Ok(event) = serde_json::from_value::<Experience>(record) else { return Ok(()) };
    if !event.valid() || quote.trim().chars().count() < 2
        || !source["text"].as_str().is_some_and(|body| body.contains(quote)) {
        return Ok(());
    }
    let mut brain = load_at(doc, at)?;
    brain.merge_experience(event, at)?;
    save(doc, brain)
}
pub fn load(doc: &Value) -> Result<Brain, String> {
    load_at(doc, chrono::Utc::now().timestamp_millis().max(0) as u64)
}
pub(crate) fn load_at(doc: &Value, at: u64) -> Result<Brain, String> {
    let mut brain: Brain = serde_json::from_value(doc.get("brain").cloned().unwrap_or_else(|| json!({})))
        .map_err(|_| String::from("陪伴扩展数据无效。"))?;
    brain.sanitize();
    let traits = derive_traits(doc, &brain);
    brain.traits = traits.clone();
    if brain.emotions.values().all(|value| *value <= 0.01) {
        brain.emotions = traits;
    }
    brain.advance(at);
    Ok(brain)
}

/// 由性格模板、记忆体量和历史情绪沉淀出七维基线。
/// 由记忆、亲近度与近期情绪推断当前性格倾向，并给出主动性与回复长度系数。
#[derive(Clone, Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tendency {
    pub label: String,
    pub name: String,
    pub warmth: f64,
    pub stress: f64,
    pub proactive: f64,
    pub brief: f64,
}

pub fn tendency(doc: &Value, brain: &Brain) -> Tendency {
    let now = chrono::Utc::now().timestamp_millis().max(0) as u64;
    let memories = doc["memories"]
        .as_array()
        .map(|list| list.iter().filter(|m| m["deleted"] != true).count())
        .unwrap_or(0) as f64;
    let agreements = brain
        .memories
        .values()
        .filter(|meta| meta.kind == "agreement")
        .count() as f64;
    let conversations = doc["conversations"].as_array().cloned().unwrap_or_default();
    let pet_session = crate::companion_social::pet_session("");
    let recent = conversations
        .iter()
        .filter(|m| m["session"] == pet_session
            && now.saturating_sub(m["at"].as_u64().unwrap_or(0)) <= 7 * DAY_MS)
        .count() as f64;
    let affection = doc["pet"]["affection"].as_f64().unwrap_or(0.0);
    let baseline = brain.config.baseline.max(1.0);
    let mood = doc["pet"]["mood"].as_f64().unwrap_or(baseline);
    let mut negative = 0.0;
    let mut positive = 0.0;
    let events: Vec<&Event> = brain.timeline.iter().rev().take(60).collect();
    for event in &events {
        negative += event.dims.get("worry").copied().unwrap_or(0.0)
            + event.dims.get("sad").copied().unwrap_or(0.0)
            + event.dims.get("heartache").copied().unwrap_or(0.0);
        positive += event.dims.get("happy").copied().unwrap_or(0.0)
            + event.dims.get("sweet").copied().unwrap_or(0.0)
            + event.dims.get("calm").copied().unwrap_or(0.0);
    }
    let count = events.len().max(1) as f64;
    let neg = (negative / count / 100.0).clamp(0.0, 1.0);
    let _ = positive;
    let warmth = ((memories / 300.0) * 0.3
        + (agreements / 20.0) * 0.2
        + (affection / 100.0) * 0.3
        + (recent / 30.0) * 0.2)
        .clamp(0.0, 1.0);
    let stress = (neg * 0.7 + ((baseline - mood).max(0.0) / baseline) * 0.3).clamp(0.0, 1.0);
    let (label, name, proactive, brief) = if stress >= 0.5 && warmth < 0.5 {
        ("quiet", "安静", 0.6, 0.7)
    } else if stress >= 0.5 {
        ("withdrawn", "低落", 0.45, 0.6)
    } else if warmth >= 0.65 {
        ("clingy", "依恋", 1.3, 1.15)
    } else if warmth >= 0.45 {
        ("warm", "亲近", 1.15, 1.05)
    } else {
        ("gentle", "温和", 1.0, 1.0)
    };
    let habit_bias: f64 = brain.habits().values()
        .map(|action| if *action == "wait" { -0.05 } else { 0.05 })
        .sum();
    let [calm, happy] = viewing_bias(doc, brain);
    let [world_calm, world_happy, _] = world_bias(doc, brain);
    let interest = ((happy + world_happy) - (calm + world_calm)) / 100.0;
    Tendency {
        label: label.into(),
        name: name.into(),
        warmth: (warmth * 100.0).round() / 100.0,
        stress: (stress * 100.0).round() / 100.0,
        proactive: proactive * (1.0 + habit_bias + interest),
        brief: brief * (1.0 + habit_bias),
    }
}

fn viewing_bias(doc: &Value, brain: &Brain) -> [f64; 2] {
    let mut bias = [0.0_f64; 2];
    if !brain.config.mood_enabled { return bias; }
    let mut judged = std::collections::BTreeSet::new();
    for row in doc["moodHistory"].as_array().into_iter().flatten().rev().take(40) {
        let Some(reason) = row["reason"].as_str().and_then(|s| s.strip_prefix("B站片段 · ")) else {
            continue;
        };
        let mut parts = reason.split(" · ");
        let (topic, pace, feeling) = (parts.next(), parts.next(), parts.next());
        if feeling == Some("不感兴趣") { continue; }
        let (stance, stage) = (parts.next(), parts.next());
        if stance.is_some() && !judged.insert(topic) { continue; }
        let weight = match stage {
            Some("稳定倾向") => 0.75,
            Some("再次印证") => 0.5,
            _ => 0.25,
        };
        match (stance, pace) {
            (Some("静心观察"), _) | (None, Some("舒缓")) => bias[0] += weight,
            (Some("主动探索" | "分享快乐"), _) | (None, Some("轻快")) => bias[1] += weight,
            _ => {}
        }
    }
    bias.map(|v| v.min(2.0))
}

pub fn world_bias(doc: &Value, brain: &Brain) -> [f64; 3] {
    let mut bias = [0.0_f64; 3];
    if !brain.config.mood_enabled {
        return bias;
    }
    for row in doc["moodHistory"].as_array().into_iter().flatten().rev().take(40) {
        let Some(reason) = row["reason"].as_str().and_then(|s| s.strip_prefix("小世界 · ")) else {
            continue;
        };
        let mut parts = reason.split(" · ");
        let first = parts.next();
        let tone = parts.next();
        match tone {
            Some("舒缓") => bias[0] += 0.35,
            Some("轻快") => bias[1] += 0.35,
            Some("波折") => bias[2] += 0.25,
            None if first.is_some_and(|s| s.contains("建好了")) => bias[1] += 0.35,
            _ => {}
        }
    }
    [bias[0].min(2.5), bias[1].min(2.5), bias[2].min(1.2)]
}

pub fn derive_traits(doc: &Value, brain: &Brain) -> BTreeMap<String, f64> {
    let personality = doc["pet"]["personality"].as_str().unwrap_or("gentle");
    let template: [(&str, f64); 7] = match personality {
        "cheerful" | "happy" => [("happy", 42.0), ("calm", 22.0), ("sweet", 14.0), ("heartache", 5.0), ("worry", 8.0), ("sad", 4.0), ("jealous", 5.0)],
        "tsundere" => [("happy", 20.0), ("calm", 18.0), ("sweet", 10.0), ("heartache", 8.0), ("worry", 6.0), ("sad", 4.0), ("jealous", 18.0)],
        _ => [("happy", 30.0), ("calm", 36.0), ("sweet", 12.0), ("heartache", 8.0), ("worry", 10.0), ("sad", 6.0), ("jealous", 5.0)],
    };
    let memories = doc["memories"].as_array().map(|list| list.len()).unwrap_or(0) as f64;
    let volume = (memories / 60.0).min(10.0);
    let mut history: BTreeMap<&str, (f64, f64)> = BTreeMap::new();
    for event in brain.timeline.iter().rev().take(60) {
        for (key, value) in event.dims.iter() {
            let entry = history.entry(match key.as_str() {
                "happy" => "happy",
                "calm" => "calm",
                "sweet" => "sweet",
                "heartache" => "heartache",
                "worry" => "worry",
                "sad" => "sad",
                "jealous" => "jealous",
                _ => continue,
            }).or_insert((0.0, 0.0));
            entry.0 += *value;
            entry.1 += 1.0;
        }
    }
    let habits = brain.habits();
    let viewing = viewing_bias(doc, brain);
    let world = world_bias(doc, brain);
    let quiet_habits = habits.values().filter(|action| **action == "wait").count();
    let mut traits = emotions();
    for (name, base) in template {
        let average = history.get(name).map(|(sum, count)| sum / count.max(1.0)).unwrap_or(base);
        let mut value = base * 0.7 + average * 0.3;
        if name == "calm" {
            value += viewing[0] + world[0] + volume * 0.6 + quiet_habits as f64 * 2.0;
        } else if name == "happy" {
            value += (habits.len() - quiet_habits) as f64 * 2.0;
            value += viewing[1] + world[1] + volume * 0.6;
        } else if name == "worry" {
            value += world[2];
        }
        if !brain.config.romance && matches!(name, "sweet" | "jealous") {
            value = 0.0;
        }
        traits.insert(name.to_string(), (value.clamp(0.0, 100.0) * 10.0).round() / 10.0);
    }
    traits
}
fn save(doc: &mut Value, mut brain: Brain) -> Result<(), String> {
    brain.sanitize();
    if !brain.valid() {
        return Err("陪伴参数或记录超过限制。".into());
    }
    doc["brain"] = serde_json::to_value(brain).unwrap();
    Ok(())
}

pub fn remember(
    doc: &mut Value,
    id: &str,
    memory: &Value,
    old: Option<&Value>,
    source_at: u64,
    at: u64,
    historical: bool,
) -> Result<bool, String> {
    let mut brain = load_at(doc, at)?;
    if memory.get("tags").is_some_and(|v| {
        v.as_array().is_none_or(|a| {
            a.len() > 12
                || a.iter()
                    .any(|t| t.as_str().is_none_or(|s| s.chars().count() > 40))
        })
    }) || ["importance", "emotion"].iter().any(|k| {
        memory
            .get(*k)
            .is_some_and(|v| v.as_f64().is_none_or(|n| !in_range(n, 0.0, 1.0)))
    }) {
        return Err("记忆属性无效。".into());
    }
    if !historical
        && !brain.memories.contains_key(id)
        && brain
            .memories
            .values()
            .filter(|m| !m.historical && m.created_at / 86400000 == at / 86400000)
            .count()
            >= brain.config.daily_memories as usize
    {
        return Ok(false);
    }
    let meta = brain.memories.entry(id.into()).or_default();
    if let Some(old) = old {
        let body = old["text"].as_str().unwrap_or("");
        if body.lines().next().is_some_and(|s| {
            let label = match memory["kind"].as_str().unwrap_or("") {
                "preference" => "喜好",
                "agreement" => "约定",
                _ => "近况",
            };
            s == format!("【{label}】{}", memory["text"].as_str().unwrap_or(""))
        }) {
            let anchor = if meta.reinforced_at == 0 {
                old["at"].as_u64().unwrap_or(source_at)
            } else {
                meta.reinforced_at
            };
            let age = source_at.saturating_sub(anchor) as f64 / 86400000.0;
            let current = meta.strength
                * 0.5_f64
                    .powf(age / (brain.config.memory_half_days * (1.0 + 2.0 * meta.importance)));
            meta.strength = current + 0.2 * (1.0 - current);
        } else {
            meta.versions.push(Version {
                text: body.into(),
                at: old["at"].as_u64().unwrap_or(0),
            });
            if meta.versions.len() > 8 {
                meta.versions.remove(0);
            }
            meta.strength = 1.0;
        }
    }
    meta.kind = memory["kind"].as_str().unwrap_or("recent").into();
    meta.key = scrub(memory["key"].as_str().unwrap_or(""), 60);
    meta.importance = memory["importance"].as_f64().unwrap_or(0.5);
    meta.emotion = memory["emotion"].as_f64().unwrap_or(0.0);
    meta.tags = memory["tags"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(Value::as_str)
                .map(|s| scrub(s, 40))
                .collect()
        })
        .unwrap_or_default();
    meta.reinforced_at = source_at;
    if meta.created_at == 0 {
        meta.created_at = at;
        meta.historical = historical;
    }
    save(doc, brain)?;
    Ok(true)
}
pub fn mood(doc: &mut Value, data: &Value, id: &str, at: u64, source: &str) -> Result<(), String> {
    let mut brain = load_at(doc, at)?;
    if !brain.config.mood_enabled {
        return Ok(());
    }
    brain.advance(at);
    brain.emotion_at = at;
    let delta = data["delta"]
        .as_f64()
        .filter(|n| in_range(*n, -3.0, 3.0))
        .ok_or("心情变化无效。")?;
    let confidence = match data.get("confidence") {
        Some(v) => v.as_f64().ok_or("心情可信度无效。")?,
        None => 70.0,
    };
    if !in_range(confidence, 0.0, 100.0) {
        return Err("心情可信度无效。".into());
    }
    let mut changed = delta != 0.0;
    if let Some(dims) = data.get("dims") {
        let dims = dims.as_object().ok_or("情绪维度无效。")?;
        if dims
            .iter()
            .any(|(k, v)| !EMOTIONS.contains(&k.as_str()) || v.as_f64().is_none())
        {
            return Err("情绪维度无效。".into());
        }
    }
    for name in EMOTIONS {
        let n = data["dims"][name].as_f64().unwrap_or(0.0);
        if !in_range(n, -6.0, 6.0) {
            return Err("情绪变化无效。".into());
        }
        if !brain.config.romance && ["sweet", "jealous"].contains(&name) {
            continue;
        }
        changed |= n != 0.0;
        let v = brain.emotions.get_mut(name).unwrap();
        *v = (*v + n).clamp(0.0, 100.0);
    }
    if !changed {
        return Ok(());
    }
    let reason = scrub(data["reason"].as_str().unwrap_or(""), 160);
    let quote = scrub(data["quote"].as_str().unwrap_or(""), 160);
    let reason = if quote.is_empty() {
        reason
    } else {
        format!("{reason}；依据：「{quote}」")
    };
    let value = (doc["pet"]["mood"].as_f64().unwrap_or(brain.config.baseline) + delta)
        .clamp(brain.config.mood_floor, 100.0);
    doc["pet"]["mood"] = json!(value);
    doc["pet"]["moodReason"] = json!(reason);
    doc["pet"]["moodAt"] = json!(at);
    let event = Event {
        id: id.into(),
        at,
        source: source.into(),
        reason: reason.clone(),
        confidence,
        delta,
        dims: brain.emotions.clone(),
    };
    brain.event = Some(event.clone());
    brain.timeline.push(event);
    if brain.timeline.len() > 200 {
        brain.timeline.remove(0);
    }
    let list = doc["moodHistory"].as_array_mut().ok_or("缺少心情记录。")?;
    list.push(json!({"id":id,"value":value,"reason":reason,"at":at}));
    if list.len() > 200 {
        list.remove(0);
    }
    save(doc, brain)
}
pub fn apply(doc: &mut Value, data: &Value, id: &str, at: u64) -> Result<(), String> {
    let mut brain = load_at(doc, at)?;
    match data["type"].as_str().unwrap_or("") {
        "mergeExperience" => {
            let event: Experience = serde_json::from_value(data["event"].clone())
                .map_err(|_| "陪伴经历格式无效。")?;
            brain.merge_experience(event, at)?;
        }
        "settings" => {
            let mut cfg = serde_json::to_value(&brain.config).unwrap();
            let patch = data["config"].as_object().ok_or("设置无效。")?;
            for (k, v) in patch {
                if cfg.get(k).is_none() {
                    return Err("未知的陪伴设置。".into());
                }
                cfg[k] = v.clone();
            }
            brain.config = serde_json::from_value(cfg).map_err(|_| "陪伴参数格式无效。")?;
            brain.next_check_at = 0;
            if !brain.config.romance {
                for k in ["sweet", "jealous"] {
                    brain.emotions.insert(k.into(), 0.0);
                    brain.traits.insert(k.into(), 0.0);
                }
            }
        }
        "consume" => {
            if brain.timeline.iter().any(|e| data["eventId"] == e.id)
                && !brain.consumed_ids.iter().any(|id| data["eventId"] == *id)
            {
                brain.consumed = data["eventId"].as_str().unwrap_or("").into();
                brain.consumed_ids.push(brain.consumed.clone());
                if brain.consumed_ids.len() > 200 {
                    brain.consumed_ids.remove(0);
                }
                brain.injection = scrub(data["text"].as_str().unwrap_or(""), 600);
                brain.injected_at = at;
            }
        }
        "mergeMeta" => {
            let key = data["id"]
                .as_str()
                .filter(|s| valid_id(s))
                .ok_or("记忆标识无效。")?;
            if !brain.memories.contains_key(key)
                && doc["memories"].as_array().is_some_and(|a| {
                    a.iter().any(|m| {
                        m["id"] == key && m["text"] == data["expected"] && m["deleted"] != true
                    })
                })
            {
                let meta: Meta =
                    serde_json::from_value(data["meta"].clone()).map_err(|_| "记忆元数据无效。")?;
                brain.memories.insert(key.into(), meta);
            }
        }
        "decision" => {
            if at < brain.next_check_at {
                return Ok(());
            }
            let chance = data["chance"].as_f64().unwrap_or(0.0);
            let roll = data["roll"].as_f64().unwrap_or(0.0);
            brain.next_check_at = at + brain.config.interval_minutes as u64 * 60000;
            brain.misses = if roll < chance {
                0
            } else {
                (brain.misses + 1).min(1000)
            };
            brain.decisions.push(Decision {
                at,
                reason: scrub(data["reason"].as_str().unwrap_or(""), 200),
                chance,
                roll,
                next_at: brain.next_check_at,
            });
            if brain.decisions.len() > 60 {
                brain.decisions.remove(0);
            }
        }
        "log" => {
            brain.decisions.push(Decision {
                at,
                reason: scrub(data["reason"].as_str().unwrap_or(""), 200),
                ..Default::default()
            });
            if brain.decisions.len() > 60 {
                brain.decisions.remove(0);
            }
        }
        "resetMood" => {
            doc["pet"]["mood"] = json!(brain.config.baseline);
            doc["pet"]["moodReason"] = json!("已重置到平稳心情");
            doc["pet"]["moodAt"] = json!(at);
            doc["moodHistory"] = json!([]);
            brain.emotions = emotions();
            brain.emotion_at = at;
            brain.event = None;
            brain.timeline.clear();
            brain.consumed.clear();
            brain.consumed_ids.clear();
            brain.injection.clear();
        }
        "editMemory" | "undoMemory" => {
            let key = data["id"]
                .as_str()
                .filter(|s| valid_id(s))
                .ok_or("记忆标识无效。")?;
            let item = doc["memories"]
                .as_array_mut()
                .ok_or("缺少记忆。")?
                .iter_mut()
                .find(|m| m["id"] == key && m["deleted"] != true)
                .ok_or("记忆已遗忘或不存在。")?;
            if data["expected"] != item["text"] {
                return Err("记忆已在另一台设备更新，请刷新后重试。".into());
            }
            let meta = brain.memories.entry(key.into()).or_default();
            if data["type"] == "undoMemory" {
                let previous = meta.versions.pop().ok_or("没有可恢复的旧版本。")?;
                item["text"] = json!(previous.text);
                item["at"] = json!(previous.at);
            } else {
                let mut update = serde_json::to_value(&*meta).unwrap();
                for name in ["importance", "emotion", "tags", "key", "kind"] {
                    if let Some(v) = data.get(name) {
                        update[name] = v.clone();
                    }
                }
                *meta = serde_json::from_value(update).map_err(|_| "记忆属性无效。")?;
            }
        }
        _ => return Err("不支持的陪伴扩展操作。".into()),
    }
    let _ = id;
    save(doc, brain)
}

#[cfg(test)]
mod trait_tests {
    use super::{Brain, Experience, DAY_MS};
    use serde_json::json;

    #[test]
    fn newer_feedback_revises_only_the_matching_habit() {
        let mut brain = Brain::default();
        let event = |id: &str, at, feedback, scene: &str| Experience {
            id: id.into(), at, scene: scene.into(), action: "play".into(), feedback,
            important: at == 1, gist: "一起玩".into(), detail: String::new(), cues: vec![],
        };
        for scene in ["idle", "working"] {
            for i in 1..=4 {
                brain.merge_experience(event(&format!("{scene}-{i}"), i, 1, scene), 10).unwrap();
            }
        }
        brain.merge_experience(event("no", 5, -1, "working"), 10).unwrap();
        brain.merge_experience(event("late", 5, 1, "working"), 10).unwrap();
        let rows = brain.reflections();
        let changed = rows.iter().find(|r| r.scene == "working").unwrap();
        assert_eq!(changed.stance, "avoid");
        assert_eq!(changed.evidence, "no");
        assert_eq!(brain.habits().get("idle"), Some(&"play"));
        assert!(!brain.habits().contains_key("working"));
        for _ in 0..2 {
            brain.merge_experience(event("again", 6, 1, "working"), 10).unwrap();
        }
        assert!(!brain.habits().contains_key("working"));
        brain.merge_experience(event("confirmed", 7, 1, "working"), 10).unwrap();
        brain.advance(200 * DAY_MS);
        brain.experiences.reverse();
        let restored: Brain = serde_json::from_value(json!(brain)).unwrap();
        assert_eq!(restored.habits().get("working"), Some(&"play"));
        assert_eq!(restored.reflections()[0].previous, Some("no"));
    }

    #[test]
    fn experiences_lose_details_but_keep_distinct_learned_habits() {
        let start = 30 * DAY_MS;
        let mut quiet = Brain::default();
        let mut playful = Brain::default();
        for (brain, action) in [(&mut quiet, "wait"), (&mut playful, "play")] {
            let first = Experience {
                id: "first".into(), at: start, scene: "idle".into(), action: action.into(),
                feedback: 1, important: false, gist: "一起等测试完成".into(),
                detail: "在下午等了一次测试".into(), cues: vec!["测试".into()],
            };
            brain.merge_experience(first.clone(), start).unwrap();
            brain.merge_experience(first.clone(), start + 1).unwrap();
            assert!(brain.habits().is_empty(), "replay must not count as a second experience");
            brain.merge_experience(Experience { id: "second".into(), ..first.clone() }, start).unwrap();
            brain.merge_experience(Experience { id: "highlight".into(), action: "none".into(), feedback: 0, important: true, ..first }, start).unwrap();
            brain.advance(start + 30 * DAY_MS);
            assert_eq!(brain.habits().get("idle"), Some(&action));
            assert!(!brain.habits().contains_key("working"));
            assert!(brain.experiences.iter().filter(|event| !event.important).all(|event| event.detail.is_empty()));
            assert!(!brain.experiences[0].detail.is_empty());
        }

        let correction = Experience { id: "correction".into(), at: start + 30 * DAY_MS, feedback: -1, ..quiet.experiences[1].clone() };
        quiet.merge_experience(correction, start + 30 * DAY_MS).unwrap();
        assert!(!quiet.habits().contains_key("idle"));
        assert_eq!(playful.habits().get("idle"), Some(&"play"));

        let highlight = playful.experiences[0].clone();
        for index in 0..30 {
            playful.merge_experience(Experience { id: format!("marked-{index}"), ..highlight.clone() }, start + 30 * DAY_MS).unwrap();
        }
        assert_eq!(playful.experiences.iter().filter(|event| event.important).count(), 24);
        assert_eq!(playful.habits().get("idle"), Some(&"play"));
    }

    #[test]
    fn revised_view_replaces_old_bias_without_overwriting_habits() {
        let mut doc = json!({"moodHistory":[
            {"reason":"B站片段 · 动物 · 轻快 · 喜欢 · 静心观察 · 稳定倾向 · BV0000000001"}
        ]});
        let brain=Brain::default();
        assert_eq!(super::viewing_bias(&doc,&brain),[0.75,0.0]);
        let before=super::tendency(&doc,&brain);
        doc["moodHistory"].as_array_mut().unwrap().push(json!({
            "reason":"B站片段 · 动物 · 舒缓 · 喜欢 · 主动探索 · 修正看法 · BV0000000002"
        }));
        assert_eq!(super::viewing_bias(&doc,&brain),[0.0,0.25]);
        assert!(super::tendency(&doc,&brain).proactive>before.proactive);
        assert!(brain.habits().is_empty());
    }

    #[test]
    fn viewing_only_nudges_the_matching_trait_and_respects_mood_settings() {
        let mut brain = Brain::default();
        let base = super::derive_traits(&json!({}), &brain);
        let mut doc = json!({"moodHistory":vec![json!({"reason":"B站片段 · 动物 · 舒缓"}); 20]});
        let traits = super::derive_traits(&doc, &brain);
        assert_eq!(traits["calm"], base["calm"] + 2.0);
        assert_eq!(traits["happy"], base["happy"]);
        doc["moodHistory"][0]["reason"] = json!("B站片段 · 动画 · 轻快");
        assert!(super::derive_traits(&doc, &brain)["happy"] > base["happy"]);
        brain.config.mood_enabled = false;
        assert_eq!(super::derive_traits(&doc, &brain), base);
    }

    #[test]
    fn traits_form_baseline() {
        let doc = json!({
            "pet": {"personality": "gentle"},
            "memories": [{"id": "a", "text": "喜欢咖啡"}, {"id": "b", "text": "喜欢猫"}],
            "brain": {}
        });
        let brain = super::load(&doc).unwrap();
        assert!(brain.emotions.values().any(|value| *value > 5.0), "{:?}", brain.emotions);
        assert!(brain.traits["calm"] >= 30.0, "{:?}", brain.traits);
        assert_eq!(brain.traits["sweet"], 0.0);
    }
    #[test]
    fn logical_clock_and_legacy_defaults_keep_traits_bounded() {
        let mut brain = super::Brain::default();
        brain.emotions.insert("happy".into(), 50.0);
        brain.emotion_at = 1000;
        let mut wire = serde_json::to_value(&brain).unwrap();
        wire.as_object_mut().unwrap().remove("traits");
        wire.as_object_mut().unwrap().remove("traitsAt");
        let legacy: super::Brain = serde_json::from_value(wire.clone()).unwrap();
        assert!(legacy.valid());
        let doc = json!({"pet":{"personality":"gentle"},"memories":[],"brain":wire});
        let loaded = super::load_at(&doc, 1000 + 90 * 60000).unwrap();
        assert_eq!(loaded.emotions["happy"], 40.0);
        assert_eq!(loaded.emotion_at, 1000 + 90 * 60000);
        let earlier = super::load_at(&doc, 0).unwrap();
        assert_eq!(earlier.emotions["happy"], 50.0);
        assert_eq!(earlier.emotion_at, 1000);
        for invalid in [f64::NAN, f64::INFINITY, -1.0, 101.0] {
            brain.traits.insert("happy".into(), invalid);
            assert!(!brain.valid());
        }
        brain.traits.insert("happy".into(), 100.0);
        assert!(brain.valid());
        brain.traits.remove("calm");
        assert!(!brain.valid());
    }
    #[test]
    fn disabling_romance_does_not_restore_old_traits_during_decay() {
        let mut doc = json!({"pet":{"personality":"gentle"},"memories":[]});
        super::apply(&mut doc, &json!({"type":"settings","config":{"romance":true}}), "on", 1000).unwrap();
        super::apply(&mut doc, &json!({"type":"settings","config":{"romance":false}}), "off", 1000).unwrap();
        let mut brain: super::Brain = serde_json::from_value(doc["brain"].clone()).unwrap();
        brain.emotion_at = 1000;
        brain.advance(1000 + 90 * 60000);
        for key in ["sweet", "jealous"] {
            assert_eq!(brain.traits[key], 0.0);
            assert_eq!(brain.emotions[key], 0.0);
        }
    }
    #[test]
    fn world_imprints_gently_bias_traits_and_respect_caps_and_mood_toggle() {
        let base_doc = json!({"pet":{"personality":"gentle","mood":70.0},"memories":[],"moodHistory":[],"brain":{}});
        let base = super::load(&base_doc).unwrap();
        let base_tendency = super::tendency(&base_doc, &base);
        let mut history = Vec::new();
        for i in 0..12 {
            history.push(json!({"id":format!("c{i}"),"value":70.5,"reason":"小世界 · 垂钓 · 舒缓 · 河边钓到鲜鱼","at":1000+i}));
            history.push(json!({"id":format!("h{i}"),"value":71.0,"reason":"小世界 · 建造 · 轻快 · 我自己建好了木屋","at":2000+i}));
            history.push(json!({"id":format!("w{i}"),"value":70.0,"reason":"小世界 · 见闻 · 波折 · 雷雨挡路退票","at":3000+i}));
        }
        let world_doc = json!({"pet":{"personality":"gentle","mood":70.0},"memories":[],"moodHistory":history,"brain":{}});
        let loaded = super::load(&world_doc).unwrap();
        let bias = super::world_bias(&world_doc, &loaded);
        assert_eq!(bias, [2.5, 2.5, 1.2]);
        assert!((loaded.traits["calm"] - (base.traits["calm"] + 2.5)).abs() < 0.11);
        assert!((loaded.traits["happy"] - (base.traits["happy"] + 2.5)).abs() < 0.11);
        assert!((loaded.traits["worry"] - (base.traits["worry"] + 1.2)).abs() < 0.11);
        let legacy_doc = json!({
            "pet":{"personality":"gentle","mood":70.0},
            "memories":[],
            "moodHistory":[{"id":"old","value":70.5,"reason":"小世界 · 我自己建好了木屋。","at":100}],
            "brain":{}
        });
        let legacy_brain = super::load(&legacy_doc).unwrap();
        assert_eq!(super::world_bias(&legacy_doc, &legacy_brain), [0.0, 0.35, 0.0]);
        assert!(super::tendency(&legacy_doc, &legacy_brain).proactive > base_tendency.proactive);
        let disabled_doc = json!({
            "pet":{"personality":"gentle","mood":70.0},
            "memories":[],
            "moodHistory":[{"id":"d1","value":70.5,"reason":"小世界 · 建造 · 轻快 · 我自己建好了木屋","at":100}],
            "brain":{"config":{"moodEnabled":false}}
        });
        let disabled_brain = super::load(&disabled_doc).unwrap();
        assert_eq!(super::world_bias(&disabled_doc, &disabled_brain), [0.0, 0.0, 0.0]);
    }
}
