// Face signals that carry grammar in ASL: a headshake, raised brows, lowered brows, and mouth movement.
// Pure maths on tracked frames, so the page and the experiment (experiments/e15_nmm_eval) run exactly the same code.
// A frame is { t, yaw, up, down, jaw }: seconds, head turn in degrees, and three 0..1 face scores. A frame with no face is { t }.
// These numbers describe movement. They never describe a feeling.
export const BLENDS = { up: ["browInnerUp", "browOuterUpLeft", "browOuterUpRight"], down: ["browDownLeft", "browDownRight"], jaw: ["jawOpen", "mouthPucker", "mouthFunnel"] };
const mean = a => a.reduce((x, y) => x + y, 0) / a.length, median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
// A MediaPipe result as a frame.
export function frame(t, scores, m) { // m: 4x4 face transform as rows
  const f = { t, yaw: Math.atan2(m[0][2], m[2][2]) * 180 / Math.PI }; for (const [k, names] of Object.entries(BLENDS)) f[k] = k === "jaw" ? Math.max(...names.map(n => scores[n] || 0)) : mean(names.map(n => scores[n] || 0)); return f;
}
// Unbroken stretches of tracked face; a gap of more than 0.35 s ends a stretch.
function runs(frames) { const out = []; let cur = []; for (const f of frames) { if (f.yaw === undefined) continue; if (cur.length && f.t - cur.at(-1).t > 0.35) { out.push(cur); cur = []; } cur.push(f); } if (cur.length) out.push(cur); return out; }
// Side to side shaking: the head must swing left, right and left again within `span` seconds.
// The score is the smallest of the three swings, in degrees, so one glance to the side scores nothing.
export function headshake(frames, span = 1.6) {
  let best = { score: 0, start: null, end: null };
  for (const r of runs(frames)) {
    const y = r.map((f, i) => mean(r.slice(Math.max(0, i - 1), i + 2).map(x => x.yaw))), turn = [0]; // light smoothing, then turning points
    for (let i = 1; i < y.length - 1; i++) if ((y[i] - y[i - 1]) * (y[i + 1] - y[i]) < 0) turn.push(i); turn.push(y.length - 1);
    for (let i = 0; i + 3 < turn.length; i++) { const [a, b, c, d] = turn.slice(i, i + 4); if (r[d].t - r[a].t > span) continue; const score = Math.min(Math.abs(y[b] - y[a]), Math.abs(y[c] - y[b]), Math.abs(y[d] - y[c])); if (score > best.score) best = { score, start: r[a].t, end: r[d].t }; }
  }
  return best;
}
// The strongest `hold` seconds of one face score above the signer's own resting level.
export function lift(frames, key, rest = median(frames.filter(f => f[key] !== undefined).map(f => f[key])), hold = 0.4) {
  let best = { score: 0, start: null, end: null };
  for (const r of runs(frames)) for (let i = 0, j = 0; i < r.length; i++) { while (j < r.length && r[j].t - r[i].t < hold) j++; if (j >= r.length) break; const score = mean(r.slice(i, j).map(f => f[key])) - rest; if (score > best.score) best = { score, start: r[i].t, end: r[j].t }; }
  return best;
}
export function signals(frames, rest = {}) { const seen = frames.filter(f => f.yaw !== undefined).length; return { headshake: headshake(frames), browRaise: lift(frames, "up", rest.up), browFurrow: lift(frames, "down", rest.down), mouthEnergy: lift(frames, "jaw", rest.jaw), faceSeen: frames.length ? seen / frames.length : 0 }; }
// Turns raw movement into 0..1 so that the cut-off chosen in E15 lands on 0.6, where a signal starts to count.
export const CUTS = { headshake: 4.45, browRaise: 0.268, browFurrow: 0.352, mouthEnergy: 0.5 }; // the mouth cut-off is a guess: there was no label to set it with
export const levels = s => Object.fromEntries(Object.entries(CUTS).map(([k, cut]) => [k, Math.round(100 * Math.min(1, 0.6 * s[k].score / cut)) / 100]));
