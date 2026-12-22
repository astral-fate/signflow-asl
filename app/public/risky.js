// The words in a signed answer that must be checked before anyone else hears them: numbers, dates, times, "not" and names.
// Sign reading gets these wrong while reporting over 99% confidence (results/e1_capabilities, results/e8_family).
import { details } from "./details.js";
const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December";
const MORE = new RegExp([
  `(?<date>\\b(?:${MONTHS})\\b(?:\\s\\d{1,2}(?:st|nd|rd|th)?\\b)?)`,
  `(?<number>\\b(?:\\d+(?:st|nd|rd|th|s|k|%)|thousand|million|billion|percent|first|second|third|half|once|twice|dozen|zero)(?!\\w))`,
  `(?<not>\\b(?:none|nothing|nobody|neither|nor)\\b)`].join("|"), "g");
const PLAIN = new Set("I I'm I've I'd I'll ASL OK Mr Mrs Ms Dr".split(" "));
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), found = (rx, text) => [...text.matchAll(rx)].map(m => { const kind = Object.keys(m.groups).find(k => m.groups[k]); return { kind, text: m[0], at: m.index }; });
// Capitalised words inside a sentence are probably names. A name that starts a sentence is found only if the candidate listed it.
const names = text => [...text.matchAll(/(?<=[\p{L}\d,;'’)]\s)\p{Lu}[\p{L}\d'’.+#-]*[\p{L}\d+#]/gu)].filter(m => !PLAIN.has(m[0].replace(/’/g, "'"))).map(m => ({ kind: "name", text: m[0], at: m.index }));
export function risky(text, listed = []) {
  const mine = listed.map(n => n.trim()).filter(Boolean).flatMap(n => [...text.matchAll(new RegExp(`(?<![\\p{L}\\d])${esc(n)}(?![\\p{L}\\d])`, "giu"))].map(m => ({ kind: "name", text: m[0], at: m.index })));
  return merge([...found(MORE, text), ...details(text), ...mine, ...names(text)], text);
}
// Sorts, drops overlaps (a rule beats a model flag, then the longer one stays) and joins neighbours such as "twenty five" or "3 million".
export function merge(list, text) {
  const out = [], rules = list.filter(d => d.kind !== "odd"), hits = (a, b) => a.at < b.at + b.text.length && b.at < a.at + a.text.length; list = list.filter(d => d.kind !== "odd" || !rules.some(r => hits(d, r)));
  for (const d of [...list].sort((a, b) => a.at - b.at || b.text.length - a.text.length)) {
    const p = out.at(-1), end = p && p.at + p.text.length;
    if (p && d.at < end) { if (d.at + d.text.length > end && d.text.length > p.text.length) out[out.length - 1] = d; continue; }
    if (p && p.kind === "number" && d.kind === "number" && /^(?:[\s-]|\sand\s)$/.test(text.slice(end, d.at))) { p.text = text.slice(p.at, d.at + d.text.length); continue; }
    out.push({ ...d });
  }
  return out;
}
