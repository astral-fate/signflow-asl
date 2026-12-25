"""Builds the landing page examples and results/e8_family/summary.json from the E8 trials. `kept` is the author's own reading of whether the meaning survived; change it here if a fluent signer disagrees."""
import json, pathlib, subprocess
ROOT = pathlib.Path(__file__).resolve().parents[2]; OUT = ROOT / "app/public/demo"; R = ROOT / "results/e8_family"
CHANGED = {"dinner": "A statement became a question", "grandma": "Friday became Monday", "doctor": "3:00 became 2 PM", "homework": "A question became a statement", "friend": "One friend became several"}
rows = [t for t in map(json.loads, (R / "trials.jsonl").read_text(encoding="utf8").splitlines()) if t["ok"]]
order = [s["id"] for s in json.loads((ROOT / "experiments/e8_family/sentences.json").read_text(encoding="utf8"))]; rows.sort(key=lambda t: order.index(t["id"]))
for t in rows:
    f = OUT / f"{t['id']}.mp4"
    if not f.exists(): subprocess.run(["ffmpeg", "-v", "error", "-i", str(ROOT / f"data/generated/e8/{t['id']}.mp4"), "-an", "-vf", "scale=-2:540", "-c:v", "libx264", "-crf", "25", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(f)], check=True)
json.dump([{"id": t["id"], "ar": t["arabic"], "en": t["english"], "read": t["read"], "back": t["read_arabic"], "sure": round(t["confidence"] * 100), "changed": CHANGED.get(t["id"])} for t in rows], open(OUT / "demo.json", "w"), indent=1)
kept = [t for t in rows if t["id"] not in CHANGED]; med = lambda k: sorted(t[k] for t in rows)[len(rows) // 2]
s = {"sentences": len(rows), "kept_meaning": len(kept), "changed": CHANGED, "lowest_confidence_when_changed": min(t["confidence"] for t in rows if t["id"] in CHANGED), "upper_median_sign_s": med("sign_s"), "upper_median_read_s": med("read_s"), "note": "Signed by an avatar, not a person. Meaning judged by the author, not a fluent signer. An error may come from the avatar or from the reading."}
json.dump(s, open(R / "summary.json", "w"), indent=1); print(s)
