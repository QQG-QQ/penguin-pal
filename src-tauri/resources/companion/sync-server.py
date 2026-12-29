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


def sync_world(conn, pet, request, owned):
    if not isinstance(request, dict) or set(request) != {"revision", "base", "update"}:
        raise ValueError("invalid world request")
    conn.execute("CREATE TABLE IF NOT EXISTS pet_world(pet TEXT PRIMARY KEY, revision INTEGER, token TEXT, body TEXT)")
    row = conn.execute("SELECT revision,token,body FROM pet_world WHERE pet=?", (pet,)).fetchone()
    revision, token, body = row or (0, "", None)
    known, base, update = request["revision"], request["base"], request["update"]
    if type(known) is not int or not 0 <= known <= revision or (known == revision and base != token):
        raise ValueError("world identity or revision moved backwards")
    if (known == 0 and base != "") or (known > 0 and ident(base) == token and known != revision):
        raise ValueError("invalid world base")
    if update is not None:
        if not isinstance(update, dict) or set(update) != {"token", "data"} or ident(update["token"]) == base:
            raise ValueError("invalid world update")
        if update["token"] == token and json.loads(body) != update["data"]:
            raise ValueError("world write identity conflict")
    # A device taking over an expired lease first sees the current snapshot.
    if owned and update is not None and known == revision:
        data = update["data"]
        encoded = json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        if (len(encoded.encode()) > 65536 or not isinstance(data, dict) or data.get("version") != 2
                or not {"job", "bag", "beds", "journal", "seed", "time", "stamp"} <= data.keys()
                or {"weather", "city", "provider"} & data.keys() or type(data["stamp"]) is not int
                or data["time"] != data["stamp"] or not 0 <= data["stamp"] < 2**53
                or (body and data["stamp"] < json.loads(body)["stamp"])):
            raise ValueError("invalid world snapshot")
        revision, token, body = revision + 1, update["token"], encoded
        conn.execute("INSERT OR REPLACE INTO pet_world VALUES(?,?,?,?)", (pet, revision, token, body))
    result = {"revision": revision, "token": token}
    if body and (token != base or update) and (not update or token != update.get("token")):
        result["data"] = json.loads(body)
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
