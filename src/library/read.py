"""Library step 2: IRIS 5 Glance reads each library clip. Whole articles only, in selection order.
Stops before the spend passes CAP credits. Resumable: one JSONL line per clip. Clips already read in E3 are reused, not paid for again.
Run it as often as needed while fetch.py is still downloading: articles with missing clips are left for the next run."""
import concurrent.futures as cf, json, pathlib, subprocess, sys
ROOT = pathlib.Path(__file__).resolve().parents[2]; sys.path.insert(0, str(ROOT / "experiments/e1_capabilities"))
import run as api
CAP, RATE, MODEL = 30.0, 0.55 / 60, "iris.5.glance"   # credits; credits per second, just above the measured 0.52 per minute
CLIPS = ROOT / "data/flores_asl/clips"; api.OUT = ROOT / "results/library"; api.OUT.mkdir(parents=True, exist_ok=True); api.LOG = api.OUT / "readings.jsonl"
lines = lambda p: [json.loads(l) for l in open(p, encoding="utf8")] if p.exists() else []
mine = {t["clip"]: t for t in lines(api.LOG) if t["ok"]}
e3 = {t["clip"] for t in lines(ROOT / "results/e3_human_signers/trials.jsonl") if t["ok"] and t["model"] == MODEL}
length = lambda f: float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(CLIPS / f)], capture_output=True, text=True, check=True).stdout)
spent = sum(t["usage"]["input_seconds"] for t in mine.values()) * RATE; jobs = []; waiting = 0
for a in json.load(open(ROOT / "data/flores_asl/library_selection.json", encoding="utf8")):
    todo = [c for c in a["clips"] if c["file"] not in mine and c["file"] not in e3]
    if not all((CLIPS / c["file"]).exists() for c in a["clips"]): waiting += 1; continue
    cost = sum(length(c["file"]) for c in todo) * RATE
    if spent + cost > CAP: print(f"credit cap reached at {spent:.1f}"); break
    spent += cost; jobs += [(f"{MODEL}/{c['file']}", lambda c=c, a=a: {"clip": c["file"], "flores_id": c["id"], "url": a["url"], **api.read(CLIPS / c["file"], MODEL)}) for c in todo]
print(f"{len(jobs)} clips to read, {spent:.1f} credits after this run, {waiting} articles still downloading", flush=True)
with cf.ThreadPoolExecutor(4) as ex: list(ex.map(lambda j: api.trial(*j), jobs))
