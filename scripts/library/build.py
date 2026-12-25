"""Library step 3: join each article's clips into one video and list its moments. Only articles whose clips are all read are included.
library.json holds only what IRIS read. The dataset's own English goes to pages.json, as the page the checker compares with. Then scripts/library/embed.mjs adds the vectors."""
import json, pathlib, re, subprocess, urllib.parse
from concurrent.futures import ThreadPoolExecutor
ROOT = pathlib.Path(__file__).resolve().parents[2]; CLIPS = ROOT / "data/flores_asl/clips"; OUT = ROOT / "app/public/library"; OUT.mkdir(parents=True, exist_ok=True)
lines = lambda p: [json.loads(l) for l in open(ROOT / p, encoding="utf8")]
read = {t["clip"]: t for t in lines("results/e3_human_signers/trials.jsonl") + lines("results/library/readings.jsonl") if t["ok"] and t["model"] == "iris.5.glance"}
length = lambda f: float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)], capture_output=True, text=True, check=True).stdout)
def title(u):
    parts = [p for p in urllib.parse.unquote(urllib.parse.urlparse(u).path).split("/") if p and p != "wiki"]; return re.sub(r"\s+", " ", parts[-1].replace("_", " ")).strip()
def make(a):
    vid = "a" + a["clips"][0]["id"]; out = OUT / f"{vid}.mp4"; files = [CLIPS / c["file"] for c in a["clips"]]
    if not out.exists():
        lst = ROOT / "data/generated" / f"{vid}.txt"; lst.write_text("".join(f"file '{f.as_posix()}'\n" for f in files)); tmp = out.with_suffix(".part.mp4")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", "-movflags", "+faststart", str(tmp)], check=True); tmp.replace(out); lst.unlink()
    t, moments = 0.0, []
    for c, f in zip(a["clips"], files):
        r = read[c["file"]]; n = length(f); seg = r["segments"]
        if r["text"].strip(): moments.append({"video": vid, "clip": c["id"], "start": round(t + (seg[0]["start"] if seg else 0), 2), "end": round(t + min(seg[-1]["end"] if seg else n, n), 2), "text": r["text"].strip()})
        t += n
    assert abs(length(out) - t) < 0.25, (vid, length(out), t)
    return {"id": vid, "title": title(a["url"]), "url": a["url"], "src": f"library/{vid}.mp4"}, moments
sel = [a for a in json.load(open(ROOT / "data/flores_asl/library_selection.json", encoding="utf8")) if all(c["file"] in read for c in a["clips"])]
with ThreadPoolExecutor(3) as ex: res = list(ex.map(make, sel))
json.dump({"floor": 0.5, "videos": [v for v, _ in res], "moments": [m for _, ms in res for m in ms]}, open(OUT / "library.json", "w", encoding="utf8"), ensure_ascii=False, indent=1)
json.dump({v["id"]: [c["reference"] for c in a["clips"]] for a, (v, _) in zip(sel, res)}, open(OUT / "pages.json", "w", encoding="utf8"), ensure_ascii=False, indent=1) # the dataset's English, used only as "the page" in the checker
print(len(res), "videos,", sum(len(m) for _, m in res), "moments,", round(sum(f.stat().st_size for f in OUT.glob("*.mp4")) / 1e6), "MB")
