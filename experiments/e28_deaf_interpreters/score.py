"""E28: two models score each reading with the rules in README.md; the lower score counts. The models see only the two sentences. Resumable."""
import collections, concurrent.futures as cf, json, pathlib, re, threading, time, urllib.error, urllib.request
ROOT = pathlib.Path(__file__).resolve().parents[2]; O = ROOT/"results/e28_deaf_interpreters"; F = O/"scores.jsonl"
env = dict(re.findall(r'^\s*([A-Z_]+)\s*=\s*"?(.*?)"?\s*$', (ROOT/".env").read_text(encoding="utf8"), re.M))
JUDGES = {"z-ai/glm-5.2": ("https://api.prod.adaptionlabs.ai/api/v1", "ADAPTION_API_KEY", "glm-5.2"), "openai/gpt-oss-120b": ("https://api.groq.com/openai/v1", "GROQ_API_KEY", "openai/gpt-oss-120b")}; ORDER = ["wrong", "partly", "kept"]
RULES = '''Someone signed a sentence in ASL. A computer read the signing and wrote English. Compare them.
kept: same main point, and every number, date, name, negation, and who did what is right. Different wording is fine.
partly: same main point, but a detail is lost or wrong.
wrong: the main point is lost or changed.
Answer with JSON only: {"score": "kept" | "partly" | "wrong", "why": "under 20 words"}'''
def ask(model, meant, read):
    base, key, name = JUDGES[model]; body = {"model": name, "temperature": 0, "max_tokens": 4000, "messages": [{"role": "user", "content": f"{RULES}\n\nSigned: {meant}\nRead: {read}"}]}
    q = urllib.request.Request(base + "/chat/completions", json.dumps(body).encode(), {"Authorization": "Bearer " + env[key], "Content-Type": "application/json", "User-Agent": "OpenAI/Python 1.0"})
    for wait in (5, 20, 40, None):  # free plans limit the pace
        try: text = json.load(urllib.request.urlopen(q, timeout=60))["choices"][0]["message"]["content"]; break
        except urllib.error.HTTPError as e:
            if wait is None or e.code not in (429, 500, 503): print(e.code, e.read()[:300]); raise
            time.sleep(wait)
    a = json.loads(re.search(r"\{.*\}", text, re.S)[0]); assert a["score"] in ORDER; return a
trials = [json.loads(l) for l in (O/"trials.jsonl").read_text(encoding="utf8").splitlines()]; last = {}
for t in trials: last[t["clip"]] = t if t["read"] or t["clip"] not in last else last[t["clip"]]
done = {(r["clip"], r["judge"]) for r in map(json.loads, F.read_text(encoding="utf8").splitlines())} if F.exists() else set()
def judge(j):
    for c, t in last.items():
        if t["read"] and (c, j) not in done:
            r = {"clip": c, "judge": j, **ask(j, t["meant"], t["read"])}
            with LOCK: open(F, "a", encoding="utf8").write(json.dumps(r) + "\n")
LOCK = threading.Lock()
with cf.ThreadPoolExecutor(2) as x: list(x.map(judge, JUDGES))
S = collections.defaultdict(dict)
for r in map(json.loads, F.read_text(encoding="utf8").splitlines()): S[r["clip"]][r["judge"]] = r["score"]
final = {c: min(S[c].values(), key=ORDER.index) if t["read"] else "wrong" for c, t in last.items()}; n = len(final)
def med(v): v = sorted(v); return round((v[len(v)//2] + v[(len(v)-1)//2]) / 2, 1)
bad = [c for c in final if final[c] != "kept"]; good = [c for c in final if final[c] == "kept"]; flag = lambda c: bool(last[c].get("flagged") or last[c].get("two_ways"))
out = {"clips": n, "signers": len({t["signer"] for t in last.values()}), "score": dict(collections.Counter(final.values())), "by_signer": {s: dict(collections.Counter(final[c] for c in final if last[c]["signer"] == s)) for s in sorted({t["signer"] for t in last.values()})},
       "judges_agree": sum(len(set(S[c].values())) == 1 for c in S), "each_judge": {j: dict(collections.Counter(S[c][j] for c in S)) for j in JUDGES}, "not_kept_with_a_warning": f"{sum(map(flag, bad))} of {len(bad)}", "kept_with_a_warning": f"{sum(map(flag, good))} of {len(good)}",
       "median_wait_after_signing_s": med([t["total_s"] - t["seconds"] for t in last.values() if t["read"]]), "route": dict(collections.Counter(t.get("route") for t in last.values())), "tries": len(trials), "credits_our_meter": round(sum(t.get("credits", 0) for t in trials), 2), "final": final}
(O/"summary.json").write_text(json.dumps(out, indent=1), encoding="utf8"); print(json.dumps(out, indent=1))
