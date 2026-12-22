"""E15 step 1: face signals for every local 2M-Flores-ASL clip. No Sign-Speak call, no Sign-Speak output.

Runs the same MediaPipe Face Landmarker model that the web page uses, at 15 frames a second, and writes one
JSON per clip as soon as it is done. Safe to rerun: finished clips are skipped.
Usage: python extract.py [--shard i/n] [--limit k] [--zoom]
"""
import argparse, json, math, time
from pathlib import Path
import cv2, mediapipe as mp
from mediapipe.tasks.python import BaseOptions, vision

ROOT = Path(__file__).resolve().parents[2]
CLIPS, OUT, MODEL = ROOT / "data/flores_asl/clips", ROOT / "results/e15_nmm_eval/features", ROOT / "data/models/face_landmarker.task"
KEEP = ["browInnerUp", "browOuterUpLeft", "browOuterUpRight", "browDownLeft", "browDownRight", "jawOpen", "mouthPucker", "mouthFunnel"]
FPS = 15

def angles(m):
    """Head yaw, pitch and roll in degrees from the 4x4 face transform."""
    yaw = math.degrees(math.atan2(m[0][2], m[2][2])); pitch = math.degrees(math.asin(max(-1, min(1, -m[1][2])))); roll = math.degrees(math.atan2(m[1][0], m[1][1]))
    return yaw, pitch, roll

def run(clip, zoom):
    opts = vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=str(MODEL)), running_mode=vision.RunningMode.VIDEO, num_faces=1, output_face_blendshapes=True, output_facial_transformation_matrixes=True)
    cap = cv2.VideoCapture(str(clip)); src = cap.get(cv2.CAP_PROP_FPS) or 30; step = max(1, round(src / FPS)); rows, i = [], 0
    with vision.FaceLandmarker.create_from_options(opts) as lm:
        while cap.grab():
            if i % step == 0:
                ok, frame = cap.retrieve()
                if not ok: break
                if zoom: h, w = frame.shape[:2]; frame = frame[: h // 2, int(w * 0.3) : int(w * 0.7)].copy()  # head and shoulders: these signers stand far from the camera
                t = i / src; r = lm.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)), int(t * 1000))
                if r.face_blendshapes:
                    b = {c.category_name: c.score for c in r.face_blendshapes[0]}
                    rows.append([round(t, 3), *[round(a, 2) for a in angles(r.facial_transformation_matrixes[0])], *[round(b[k], 3) for k in KEEP]])
                else: rows.append([round(t, 3)] + [None] * (3 + len(KEEP)))
            i += 1
    cap.release()
    return {"clip": clip.name, "fps": src / step, "columns": ["t", "yaw", "pitch", "roll", *KEEP], "frames": rows}

if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("--shard", default="0/1"); a.add_argument("--limit", type=int); a.add_argument("--zoom", action="store_true"); a = a.parse_args(); i, n = map(int, a.shard.split("/")); OUT = ROOT / ("results/e15_nmm_eval/features_zoom" if a.zoom else "results/e15_nmm_eval/features")
    OUT.mkdir(parents=True, exist_ok=True)
    for clip in sorted(CLIPS.glob("*.mp4"))[i::n][:a.limit]:
        dst = OUT / (clip.stem + ".json")
        if dst.exists(): continue
        t0 = time.time(); d = run(clip, a.zoom); tmp = dst.with_suffix(".tmp"); tmp.write_text(json.dumps(d)); tmp.replace(dst)
        print(clip.name, len(d["frames"]), f"{sum(r[1] is None for r in d['frames'])} no face", f"{time.time() - t0:.1f}s", flush=True)
