"""Private, data-only sync endpoint invoked over SSH; no network listener."""
import copy
import hashlib
import json
import math
import os
import re
import sqlite3
import sys
import time
import uuid
from pathlib import Path

PERSONALITIES = {"gentle", "playful", "quiet", "warm"}


def ident(value):
    if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,80}", value):
        raise ValueError("invalid identifier")
    return value


def clean(value, maximum=6000):
    if not isinstance(value, str) or len(value) > maximum:
        raise ValueError("invalid text size")
    value = re.sub(r"(?s)-----BEGIN [^-]*PRIVATE KEY-----.*?(?:-----END [^-]*PRIVATE KEY-----|$)", "[凭据已移除]", value)
    value = re.sub(r"\bsk-(?:proj-)?[A-Za-z0-9_-]{16,}", "[凭据已移除]", value)
    value = re.sub(r"(?i)(bearer\s+)[A-Za-z0-9._~+/-]{12,}", r"\1[已移除]", value)
    value = re.sub(r"(?i)(?:password|passwd|api[_-]?key|access[_-]?token|密码)[\"']?\s*[:=：]\s*[\"']?[^\s,，;；\"']+", "[凭据已移除]", value)
    return re.sub(r"[A-Za-z][A-Za-z0-9+.-]*://[^/\s:@]+:[^@\s/]+@", "[凭据已移除]", value)


def number(value, low=0, high=100):
    if isinstance(value, bool) or not isinstance(value, (float, int)) or not math.isfinite(value) or not low <= value <= high:
        raise ValueError("invalid number")
    return value


def initial(seed, now):
    if isinstance(seed, dict) and seed.get("schema") == 1:
        document = sanitize_document(validate(json.loads(json.dumps(seed))))
        advance(document, now)
        document["revision"] = 0
        return document
    return {"schema": 1, "petId": str(uuid.uuid4()), "revision": 0, "updatedAt": now,
            "pet": {"energy": number(seed.get("energy", 80)), "hunger": number(seed.get("hunger", 20)),
                    "affection": number(seed.get("affection", 65)), "personality": seed.get("personality", "gentle"),
                    "mood": 70, "moodReason": "", "moodAt": now},
            "memories": [], "conversations": [], "moodHistory": [], "lastFeedAt": 0, "lastPatAt": 0}


def validate(doc):
    if not isinstance(doc, dict) or set(doc) - {"social", "brain"} != {"schema", "petId", "revision", "updatedAt", "pet", "memories", "conversations", "moodHistory", "lastFeedAt", "lastPatAt"} or doc["schema"] != 1:
        raise ValueError("unsupported data format")
    ident(doc["petId"])
    if "brain" in doc:
        validate_brain(doc["brain"])
    for key in ["revision", "updatedAt", "lastFeedAt", "lastPatAt"]:
        number(doc[key], 0, 1e16)
    pet = doc["pet"]
    if not isinstance(pet, dict) or set(pet) != {"energy", "hunger", "affection", "personality", "mood", "moodReason", "moodAt"}:
        raise ValueError("invalid pet")
    for key in ["energy", "hunger", "affection", "mood"]:
        number(pet[key])
    if pet["personality"] not in PERSONALITIES:
        raise ValueError("invalid personality")
    clean(pet["moodReason"], 400)
    number(pet["moodAt"], 0, 1e16)
    if "social" in doc:
        social = doc["social"]
        if not isinstance(social, dict) or set(social) != set(social_default()):
            raise ValueError("invalid social state")
        if not isinstance(social["enabled"], bool) or not isinstance(social["proactive"], bool) or not isinstance(social["analyzed"], list) or len(social["analyzed"]) > 500:
            raise ValueError("invalid social policy")
        for item in social["analyzed"]:
            ident(item)
        for key in ["lastOutreachAt", "lastResponseAt", "reservedUntil", "day"]:
            number(social[key], 0, 1e16)
        for key in ["unanswered", "sentToday"]:
            number(social[key], 0, 1000)
        clean(social["lastTopic"], 100)
        if social["reservation"]:
            ident(social["reservation"])
    specs = {
        "memories": (None, {"id", "text", "at", "deleted"}),
        "conversations": (500, {"id", "session", "role", "text", "at"}),
        "moodHistory": (200, {"id", "value", "reason", "at"})}
    for name, (limit, fields) in specs.items():
        if not isinstance(doc[name], list) or (limit is not None and len(doc[name]) > limit):
            raise ValueError("collection exceeds limit")
        seen = set()
        for item in doc[name]:
            if not isinstance(item, dict) or set(item) != fields:
                raise ValueError("invalid record")
            key = ident(item["id"])
            if key in seen:
                raise ValueError("duplicate record")
            seen.add(key); number(item["at"], 0, 1e16)
            if name == "memories":
                if not isinstance(item["deleted"], bool):
                    raise ValueError("invalid tombstone")
                clean(item["text"], 2000)
            elif name == "conversations":
                ident(item["session"]); clean(item["text"])
                if item["role"] not in {"user", "assistant"}:
                    raise ValueError("invalid role")
            else:
                number(item["value"]); clean(item["reason"], 400)
    return doc


def sanitize_document(doc):
    if "brain" in doc:
        sanitize_brain(doc["brain"])
    doc["pet"]["moodReason"] = clean(doc["pet"]["moodReason"], 400)
    for item in doc["memories"]:
        item["text"] = "" if item["deleted"] else clean(item["text"], 2000)
    for item in doc["conversations"]:
        item["text"] = clean(item["text"])
    for item in doc["moodHistory"]:
        item["reason"] = clean(item["reason"], 400)
    return doc


def advance(doc, now):
    hours = min(24, max(0, now - doc["updatedAt"]) / 3600000)
    pet = doc["pet"]
    pet["energy"] = min(100, pet["energy"] + hours * 2)
    pet["hunger"] = min(100, pet["hunger"] + hours * 2)
    pet["affection"] = max(0, pet["affection"] - hours / 4)
    cfg = doc.get("brain", brain_default())["config"]
    pet["mood"] = min(100, max(cfg["moodFloor"], cfg["baseline"] + (pet["mood"] - cfg["baseline"]) * math.pow(0.5, hours / cfg["moodHalfHours"])))
    if "brain" in doc:
        advance_brain(doc["brain"], now)
    doc["updatedAt"] = max(now, doc["updatedAt"])


def apply(doc, op, now):
    ident(op["id"])
    if set(op) != {"id", "kind", "data"} or not isinstance(op["data"], dict):
        raise ValueError("invalid operation")
    data, pet = op["data"], doc["pet"]
    if op["kind"] == "social":
        apply_social(doc, data, op["id"], now)
    elif op["kind"] == "brain":
        apply_brain(doc, data, op["id"], now)
    elif op["kind"] == "care":
        action = data.get("action")
        if action not in {"pat", "poke", "tail", "feed", "rest"}:
            raise ValueError("invalid care")
        if action == "feed" and pet["hunger"] >= 8 and now - doc["lastFeedAt"] >= 5000:
            pet["hunger"] = max(0, pet["hunger"] - 18); pet["energy"] = min(100, pet["energy"] + 5)
            pet["affection"] = min(100, pet["affection"] + 2); doc["lastFeedAt"] = now
        elif action == "pat" and now - doc["lastPatAt"] >= 3000:
            pet["affection"] = min(100, pet["affection"] + 1); doc["lastPatAt"] = now
        elif action == "rest":
            pet["energy"] = min(100, pet["energy"] + 3)
    elif op["kind"] == "personality":
        if data.get("value") not in PERSONALITIES:
            raise ValueError("invalid personality")
        pet["personality"] = data["value"]
    elif op["kind"] == "memory":
        key = ident(data.get("id")); text = clean(data.get("text", ""), 2000)
        if not isinstance(data.get("deleted"), bool):
            raise ValueError("invalid tombstone")
        old = next((x for x in doc["memories"] if x["id"] == key), None)
        if old and old["deleted"]:
            return
        at = min(now, number(data.get("at", now), 0, 1e16))
        if old and not data["deleted"] and old["at"] > at:
            return
        if old:
            doc["memories"].remove(old)
        doc["memories"].append({"id": key, "text": "" if data["deleted"] else text, "deleted": data["deleted"], "at": at})
        if data["deleted"] and "brain" in doc:
            doc["brain"]["memories"].pop(key, None)
    elif op["kind"] == "conversation":
        item = {"id": ident(data.get("id")), "session": ident(data.get("session")), "role": data.get("role"),
                "text": clean(data.get("text")), "at": min(now, number(data.get("at"), 0, 1e16))}
        if item["role"] not in {"user", "assistant"}:
            raise ValueError("invalid role")
        if not any(x["id"] == item["id"] for x in doc["conversations"]):
            doc["conversations"].append(item)
            doc["conversations"] = sorted(doc["conversations"], key=lambda x: (x["at"], x["id"]))[-500:]
    elif op["kind"] == "mood":
        pet["mood"] = min(100, max(0, pet["mood"] + number(data.get("delta"), -10, 10)))
        pet["moodReason"] = clean(data.get("reason", ""), 400); pet["moodAt"] = now
        doc["moodHistory"].append({"id": op["id"], "value": pet["mood"], "reason": pet["moodReason"], "at": now})
        doc["moodHistory"] = doc["moodHistory"][-200:]
    elif op["kind"] == "restore":
        imported = sanitize_document(validate(data.get("document")))
        for item in imported["memories"]:
            apply(doc, {"id": op["id"], "kind": "memory", "data": {k: item[k] for k in ["id", "text", "at", "deleted"]}}, now)
        for item in imported["conversations"]:
            apply(doc, {"id": op["id"], "kind": "conversation", "data": item}, now)
        # Explicit restore keeps the existing shared identity; collections merge.
        doc["pet"] = imported["pet"].copy()
        doc["moodHistory"] = imported["moodHistory"][-200:]
        previous = doc.get("brain", brain_default())
        brain = json.loads(json.dumps(imported.get("brain", brain_default())))
        imported_experiences = brain.pop("experiences", [])
        if previous.get("experiences"):
            brain["experiences"] = json.loads(json.dumps(previous["experiences"]))
        for event in imported_experiences:
            merge_experience(brain, event, now)
        for field in ["nextCheckAt", "misses", "decisions"]:
            brain[field] = previous[field]
        brain["manual"] = False
        live_memories = {m["id"] for m in doc["memories"] if not m["deleted"]}
        brain["memories"] = {k: v for k, v in brain["memories"].items() if k in live_memories}
        doc["brain"] = brain
    else:
        raise ValueError("unknown operation")


def social_default():
    return {"enabled": True, "proactive": False, "analyzed": [], "lastOutreachAt": 0, "lastResponseAt": 0,
            "unanswered": 0, "lastTopic": "", "reservation": "", "reservedUntil": 0, "day": 0, "sentToday": 0}


def can_send(social, now, config=None):
    config = config or brain_default()["config"]
    return (social["proactive"] and
            (social["day"] != now // 86400000 or social["sentToday"] < config["dailyLimit"]) and
            (social["lastOutreachAt"] == 0 or now - social["lastOutreachAt"] >= config["cooldownMinutes"] * 60000) and
            social["reservedUntil"] <= now)


def social_message(doc, key, role, text, now):
    session = hashlib.sha256(b"pet-bubble:v1").hexdigest()
    if not any(x["id"] == key for x in doc["conversations"]):
        doc["conversations"].append({"id": key, "session": session, "role": role, "text": text, "at": now})
        doc["conversations"] = sorted(doc["conversations"], key=lambda x: (x["at"], x["id"]))[-500:]


def apply_social(doc, data, key, now):
    social = doc.setdefault("social", social_default())
    kind = data.get("type")
    if kind == "settings":
        if not isinstance(data.get("enabled"), bool) or not isinstance(data.get("proactive"), bool):
            raise ValueError("invalid settings")
        social["enabled"], social["proactive"] = data["enabled"], data["proactive"]
        if not social["proactive"]:
            social["reservation"], social["reservedUntil"] = "", 0
    elif kind == "user":
        text = clean(data.get("text"), 3000)
        if not text.strip():
            raise ValueError("empty message")
        social_message(doc, key, "user", text, now)
        social["lastResponseAt"], social["unanswered"] = now, 0
        social["reservation"], social["reservedUntil"] = "", 0
    elif kind == "reply":
        text = clean(data.get("text"), 1200)
        if not text.strip():
            raise ValueError("empty reply")
        social_message(doc, key, "assistant", text, now)
    elif kind in {"analysis", "history"}:
        historical = kind == "history"
        source_id = ident(data.get("sourceId"))
        if source_id in social["analyzed"]:
            return
        if historical:
            source_message = data.get("source", {})
            if not isinstance(source_message, dict) or source_message.get("id") != source_id or source_message.get("role") != "user":
                raise ValueError("invalid historical source")
            ident(source_message.get("session")); clean(source_message.get("text"))
            number(source_message.get("at"), 0, 1e16)
        else:
            source_message = next((x for x in doc["conversations"] if x["id"] == source_id and x["role"] == "user"), None)
        if source_message is None:
            return
        source = source_message["text"]
        source_at = min(now, source_message.get("at", now))
        session = source_message.get("session", "")
        memories = data.get("memories")
        if not isinstance(memories, list) or len(memories) > 3:
            raise ValueError("invalid memories")
        for memory in memories:
            labels = {"preference": "喜好", "agreement": "约定", "recent": "近况"}
            kind = memory.get("kind")
            if kind not in labels:
                raise ValueError("invalid memory kind")
            attribute, text, quote = clean(memory.get("key"), 60), clean(memory.get("text"), 400), clean(memory.get("quote"), 160)
            if not attribute.strip() or not text.strip() or len(quote) < 2 or quote not in source:
                raise ValueError("missing memory evidence")
            memory_id = hashlib.sha256(("learned:" + kind + ":" + attribute + (":" + source_id if kind == "recent" else "")).encode()).hexdigest()
            memory_id = next((k for k, m in sorted(doc.get("brain", {}).get("memories", {}).items()) if m["kind"] == kind and m["key"] == attribute and (kind != "recent" or any(item["id"] == k and item["text"].split("\n")[0] == "【"+labels[kind]+"】"+text for item in doc["memories"]))), memory_id)
            old = next((m for m in doc["memories"] if m["id"] == memory_id), None)
            latest = doc.get("brain", {}).get("memories", {}).get(memory_id, {}).get("reinforcedAt", 0)
            if old and (old["deleted"] or max(old["at"], latest) > source_at):
                continue
            if not remember_brain(doc, memory_id, memory, old, source_at, now, historical):
                continue
            repeated = old and old["text"].split("\n")[0] == "【" + labels[kind] + "】" + text
            text = "【" + labels[kind] + "】" + text + "\n依据：「" + quote + "」\n来源：" + source_id + " / " + session + " / " + str(source_at)
            if old:
                doc["memories"].remove(old)
            doc["memories"].append(old if repeated else {"id": memory_id, "text": text, "deleted": False, "at": source_at})
        delta = number(data.get("delta"), -3, 3)
        if not isinstance(delta, int):
            raise ValueError("invalid mood delta")
        if (delta or any(data.get("dims", {}).values())) and not historical:
            reason, quote = clean(data.get("reason"), 160), clean(data.get("quote"), 160)
            if not reason.strip() or len(quote) < 2 or quote not in source:
                raise ValueError("missing mood evidence")
            mood_brain(doc, data, key, now, "user")
        if not historical and social["enabled"] and session == hashlib.sha256(b"pet-bubble:v1").hexdigest():
            learn_experience(doc, data.get("experience"), source_id, source, source_at, now)
        social["analyzed"] = (social["analyzed"] + [source_id])[-500:]
    elif kind == "reserve":
        token = ident(data.get("token"))
        brain = load_brain(doc, now)
        manual = data.get("manual", False) is True
        if (manual and social["reservedUntil"] <= now) or can_send(social, now, brain["config"]):
            social["reservation"], social["reservedUntil"] = token, now + 180000
            brain["manual"] = manual
            doc["brain"] = brain
    elif kind == "release":
        if data.get("token") == social["reservation"]:
            social["reservation"], social["reservedUntil"] = "", 0
    elif kind == "commit":
        if (not social["proactive"] and not doc.get("brain", {}).get("manual", False)) or not social["reservation"] or data.get("token") != social["reservation"] or social["reservedUntil"] <= now:
            return
        text, topic = clean(data.get("text"), 1200), clean(data.get("topic"), 100)
        if not text.strip() or not topic.strip():
            raise ValueError("empty opener")
        if topic != social["lastTopic"]:
            social_message(doc, key, "assistant", text, now)
            if social["day"] != now // 86400000:
                social["day"], social["sentToday"] = now // 86400000, 0
            social["sentToday"] += 1
            social["unanswered"] = min(1000, social["unanswered"] + 1)
            social["lastOutreachAt"], social["lastTopic"] = now, topic
            if "selfMood" in data:
                feeling = data["selfMood"].copy(); feeling["quote"] = ""
                mood_brain(doc, feeling, key, now, "speak-up")
        social["reservation"], social["reservedUntil"] = "", 0
    else:
        raise ValueError("invalid social operation")


EMOTIONS = ["happy", "calm", "sweet", "heartache", "worry", "sad", "jealous"]


def brain_default():
    return {"config": {"intervalMinutes": 30, "cooldownMinutes": 45, "dailyLimit": 4,
        "probability": 60.0, "missBonus": 10.0, "bonusCap": 40.0, "quietStart": 22, "quietEnd": 8,
        "dryRun": False, "motive": "围绕共同记忆或近期事情，自然说一两句话，只开一个话题。",
        "recentMinutes": 20, "distantMinutes": 360, "memoryHalfDays": 30.0, "maxRecall": 8,
        "recallChars": 1600, "factsMax": 3, "dailyMemories": 30, "evidence": 0.25,
        "freshnessWeight": 0.3, "importanceWeight": 0.2, "emotionWeight": 0.1,
        "userName": "你", "petName": "企鹅", "pronoun": "ta", "moodEnabled": True,
        "injectMode": "event", "confidence": 60.0, "baseline": 70.0, "moodFloor": 0.0,
        "moodHalfHours": 12.0, "emotionHalfMinutes": 90.0, "romance": False, "model": "",
        "animations": True, "badge": True}, "memories": {}, "emotions": {k: 0.0 for k in EMOTIONS},
        "emotionAt": 0, "event": None, "consumed": "", "consumedIds": [], "injection": "", "injectedAt": 0,
        "timeline": [], "traits": {k: 0.0 for k in EMOTIONS}, "traitsAt": 0,
        "decisions": [], "nextCheckAt": 0, "misses": 0, "manual": False}


def meta_default():
    return dict(kind="recent", key="", importance=0.5, emotion=0.0, tags=[], reinforcedAt=0,
                strength=1.0, createdAt=0, historical=False, versions=[])


def validate_experience(event):
    if not isinstance(event, dict) or set(event) != {"id", "at", "scene", "action", "feedback", "important", "gist", "detail", "cues"}:
        raise ValueError("invalid experience")
    ident(event["id"])
    if type(event["at"]) is not int or event["at"] < 0 or event["scene"] not in ("working", "idle", "after_work"):
        raise ValueError("invalid experience scene")
    action, feedback = event["action"], event["feedback"]
    if type(feedback) is not int or not (action == "none" and feedback == 0 or action in ("wait", "greet", "play") and feedback in (-1, 1)):
        raise ValueError("invalid experience feedback")
    if type(event["important"]) is not bool or not clean(event["gist"], 120).strip() or not isinstance(event["cues"], list) or len(event["cues"]) > 4:
        raise ValueError("invalid experience cues")
    clean(event["detail"], 160)
    for cue in event["cues"]:
        clean(cue, 24)


def sanitize_experience(event):
    event["gist"], event["detail"] = clean(event["gist"], 120), clean(event["detail"], 160)
    event["cues"] = [clean(cue, 24) for cue in event["cues"]]


def compact_experiences(brain, now):
    for event in brain.get("experiences", []):
        days = 90 if event["important"] else 14
        if now - event["at"] >= days * 86400000:
            event["detail"] = ""
            if not event["important"]:
                event["gist"] = event["gist"][:60]
                event["cues"] = event["cues"][:2]


def merge_experience(brain, event, now):
    validate_experience(event)
    event = dict(event, at=min(event["at"], now))
    sanitize_experience(event)
    journal = brain.setdefault("experiences", [])
    if not any(old["id"] == event["id"] for old in journal):
        journal.append(event)
        journal.sort(key=lambda item: (item["important"], item["at"], item["id"]), reverse=True)
        important = [item for item in journal if item["important"]][:24]
        ordinary = [item for item in journal if not item["important"]]
        brain["experiences"] = (important + ordinary)[:96]
    compact_experiences(brain, now)


def learn_experience(doc, candidate, source_id, source, source_at, now):
    if not isinstance(candidate, dict):
        return
    event = dict(candidate)
    quote = event.pop("quote", None)
    if not isinstance(quote, str) or len(quote.strip()) < 2 or quote not in source:
        return
    event.update(id=source_id, at=source_at, detail=quote)
    try:
        validate_experience(event)
    except ValueError:
        return
    brain = load_brain(doc, now)
    merge_experience(brain, event, now)
    doc["brain"] = brain


def validate_brain(brain):
    default = brain_default()
    optional = {"traits", "traitsAt", "experiences"}
    if not isinstance(brain, dict) or set(brain) - optional != set(default) - optional:
        raise ValueError("invalid companion extension")
    # Older server documents predate these fields; reject every other unknown key.
    for key in optional & default.keys():
        brain.setdefault(key, default[key])
    journal = brain.get("experiences", [])
    if not isinstance(journal, list) or len(journal) > 96:
        raise ValueError("invalid experience journal")
    for event in journal:
        validate_experience(event)
    if sum(event["important"] for event in journal) > 24 or len({event["id"] for event in journal}) != len(journal):
        raise ValueError("invalid experience journal bounds")
    cfg = brain["config"]
    if not isinstance(cfg, dict) or set(cfg) != set(default["config"]):
        raise ValueError("invalid companion configuration")
    integer_ranges = {"intervalMinutes": (1, 1440), "cooldownMinutes": (0, 1440), "dailyLimit": (1, 100),
        "quietStart": (0, 23), "quietEnd": (0, 23), "recentMinutes": (0, 1440), "distantMinutes": (0, 10080),
        "maxRecall": (1, 24), "recallChars": (200, 12000), "factsMax": (0, 24), "dailyMemories": (1, 1000)}
    for key, limits in integer_ranges.items():
        number(cfg[key], *limits)
        if not isinstance(cfg[key], int):
            raise ValueError("expected integer configuration")
    for key in ["probability", "missBonus", "bonusCap", "confidence"]:
        number(cfg[key])
    for key in ["evidence", "freshnessWeight", "importanceWeight", "emotionWeight"]:
        number(cfg[key], 0, 1)
    for key, limits in {"memoryHalfDays": (1, 3650), "baseline": (30, 100), "moodFloor": (0, cfg["baseline"]),
                        "moodHalfHours": (1, 168), "emotionHalfMinutes": (1, 1440)}.items():
        number(cfg[key], *limits)
    for key in ["dryRun", "moodEnabled", "romance", "animations", "badge"]:
        if not isinstance(cfg[key], bool):
            raise ValueError("invalid switch")
    for key in ["userName", "petName", "pronoun"]:
        if not clean(cfg[key], 40).strip():
            raise ValueError("empty companion name")
    clean(cfg["motive"], 400); clean(cfg["model"], 100)
    if cfg["injectMode"] not in {"off", "state", "event"}:
        raise ValueError("invalid injection mode")
    for field in ["emotions", "traits"]:
        if not isinstance(brain[field], dict) or set(brain[field]) != set(EMOTIONS):
            raise ValueError("invalid emotion dimensions")
        for value in brain[field].values():
            number(value)
    for key in ["emotionAt", "injectedAt", "nextCheckAt", "traitsAt"]:
        number(brain[key], 0, 1e16)
    number(brain["misses"], 0, 1000); clean(brain["injection"], 600)
    if brain["consumed"]:
        ident(brain["consumed"])
    if not isinstance(brain["consumedIds"], list) or len(brain["consumedIds"]) > 200:
        raise ValueError("invalid consumed events")
    for event_id in brain["consumedIds"]:
        ident(event_id)
    if not isinstance(brain["manual"], bool) or not isinstance(brain["memories"], dict):
        raise ValueError("invalid brain state")
    for key, meta in brain["memories"].items():
        ident(key)
        if set(meta) != set(meta_default()) or meta["kind"] not in {"preference", "agreement", "recent"}:
            raise ValueError("invalid memory metadata")
        clean(meta["key"], 60)
        for field in ["importance", "emotion", "strength"]:
            number(meta[field], 0, 1)
        for field in ["reinforcedAt", "createdAt"]:
            number(meta[field], 0, 1e16)
        if not isinstance(meta["historical"], bool) or not isinstance(meta["tags"], list) or len(meta["tags"]) > 12 or not isinstance(meta["versions"], list) or len(meta["versions"]) > 8:
            raise ValueError("invalid memory metadata collections")
        for tag in meta["tags"]:
            clean(tag, 40)
        for version in meta["versions"]:
            if set(version) != {"text", "at"}:
                raise ValueError("invalid memory version")
            clean(version["text"], 2000); number(version["at"], 0, 1e16)
    if not isinstance(brain["timeline"], list) or len(brain["timeline"]) > 200 or not isinstance(brain["decisions"], list) or len(brain["decisions"]) > 60:
        raise ValueError("invalid companion timeline")
    for event in brain["timeline"] + ([brain["event"]] if brain["event"] is not None else []):
        if set(event) != {"id", "at", "source", "reason", "confidence", "delta", "dims"} or event["source"] not in {"user", "speak-up", "manual", "decay"}:
            raise ValueError("invalid mood event")
        ident(event["id"]); number(event["at"], 0, 1e16); clean(event["reason"], 400)
        number(event["confidence"]); number(event["delta"], -10, 10)
        if not isinstance(event["dims"], dict) or set(event["dims"]) - set(EMOTIONS):
            raise ValueError("invalid mood dimensions")
        for value in event["dims"].values():
            number(value)
    for item in brain["decisions"]:
        if set(item) != {"at", "reason", "chance", "roll", "nextAt"}:
            raise ValueError("invalid decision record")
        number(item["at"], 0, 1e16); number(item["nextAt"], 0, 1e16)
        number(item["chance"]); number(item["roll"]); clean(item["reason"], 200)
    return brain


def sanitize_brain(brain):
    for event in brain.get("experiences", []):
        sanitize_experience(event)
    for key in ["userName", "petName", "pronoun", "motive", "model"]:
        brain["config"][key] = clean(brain["config"][key], 400)
    for meta in brain["memories"].values():
        meta["key"] = clean(meta["key"], 60)
        meta["tags"] = [clean(t, 40) for t in meta["tags"]]
        for version in meta["versions"]:
            version["text"] = clean(version["text"], 2000)
    for event in brain["timeline"] + ([brain["event"]] if brain["event"] else []):
        event["reason"] = clean(event["reason"], 400)
    brain["injection"] = clean(brain["injection"], 600)
    for item in brain["decisions"]:
        item["reason"] = clean(item["reason"], 200)


def advance_brain(brain, now):
    compact_experiences(brain, now)
    if not brain["emotionAt"]:
        return
    if brain["emotionAt"]:
        minutes = max(0, now - brain["emotionAt"]) / 60000
        factor = 0.5 ** (minutes / brain["config"]["emotionHalfMinutes"])
        brain["emotions"] = {k: brain["traits"][k] + (v - brain["traits"][k]) * factor
                             for k, v in brain["emotions"].items()}
    brain["emotionAt"] = max(now, brain["emotionAt"])


def experience_habits(brain):
    scores = {}
    for event in brain.get("experiences", []):
        if event["feedback"]:
            key = event["scene"], event["action"]
            scores[key] = scores.get(key, 0) + event["feedback"]
    habits = {}
    for (scene, action), score in scores.items():
        candidate = (score, action == "wait", action)
        if score >= 2 and (scene not in habits or candidate > habits[scene]):
            habits[scene] = candidate
    return [item[2] for item in habits.values()]


def load_brain(doc, now):
    """Mirror Rust load_at: derive the baseline at the operation's logical time."""
    brain = json.loads(json.dumps(doc.get("brain", brain_default())))
    validate_brain(brain)
    sanitize_brain(brain)
    personality = doc["pet"]["personality"]
    template = [30, 36, 12, 8, 10, 6, 5]
    if personality in {"cheerful", "happy"}:
        template = [42, 22, 14, 5, 8, 4, 5]
    elif personality == "tsundere":
        template = [20, 18, 10, 8, 6, 4, 18]
    volume = min(len(doc["memories"]) / 60, 10)
    habits = experience_habits(brain)
    quiet_habits = habits.count("wait")
    for name, base in zip(EMOTIONS, template):
        history = [event["dims"][name] for event in reversed(brain["timeline"][-60:]) if name in event["dims"]]
        average = sum(history) / len(history) if history else base
        value = base * 0.7 + average * 0.3
        if name == "calm":
            value += volume * 0.6 + quiet_habits * 2
        elif name == "happy":
            value += volume * 0.6 + (len(habits) - quiet_habits) * 2
        if not brain["config"]["romance"] and name in {"sweet", "jealous"}:
            value = 0
        brain["traits"][name] = math.floor(min(100, max(0, value)) * 10 + 0.5) / 10
    if all(value <= 0.01 for value in brain["emotions"].values()):
        brain["emotions"] = brain["traits"].copy()
    advance_brain(brain, now)
    return brain


def remember_brain(doc, key, memory, old, source_at, now, historical):
    brain = load_brain(doc, now)
    if not historical and key not in brain["memories"] and sum(not m["historical"] and m["createdAt"] // 86400000 == now // 86400000 for m in brain["memories"].values()) >= brain["config"]["dailyMemories"]:
        return False
    meta = brain["memories"].setdefault(key, meta_default())
    if old:
        label = {"preference": "喜好", "agreement": "约定", "recent": "近况"}[memory["kind"]]
        if old["text"].split("\n")[0] == "【" + label + "】" + memory["text"]:
            current = meta["strength"] * 0.5 ** (max(0, source_at-(meta["reinforcedAt"] or old["at"]))/86400000/(brain["config"]["memoryHalfDays"]*(1+2*meta["importance"])))
            meta["strength"] = current + 0.2*(1-current)
        else:
            meta["versions"] = (meta["versions"] + [dict(text=old["text"], at=old["at"])])[-8:]
            meta["strength"] = 1.0
    meta.update(kind=memory["kind"], key=clean(memory["key"], 60), importance=memory.get("importance", 0.5),
                emotion=memory.get("emotion", 0.0), tags=memory.get("tags", []), reinforcedAt=source_at)
    if meta["createdAt"] == 0:
        meta.update(createdAt=now, historical=historical)
    validate_brain(brain); sanitize_brain(brain)
    doc["brain"] = brain
    return True


def mood_brain(doc, data, key, now, source):
    brain = load_brain(doc, now)
    cfg = brain["config"]
    if not cfg["moodEnabled"]:
        return
    advance_brain(brain, now)
    brain["emotionAt"] = now
    delta, confidence = number(data["delta"], -3, 3), number(data.get("confidence", 70))
    if not isinstance(data.get("dims", {}), dict) or set(data.get("dims", {})) - set(EMOTIONS):
        raise ValueError("invalid emotion dimensions")
    changed = delta != 0
    for name in EMOTIONS:
        value = number(data.get("dims", {}).get(name, 0), -6, 6)
        if not cfg["romance"] and name in {"sweet", "jealous"}:
            continue
        changed = changed or value != 0
        brain["emotions"][name] = min(100, max(0, brain["emotions"][name] + value))
    if not changed:
        return
    reason, quote = clean(data.get("reason", ""), 160), clean(data.get("quote", ""), 160)
    reason += "；依据：「" + quote + "」" if quote else ""
    pet = doc["pet"]
    pet.update(mood=min(100, max(cfg["moodFloor"], pet["mood"] + delta)), moodReason=reason, moodAt=now)
    event = dict(id=key, at=now, source=source, reason=reason, confidence=confidence, delta=delta, dims=brain["emotions"].copy())
    brain["event"] = event
    brain["timeline"] = (brain["timeline"] + [event])[-200:]
    doc["moodHistory"] = (doc["moodHistory"] + [dict(id=key, value=pet["mood"], reason=reason, at=now)])[-200:]
    validate_brain(brain)
    doc["brain"] = brain


def apply_brain(doc, data, key, now):
    brain = load_brain(doc, now)
    kind = data.get("type")
    if kind == "mergeExperience":
        merge_experience(brain, data.get("event"), now)
    elif kind == "settings":
        patch = data.get("config")
        if not isinstance(patch, dict) or set(patch)-set(brain["config"]):
            raise ValueError("unknown companion setting")
        brain["config"].update(patch); brain["nextCheckAt"] = 0
        if not brain["config"]["romance"]:
            for name in ["sweet", "jealous"]:
                brain["emotions"][name] = 0
                brain["traits"][name] = 0
    elif kind == "consume":
        if any(e["id"] == data.get("eventId") for e in brain["timeline"]) and data.get("eventId") not in brain["consumedIds"]:
            brain.update(consumed=data["eventId"], injection=clean(data.get("text", ""), 600), injectedAt=now)
            brain["consumedIds"] = (brain["consumedIds"] + [data["eventId"]])[-200:]
    elif kind == "mergeMeta":
        memory_id = ident(data.get("id"))
        if memory_id not in brain["memories"] and any(m["id"] == memory_id and m["text"] == data.get("expected") and not m["deleted"] for m in doc["memories"]):
            brain["memories"][memory_id] = json.loads(json.dumps(data["meta"]))
    elif kind == "decision":
        if now < brain["nextCheckAt"]:
            return
        chance, roll = number(data.get("chance", 0)), number(data.get("roll", 0))
        brain["nextCheckAt"] = now + brain["config"]["intervalMinutes"] * 60000
        brain["misses"] = 0 if roll < chance else min(1000, brain["misses"]+1)
        brain["decisions"] = (brain["decisions"] + [dict(at=now, reason=clean(data.get("reason", ""), 200), chance=chance, roll=roll, nextAt=brain["nextCheckAt"])])[-60:]
    elif kind == "log":
        brain["decisions"] = (brain["decisions"] + [dict(at=now, reason=clean(data.get("reason", ""), 200), chance=0, roll=0, nextAt=0)])[-60:]
    elif kind == "resetMood":
        doc["pet"].update(mood=brain["config"]["baseline"], moodReason="已重置到平稳心情", moodAt=now)
        doc["moodHistory"] = []
        brain.update(emotions={k: 0 for k in EMOTIONS}, emotionAt=now, event=None, timeline=[], consumed="", consumedIds=[], injection="")
    elif kind in {"editMemory", "undoMemory"}:
        memory_id = ident(data.get("id"))
        item = next((m for m in doc["memories"] if m["id"] == memory_id and not m["deleted"]), None)
        if not item or data.get("expected") != item["text"]:
            raise ValueError("memory changed; refresh before editing")
        meta = brain["memories"].setdefault(memory_id, meta_default())
        if kind == "undoMemory":
            if not meta["versions"]:
                raise ValueError("no previous version")
            item.update(meta["versions"].pop())
        else:
            for field in ["importance", "emotion", "tags", "key", "kind"]:
                if field in data:
                    meta[field] = data[field]
    else:
        raise ValueError("unknown companion operation")
    validate_brain(brain); sanitize_brain(brain)
    doc["brain"] = brain


DELTA_ARRAYS = {"memories", "conversations", "moodHistory", "experiences"}


def delta_sections(doc):
    brain = doc.get("brain", {})
    sections = {
        "document": {key: value for key, value in doc.items()
                     if key not in DELTA_ARRAYS and key != "brain"},
        "brain": {key: value for key, value in brain.items()
                  if key not in DELTA_ARRAYS and key != "memories"},
        "brainMemories": brain.get("memories", {}),
    }
    for key in DELTA_ARRAYS:
        items = brain.get(key, []) if key == "experiences" else doc[key]
        sections[key] = {item["id"]: (index, item) for index, item in enumerate(items)}
    return sections


def changed_keys(section, previous, current):
    yield from previous.keys() - current.keys()
    if section not in DELTA_ARRAYS:
        yield from (key for key, value in current.items() if key not in previous or previous[key] != value)
        return
    # Insertions and removals shift indices. Send records only when they changed or moved
    # relative to records that the client can keep in place.
    last_kept = -1
    for key, (_, value) in current.items():
        old = previous.get(key)
        if old and old[0] > last_kept and old[1] == value:
            last_kept = old[0]
        else:
            yield key


def cursor_value(value):
    if not isinstance(value, dict) or set(value) != {"generation", "sequence"}:
        raise ValueError("invalid sync cursor")
    generation = ident(value["generation"])
    sequence = value["sequence"]
    if type(sequence) is not int or not 0 <= sequence <= 2**63 - 1:
        raise ValueError("invalid sync sequence")
    return generation, sequence


def delta_response(conn, base, old_body, previous, doc, body):
    conn.execute("CREATE TABLE IF NOT EXISTS sync_cursor (id INTEGER PRIMARY KEY CHECK(id=1),"
                 " generation TEXT NOT NULL, sequence INTEGER NOT NULL, body_hash TEXT NOT NULL)")
    conn.execute("CREATE TABLE IF NOT EXISTS sync_changes (section TEXT NOT NULL, key TEXT NOT NULL,"
                 " sequence INTEGER NOT NULL, PRIMARY KEY(section, key))")
    conn.execute("CREATE INDEX IF NOT EXISTS sync_changes_sequence ON sync_changes(sequence)")
    conn.execute("CREATE TABLE IF NOT EXISTS sync_legacy_base (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL)")
    # The previous script uses INSERT OR REPLACE. Preserve the last indexed state
    # across those writes without storing a second copy during ordinary v2 updates.
    conn.execute("CREATE TRIGGER IF NOT EXISTS sync_preserve_legacy_base BEFORE INSERT ON state "
                 "WHEN NOT EXISTS (SELECT 1 FROM sync_legacy_base) BEGIN "
                 "INSERT INTO sync_legacy_base SELECT id,body FROM state WHERE id=1; END")
    saved = conn.execute("SELECT generation,sequence,body_hash FROM sync_cursor WHERE id=1").fetchone()
    body_hash = hashlib.sha256(body.encode()).hexdigest()
    old_hash = hashlib.sha256(old_body.encode()).hexdigest() if old_body is not None else None
    requested = cursor_value(base["cursor"]) if base and base["cursor"] is not None else None
    if saved and requested and requested[0] == saved[0] and requested[1] > saved[1]:
        raise ValueError("sync cursor moved backwards")
    if saved and saved[2] != old_hash:
        legacy = conn.execute("SELECT body FROM sync_legacy_base WHERE id=1").fetchone()
        if legacy and hashlib.sha256(legacy[0].encode()).hexdigest() == saved[2]:
            previous = json.loads(legacy[0])
            old_hash = saved[2]
    if saved and saved[2] == old_hash:
        generation, sequence, _ = saved
        if body_hash != old_hash:
            before, after = delta_sections(previous), delta_sections(doc)
            changed = [(section, key) for section, values in after.items()
                       for key in changed_keys(section, before[section], values)]
            if changed:
                sequence += 1
                conn.executemany("INSERT OR REPLACE INTO sync_changes VALUES(?,?,?)",
                                 ((section, key, sequence) for section, key in changed))
    else:
        # The database has no usable change index, for example after an external restore.
        generation, sequence = uuid.uuid4().hex, 0
        conn.execute("DELETE FROM sync_changes")
    conn.execute("INSERT OR REPLACE INTO sync_cursor VALUES(1,?,?,?)", (generation, sequence, body_hash))
    conn.execute("DELETE FROM sync_legacy_base")
    response = {"cursor": {"generation": generation, "sequence": sequence}}
    if not requested or generation != requested[0]:
        response["document"] = doc
    else:
        changes = {}
        rows = conn.execute("SELECT section,key FROM sync_changes WHERE sequence>?", (requested[1],)).fetchall()
        if rows:
            sections = delta_sections(doc)
            for section, key in rows:
                values = sections[section]
                changes.setdefault(section, {})[key] = [values[key]] if key in values else []
        response["changes"] = changes
    return response


def expand_world(update, previous):
    data = update["data"]
    if "changes" not in update:
        return data
    changes = update["changes"]
    if (not isinstance(data, dict) or not previous or previous.get("version") != 3 or data.get("version") != 3
            or data.get("seed") != previous["seed"] or not isinstance(changes, dict)
            or data.get("mapWidth") != previous.get("mapWidth")
            or set(changes) != {"lands", "beds"} or set(changes) & data.keys()):
        raise ValueError("invalid world changes")
    data = dict(data)
    for key, edits in changes.items():
        items = list(previous[key])
        if not isinstance(edits, dict) or len(edits) > len(items):
            raise ValueError("invalid world region")
        for index, value in edits.items():
            if not re.fullmatch(r"0|[1-9][0-9]{0,2}", index) or int(index) >= len(items):
                raise ValueError("invalid world index")
            items[int(index)] = value
        data[key] = items
    return data


def valid_city(city):
    if not isinstance(city, dict):
        return False
    levels, site, progress = city.get("levels"), city.get("site"), city.get("progress")
    if not (isinstance(levels, list)
            and all(type(n) is int and 1 <= n < 2**53 for n in levels)
            and type(site) is int and type(progress) is int
            and (site == -1 and progress == 0 or 0 <= site <= len(levels) and 0 <= progress < 100)):
        return False
    if "kinds" in city:
        kinds = city["kinds"]
        if (not isinstance(kinds, dict)
                or any(not k.isdigit() or str(int(k)) != k or int(k) >= len(levels)
                       or not isinstance(v, str) or not 0 < len(v.encode("utf-16-le")) <= 48
                       for k, v in kinds.items())):
            return False
    if "ruins" in city:
        ruins = city["ruins"]
        if (not isinstance(ruins, dict)
                or any(not k.isdigit() or str(int(k)) != k or int(k) >= len(levels)
                       or type(v) is not int or not 0 <= v < 100
                       for k, v in ruins.items())):
            return False
    if "removed" in city:
        removed = city["removed"]
        if (not isinstance(removed, list) or len(set(removed)) != len(removed)
                or any(type(i) is not int or not 0 <= i < len(levels) for i in removed)):
            return False
    if "extra" in city:
        extra = city["extra"]
        if not isinstance(extra, list):
            return False
        seen = set()
        for e in extra:
            if (not isinstance(e, dict)
                    or type(e.get("p")) is not int or not 0 <= e["p"] < 196608 or e["p"] in seen
                    or not isinstance(e.get("kind"), str) or not 0 < len(e["kind"].encode("utf-16-le")) <= 48
                    or type(e.get("level")) is not int or not 1 <= e["level"] < 2**53
                    or "hp" in e and (type(e["hp"]) is not int or not 0 <= e["hp"] < 100)):
                return False
            seen.add(e["p"])
    return True


def validate_registry(s, prior):
    book, old = s.get("registry"), (prior or {}).get("registry")
    if "registry" not in s and old is None:
        return
    if (not isinstance(book, dict) or not isinstance(book.get("rows"), list) or not 24 <= len(book["rows"]) <= 1800
            or not isinstance(book.get("memorials"), list) or len(book["memorials"]) > 80
            or any(type(book.get(k)) is not int or not 0 <= book[k] < 2**53 for k in ("births", "deaths", "next"))
            or old and book["next"] < old["next"]):
        raise ValueError("invalid population register")
    totals, seen = [0] * len(s["counts"]), set()
    for i, row in enumerate(book["rows"] + book["memorials"]):
        living = i < len(book["rows"])
        if (not isinstance(row, list) or len(row) != (6 if living else 7)
                or any(type(v) is not int for v in row) or not 0 <= row[0] < book["next"]
                or not -50000 <= row[1] <= s["day"] or not -1 <= row[4] < row[0]
                or not 0 <= row[2] < len(totals) or not 0 <= row[3] < len(totals)):
            raise ValueError("invalid resident")
        if not living:
            if not row[1] <= row[5] <= s["day"] or row[6] < 0:
                raise ValueError("invalid memorial")
            continue
        if (row[0] in seen or i < 24 and row[3] != s["homes"][i]
                or not (-1 if i < 24 else 0) <= row[5] <= s["day"] + 30):
            raise ValueError("invalid resident state")
        seen.add(row[0])
        if row[5] >= 0:
            totals[row[3]] += 1
    if totals != [c["people"] for c in s["counts"]]:
        raise ValueError("inconsistent town totals")


def validate_society(data, previous):
    prior = (previous or {}).get("society")
    if "society" not in data and prior is None:
        return
    s = data.get("society")
    if not isinstance(s, dict) or data.get("mapWidth") != 512:
        raise ValueError("missing world society")

    def bounded(n, limit, low=0):
        return type(n) is int and low <= n <= limit

    day, counts, history = s.get("day"), s.get("counts"), s.get("history")
    if (not bounded(day, 100000000, prior["day"] if prior else 0)
            or not bounded(s.get("protectedDays"), day) or not bounded(s.get("traded"), 2**53 - 1)
            or not isinstance(counts, list) or not 1 <= len(counts) <= 8
            or not isinstance(history, list) or len(history) > 180):
        raise ValueError("invalid world society")
    for c in counts:
        if (not isinstance(c, dict) or not bounded(c.get("people"), 5000)
                or "city" in c and not valid_city(c["city"])
                or not bounded(c.get("stores"), 200) or not bounded(c.get("farms"), 512)
                or c.get("event") not in ("平年", "洪水", "干旱", "丰收")):
            raise ValueError("invalid census")
    for key, limit in (("homes", len(counts) - 1), ("bonds", 1000)):
        a = s.get(key)
        if not isinstance(a, list) or len(a) != 24 or not all(bounded(i, limit) for i in a):
            raise ValueError("invalid residents")
    move = s.get("moving", False)
    validate_registry(s, prior)
    if move is not None and (not isinstance(move, dict) or not bounded(move.get("id"), 23, 2)
                             or not bounded(move.get("to"), len(counts) - 1)):
        raise ValueError("invalid migration")
    last = -1
    for event in history:
        if (not isinstance(event, dict) or not bounded(event.get("day"), day, last + 1)
                or not isinstance(event.get("text"), str) or len(event["text"].encode("utf-16-le")) > 192):
            raise ValueError("invalid society history")
        last = event["day"]


def validate_spaces(data):
    def number(n):
        return type(n) is int and 0 <= n < 2**53

    def key(s):
        return isinstance(s, str) and re.fullmatch(r"[a-z][a-z0-9_]{0,23}", s)

    def counters(values):
        return isinstance(values, dict) and all(re.fullmatch(r"[0-9]{1,2}", k) and int(k) < 64 and number(n)
                                                for k, n in values.items())

    job = data["job"]
    if "visitKey" in job and (job.get("act") != "visit" or not number(job["visitKey"])):
        raise ValueError("invalid visit target")
    if "replan" in job and (job["replan"] is not True or job.get("act") != "rest"
                            or not isinstance(job.get("route"), list) or len(job["route"]) != 1
                            or {"stay", "march", "ride", "eventId"} & job.keys()):
        raise ValueError("invalid visit retry")
    if not isinstance(data.get("journal"), list) or any(isinstance(e, dict) and "visitKey" in e
                                                       and not number(e["visitKey"]) for e in data["journal"]):
        raise ValueError("invalid visit history")
    if "stay" in job:
        stay = job["stay"]
        if (not isinstance(stay, dict) or not key(stay.get("id"))
                or any(not number(stay.get(k)) or stay[k] >= limit for k, limit in (("object", 64), ("entry", 2)))
                or "host" in stay and (not number(stay["host"]) or stay["host"] >= 24)):
            raise ValueError("invalid indoor route")
    if "spaces" not in data:
        return
    book = data["spaces"]
    if (not isinstance(book, dict) or not number(book.get("day"))
            or not isinstance(book.get("places"), dict) or len(book["places"]) > 2048
            or any(k in book and not number(book[k]) for k in ("wear", "pass"))):
        raise ValueError("invalid indoor state")
    for name, row in book["places"].items():
        if (not key(name) or not isinstance(row, dict)
                or any(not number(row.get(k)) for k in ("stock", "day", "visits", "seen"))
                or any(k in row and not number(row[k]) for k in ("growth", "mail", "nest", "staff", "last"))
                or not counters(row.get("used")) or not counters(row.get("moved", {}))
                or any(n not in (145, 154) for n in row.get("moved", {}).values())):
            raise ValueError("invalid room")


def validate_escrow(book):
    held = {}
    for contract in book["contracts"]:
        if not isinstance(contract, dict):
            raise ValueError("invalid contract")
        if contract.get("kind") != "运输" or contract.get("state") != "有效":
            continue
        key, amount = contract.get("id"), contract.get("sum")
        if type(key) is not int or key in held or type(amount) is not int or amount <= 0:
            raise ValueError("invalid freight order")
        held[key] = amount
    total = 0
    bulk_goods = {"煤炭", "铁矿", "原油", "钢材", "砖瓦水泥", "化肥", "机械零件", "电子芯片"}
    for line in book["lines"]:
        if not isinstance(line, dict) or not isinstance(line.get("cargo"), dict):
            raise ValueError("invalid cargo")
        if "bulk" in line:
            bulk = line["bulk"]
            cargo_sum = sum(v for v in line["cargo"].values() if type(v) is int and v > 0)
            cap = line.get("capacity") if type(line.get("capacity")) is int else (40 if line.get("mode") == 2 else 12)
            if (not isinstance(bulk, dict) or not bulk or len(bulk) > 8
                    or "foot" in line or "withdrawing" in line or line.get("mode") not in (0, 2)
                    or any(k not in bulk_goods or type(v) is not int or not 1 <= v <= 64 for k, v in bulk.items())
                    or sum(bulk.values()) > 32 or cargo_sum + sum(bulk.values()) > cap):
                raise ValueError("invalid bulk cargo")
        if "aid" in line:
            if (type(line["aid"]) is not int or not 0 <= line["aid"] <= 10 or "contract" in line or "foot" in line
                    or line["cargo"] != {"粮食": 6} or type(line["cargo"]["粮食"]) is not int):
                raise ValueError("invalid relief cargo")
            continue
        if not line["cargo"] and "contract" not in line:
            continue
        key = line.get("contract")
        if not line["cargo"] or type(key) is not int or key not in held:
            raise ValueError("missing freight order")
        total += held.pop(key)
    if held or total != book["cash"].get("escrow"):
        raise ValueError("unbalanced escrow")


def validate_civic(data, previous):
    society = data.get("society", {})
    prior = (previous or {}).get("society", {}).get("civic")
    if "civic" not in society:
        if prior is not None or "ride" in data["job"]:
            raise ValueError("missing civic state")
        return
    book = society["civic"]
    limits = {"lines": 40, "post": 48, "contracts": 180, "cases": 48, "entries": 96,
              "history": 128, "years": 100, "policies": 128}
    if (not isinstance(book, dict) or book.get("version") != 1 or book.get("day") != society["day"]
            or type(book.get("mode")) is not int or book["mode"] not in range(3)
            or type(book.get("serial")) is not int or not 0 <= book["serial"] < 2**53
            or prior and book["serial"] < prior["serial"]
            or not isinstance(book.get("regions"), list) or len(book["regions"]) != len(society["counts"])
            or not isinstance(book.get("settlements"), list)
            or any(not isinstance(book.get(k), list) or len(book[k]) > n for k, n in limits.items())
            or any(not isinstance(book.get(k), dict) or len(book[k]) > n
                   for k, n in (("cash", 2100), ("workers", 1800), ("titles", 65536)))):
        raise ValueError("invalid civic state")
    cash = book["cash"]
    if (any(type(v) is not int or not 0 <= v < 2**53 for v in cash.values())
            or type(book.get("supply")) is not int or not 0 <= book["supply"] < 2**53
            or sum(cash.values()) != book["supply"] or cash.get("pet") != data["bag"].get("coin")
            or prior and book["supply"] != prior["supply"]):
        raise ValueError("unbalanced ledger")
    validate_escrow(book)
    if "ride" in data["job"] and not any(isinstance(l, dict) and l.get("id") == data["job"]["ride"]
                                         for l in book["lines"]):
        raise ValueError("invalid ticket")


def validate_events(data, previous):
    prior = (previous or {}).get("events")
    if "events" not in data:
        if prior is not None or "eventId" in data["job"]:
            raise ValueError("missing event state")
        return
    book = data["events"]
    def number(n):
        return type(n) is int and 0 <= n < 2**53

    limits = {"active": 24, "history": 100, "months": 60, "log": 128, "reports": 120, "heard": 24,
              "bonds": 24, "returns": 24, "habitat": 13}
    if (not isinstance(book, dict) or not all(number(book.get(k)) for k in ("serial", "revision", "next"))
            or book["next"] <= data["stamp"] or prior and book["serial"] < prior["serial"]
            or not isinstance(book.get("settings"), dict)
            or any(not number(book["settings"].get(k)) or book["settings"][k] > 2
                   for k in ("density", "disaster", "conflict", "setback"))
            or any(not isinstance(book.get(k), list) or len(book[k]) > n for k, n in limits.items())
            or any(not isinstance(book.get(k), dict) or len(book[k]) > n
                   for k, n in (("routes", 16), ("cool", 512), ("service", 96)))
            or any(not number(n) for k in ("cool", "service") for n in book[k].values())):
        raise ValueError("invalid event state")
    for route in book["routes"].values():
        if (not isinstance(route, list) or not 1 <= len(route) <= 768
                or any(not number(p) or p >= 196608 for p in route)):
            raise ValueError("invalid detour")
    for e in book["active"]:
        if (not isinstance(e, dict) or not number(e.get("id")) or e["id"] > book["serial"]
                or not number(e.get("due")) or e["due"] <= data["stamp"]
                or not number(e.get("phase")) or e["phase"] >= 4
                or not number(e.get("help")) or e["help"] > 1
                or not isinstance(e.get("kind"), str) or not 1 <= len(e["kind"].encode()) <= 24
                or not isinstance(e.get("crew"), list) or len(e["crew"]) > 3):
            raise ValueError("invalid incident")


def validate_animals(book):
    tamed_kinds = {
        "horse", "deer", "reindeer", "camel", "goat", "alpaca", "yak",
        "fox", "arctic_fox", "fennec", "cat", "dog", "hare", "squirrel", "red_panda",
        "panda", "otter", "hedgehog", "duck", "owl", "parrot", "seal", "turtle"
    }
    livestock_kinds = {"chicken", "duck", "goose", "cow", "sheep", "goat", "pig", "rabbit"}
    if (not isinstance(book, dict)
            or any(type(book.get(k)) is not int for k in ("next", "huntedAt", "huntedCount"))
            or not 0 <= book["next"] < 2**53 or not 0 <= book["huntedCount"] < 2**53
            or not 0 <= book["huntedAt"] < 8640000000000000
            or not isinstance(book.get("tamed"), list)
            or not isinstance(book.get("livestock"), list)):
        raise ValueError("invalid animals")
    short_str = lambda s: isinstance(s, str) and 0 < len(s.encode("utf-16-le")) <= 64
    ids, mount_ids = set(), set()
    for t in book["tamed"]:
        if (not isinstance(t, dict) or any(type(t.get(k)) is not int for k in ("id", "bond", "at"))
                or not 0 <= t["id"] < book["next"] or t["id"] in ids
                or t.get("kind") not in tamed_kinds
                or not short_str(t.get("name")) or not short_str(t.get("nick"))
                or t.get("role") not in ("mount", "pet")
                or not 0 <= t["bond"] <= 100 or not 0 <= t["at"] < 8640000000000000):
            raise ValueError("invalid tamed animal")
        ids.add(t["id"])
        if t["role"] == "mount":
            mount_ids.add(t["id"])
    if "mount" in book and (type(book["mount"]) is not int or book["mount"] not in mount_ids):
        raise ValueError("invalid active mount")
    for a in book["livestock"]:
        if (not isinstance(a, dict) or any(type(a.get(k)) is not int for k in ("id", "born", "fedAt", "mood"))
                or not 0 <= a["id"] < book["next"] or a["id"] in ids
                or a.get("kind") not in livestock_kinds
                or not short_str(a.get("name"))
                or not 0 <= a["born"] < 8640000000000000 or not 0 <= a["fedAt"] < 8640000000000000
                or not 0 <= a["mood"] <= 100):
            raise ValueError("invalid livestock")
        ids.add(a["id"])


def validate_world(data, previous):
    if not isinstance(data, dict) or type(data.get("version")) is not int or data["version"] not in (2, 3):
        raise ValueError("unknown world version")
    modern = data["version"] == 3
    if ("mapWidth" in data and (not modern or type(data["mapWidth"]) is not int or data["mapWidth"] != 512)
            or previous and previous.get("mapWidth") == 512 and "mapWidth" not in data):
        raise ValueError("invalid map width")
    if (not {"job", "bag", "beds", "journal", "seed", "time", "stamp"} <= data.keys()
            or {"weather", "city", "provider"} & data.keys() or type(data["stamp"]) is not int
            or type(data["time"]) is not int or data["time"] != data["stamp"] or not 0 <= data["stamp"] < 8640000000000000
            or (previous and (data["stamp"] < previous["stamp"] or data["version"] < previous["version"]))):
        raise ValueError("invalid world snapshot")
    if "clock" in data or previous and "clock" in previous:
        clock = data.get("clock")
        rates = ("rate", "foreground", "background", "offline")
        if (not isinstance(clock, dict) or len(clock) != 7 or type(clock.get("paused")) is not bool
                or type(clock.get("dayStart")) is not int or abs(clock["dayStart"]) > 100000000
                or type(clock.get("realAt")) is not int or not 0 <= clock["realAt"] < 8640000000000000
                or previous and clock["realAt"] < previous.get("clock", {}).get("realAt", previous["stamp"])
                or any(type(clock.get(k)) is not int or clock[k] not in (1, 12, 24, 60, 120, 360) for k in rates)):
            raise ValueError("invalid world clock")
    validate_society(data, previous)
    if modern:
        if not isinstance(data["job"], dict) or not all(isinstance(data.get(key), list)
                                                       for key in ("beds", "lands", "built", "friends")):
            raise ValueError("invalid continent fields")
        validate_spaces(data)
        validate_events(data, previous)
        validate_civic(data, previous)
        lands, route = data["lands"], data["job"].get("route")
        cells = 196608 if "mapWidth" in data else 49152
        surveys, names, job = data.get("surveys", 0), data.get("wild", []), data["job"]
        tracks = data.get("tracks", [])
        if (type(surveys) is not int or not 0 <= surveys < 2**53 or not isinstance(names, list) or len(names) > 512
                or not isinstance(tracks, list) or len(tracks) > min(128, surveys)
                or any(type(i) is not int or not 0 <= i < 2**53 for i in tracks)
                or "surveyId" in job and (job.get("survey") is not True or type(job["surveyId"]) is not int
                                           or not 0 <= job["surveyId"] < 2**53)
                or any(not isinstance(name, str) or not 1 <= len(name.encode()) <= 96 for name in names)
                or "survey" in job and (job["survey"] is not True or job.get("act") != "explore" or "pier" not in data["built"])):
            raise ValueError("invalid exploration")
        extra = sum(key in data["built"] for key in ("terrace", "mill", "glasshouse"))
        if (len(lands) != 12 or len(data["beds"]) != 12 + 64 * extra or len(data["friends"]) != 24
                or type(data.get("home")) is not int or not 0 <= data["home"] < cells or not isinstance(route, list)
                or not 1 <= len(route) <= 2048 or any(type(p) is not int or not 0 <= p < cells for p in route)
                or any(type(data.get(key)) is not int or data[key] < 0 for key in ("nextTrip", "nextBuild"))
                or any(not isinstance(row, dict) or type(row.get(k)) is not int or row[k] < 0
                       for rows, keys in ((lands, ("visits", "last", "cut")), (data["beds"], ("kind", "watered", "planted")))
                       for row in rows for k in keys)
                or any(bed["kind"] >= 40 for bed in data["beds"])):
            raise ValueError("invalid continent")
        if "scars" in data:
            scars = data["scars"]
            if (not isinstance(scars, list) or len(scars) > 256
                    or any(not isinstance(row, list) or len(row) != 4
                           or any(type(v) is not int for v in row)
                           or not 0 <= row[0] < cells or not 0 <= row[1] <= 6
                           or not 0 <= row[2] < 8640000000000000 or not 1 <= row[3] <= 3
                           for row in scars)
                    or len({row[0] for row in scars}) != len(scars)):
                raise ValueError("invalid terrain scars")
    if "animals" in data:
        validate_animals(data["animals"])
    if "abyss" in data:
        abyss = data["abyss"]
        if (not isinstance(abyss, dict) or abyss.get("version") != 1
                or type(abyss.get("nextId")) is not int or abyss["nextId"] < 1
                or abyss.get("stage") not in ("dormant", "gestation", "emergence", "erosion", "warfare", "civilization", "endgame")
                or abyss.get("outcome") not in ("evolving", "surface_suppressed", "protracted_war", "dead_zones", "underground_refuge", "continental_grid", "collapsed_rebirth", "monster_kingdom", "coexistence")
                or not isinstance(abyss.get("sites"), list)
                or not isinstance(abyss.get("groups"), list)
                or not isinstance(abyss.get("relations"), list)
                or not isinstance(abyss.get("towns"), list) or len(abyss["towns"]) != len(data["society"]["counts"])
                or not isinstance(abyss.get("history"), list)
                or not isinstance(abyss.get("pet"), dict)):
            raise ValueError("invalid abyss")
    if "customPlots" in data:
        plots = data["customPlots"]
        if not isinstance(plots, list):
            raise ValueError("invalid custom plots")
        seen_p = set()
        for b in plots:
            if (not isinstance(b, dict)
                    or type(b.get("p")) is not int or not 0 <= b["p"] < 196608 or b["p"] in seen_p
                    or type(b.get("kind")) is not int or not 0 <= b["kind"] < 40
                    or type(b.get("watered")) is not int or not 0 <= b["watered"] <= 10
                    or type(b.get("planted")) is not int or b["planted"] < 0
                    or "ruined" in b and b["ruined"] is not True):
                raise ValueError("invalid custom plot")
            seen_p.add(b["p"])
    build_ids = set()
    if "customBuilds" in data:
        builds = data["customBuilds"]
        if not isinstance(builds, list):
            raise ValueError("invalid custom builds")
        for b in builds:
            if (not isinstance(b, dict)
                    or type(b.get("id")) is not int or b["id"] < 1 or b["id"] in build_ids
                    or not isinstance(b.get("kind"), str) or not 0 < len(b["kind"].encode("utf-16-le")) <= 96
                    or not isinstance(b.get("name"), str) or not 0 < len(b["name"].encode("utf-16-le")) <= 128
                    or type(b.get("p")) is not int or not 0 <= b["p"] < 196608
                    or type(b.get("level")) is not int or not 1 <= b["level"] < 2**53
                    or type(b.get("at")) is not int or b["at"] < 0
                    or type(b.get("hp")) is not int or not 0 <= b["hp"] <= 100):
                raise ValueError("invalid custom build")
            build_ids.add(b["id"])
    if "landmarkMods" in data:
        mods = data["landmarkMods"]
        if not isinstance(mods, dict):
            raise ValueError("invalid landmark mods")
        for k, m in mods.items():
            if (k not in data.get("built", []) or not isinstance(m, dict)
                    or type(m.get("hp")) is not int or not 0 <= m["hp"] <= 100
                    or "p" in m and (type(m["p"]) is not int or not 0 <= m["p"] < 196608)
                    or "kind" in m and (not isinstance(m["kind"], str) or not 0 < len(m["kind"].encode("utf-16-le")) <= 96)
                    or "name" in m and (not isinstance(m["name"], str) or not 0 < len(m["name"].encode("utf-16-le")) <= 128)
                    or "level" in m and (type(m["level"]) is not int or not 1 <= m["level"] < 2**53)
                    or "demolished" in m and m["demolished"] is not True):
                raise ValueError("invalid landmark mod")
    if "aiPlan" in data:
        p = data["aiPlan"]
        valid_focus = {"farm", "fish", "mine", "wood", "forage", "build", "cook", "feed", "craft", "explore", "visit", "trade", "rest", "decorate"}
        focus = p.get("focus") if isinstance(p, dict) else None
        if (not isinstance(p, dict)
                or type(p.get("day")) is not int or p["day"] < 0
                or type(p.get("at")) is not int or not 0 <= p["at"] < 8640000000000000
                or type(p.get("stepsLeft")) is not int or not 0 <= p["stepsLeft"] <= 8
                or p.get("wish") not in ("garden", "angler", "builder", "wander", "friends", "ranch")
                or not isinstance(focus, list) or not 1 <= len(focus) <= 3
                or len(set(focus)) != len(focus) or any(a not in valid_focus for a in focus)
                or "region" in p and (type(p["region"]) is not int or not 0 <= p["region"] < 12)
                or "buildFocus" in p and p["buildFocus"] not in ("home", "farm", "craft", "trade", "culture", "defense", "medical")
                or "ruinPolicy" in p and p["ruinPolicy"] not in ("repair", "repurpose", "demolish")
                or "abyssPath" in p and p["abyssPath"] not in ("ranch", "adventurer", "crafter", "defender", "tamer", "refugee", "diplomat")
                or "goal" in p and (not isinstance(p["goal"], str) or not 0 < len(p["goal"].encode("utf-16-le")) <= 96 or "\r" in p["goal"] or "\n" in p["goal"])
                or not isinstance(p.get("thought"), str) or len(p["thought"].encode("utf-16-le")) > 120
                or "\r" in p["thought"] or "\n" in p["thought"]):
            raise ValueError("invalid ai plan")
    if "chronicle" in data:
        chron = data["chronicle"]
        valid_kinds = {
            "home_built", "home_damaged", "home_destroyed", "home_rebuilt", "exiled", "injured",
            "friend_lost", "friend_bond", "region_first", "monster_seen", "monster_fought",
            "monster_tamed", "animal_tamed", "disaster_lived", "milestone"
        }
        if not isinstance(chron, list) or len(chron) > 48:
            raise ValueError("invalid chronicle")
        for m in chron:
            if (not isinstance(m, dict)
                    or type(m.get("day")) is not int or m["day"] < 0
                    or type(m.get("lastDay")) is not int or m["lastDay"] < m["day"]
                    or m.get("kind") not in valid_kinds
                    or type(m.get("region")) is not int or not 0 <= m["region"] < 12
                    or type(m.get("weight")) is not int or not 1 <= m["weight"] <= 5
                    or type(m.get("count")) is not int or not 1 <= m["count"] <= 9999):
                raise ValueError("invalid chronicle entry")
    if "aiOrder" in data:
        o = data["aiOrder"]
        valid_acts = {"farm", "fish", "mine", "wood", "forage", "build", "cook", "feed", "craft", "explore", "tame", "livestock", "visit", "trade", "rest", "sleep", "decorate", "event"}
        def short_ok(v, max_u16):
            return isinstance(v, str) and 0 < len(v.encode("utf-16-le")) <= max_u16 and "\r" not in v and "\n" not in v
        if (not isinstance(o, dict)
                or type(o.get("day")) is not int or o["day"] < 0
                or type(o.get("at")) is not int or not 0 <= o["at"] < 8640000000000000
                or o.get("act") not in valid_acts
                or "region" in o and (type(o["region"]) is not int or not 0 <= o["region"] < 12)
                or "exploreUnknown" in o and o["exploreUnknown"] is not True
                or "balloon" in o and o["balloon"] is not True
                or "buildOp" in o and o["buildOp"] not in ("none", "new", "upgrade", "repair", "repurpose", "demolish")
                or "buildTarget" in o and not short_ok(o["buildTarget"], 96)
                or "buildTo" in o and not short_ok(o["buildTo"], 96)
                or "buildPlace" in o and o["buildPlace"] not in ("home", "water", "woods", "town", "outpost", "here")
                or "civBuy" in o and o["civBuy"] not in ("none", "gear", "vehicle", "refill")
                or "animalKind" in o and not short_ok(o["animalKind"], 48)
                or "mountId" in o and (type(o["mountId"]) is not int or o["mountId"] < 0)
                or "visitKey" in o and (o.get("act") != "visit" or type(o["visitKey"]) is not int or not 0 <= o["visitKey"] < 2**53)
                or "eventId" in o and (type(o["eventId"]) is not int or o["eventId"] < 1)
                or "eventResponse" in o and o["eventResponse"] not in ("观察", "帮忙", "调查", "记录", "社交", "避险")
                or "wish" in o and o["wish"] not in ("garden", "angler", "builder", "wander", "friends", "ranch")
                or "abyssPath" in o and o["abyssPath"] not in ("ranch", "adventurer", "crafter", "defender", "tamer", "refugee", "diplomat")
                or "goal" in o and not short_ok(o["goal"], 96)
                or not isinstance(o.get("thought"), str) or len(o["thought"].encode("utf-16-le")) > 120
                or "\r" in o["thought"] or "\n" in o["thought"]):
            raise ValueError("invalid ai order")
    job = data["job"]
    if "tameKind" in job and (job.get("act") != "forage" or not isinstance(job["tameKind"], str) or not 0 < len(job["tameKind"].encode("utf-16-le")) <= 48):
        raise ValueError("invalid tame job")
    if "livestockKind" in job and (job.get("act") != "feed" or not isinstance(job["livestockKind"], str) or not 0 < len(job["livestockKind"].encode("utf-16-le")) <= 48):
        raise ValueError("invalid livestock job")
    if "customTile" in job and (job.get("act") != "farm" or type(job["customTile"]) is not int or not 0 <= job["customTile"] < 196608):
        raise ValueError("invalid custom farm job")
    if "customBuild" in job:
        cb = job["customBuild"]
        if (job.get("act") != "build" or not isinstance(cb, dict)
                or cb.get("op") not in ("new", "upgrade", "repair", "repurpose", "demolish", "repairLandmark", "repurposeLandmark", "upgradeLandmark", "demolishLandmark")
                or type(cb.get("p")) is not int or not 0 <= cb["p"] < 196608
                or "id" in cb and (type(cb["id"]) is not int or cb["id"] not in build_ids)):
            raise ValueError("invalid custom build job")
    if "civ" in data:
        c = data["civ"]
        counts = data.get("society", {}).get("counts", [])
        if (not isinstance(c, dict) or c.get("version") != 1
                or type(c.get("day")) is not int or c["day"] < 0
                or type(c.get("nextId")) is not int or c["nextId"] < 1
                or type(c.get("exiles")) is not int or c["exiles"] < 0
                or type(c.get("totalMacroPop")) is not int or c["totalMacroPop"] < 0
                or not isinstance(c.get("towns"), list) or len(c["towns"]) != len(counts)
                or any(not isinstance(c.get(k), list) for k in ("facilities", "energyLinks", "zones", "gangs", "units", "battles", "logs"))
                or not isinstance(c.get("groupAdapt"), dict) or not isinstance(c.get("pet"), dict)):
            raise ValueError("invalid civ state")
        pet = c["pet"]
        if (type(pet.get("knownEra")) is not int or not 0 <= pet["knownEra"] <= 6
                or type(pet.get("gearEra")) is not int or not 0 <= pet["gearEra"] <= 6
                or not isinstance(pet.get("weapon"), str) or not 0 < len(pet["weapon"].encode("utf-16-le")) <= 96
                or not isinstance(pet.get("armor"), str) or not 0 < len(pet["armor"].encode("utf-16-le")) <= 96
                or "vehicleId" in pet and (not isinstance(pet["vehicleId"], str) or not 0 < len(pet["vehicleId"].encode("utf-16-le")) <= 64)
                or type(pet.get("vehicleFuel")) is not int or not 0 <= pet["vehicleFuel"] <= 100
                or type(pet.get("battlesSeen")) is not int or pet["battlesSeen"] < 0
                or type(pet.get("bounties")) is not int or pet["bounties"] < 0
                or type(pet.get("wanted")) is not int or not 0 <= pet["wanted"] <= 100):
            raise ValueError("invalid civ pet")
        for idx, t in enumerate(c["towns"]):
            if (not isinstance(t, dict) or t.get("town") != idx
                    or not isinstance(t.get("demo"), dict) or not isinstance(t.get("stock"), dict)
                    or not isinstance(t.get("forces"), dict) or not isinstance(t.get("gov"), dict)
                    or not isinstance(t["gov"].get("prison"), dict)
                    or type(t["gov"]["prison"].get("p")) is not int or not 0 <= t["gov"]["prison"]["p"] < 196608
                    or type(t["gov"]["prison"].get("era")) is not int or not 0 <= t["gov"]["prison"]["era"] <= 6):
                raise ValueError("invalid civ town")
            if "env" in t:
                env = t["env"]
                if (not isinstance(env, dict)
                        or any(type(env.get(k)) is not int or not 0 <= env[k] <= 100 for k in ("air", "water", "soil", "aqi"))):
                    raise ValueError("invalid civ town env")
            if "domains" in t:
                dm = t["domains"]
                if (not isinstance(dm, dict)
                        or type(dm.get("civEra")) is not int or not 0 <= dm["civEra"] <= 6
                        or any(type(dm.get(k)) is not int or not 0 <= dm[k] <= 100
                               for k in ("science", "industry", "agro", "urban", "energy", "transit",
                                         "military", "medical", "education", "info", "automation", "living"))):
                    raise ValueError("invalid civ town domains")
            if "assets" in t:
                a = t["assets"]
                if (not isinstance(a, dict)
                        or any(type(a.get(k)) is not int or a[k] < 0
                               for k in ("tractors", "locomotives", "trucks", "machines", "robots", "spacecraft", "orbitalCollectors"))):
                    raise ValueError("invalid civ town assets")
            if "assetOps" in t:
                o = t["assetOps"]
                if (not isinstance(o, dict)
                        or any(type(o.get(k)) is not int or o[k] < 0
                               for k in ("brokenTractors", "brokenLocomotives", "brokenTrucks", "brokenMachines", "brokenRobots", "brokenSpacecraft",
                                         "activeTractors", "activeLocomotives", "activeTrucks", "activeMachines", "activeRobots", "activeSpacecraft",
                                         "drivers", "agroCrew", "techCrew"))):
                    raise ValueError("invalid civ town assetOps")
            if "queue" in t:
                q = t["queue"]
                fac_specs = {
                    "woodyard": (4, {"原木": 6}, None),
                    "charcoal_kiln": (6, {"石材": 6, "黏土砂石": 4}, None),
                    "waterwheel": (8, {"原木": 8, "石材": 4}, None),
                    "windmill": (8, {"原木": 8, "石材": 4}, None),
                    "coal_shallow": (12, {"原木": 8, "石材": 6, "基础工具": 2}, None),
                    "coal_deep": (20, {"砖瓦水泥": 10, "钢材": 6, "机械零件": 2}, None),
                    "oil_rig": (24, {"钢材": 10, "机械零件": 3}, None),
                    "refinery": (26, {"砖瓦水泥": 10, "钢材": 8, "机械零件": 3}, None),
                    "hydro_dam": (28, {"砖瓦水泥": 12, "钢材": 8}, {"原木": 8, "石材": 6}),
                    "thermal_plant": (22, {"砖瓦水泥": 10, "钢材": 8}, None),
                    "solar_farm": (28, {"钢材": 6, "铜材线缆": 6, "电子芯片": 2}, {"原木": 8, "石材": 6}),
                    "wind_farm": (26, {"钢材": 8, "铜材线缆": 4, "机械零件": 3}, {"原木": 8, "石材": 6}),
                    "tidal_plant": (28, {"砖瓦水泥": 10, "钢材": 8, "铜材线缆": 4}, {"原木": 8, "石材": 6}),
                    "geothermal": (30, {"钢材": 10, "机械零件": 4, "铜材线缆": 4}, None),
                    "uranium_mine": (32, {"钢材": 10, "机械零件": 4, "电子芯片": 1}, None),
                    "nuclear_plant": (48, {"砖瓦水泥": 16, "钢材": 14, "电子芯片": 4}, None),
                    "battery_station": (22, {"钢材": 6, "铜材线缆": 6, "电子芯片": 2}, None),
                    "fusion_plant": (68, {"特种合金": 14, "电子芯片": 8, "机械零件": 6}, None),
                    "crystal_reactor": (58, {"特种合金": 10, "电子芯片": 6}, None),
                    "orbital_receiver": (90, {"特种合金": 16, "电子芯片": 10, "高能晶胞": 4}, None),
                    "antimatter_core": (110, {"特种合金": 20, "电子芯片": 12, "高能晶胞": 6}, None),
                }
                zone_specs = {
                    "farm_belt": (6, {"原木": 6, "基础工具": 1}),
                    "pasture": (6, {"原木": 6, "基础工具": 1}),
                    "processing_park": (14, {"原木": 8, "石材": 6, "基础工具": 2}),
                    "greenhouse": (24, {"钢材": 8, "砖瓦水泥": 6, "电子芯片": 2}),
                    "vertical_farm": (40, {"特种合金": 10, "电子芯片": 4, "机械零件": 4}),
                    "protein_lab": (36, {"特种合金": 8, "电子芯片": 4, "机械零件": 4}),
                }
                rail_specs = {
                    "steam": (120, {"钢材": 24, "原木": 24, "石材": 16}),
                    "electric": (120, {"钢材": 16, "铜材线缆": 12}),
                    "maglev": (120, {"特种合金": 16, "电子芯片": 8}),
                }
                def fits_spec(pc, allowed):
                    return allowed is not None and all(k in allowed and type(v) is int and 1 <= v <= allowed[k] for k, v in pc.items())
                seen_q_ids = set()
                def valid_q_item(item):
                    if (not isinstance(item, dict)
                            or type(item.get("id")) is not int or item["id"] < 1 or item["id"] in seen_q_ids
                            or type(item.get("p")) is not int or not 0 <= item["p"] < 196608
                            or type(item.get("era")) is not int or not 0 <= item["era"] <= 6
                            or type(item.get("progress")) is not int or item["progress"] < 0
                            or type(item.get("totalWork")) is not int or item["totalWork"] < 1
                            or item["progress"] > item["totalWork"]
                            or "targetId" in item and (type(item["targetId"]) is not int or item["targetId"] < 0)):
                        return False
                    seen_q_ids.add(item["id"])
                    cat, kind = item.get("category"), item.get("kind")
                    acc_pat = r"f\d+_[0-5]" if cat == "rail" else rf"f{idx}_[0-5]"
                    if "paidPayer" in item:
                        pp = item["paidPayer"]
                        if not isinstance(pp, str) or not re.fullmatch(acc_pat, pp):
                            return False
                    if cat == "facility" and kind in fac_specs:
                        max_cash, primary, fallback = fac_specs[kind]
                    elif cat == "zone" and kind in zone_specs:
                        max_cash, primary = zone_specs[kind]
                        fallback = None
                    elif cat == "zone_upgrade" and kind in zone_specs:
                        tid = item.get("targetId")
                        if type(tid) is not int or tid < 1 or not any(isinstance(z, dict) and z.get("id") == tid and z.get("town") == idx for z in c["zones"]):
                            return False
                        max_cash, primary = zone_specs[kind]
                        fallback = None
                    elif cat == "rail" and kind in rail_specs and type(item.get("targetId")) is int and 0 <= item["targetId"] < 32:
                        max_cash, primary = rail_specs[kind]
                        fallback = None
                    else:
                        return False
                    if "paidShares" in item:
                        ps = item["paidShares"]
                        if (not isinstance(ps, dict) or len(ps) > 4
                                or any(not isinstance(k, str) or not re.fullmatch(acc_pat, k)
                                       or type(v) is not int or not 1 <= v <= max_cash for k, v in ps.items())
                                or sum(ps.values()) > max_cash):
                            return False
                    if "paidCash" in item and (type(item["paidCash"]) is not int or not 0 <= item["paidCash"] <= max_cash):
                        return False
                    if "paidYuan" in item and (type(item["paidYuan"]) is not int or not 0 <= item["paidYuan"] <= 10**15):
                        return False
                    if "paidCost" in item:
                        pc = item["paidCost"]
                        if not isinstance(pc, dict) or len(pc) > 8 or not (fits_spec(pc, primary) or fits_spec(pc, fallback)):
                            return False
                    return True
                if not isinstance(q, list) or len(q) > 16 or not all(valid_q_item(item) for item in q):
                    raise ValueError("invalid civ town queue")
            if "pendingRefunds" in t:
                prs = t["pendingRefunds"]
                if (not isinstance(prs, list) or len(prs) > 16
                        or any(not isinstance(pr, dict)
                               or not isinstance(pr.get("payer"), str) or not re.fullmatch(r"f\d+_[0-5]", pr["payer"])
                               or not isinstance(pr.get("from"), str) or not re.fullmatch(rf"f{idx}_[0-5]", pr["from"])
                               or type(pr.get("amount")) is not int or not 1 <= pr["amount"] <= 10000 for pr in prs)):
                    raise ValueError("invalid civ town pendingRefunds")
            if "grid" in t:
                gr = t["grid"]
                if (not isinstance(gr, dict)
                        or type(gr.get("storage")) is not int or gr["storage"] < 0
                        or type(gr.get("storageCap")) is not int or gr["storageCap"] < 0
                        or gr["storage"] > gr["storageCap"]
                        or type(gr.get("hospitalPowered")) is not bool
                        or type(gr.get("priorityCut")) is not int or gr["priorityCut"] < 0
                        or type(gr.get("lossPct")) is not int or not 0 <= gr["lossPct"] <= 100):
                    raise ValueError("invalid civ town grid")
            if "econ" in t:
                ec = t["econ"]
                MAX_ECON = 10**15
                ok_m = lambda v: type(v) is int and 0 <= v <= MAX_ECON
                ok_s = lambda v, lo=-MAX_ECON, hi=MAX_ECON: type(v) is int and lo <= v <= hi
                if (not isinstance(ec, dict)
                        or ec.get("version") != 1
                        or type(ec.get("currencyEra")) is not int or not 0 <= ec["currencyEra"] <= 6
                        or type(ec.get("macroPop")) is not int or not 0 <= ec["macroPop"] <= 12_000_000
                        or type(ec.get("cpi")) is not int or not 2000 <= ec["cpi"] <= 500_000
                        or not ok_s(ec.get("inflationBps"), -5000, 20000)
                        or type(ec.get("policyRateBps")) is not int or not 0 <= ec["policyRateBps"] <= 3000
                        or type(ec.get("unemploymentBps")) is not int or not 0 <= ec["unemploymentBps"] <= 10000
                        or type(ec.get("giniBps")) is not int or not 1000 <= ec["giniBps"] <= 9000
                        or not ok_s(ec.get("fiscalDeficit"))
                        or any(not ok_m(ec.get(k)) for k in (
                            "landPrice", "avgWageMonthly", "householdConsumption",
                            "gdpAnnual", "gdpPerCapita", "fiscalRevenue", "fiscalExpense",
                            "treasury", "govDebt", "militaryBudget", "publicServiceCost",
                            "monetaryBase", "bankDeposits", "bankLoans", "m2", "writeOffs"
                        ))):
                    raise ValueError("invalid civ town econ")
                prices = ec.get("prices")
                if (not isinstance(prices, dict) or len(prices) > 64
                        or any(not isinstance(k, str) or not 0 < len(k.encode("utf-16-le")) <= 64
                               or type(v) is not int or not 1 <= v <= 1_000_000_000 for k, v in prices.items())):
                    raise ValueError("invalid civ town econ prices")
                hist = ec.get("cpiHistory")
                if (not isinstance(hist, list) or not 1 <= len(hist) <= 24
                        or any(type(v) is not int or not 2000 <= v <= 500_000 for v in hist)):
                    raise ValueError("invalid civ town econ cpiHistory")
                firms = ec.get("firms")
                if not isinstance(firms, list) or len(firms) != 6:
                    raise ValueError("invalid civ town econ firms")
                sum_debt = 0
                sum_firm_cash = 0
                for fidx, f in enumerate(firms):
                    if (not isinstance(f, dict) or f.get("sector") != fidx
                            or any(not ok_m(f.get(k)) for k in ("cash", "inventoryVal", "fixedAssets", "debt", "revenue", "cost"))
                            or not ok_s(f.get("equity")) or not ok_s(f.get("profit"))
                            or f["equity"] != f["cash"] + f["inventoryVal"] + f["fixedAssets"] - f["debt"]
                            or type(f.get("bankrupt")) is not bool):
                        raise ValueError("invalid civ town econ firm")
                    sum_debt += f["debt"]
                    sum_firm_cash += f["cash"]
                if (ec["bankLoans"] != sum_debt
                        or ec["bankDeposits"] < sum_firm_cash
                        or ec["fiscalDeficit"] != ec["fiscalExpense"] - ec["fiscalRevenue"]
                        or ec["m2"] != ec["bankDeposits"] + (ec["monetaryBase"] // 4)
                        or any(k in ec and not ok_m(ec[k]) for k in ("monthExports", "monthImports", "monthProjectSpend"))):
                    raise ValueError("invalid civ town econ cross-account consistency")
                tiers = ec.get("householdTiers")
                if not isinstance(tiers, list) or len(tiers) != 3 or any(not ok_m(v) for v in tiers):
                    raise ValueError("invalid civ town econ tiers")
                ledger = ec.get("ledger")
                valid_ek = {"issue", "loan", "repay", "tax", "fiscal", "writeoff", "project", "wage"}
                if (not isinstance(ledger, list) or len(ledger) > 24
                        or any(not isinstance(row, list) or len(row) != 6
                               or not ok_s(row[0], -50000, 10_000_000)
                               or row[1] not in valid_ek
                               or not isinstance(row[2], str) or not 0 < len(row[2].encode("utf-16-le")) <= 96
                               or not isinstance(row[3], str) or not 0 < len(row[3].encode("utf-16-le")) <= 96
                               or not ok_m(row[4]) or row[4] < 1
                               or not isinstance(row[5], str) or len(row[5].encode("utf-16-le")) > 256
                               for row in ledger)):
                    raise ValueError("invalid civ town econ ledger")
        if "econVersion" in c and (type(c["econVersion"]) is not int or c["econVersion"] != 1):
            raise ValueError("invalid civ econVersion")
        if "railways" in c:
            rails = c["railways"]
            if (not isinstance(rails, list) or len(rails) > 32
                    or any(not isinstance(rl, dict)
                           or type(rl.get("link")) is not int or not 0 <= rl["link"] < 32
                           or rl.get("gauge") not in ("steam", "electric", "maglev")
                           or type(rl.get("hp")) is not int or not 0 <= rl["hp"] <= 100
                           or type(rl.get("builtPct")) is not int or not 0 <= rl["builtPct"] <= 100
                           or type(rl.get("freightTotal")) is not int or rl["freightTotal"] < 0
                           for rl in rails)):
                raise ValueError("invalid civ railways")
        if "chaos" in c:
            ch = c["chaos"]
            valid_domains = {"grid", "supply", "market", "tech", "order", "route", "geo", "ecology"}
            def ok_chain(bc):
                if (not isinstance(bc, dict) or type(bc.get("id")) is not int or bc["id"] < 1
                        or type(bc.get("originTown")) is not int or not 0 <= bc["originTown"] < len(counts)
                        or bc.get("originKind") not in ("pet", "npc", "wildlife", "infra")
                        or bc.get("status") not in ("active", "settled", "fizzled")
                        or type(bc.get("intensity")) is not int or not 1 <= bc["intensity"] <= 3
                        or type(bc.get("nextDay")) is not int or bc["nextDay"] < 0
                        or not isinstance(bc.get("steps"), list) or not 1 <= len(bc["steps"]) <= 6):
                    return False
                return all(
                    isinstance(st, dict) and type(st.get("day")) is int and st["day"] >= 0
                    and type(st.get("town")) is int and 0 <= st["town"] < len(counts)
                    and st.get("domain") in valid_domains
                    and type(st.get("p")) is int and 0 <= st["p"] < 196608
                    and isinstance(st.get("title"), str) and 0 < len(st["title"].encode("utf-16-le")) <= 128
                    and isinstance(st.get("effect"), str) and 0 < len(st["effect"].encode("utf-16-le")) <= 512
                    for st in bc["steps"]
                )
            if (not isinstance(ch, dict)
                    or not isinstance(ch.get("x"), (int, float)) or isinstance(ch.get("x"), bool) or not 0.0 <= float(ch["x"]) <= 1.0
                    or not isinstance(ch.get("y"), (int, float)) or isinstance(ch.get("y"), bool) or not 0.0 <= float(ch["y"]) <= 1.0
                    or type(ch.get("tension")) is not int or not 0 <= ch["tension"] <= 100
                    or type(ch.get("lastDay")) is not int or ch["lastDay"] < 0
                    or not isinstance(ch.get("chains"), list) or len(ch["chains"]) > 8 or not all(ok_chain(bc) for bc in ch["chains"])
                    or not isinstance(ch.get("history"), list) or len(ch["history"]) > 24 or not all(ok_chain(bc) for bc in ch["history"])):
                raise ValueError("invalid civ chaos")
    if "tectonics" in data:
        t = data["tectonics"]
        def ok_num(v, lo, hi):
            return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(float(v)) and lo <= float(v) <= hi
        if (not isinstance(t, dict) or t.get("version") != 1
                or type(t.get("day")) is not int or t["day"] < 0
                or type(t.get("ashDays")) is not int or not 0 <= t["ashDays"] <= 365
                or any(type(t.get(k)) is not int or t[k] < 0 for k in ("quakes", "eruptions", "tsunamis"))):
            raise ValueError("invalid tectonics")
        plates = t.get("plates")
        if not isinstance(plates, list) or not 2 <= len(plates) <= 8:
            raise ValueError("invalid tectonic plates")
        plate_ids = set()
        for pl in plates:
            if (not isinstance(pl, dict) or type(pl.get("id")) is not int or not 0 <= pl["id"] <= 15 or pl["id"] in plate_ids
                    or not isinstance(pl.get("name"), str) or not 0 < len(pl["name"].encode("utf-16-le")) <= 64
                    or pl.get("kind") not in ("continental", "oceanic")
                    or not ok_num(pl.get("cx"), 0, 512) or not ok_num(pl.get("cy"), 0, 384)
                    or not ok_num(pl.get("vx"), -2, 2) or not ok_num(pl.get("vy"), -2, 2)
                    or not ok_num(pl.get("driftX"), -500, 500) or not ok_num(pl.get("driftY"), -500, 500)
                    or type(pl.get("stress")) is not int or not 0 <= pl["stress"] <= 100):
                raise ValueError("invalid tectonic plate")
            plate_ids.add(pl["id"])
        boundaries = t.get("boundaries")
        if not isinstance(boundaries, list) or len(boundaries) > 24:
            raise ValueError("invalid tectonic boundaries")
        for b in boundaries:
            if (not isinstance(b, dict) or type(b.get("id")) is not int or b["id"] < 1
                    or b.get("a") not in plate_ids or b.get("b") not in plate_ids or b["a"] == b["b"]
                    or b.get("kind") not in ("convergent", "divergent", "transform")
                    or type(b.get("p")) is not int or not 0 <= b["p"] < 196608
                    or not isinstance(b.get("points"), list) or len(b["points"]) > 24
                    or any(type(pt) is not int or not 0 <= pt < 196608 for pt in b["points"])
                    or type(b.get("stress")) is not int or not 0 <= b["stress"] <= 100
                    or type(b.get("activity")) is not int or b["activity"] < 0
                    or type(b.get("lastDay")) is not int or b["lastDay"] < 0):
                raise ValueError("invalid tectonic boundary")
        mods = t.get("mods")
        if not isinstance(mods, list) or len(mods) > 320:
            raise ValueError("invalid tectonic mods")
        seen_p = set()
        valid_lf = {"ridge", "volcano", "lava", "rift", "lake", "fault", "ash"}
        for m in mods:
            if (not isinstance(m, list) or len(m) != 5
                    or type(m[0]) is not int or not 0 <= m[0] < 196608 or m[0] in seen_p
                    or m[1] not in valid_lf
                    or type(m[2]) is not int or not -12 <= m[2] <= 12
                    or type(m[3]) is not int or m[3] < 0
                    or type(m[4]) is not int or not 1 <= m[4] <= 3):
                raise ValueError("invalid tectonic mod")
            seen_p.add(m[0])
        logs = t.get("logs")
        if not isinstance(logs, list) or len(logs) > 96:
            raise ValueError("invalid tectonic logs")
        valid_ev = {"earthquake", "eruption", "tsunami", "rift_collapse", "uplift"}
        for l in logs:
            if (not isinstance(l, dict) or type(l.get("day")) is not int or l["day"] < 0
                    or l.get("kind") not in valid_ev
                    or not ok_num(l.get("magnitude"), 1, 10)
                    or type(l.get("p")) is not int or not 0 <= l["p"] < 196608
                    or not isinstance(l.get("text"), str) or not 0 < len(l["text"].encode("utf-16-le")) <= 512):
                raise ValueError("invalid tectonic log")
    encoded = json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    if not modern and len(encoded.encode()) > 65536:
        raise ValueError("oversized world snapshot")
    return encoded


def sync_world(conn, pet, request, owned):
    if not isinstance(request, dict) or set(request) - {"parts"} != {"revision", "base", "update"}:
        raise ValueError("invalid world request")
    conn.execute("CREATE TABLE IF NOT EXISTS pet_world(pet TEXT PRIMARY KEY, revision INTEGER, token TEXT, body TEXT)")
    conn.execute("CREATE TABLE IF NOT EXISTS world_changes(pet TEXT PRIMARY KEY, parent TEXT, token TEXT, body TEXT)")
    row = conn.execute("SELECT revision,token,body FROM pet_world WHERE pet=?", (pet,)).fetchone()
    revision, token, body = row or (0, "", None)
    known, base, update = request["revision"], request["base"], request["update"]
    if type(known) is not int or not 0 <= known <= revision or (known == revision and base != token):
        raise ValueError("world identity or revision moved backwards")
    if (known == 0 and base != "") or (known > 0 and ident(base) == token and known != revision):
        raise ValueError("invalid world base")
    if update is not None:
        if not isinstance(update, dict) or set(update) - {"changes"} != {"token", "data"} or ident(update["token"]) == base:
            raise ValueError("invalid world update")
        if update["token"] == token:
            previous = json.loads(body)
            if previous != expand_world(update, previous):
                raise ValueError("world write identity conflict")
    # A device taking over an expired lease first sees the current snapshot.
    if owned and update is not None and known == revision:
        previous = json.loads(body) if body else None
        encoded = validate_world(expand_world(update, previous), previous)
        revision, token, body = revision + 1, update["token"], encoded
        conn.execute("INSERT OR REPLACE INTO pet_world VALUES(?,?,?,?)", (pet, revision, token, body))
        if "changes" in update:
            conn.execute("INSERT OR REPLACE INTO world_changes VALUES(?,?,?,?)",
                         (pet, base, token, json.dumps(update["changes"], separators=(",", ":"))))
        else:
            conn.execute("DELETE FROM world_changes WHERE pet=?", (pet,))
    result = {"revision": revision, "token": token}
    if body and (token != base or update) and (not update or token != update.get("token")):
        result["data"] = json.loads(body)
        if request.get("parts") is True and update is None and known + 1 == revision:
            patch = conn.execute("SELECT body FROM world_changes WHERE pet=? AND parent=? AND token=?",
                                 (pet, base, token)).fetchone()
            if patch:
                result["changes"] = json.loads(patch[0])
                for key in ("lands", "beds"):
                    del result["data"][key]
    return result


def sync(root, request, now=None):
    now = int(time.time() * 1000) if now is None else now
    protocol = request.get("protocol")
    fields = {"protocol", "namespace", "device", "claim", "seed", "operations"}
    if protocol == 2:
        fields.add("base")
        if "world" in request:
            fields.add("world")
    if protocol not in {1, 2} or set(request) != fields:
        raise ValueError("unsupported protocol")
    base = request.get("base")
    if base is not None:
        if not isinstance(base, dict) or set(base) != {"petId", "revision", "cursor"}:
            raise ValueError("invalid sync base")
        ident(base["petId"])
        number(base["revision"], 0, 1e16)
        if base["cursor"] is not None:
            cursor_value(base["cursor"])
    namespace, device = ident(request["namespace"]), ident(request["device"])
    if not isinstance(request["claim"], bool) or not isinstance(request["operations"], list) or len(request["operations"]) > 250:
        raise ValueError("invalid batch")
    root = Path(root)
    if root.is_symlink():
        raise ValueError("unexpected storage path")
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = root / (namespace + ".sqlite3")
    if path.is_symlink():
        raise ValueError("unexpected database path")
    conn = sqlite3.connect(path, timeout=8)
    os.chmod(path, 0o600)
    try:
        conn.execute("CREATE TABLE IF NOT EXISTS state(id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL, holder TEXT, lease INTEGER)")
        conn.execute("CREATE TABLE IF NOT EXISTS received(id TEXT PRIMARY KEY, digest TEXT NOT NULL)")
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT body,holder,lease FROM state WHERE id=1").fetchone()
        if protocol == 2 and not row:
            if base is not None:
                raise ValueError("shared document is missing")
            if request["seed"] is None:
                return {"needsSeed": True}
        doc, holder, lease = (validate(json.loads(row[0])), row[1], row[2]) if row else (initial(request["seed"], now), "", 0)
        if base is not None and (doc["petId"] != base["petId"] or doc["revision"] < base["revision"]):
            raise ValueError("shared identity or revision moved backwards")
        owned = holder == device and lease > now
        previous = copy.deepcopy(doc) if protocol == 2 and row else None
        advance(doc, now)
        interacted = False
        for op in request["operations"]:
            key = ident(op.get("id"))
            digest = hashlib.sha256(json.dumps(op, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
            old = conn.execute("SELECT digest FROM received WHERE id=?", (key,)).fetchone()
            if old:
                if old[0] != digest:
                    raise ValueError("operation identity conflict")
                continue
            if op.get("kind") == "social" and op["data"].get("type") == "reserve" and op["data"].get("manual") is True:
                holder, lease = device, now + 45000
            restricted = (op.get("kind") == "social" and op["data"].get("type") in {"reserve", "commit"}) or (op.get("kind") == "brain" and op["data"].get("type") == "decision")
            if not (restricted and (holder != device or lease <= now)):
                apply(doc, op, now)
            interacted = interacted or op.get("kind") == "care" or (op.get("kind") == "social" and op["data"].get("type") == "user")
            doc["revision"] += 1
            conn.execute("INSERT INTO received VALUES(?,?)", (key, digest))
        if request["claim"] and (holder == device or lease <= now or interacted):
            holder, lease = device, now + 45000
        validate(doc)
        body = json.dumps(doc, ensure_ascii=False)
        response = delta_response(conn, base, row[0] if row else None, previous, doc, body) if protocol == 2 else {"document": doc}
        if "world" in request:
            response["world"] = sync_world(conn, doc["petId"], request["world"], owned and base is not None)
        if protocol == 2 and row:
            conn.execute("UPDATE state SET body=?,holder=?,lease=? WHERE id=1", (body, holder, lease))
        else:
            conn.execute("INSERT OR REPLACE INTO state VALUES(1,?,?,?)", (body, holder, lease))
        conn.commit()
        return {**response, "acknowledged": [x["id"] for x in request["operations"]],
                "active": holder == device and lease > now, "serverTime": now}
    finally:
        conn.close()


if __name__ == "__main__":
    try:
        os.umask(0o077)
        request = json.load(sys.stdin.buffer)
        result = sync(Path.home() / ".local/share/penguinpal-sync/v1", request)
        sys.stdout.write(json.dumps(result, ensure_ascii=False))
    except Exception:
        sys.stderr.write("PenguinPal sync failed: check Python 3, account storage permissions and data format.\n")
        sys.exit(1)
