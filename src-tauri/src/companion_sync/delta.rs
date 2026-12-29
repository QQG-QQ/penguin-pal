use super::{valid_id, Document};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::BTreeMap;

const INVALID_DELTA: &str = "服务器差量格式无效；已保留本机缓存。";

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Cursor {
    generation: String,
    sequence: u64,
}

impl Cursor {
    pub(super) fn valid(&self) -> bool {
        valid_id(&self.generation) && self.sequence <= i64::MAX as u64
    }
}

type Entries = BTreeMap<String, Vec<Value>>;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Response {
    pub cursor: Cursor,
    pub world: Option<super::world::Reply>,
    document: Option<Document>,
    changes: Option<BTreeMap<String, Entries>>,
    pub acknowledged: Vec<String>,
    pub active: bool,
}

impl Response {
    pub(super) fn take_document(
        &mut self,
        base: Option<(&Cursor, &Document)>,
    ) -> Result<Document, String> {
        if !self.cursor.valid() || base.is_some_and(|(cursor, _)| {
            self.cursor.generation == cursor.generation && self.cursor.sequence < cursor.sequence
        }) {
            return Err(INVALID_DELTA.into());
        }
        let document = match (self.document.take(), self.changes.take(), base) {
            (Some(document), None, _) => document,
            (None, Some(changes), Some((cursor, document)))
                if cursor.generation == self.cursor.generation
                    && (cursor.sequence == self.cursor.sequence) == changes.is_empty() =>
            {
                if changes.is_empty() {
                    document.clone()
                } else {
                    apply_changes(document, changes)?
                }
            }
            _ => return Err(INVALID_DELTA.into()),
        };
        document.validate()?;
        Ok(document)
    }
}

fn apply_changes(document: &Document, changes: BTreeMap<String, Entries>) -> Result<Document, String> {
    let mut value = serde_json::to_value(document).map_err(|_| INVALID_DELTA)?;
    for (section, entries) in changes {
        let object = value.as_object_mut().ok_or(INVALID_DELTA)?;
        match section.as_str() {
            "document" => {
                if entries.keys().any(|key| {
                    matches!(key.as_str(), "brain" | "memories" | "conversations" | "moodHistory")
                }) {
                    return Err(INVALID_DELTA.into());
                }
                patch_object(object, entries)?;
            }
            "memories" | "conversations" | "moodHistory" => {
                patch_array(object.get_mut(&section).ok_or(INVALID_DELTA)?, entries)?;
            }
            "brain" | "brainMemories" | "experiences" => {
                let brain = object.entry("brain").or_insert_with(|| json!({}))
                    .as_object_mut().ok_or(INVALID_DELTA)?;
                match section.as_str() {
                    "brainMemories" => {
                        let memories = brain.entry("memories").or_insert_with(|| json!({}))
                            .as_object_mut().ok_or(INVALID_DELTA)?;
                        patch_object(memories, entries)?;
                    }
                    "experiences" => {
                        patch_array(brain.entry("experiences").or_insert_with(|| json!([])), entries)?;
                    }
                    _ => {
                        if entries.contains_key("memories") || entries.contains_key("experiences") {
                            return Err(INVALID_DELTA.into());
                        }
                        patch_object(brain, entries)?;
                    }
                }
            }
            _ => return Err(INVALID_DELTA.into()),
        }
    }
    serde_json::from_value(value).map_err(|_| INVALID_DELTA.into())
}

fn patch_object(object: &mut Map<String, Value>, entries: Entries) -> Result<(), String> {
    for (key, values) in entries {
        let mut values = values.into_iter();
        match (values.next(), values.next()) {
            (None, _) => {
                object.remove(&key);
            }
            (Some(value), None) => {
                object.insert(key, value);
            }
            _ => return Err(INVALID_DELTA.into()),
        }
    }
    Ok(())
}

fn patch_array(value: &mut Value, entries: Entries) -> Result<(), String> {
    let array = value.as_array_mut().ok_or(INVALID_DELTA)?;
    let mut kept = std::mem::take(array).into_iter().filter(|item| {
        item["id"].as_str().is_some_and(|id| !entries.contains_key(id))
    });
    let mut updates = Vec::new();
    for (key, values) in &entries {
        match values.as_slice() {
            [] => {}
            [value] => {
                let (index, item): (usize, Value) =
                    serde_json::from_value(value.clone()).map_err(|_| INVALID_DELTA)?;
                if item["id"].as_str() != Some(key) {
                    return Err(INVALID_DELTA.into());
                }
                updates.push((index, item));
            }
            _ => return Err(INVALID_DELTA.into()),
        }
    }
    updates.sort_unstable_by_key(|(index, _)| *index);
    for (index, item) in updates {
        let gap = index.checked_sub(array.len()).ok_or(INVALID_DELTA)?;
        array.extend(kept.by_ref().take(gap));
        if index != array.len() {
            return Err(INVALID_DELTA.into());
        }
        array.push(item);
    }
    array.extend(kept);
    Ok(())
}
