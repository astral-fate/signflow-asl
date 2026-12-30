"""E28: pick 20 sentences (4 per interpreter, seed 28) and fetch only those seconds of video."""
import collections, json, pathlib, random, subprocess, urllib.request
ROOT = pathlib.Path(__file__).resolve().parents[2]; D = ROOT/"data/fleurs_asl"; (D/"clips").mkdir(parents=True, exist_ok=True)
URL = "https://www.kaggle.com/api/v1/datasets/download/googleai/fleurs-asl/fleurs-asl-v1%2F"
def link(name):  # the address behind Kaggle's redirect; it accepts part requests
    class Stop(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a): return None
    try: urllib.request.build_opener(Stop).open(URL + name)
    except urllib.error.HTTPError as e:
        if e.code in (301, 302, 303, 307): return e.headers["Location"]
        raise
    return URL + name
if not (D/"metadata.json").exists():
    raw = urllib.request.urlopen(URL + "metadata.json").read()
    if raw[:2] == b"PK":
        import io, zipfile; z = zipfile.ZipFile(io.BytesIO(raw)); raw = z.read(z.namelist()[0])
    (D/"metadata.json").write_bytes(raw)
rows = json.loads((D/"metadata.json").read_text(encoding="utf8")); rows = rows if isinstance(rows, list) else list(rows.values())
by = collections.defaultdict(list)
for r in rows:
    r["seconds"] = round(r["end_time_sec"] - r["start_time_sec"], 2)
    if 5 <= r["seconds"] <= 20: by[r["signer"]].append(r)
rnd, picked = random.Random(28), []
for s in sorted(by):
    pool, videos = sorted(by[s], key=lambda r: r["example_id"]), set(); rnd.shuffle(pool)
    for r in pool:
        if r["video_name"] not in videos: videos.add(r["video_name"]); picked.append(r)
        if len(videos) == 4: break
(D/"picked.json").write_text(json.dumps(picked, indent=1, ensure_ascii=False), encoding="utf8")
print(len(rows), "sentences;", len(picked), "picked;", round(sum(r["seconds"] for r in picked)), "s of signing")
for r in picked:
    out = D/"clips"/f"{r['example_id']}.mp4"
    if out.exists(): continue
    p = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(r["start_time_sec"]), "-i", link("videos%2F" + r["video_name"]), "-t", str(r["seconds"]), "-an", "-vf", "scale=-2:720,fps=30", "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(out.with_suffix(".part.mp4"))], capture_output=True, text=True)
    if p.returncode: print("failed", r["example_id"], p.stderr[-200:].split("?")[0]); continue
    out.with_suffix(".part.mp4").replace(out); print(r["signer"], r["seconds"], out.stat().st_size, flush=True)
