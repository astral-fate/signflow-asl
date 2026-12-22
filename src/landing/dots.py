"""Turns the end of one real clip (2M-Flores-ASL dev_565, CC BY-SA 4.0) into dots for the landing page. No video frame is kept.
Points: 9 body, 21 left hand, 21 right hand, then face outline, brows, eyes and lips. Coordinates are 0-999 in a square crop."""
import json, sys
from pathlib import Path
import cv2, mediapipe as mp
from mediapipe.tasks.python import BaseOptions, vision
ROOT = Path(__file__).resolve().parents[2]; M = ROOT / "data/models"; clip = ROOT / "data/flores_asl/clips/dev_565_0.mp4"; START, FPS = float(sys.argv[1]) if len(sys.argv) > 1 else 8.0, 15
FACE = {"oval": [10,297,284,389,454,361,397,378,152,149,172,132,234,162,54,67], "browL": [70,63,105,66,107], "browR": [336,296,334,293,300], "eyeL": [33,160,158,133,153,144], "eyeR": [362,385,387,263,373,380], "lips": [61,39,0,269,291,405,17,181]}
BODY = [0, 11, 12, 13, 14, 15, 16, 23, 24]; opt = lambda f: BaseOptions(model_asset_path=str(M / f)); V = vision.RunningMode.VIDEO
pose = vision.PoseLandmarker.create_from_options(vision.PoseLandmarkerOptions(base_options=opt("pose_landmarker_full.task"), running_mode=V))
hand = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(base_options=opt("hand_landmarker.task"), running_mode=V, num_hands=2, min_hand_detection_confidence=.3, min_tracking_confidence=.3))
face = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=opt("face_landmarker.task"), running_mode=V))
cap = cv2.VideoCapture(str(clip)); src = cap.get(cv2.CAP_PROP_FPS); step = round(src / FPS); out, i, last = [], 0, {}
while True:
    ok, f = cap.read()
    if not ok: break
    t = i / src; i += 1
    if (i - 1) % step or t < START: continue
    h, w = f.shape[:2]; x0 = (w - h) // 2; sq = cv2.cvtColor(f[:, x0:x0 + h].copy(), cv2.COLOR_BGR2RGB); ms = int(t * 1000); im = lambda a: mp.Image(image_format=mp.ImageFormat.SRGB, data=a)
    p = pose.detect_for_video(im(sq), ms).pose_landmarks
    if not p: continue
    p = p[0]; q = lambda a, b=1, ox=0, oy=0: [round(999 * (a.x * b + ox)), round(999 * (a.y * b + oy))]; row = [q(p[k]) for k in BODY]
    hs = hand.detect_for_video(im(sq), ms).hand_landmarks; got = {}
    for lm in hs:  # give each hand to the nearer wrist
        d = [(lm[0].x - p[k].x) ** 2 + (lm[0].y - p[k].y) ** 2 for k in (15, 16)]; s = int(d[1] < d[0]); got[s if s not in got else 1 - s] = [q(a) for a in lm]
    for s in (0, 1): last[s] = got.get(s) or last.get(s); row += got.get(s) or [None] * 21
    a = .4; cx, cy = max(0, min(1 - a, p[0].x - a / 2)), max(0, min(1 - a, p[0].y - a / 2)); c = sq[int(cy * h):int((cy + a) * h), int(cx * h):int((cx + a) * h)].copy(); fl = face.detect_for_video(im(c), ms).face_landmarks
    row += [q(fl[0][k], a, cx, cy) for g in FACE.values() for k in g] if fl else [None] * sum(map(len, FACE.values()))
    out.append([round(t, 2), row])
print(len(out), "frames", sum(r[9] is not None for _, r in out), "left", sum(r[30] is not None for _, r in out), "right", sum(r[51] is not None for _, r in out), "face")
(ROOT / "app/public/intel/signer.json").write_text(json.dumps({"source": "2M-Flores-ASL, clip dev_565, Meta, CC BY-SA 4.0", "fps": src / step, "parts": {k: len(v) for k, v in FACE.items()}, "frames": out}, separators=(",", ":")))
