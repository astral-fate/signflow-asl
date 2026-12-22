"""Fetch a small 2M-Flores-ASL dev subset (Meta, CC BY-SA 4.0) as 720p/30 clips. ffmpeg reads the source over HTTP,
so the 70-160 MB originals are never stored. Whole articles are taken so that search has near-miss sentences.
Selection is fixed by the seed, before any recognition is run."""
import collections, csv, json, pathlib, random, re, subprocess
from concurrent.futures import ThreadPoolExecutor
ROOT = pathlib.Path(__file__).resolve().parents[2]; D = ROOT / "data/flores_asl"
URL = "https://huggingface.co/datasets/facebook/2M-Flores-ASL/resolve/main/data/dev/"
rows = list(csv.DictReader(open(D / "metadata_dev.csv", encoding="utf8"))); by = collections.defaultdict(list)
for r in rows:
    if r["signer"] == "0": by[r["URL"]].append(r)
arts = sorted(u for u, v in by.items() if len(v) == 3); random.Random(20261222).shuffle(arts)
pick = [r for u in arts[:10] for r in by[u]]
for r in pick:
    r["has_number"] = bool(re.search(r"\d", r["sentence"])); r["has_negation"] = bool(re.search(r"\b(not|never|no|without)\b|n't", r["sentence"], re.I))
def get(r):
    out = D / "clips" / (pathlib.Path(r["file_name"]).stem + ".mp4")
    if not out.exists():
        tmp = out.with_suffix(".part.mp4")
        p = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", URL + pathlib.Path(r["file_name"]).name, "-an", "-vf", "scale=-2:720,fps=30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(tmp)], capture_output=True, text=True, timeout=500)
        if p.returncode: return print("FAIL", out.name, p.stderr[-200:])
        tmp.replace(out)
    r["clip"] = out.name; r["seconds"] = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(out)], capture_output=True, text=True).stdout)
    print(out.name, round(r["seconds"], 1), round(out.stat().st_size / 1e6, 1), "MB", flush=True); return r
with ThreadPoolExecutor(6) as ex: done = [r for r in ex.map(get, pick) if r]
json.dump(done, open(D / "subset.json", "w", encoding="utf8"), indent=1, ensure_ascii=False)
print(len(done), "clips", round(sum(r["seconds"] for r in done) / 60, 1), "min; numbers", sum(r["has_number"] for r in done), "negation", sum(r["has_negation"] for r in done))
