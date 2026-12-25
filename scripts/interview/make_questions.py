"""Makes the demo interviewer's questions (voice + signing avatar) and sample signed answers, once.

Originals go to data/generated/interview, small copies to app/public/interview, which are served to every visitor, so questions cost nothing per interview.
Resumable: files that exist are kept. Usage: python -X utf8 make_questions.py
"""
import concurrent.futures as cf, importlib.util, json, pathlib, subprocess, urllib.request
ROOT = pathlib.Path(__file__).resolve().parents[2]; OUT = ROOT / "app/public/interview"; RAW = ROOT / "data/generated/interview"
spec = importlib.util.spec_from_file_location("e1", ROOT / "experiments/e1_capabilities/run.py"); e1 = importlib.util.module_from_spec(spec); spec.loader.exec_module(e1)
QUESTIONS = [
    ("Thanks for joining me today. What is your name, and what do you do now?", "My name is Sara. I am a software engineer in Boston."),
    ("Tell me about a project you led. How many people were on the team, and how long did it take?", "I led a team of five people. The project took three years."),
    ("Tell me about a hard problem at work. What did you do?", "The app was slow and I did not know why. I tested it for two weeks and found the problem."),
    ("When can you start? Is there anything you do not want in your next job?", "I can start on March 3. I do not want to work at night."),
]

def sign(name, text, avatar):
    p, meta = RAW / f"{name}.mp4", RAW / f"{name}.json"
    if p.exists() and meta.exists(): return json.loads(meta.read_text())["seconds"]
    r, _ = e1.job("/sign/generations", {"model": "slg.3.md", "input": {"text": text}, "avatar": avatar})
    with urllib.request.urlopen(r["output"]["url"], timeout=120) as u: p.write_bytes(u.read())
    s = r["output"].get("duration_sec") or r["usage"]["input_seconds"]; meta.write_text(json.dumps({"text": text, "avatar": avatar, "seconds": s})); return s

def speak(name, text):
    p = OUT / f"{name}.mp3"
    if not p.exists(): p.write_bytes(e1.call("POST", "/audio/speech", {"input": text, "voice": "default-male"}))

if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True); RAW.mkdir(parents=True, exist_ok=True)
    with cf.ThreadPoolExecutor(6) as ex:
        qs = [ex.submit(sign, f"q{i}", q, "v2-subject-1") for i, (q, _) in enumerate(QUESTIONS, 1)]
        an = [ex.submit(sign, f"a{i}", a, "v2-subject-2") for i, (_, a) in enumerate(QUESTIONS, 1)]
        for f in [ex.submit(speak, f"q{i}", q) for i, (q, _) in enumerate(QUESTIONS, 1)]: f.result()
        total = sum(f.result() for f in qs + an)
    for f in sorted(RAW.glob("*.mp4")):  # the originals are about 20 MB each
        if not (OUT / f.name).exists(): subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-an", "-c:v", "libx264", "-vf", "crop=trunc(iw/2)*2:trunc(ih/2)*2", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(OUT / f.name)], check=True)
    (OUT / "questions.json").write_text(json.dumps([{"text": q, "sample": a} for q, a in QUESTIONS], indent=1))
    print("signed seconds", round(total, 1), "credits about", round(total * 1.64 / 60, 2))
