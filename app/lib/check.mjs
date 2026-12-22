// Compares an English page with the moments of its ASL video and says what to sign again.
// Meaning decides which moment covers which sentence. Edits are found by comparing the old and new page text,
// because sign reading is not reliable enough to catch a changed number or name by itself (see results/e7_sync).
import { dot } from "../public/search.js";
export const FLOOR = 0.6; // for people editing their own page: few false alarms, but it misses more (results/e7_sync/shipped.json)
export const AUDIT_FLOOR = 0.7; // for an audit: the value chosen on the tuning half of E7. Catches more missing sentences and raises more false alarms
const same = t => t.toLowerCase().replace(/\s+/g, " ").trim();
// One item per line when the page has several lines, otherwise one per sentence.
export function split(page) {
  const lines = page.split(/\n+/).map(t => t.trim()).filter(Boolean); if (lines.length > 1) return lines;
  return [...new Intl.Segmenter("en", { granularity: "sentence" }).segment(page)].map(x => x.segment.trim()).filter(Boolean);
}
// Best in-order matching of sentences s to moments m; a pair must beat the floor. Then neighbours may share a moment, as two short sentences are often signed together.
export function match(s, m, floor = FLOOR) {
  const n = s.length, k = m.length, gain = (i, j) => dot(s[i].vector, m[j].vector) - floor, D = Array.from({ length: n + 1 }, () => new Float64Array(k + 1));
  for (let i = 1; i <= n; i++) for (let j = 1; j <= k; j++) D[i][j] = Math.max(D[i - 1][j], D[i][j - 1], D[i - 1][j - 1] + gain(i - 1, j - 1));
  const at = Array(n).fill(-1); for (let i = n, j = k; i && j;) { if (D[i][j] === D[i - 1][j]) i--; else if (D[i][j] === D[i][j - 1]) j--; else at[--i] = --j; }
  const first = [...at], used = new Set(at);
  first.forEach((j, i) => { if (j < 0) { const near = [first[i - 1], first[i + 1]].filter(x => x >= 0 && gain(i, x) > 0).sort((a, b) => gain(i, b) - gain(i, a)); if (near.length) at[i] = near[0]; } });
  const left = m.map((_, j) => j).filter(j => !used.has(j) && !first.some((x, i) => x >= 0 && Math.abs(x - j) === 1 && gain(i, j) > 0));
  return { at, left };
}
// moments: [{ start, end, text }]. before: the page as it was when the video was signed, if known.
export async function check({ page, before, moments, embed, floor = FLOOR }) {
  const lines = split(page), v = await embed([...lines, ...moments.map(m => m.text)]), old = before === undefined ? null : new Set(split(before).map(same));
  const s = lines.map((text, i) => ({ text, vector: v[i] })), m = moments.map((x, i) => ({ start: x.start, end: x.end, text: x.text, vector: v[lines.length + i] })), { at, left } = match(s, m, floor), clean = ({ vector, ...x }) => x;
  const rows = s.map((x, i) => { const moment = at[i] < 0 ? null : clean(m[at[i]]); return { text: x.text, status: !moment ? "missing" : old && !old.has(same(x.text)) ? "changed" : "signed", moment }; });
  const count = t => rows.filter(r => r.status === t).length, leftover = left.map(j => clean(m[j]));
  return { ok: !count("missing") && !count("changed") && !leftover.length, summary: { signed: count("signed"), changed: count("changed"), missing: count("missing"), leftover: leftover.length }, rows, leftover };
}
