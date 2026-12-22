"""E10: does telling the sign reader the topic (`hint`) reduce its mistakes, and does a wrong hint cause new ones?

12 avatar-signed clips from E8, read by iris.5.glance with no hint, a helpful hint and a misleading hint, 3 runs each.
A helpful hint names the situation and never the answer. A misleading hint contains one wrong detail.
Resumable: each reading is appended to results/e10_hint/trials.jsonl at once. Usage: python -X utf8 run.py
"""
import concurrent.futures as cf, importlib.util, json, pathlib, threading, time
ROOT = pathlib.Path(__file__).resolve().parents[2]; OUT = ROOT / "results/e10_hint/trials.jsonl"; LOCK = threading.Lock()
spec = importlib.util.spec_from_file_location("e1", ROOT / "experiments/e1_capabilities/run.py"); e1 = importlib.util.module_from_spec(spec); spec.loader.exec_module(e1)
HINTS = {  # id: (helpful, misleading)
    "dinner": ("A parent calls a child to a meal.", "A parent says breakfast is late."),
    "upset": ("A parent asks a child about their feelings.", "A parent asks why the child is angry."),
    "day": ("A parent asks a child about school.", "A parent asks about a week at camp."),
    "grandma": ("A family visit and the day it happens.", "Grandfather is visiting on Thursday."),
    "doctor": ("A medical appointment and its time.", "A dentist appointment at five o'clock."),
    "proud": ("A parent praises a child.", "A parent is worried about a child."),
    "homework": ("A parent asks a child a question about schoolwork.", "A parent says the chores are done."),
    "coat": ("Weather and what to wear.", "It is hot. Take off your hat."),
    "eid": ("Shopping before a holiday called Eid.", "Buying new toys for Christmas."),
    "medicine": ("Instructions about medicine and meals.", "Take the medicine before eating."),
    "friend": ("A friend visiting after school.", "A cousin is coming before school."),
    "safe": ("Safety instructions about waiting at school.", "Wait at the bus stop and go with your uncle."),
}
ref = {t["id"]: t["english"] for t in map(json.loads, (ROOT / "results/e8_family/trials.jsonl").read_text("utf8").splitlines())}
have = {(t["id"], t["hint"], t["run"]) for t in map(json.loads, OUT.read_text("utf8").splitlines()) if t["ok"]} if OUT.exists() else set()

def one(job):
    i, kind, n = job; kw = {} if kind == "none" else {"hint": HINTS[i][kind == "misleading"]}
    rec = {"id": i, "hint": kind, "run": n, "hint_text": kw.get("hint"), "reference": ref[i]}
    try: rec |= {"ok": True, **{k: v for k, v in e1.read(ROOT / f"data/generated/e8/{i}.mp4", "iris.5.glance", **kw).items() if k != "segments"}}
    except Exception as e: rec |= {"ok": False, "error": repr(e)[:400]}
    rec["at"] = time.strftime("%Y-%m-%dT%H:%M:%S")
    with LOCK, OUT.open("a", encoding="utf8") as f: f.write(json.dumps(rec) + "\n")
    print(i, kind, n, rec.get("text") or rec.get("error"), flush=True)

with cf.ThreadPoolExecutor(6) as ex: list(ex.map(one, [(i, k, n) for n in range(3) for i in HINTS for k in ("none", "helpful", "misleading") if (i, k, n) not in have]))
