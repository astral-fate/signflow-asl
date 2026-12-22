"""E3: IRIS 5 on human signers (2M-Flores-ASL subset). Resumable: one JSONL line per clip and model."""
import concurrent.futures as cf, json, pathlib, sys
ROOT = pathlib.Path(__file__).resolve().parents[2]; sys.path.insert(0, str(ROOT / "experiments/e1_capabilities"))
import run as api
api.OUT = ROOT / "results/e3_human_signers"; api.LOG = api.OUT / "trials.jsonl"
rows = json.load(open(ROOT / "data/flores_asl/subset.json", encoding="utf8"))
def one(r, m):
    return {"clip": r["clip"], "flores_id": r["id"], "url": r["URL"], "reference": r["sentence"], "gloss": r["gloss"], "seconds": r["seconds"], "has_number": r["has_number"], "has_negation": r["has_negation"], **api.read(ROOT / "data/flores_asl/clips" / r["clip"], m)}
jobs = [(f"{m}/{r['clip']}", lambda r=r, m=m: one(r, m)) for m in ("iris.5.glance", "iris.5.gaze") for r in rows]
with cf.ThreadPoolExecutor(12) as ex: list(ex.map(lambda j: api.trial(*j), jobs))
