"""E1: run every Sign-Speak REST capability once and record what comes back.

Resumable: each finished trial is appended to results/e1_capabilities/trials.jsonl
at once; a rerun skips finished trials and retries failures.
Usage: python run.py probe | all
"""
import concurrent.futures as cf, json, pathlib, sys, threading, time, urllib.error, urllib.request, uuid

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT, MEDIA = ROOT / "results/e1_capabilities", ROOT / "data/generated"
LOG, BASE, LOCK = OUT / "trials.jsonl", "https://api.sign-speak.com/v1", threading.Lock()
KEY = next(l.split("=", 1)[1].strip() for l in (ROOT / ".env").read_text().splitlines() if l.startswith("SIGN_SPEAK_API_KEY="))
T0 = int(time.time()) - 7 * 86400

SENTENCES = {
    "greeting": "Hi! Nice to meet you.",
    "question": "What time does the library close today?",
    "number": "My appointment is at three thirty on Tuesday.",
    "medical": "I am allergic to penicillin.",
    "negation": "I do not want to cancel my order.",
    "name": "My name is Fatima and I live in Boston.",
    "islamic": "Prayer is the pillar of the religion.",
    "long": "Yesterday my son was sick, so I stayed home from work and called the doctor.",
}
IRIS = ["iris.5.glimpse", "iris.5.glance", "iris.5.view", "iris.5.gaze"]


def call(method, path, body=None, headers=None, raw=None, tries=5):
    h = {"Authorization": f"Bearer {KEY}", "User-Agent": "curl/8", **(headers or {})}
    data = raw
    if body is not None:
        data, h["Content-Type"] = json.dumps(body).encode(), "application/json"
    for n in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(BASE + path, data=data, headers=h, method=method), timeout=90) as r:
                b = r.read()
                return json.loads(b) if "json" in r.headers.get("Content-Type", "") else b
        except urllib.error.HTTPError as e:
            msg = e.read().decode(errors="replace")[:600]
            if e.code in (429, 500, 503) and "quota" not in msg and n < tries - 1:
                time.sleep(float(e.headers.get("Retry-After") or 2 ** n)); continue
            raise RuntimeError(f"{e.code} {msg}")


def job(path, body, limit=420):
    t = time.time()
    r = call("POST", path, body, {"Idempotency-Key": str(uuid.uuid4())})
    while r["status"] in ("queued", "in_progress"):
        if time.time() - t > limit: raise RuntimeError(f"timeout, still {r['status']}: {r['id']}")
        time.sleep(2); r = call("GET", f"{path}/{r['id']}")
    if r["status"] != "completed": raise RuntimeError(json.dumps(r.get("error")))
    return r, round(time.time() - t, 1)


def upload(p):
    b = uuid.uuid4().hex
    raw = (f'--{b}\r\nContent-Disposition: form-data; name="purpose"\r\n\r\ninput\r\n--{b}\r\nContent-Disposition: form-data; '
           f'name="file"; filename="{p.name}"\r\nContent-Type: application/octet-stream\r\n\r\n').encode() + p.read_bytes() + f"\r\n--{b}--\r\n".encode()
    f = call("POST", "/files", raw=raw, headers={"Content-Type": f"multipart/form-data; boundary={b}"})
    while f["status"] == "processing": time.sleep(1); f = call("GET", f"/files/{f['id']}")
    if f["status"] != "ready": raise RuntimeError(json.dumps(f))
    return f["id"]


def save(url, p):
    p.parent.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(url, timeout=120) as r: p.write_bytes(r.read())
    return p.relative_to(ROOT).as_posix()


def done():
    return {r["trial"]: r for r in map(json.loads, LOG.read_text("utf8").splitlines()) if r["ok"]} if LOG.exists() else {}


def trial(name, fn):
    if name in done(): return
    try: rec = {"trial": name, "ok": True, **fn()}
    except Exception as e: rec = {"trial": name, "ok": False, "error": repr(e)[:700]}
    rec["at"] = time.strftime("%Y-%m-%dT%H:%M:%S")
    with LOCK, LOG.open("a", encoding="utf8") as f: f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    print("ok  " if rec["ok"] else "FAIL", name, rec.get("latency_s", ""), str(rec.get("text") or rec.get("error") or "")[:200], flush=True)


def gen(name, inp, ext="mp4", **kw):
    r, s = job("/sign/generations", {"model": "slg.3.md", "input": inp, **kw})
    return {"latency_s": s, "model": r["model"], "usage": r["usage"], "duration_s": r["output"].get("duration_sec"),
            "segments": r["segments"], "file": save(r["output"]["url"], MEDIA / f"{name}.{ext}"), "request": kw}


def read(video, model, fmt="json", **kw):
    r, s = job("/sign/translations", {"model": model, "input": {"file_id": upload(video)}, "response_format": fmt, **kw})
    o = {"latency_s": s, "model": r["model"], "text": r["text"], "confidence": r["confidence"], "segments": r["segments"], "usage": r["usage"]}
    if r.get("caption_file"): o["caption_file"] = save(r["caption_file"]["url"], OUT / f"captions_{model}.{fmt}")
    return o


def usage():
    u = call("GET", f"/usage?start_time={T0}&group_by=model&group_by=modality")
    (OUT / "usage.json").write_text(json.dumps(u, indent=1))
    for d in u["data"]: print("usage", d.get("model"), d.get("line"), "sec", d.get("input_seconds"), "credits", d.get("credits"))
    print("credits total", round(sum(d.get("credits") or 0 for d in u["data"]), 3))


def pool(jobs):
    with cf.ThreadPoolExecutor(6) as ex: list(ex.map(lambda j: trial(*j), jobs))


def main(stage):
    OUT.mkdir(parents=True, exist_ok=True)
    sent = lambda k: (f"slg/sentence/{k}", lambda: {"reference": SENTENCES[k], **gen(f"sentence_{k}", {"text": SENTENCES[k]})})
    vid = lambda k: MEDIA / f"sentence_{k}.mp4"
    if stage == "probe":
        trial(*sent("greeting")); trial("slr/iris.5.glance/greeting", lambda: {"reference": SENTENCES["greeting"], **read(vid("greeting"), "iris.5.glance")})
        time.sleep(5); return usage()

    q, wav = SENTENCES["question"], MEDIA / "speech_question.mp3"
    def tts():
        t = time.time(); b = call("POST", "/audio/speech", {"input": q, "voice": "default-female"}); wav.write_bytes(b)
        return {"latency_s": round(time.time() - t, 1), "bytes": len(b), "file": wav.relative_to(ROOT).as_posix()}
    def asr():
        r, s = job("/audio/transcriptions", {"model": "asr.1", "input": {"file_id": upload(wav)}})
        return {"latency_s": s, "reference": q, "text": r["text"], "segments": r["segments"], "usage": r["usage"]}
    def tr(lang):
        t = time.time(); r = call("POST", "/text/translations", {"text": q, "target_language": lang})
        return {"latency_s": round(time.time() - t, 2), **r}
    timed = [{"start": 0, "end": 3, "text": "Water boils at one hundred degrees."}, {"start": 4, "end": 7, "text": "Ice melts at zero degrees."}]
    first = [sent(k) for k in SENTENCES]
    first += [(f"slg/model/{m}", lambda m=m: gen(f"model_{m}", {"text": q}, model=m)) for m in ("slg.3.xs", "slg.3.sm", "slg.3.lg")]
    first += [(f"slg/avatar/{a}", lambda a=a: gen(f"avatar_{a}", {"text": q}, avatar=a)) for a in ("v2-subject-1", "v2-subject-2", "v2-subject-3")]
    first += [("slg/transparent", lambda: gen("transparent", {"text": SENTENCES["greeting"]}, "mov", avatar="v2-subject-2", background="transparent")),
              ("slg/solid", lambda: gen("solid", {"text": SENTENCES["greeting"]}, avatar="v2-subject-2", background="solid", background_color="#1F4FD8")),
              ("slg/timed_segments", lambda: gen("timed_segments", {"segments": timed})), ("tts/speech", tts)]
    first += [(f"text/{l}", lambda l=l: tr(l)) for l in ("ar", "es", "tr", "ur", "fr")]
    pool(first)
    second = [(f"slr/{m}/{k}", lambda m=m, k=k: {"reference": SENTENCES[k], **read(vid(k), m)}) for k in SENTENCES for m in IRIS]
    second += [("slr/srt", lambda: read(vid("long"), "iris.5.gaze", "srt")), ("slr/vtt", lambda: read(vid("long"), "iris.5.gaze", "vtt")),
               ("slr/hint/name", lambda: {"reference": SENTENCES["name"], **read(vid("name"), "iris.5.gaze", hint="The signer introduces herself. Name: Fatima. City: Boston.")}), ("asr/speech", asr)]
    pool(second)
    def fb():
        seg = done()["slr/iris.5.glance/greeting"]["segments"][0]["id"]
        return call("POST", "/feedback", {"segment_id": seg, "rating": "good"})
    trial("feedback", fb); time.sleep(5); usage()


if __name__ == "__main__": main(sys.argv[1] if len(sys.argv) > 1 else "probe")
