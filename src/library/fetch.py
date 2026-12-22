"""Library step 1: pick about 60 whole 2M-Flores-ASL dev articles (travel and health first) and fetch 720p/30 clips.
ffmpeg reads the source over HTTP; originals are not stored. Resumable: finished clips are skipped.
Selection uses only topic, article size and a fixed seed, never recognition or search results."""
import collections, csv, json, pathlib, random, re, subprocess
from concurrent.futures import ThreadPoolExecutor
ROOT = pathlib.Path(__file__).resolve().parents[2]; D = ROOT / "data/flores_asl"; CLIPS = D / "clips"; CLIPS.mkdir(parents=True, exist_ok=True)
SRC = "https://huggingface.co/datasets/facebook/2M-Flores-ASL/resolve/main/data/dev/"
by = collections.defaultdict(list)
for r in csv.DictReader(open(D / "metadata_dev.csv", encoding="utf8")):
    if r["signer"] == "0": by[r["URL"]].append(r)
asked = {json.loads(l)["link"] for l in open(D / "belebele_eng.jsonl", encoding="utf8")}
arts = sorted(u for u, v in by.items() if 3 <= len(v) <= 5 and u in asked); random.Random(20261223).shuffle(arts)
first = lambda u: 0 if re.search(r"travel|health|medic|disease", by[u][0]["topic"], re.I) else 1
pick = sorted(arts, key=first)[:60]
json.dump([{"url": u, "topic": by[u][0]["topic"], "clips": [{"id": r["id"], "file": pathlib.Path(r["file_name"]).stem + ".mp4", "reference": r["sentence"]} for r in sorted(by[u], key=lambda r: int(r["id"]))]} for u in pick], open(D / "library_selection.json", "w", encoding="utf8"), indent=1, ensure_ascii=False)
def get(r):
    name = pathlib.Path(r["file_name"]).name; out = CLIPS / (pathlib.Path(name).stem + ".mp4")
    if out.exists(): return True
    tmp = out.with_suffix(".part.mp4")
    for _ in range(3):
        try:
            p = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", SRC + name, "-an", "-vf", "scale=-2:720,fps=30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(tmp)], capture_output=True, text=True, timeout=900)
        except subprocess.TimeoutExpired: continue
        if p.returncode == 0: tmp.replace(out); print("ok", out.name, flush=True); return True
    print("FAIL", name, flush=True); return False
todo = [r for u in pick for r in by[u]]; print(len(pick), "articles", len(todo), "clips; travel/health articles", sum(first(u) == 0 for u in pick), flush=True)
with ThreadPoolExecutor(6) as ex: res = list(ex.map(get, todo))
print("done", sum(res), "of", len(res), flush=True)
