// Ranks library moments for a question. Vectors are normalised, so the dot product is the cosine similarity.
export const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
// moments: [{ video, start, end, text, vector }]. Returns the best moment of each video, best first; nothing below `floor`.
// Each result also carries `inside`: the `within` best moments of that video, best first, so a near miss is one press away.
export function rank(query, moments, { floor = -1, top = 3, within = 3 } = {}) {
  const byVideo = new Map();
  for (const m of moments) { const hit = { ...m, score: dot(query, m.vector) }; byVideo.has(m.video) ? byVideo.get(m.video).push(hit) : byVideo.set(m.video, [hit]); }
  return [...byVideo.values()].map(v => v.sort((a, b) => b.score - a.score)).filter(v => v[0].score >= floor).sort((a, b) => b[0].score - a[0].score).slice(0, top).map(v => ({ ...v[0], inside: v.slice(0, within) }));
}
