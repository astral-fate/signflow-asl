// What a microphone says about a turn: when someone talks, the longest pause, and whether a moment was louder than that person's usual.
// Works on loudness only. The sound itself is not kept by this file.
const pick = (a, q) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0; };
export function rms(samples) { let s = 0; for (const v of samples) s += v * v; return Math.sqrt(s / samples.length); }
// samples: [{ t, level }]. Room noise is taken from the quiet tenth, so a fan does not count as talking.
export function talking(samples, { gap = 0.6, least = 0.25 } = {}) {
  const floor = Math.max(0.012, Math.min(0.05, 3 * pick(samples.map(s => s.level), 0.1))), out = []; let cur = null;
  for (const { t, level } of samples) if (level >= floor) { if (cur && t - cur.end <= gap) cur.end = t; else out.push(cur = { start: t, end: t }); }
  return out.filter(s => s.end - s.start >= least);
}
export function describe(samples, { gap = 0.3, usual } = {}) {
  const parts = talking(samples, { gap, least: 0.1 }); if (!parts.length) return null;
  const voiced = samples.filter(s => parts.some(p => s.t >= p.start && s.t <= p.end)).map(s => s.level), peak = pick(voiced, 0.95);
  return { start: parts[0].start, end: parts.at(-1).end, peak, rmsPeak: usual ? Math.min(1, 0.39 * peak / usual) : 0, internalPauseSec: Math.max(0, ...parts.slice(1).map((p, i) => p.start - parts[i].end)) }; // twice as loud as `usual`, the peak of an earlier turn, reads as 0.78
}
export async function listen() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, autoGainControl: false } }), ctx = new AudioContext(), an = ctx.createAnalyser(), buf = new Float32Array(an.fftSize = 1024), samples = []; await ctx.resume();
  ctx.createMediaStreamSource(stream).connect(an); let on = true; const timer = setInterval(() => { if (!on) return; an.getFloatTimeDomainData(buf); samples.push({ t: performance.now() / 1000, level: rms(buf) }); if (samples.length > 12_000) samples.shift(); }, 50);
  return { stream, since: (a, b = Infinity) => samples.filter(s => s.t >= a && s.t <= b), level: () => samples.at(-1)?.level || 0, stop() { on = false; clearInterval(timer); stream.getTracks().forEach(t => t.stop()); ctx.close(); samples.length = 0; } };
}
