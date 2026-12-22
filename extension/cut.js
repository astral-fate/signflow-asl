// Decides where to cut a stream of sound into sentences. Feed it (time, loudness); it answers "send" at a pause after talking, "drop" when a stretch held no talking, or nothing.
export function sentences({ pause = 0.7, least = 0.35, longest = 14, floor = 0.012 } = {}) {
  let from = null, spoken = 0, last = 0, at = 0, noise = floor;
  return (t, level) => {
    from ??= t; const dt = at ? Math.min(0.2, t - at) : 0; at = t; const loud = level >= Math.max(floor, 2.5 * noise); noise = loud ? Math.min(0.05, noise * 1.0005) : 0.98 * noise + 0.02 * level; if (loud) { spoken += dt; last = t; }
    const reset = v => { from = t; spoken = 0; return v; };
    if (spoken >= least && (t - last >= pause || t - from >= longest)) return reset("send");
    if (spoken < least && t - Math.max(from, last) >= 3) return reset("drop");
  };
}
export function base64(buffer) { const b = new Uint8Array(buffer); let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }
