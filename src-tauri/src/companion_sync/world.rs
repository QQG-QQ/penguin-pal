use super::{digest, id, now, valid_id, write, Disk, Runtime, Service};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

const INVALID: &str = "小世界存档无效，已保留原进度。";
const STALE: &str = "小世界进度已变化，请先同步再重试。";

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Replica {
    revision: u64,
    base: String,
    token: String,
    data: Value,
}

#[derive(Deserialize)]
pub(super) struct Reply {
    revision: u64,
    token: String,
    data: Option<Value>,
}

fn validate(data: &Value) -> Result<(), String> {
    let fields = data.as_object().ok_or(INVALID)?;
    let job = &data["job"];
    let stamp = data["stamp"].as_u64().ok_or(INVALID)?;
    if data["version"] != 2
        || data["time"] != stamp
        || stamp >= (1 << 53)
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
        || data["beds"].as_array().is_none_or(|a| a.len() != 12)
        || data["friends"].as_array().is_none_or(|a| a.len() != 2)
        || data["journal"].as_array().is_none_or(|a| a.len() > 80)
        || !job["act"].is_string()
        || !job["thought"].is_string()
        || job["start"].as_u64().is_none_or(|n| n > stamp)
        || job["end"].as_u64().is_none_or(|n| n <= stamp)
        || job["route"]
            .as_array()
            .is_none_or(|a| a.is_empty() || a.len() > 782)
        || serde_json::to_vec(data).map_err(|_| INVALID)?.len() > 65536
    {
        return Err(INVALID.into());
    }
    Ok(())
}

impl Replica {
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
        let update = world
            .filter(|w| w.pending())
            .map(|w| json!({"token":w.token,"data":w.data}));
        json!({"revision":world.map_or(0, |w| w.revision), "base":world.map_or("", |w| w.base.as_str()), "update":update})
    }

    pub(super) fn set_world(&mut self, data: Value) -> Result<(), String> {
        validate(&data)?;
        let current = self.world.as_ref();
        if self.server.is_some()
            && current.is_some_and(|w| w.data["stamp"].as_u64() > data["stamp"].as_u64())
        {
            return Err("不能覆盖较新的共享世界。请切换到本地保存后恢复旧档。".into());
        }
        self.world = Some(Replica {
            revision: current.map_or(0, |w| w.revision),
            base: current.map_or_else(String::new, |w| w.base.clone()),
            token: id(),
            data,
        });
        Ok(())
    }

    pub(super) fn detach_world(&mut self) {
        if let Some(w) = &mut self.world {
            w.revision = 0;
            w.base.clear();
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
            return Ok(());
        }
        let replacement = if reply.revision == 0 {
            None
        } else {
            let world = Replica {
                revision: reply.revision,
                base: reply.token.clone(),
                token: reply.token,
                data: reply.data.ok_or(INVALID)?,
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
