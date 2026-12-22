// Draws the saved signer as dots and lines. The points come from a real clip (see intel/signer.json); no video is shown.
const HAND = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]];
export async function dots(canvas, button) {
  const d = await (await fetch("intel/signer.json")).json(), all = d.frames.flatMap(f => f[1].slice(0, 7).concat(f[1].slice(9)).filter(Boolean)), at100 = (i, q) => all.map(p => p[i]).sort((a, b) => a - b)[Math.floor(q * (all.length - 1))]; // the outer 1% are tracking slips
  const box = [at100(0, .01), at100(1, 0), at100(0, .99), at100(1, .97)], g = canvas.getContext("2d"), W = canvas.width, H = canvas.height, k = Math.min(W / (box[2] - box[0]), H / (box[3] - box[1])) * 0.96, at = p => p && [W / 2 + (p[0] - (box[0] + box[2]) / 2) * k, H / 2 + (p[1] - (box[1] + box[3]) / 2) * k];
  const line = (pts, color, w, shut) => { const q = pts.map(at); if (q.some(x => !x)) return; g.beginPath(); q.forEach((p, i) => g[i ? "lineTo" : "moveTo"](...p)); if (shut) g.closePath(); g.strokeStyle = color; g.lineWidth = w; g.stroke(); };
  const dot = (p, r, color) => { p = at(p); if (!p) return; g.beginPath(); g.arc(...p, r, 0, 7); g.fillStyle = color; g.fill(); };
  function draw(i) {
    const P = d.frames[i][1]; g.clearRect(0, 0, W, H); g.lineCap = g.lineJoin = "round"; const [, a, b, c, e, w1, w2, h1, h2] = P, chin = P[51 + 8], neck = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (h1 && h2) { g.beginPath(); [a, b, h2, h1].map(at).forEach((p, i) => g[i ? "lineTo" : "moveTo"](...p)); g.closePath(); const f = g.createLinearGradient(0, at(a)[1], 0, H); f.addColorStop(0, "#1b3354"); f.addColorStop(1, "#1b335400"); g.fillStyle = f; g.fill(); }
    if (chin) line([chin, neck], "#35567f", 26);
    line([a, b], "#4a74a8", 20); line([a, c, w1], "#4a74a8", 20); line([b, e, w2], "#4a74a8", 20); [a, b, c, e].forEach(p => dot(p, 8, "#93bbff"));
    let n = 51; for (const [name, len] of Object.entries(d.parts)) { line(P.slice(n, n + len), name.startsWith("brow") ? "#ffd166" : "#93bbff", name.startsWith("brow") ? 5 : 2.5, !name.startsWith("brow")); n += len; }
    for (const s of [9, 30]) { const h = P.slice(s, s + 21); for (const f of HAND) line(f.map(j => h[j]), "#7ef0c8", 4); h.forEach(p => dot(p, 4.5, "#dffff3")); }
  }
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches; let i = still ? 60 : 0, on = !still, last = 0; draw(i);
  if (!button) { (function tick(t = 0) { requestAnimationFrame(tick); if (on && t - last > 1000 / d.fps) { last = t; draw(i = (i + 1) % d.frames.length); } })(); return v => { on = v; }; }
  const label = () => { button.textContent = on ? "Pause signer" : "Play signer"; }; label(); button.hidden = false; button.onclick = () => { on = !on; label(); };
  (function tick(t = 0) { requestAnimationFrame(tick); if (on && t - last > 1000 / d.fps) { last = t; draw(i = (i + 1) % d.frames.length); } })();
}
