"""Turns pages with known text into pictures, as a scanner would. Two versions: clean, and poor (lower detail, tilted, noisy)."""
import io, os, sys, warnings; warnings.filterwarnings("ignore")
import fitz, numpy as np; from PIL import Image
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True); rng = np.random.default_rng(0)
SRC = {"course": ("app/public/suite/course-page.pdf", 1), "brief": ("docs/reference/HACKATHON_BRIEF.pdf", 4)}
for f in sorted(os.listdir("research/papers")):
    if f.startswith(("2304.05934", "2407.15668", "2609.03788")): SRC[f[:10]] = ("research/papers/" + f, 3)
def scan(page, dpi, tilt, noise, q):
    p = page.get_pixmap(dpi=dpi, colorspace=fitz.csGRAY); im = Image.frombytes("L", (p.width, p.height), p.samples)
    if tilt: im = im.rotate(tilt, resample=Image.BICUBIC, fillcolor=255)
    if noise: im = Image.fromarray(np.clip(np.asarray(im, float) * 0.92 + rng.normal(0, noise, (p.height, p.width)), 0, 255).astype("uint8"))
    b = io.BytesIO(); im.save(b, "JPEG", quality=q); return b.getvalue()
for name, (path, n) in SRC.items():
    src = fitz.open(path)
    for kind, a in {"clean": (200, 0, 0, 80), "poor": (150, 0.8, 14, 50)}.items():
        d = fitz.open()
        for i in range(min(n, len(src))): r = src[i].rect; d.new_page(width=r.width, height=r.height).insert_image(r, stream=scan(src[i], *a))
        d.save(f"{OUT}/{name}_{kind}.pdf")
    open(f"{OUT}/{name}.txt", "w", encoding="utf8").write("\n".join(src[i].get_text() for i in range(min(n, len(src)))))
