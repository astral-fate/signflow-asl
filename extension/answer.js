// Turns a signed answer into the kind of value a form box takes. It returns null when it is not sure, and the person always sees the value before it goes on the page.
const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" "), TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" "), ORD = { first: 1, second: 2, third: 3, fifth: 5, eighth: 8, ninth: 9, twelfth: 12, twentieth: 20, thirtieth: 30 };
const MONTHS = "january february march april may june july august september october november december".split(" ");
const NO = /\b(?:not|never|cannot|no|none|without|nope)\b|n['’]t\b/i, YES = /^(?:yes|yeah|yep|yup|sure|ok|okay|of course|please do|i do|i am|i will)\b/i, NEG = /^(?:no|nope|not|never)\b/i;
// "twenty-five" -> "25", "third" -> "3"
const unit = w => ORD[w] ?? (i => i >= 0 ? i : /th$/.test(w) ? ONES.indexOf(w.slice(0, -2)) : -1)(ONES.indexOf(w)), TEN = new RegExp(`\\b(${TENS.join("|")})(?:[\\s-]+([a-z]+))?\\b`, "g");
export function digits(text) {
  return text.toLowerCase().replace(TEN, (all, a, b) => { const n = (TENS.indexOf(a) + 2) * 10, u = b ? unit(b) : -1; return u > 0 && u < 10 ? String(n + u) : n + (b ? all.slice(a.length) : ""); }).replace(/\b[a-z]+\b/g, w => { const u = unit(w); return u >= 0 ? String(u) : w; });
}
const plain = t => " " + digits(t).replace(/['’]/g, "").replace(/[^\p{L}\d]+/gu, " ").trim() + " ";
const LITTLE = new Set("a an the and or of to in on at for from with i im my me we our it is are be would will like want prefer choose pick need have some please that this one class".split(" "));
export function choose(options, text) {
  const t = plain(text), o = options.map(plain), only = l => l.length === 1 ? l[0].i : null, heads = options.map(x => plain(x.split(/\s*[(,:–—]\s*/)[0]));
  const same = o.map((x, i) => ({ x, i })).filter(({ x }) => x === t); if (same.length === 1) return same[0].i;
  const yes = o.findIndex(x => /^ yes /.test(x)), no = o.findIndex(x => /^ no /.test(x)); if (yes >= 0 && no >= 0 && options.length <= 3) { if (YES.test(text.trim())) return yes; if (NEG.test(text.trim())) return no; }
  for (const names of [o, heads]) { let hit = names.map((x, i) => ({ x, i })).filter(({ x }) => x.trim() && t.includes(x)); hit = hit.filter(h => !hit.some(k => k !== h && k.x.length > h.x.length && k.x.includes(h.x))); if (hit.length > 1) return null; if (hit.length) return NO.test(text) && !NO.test(options[hit[0].i]) ? null : hit[0].i; }
  if (NO.test(text)) return null; // "not Saturday" must never become Saturday
  const sets = o.map(x => new Set(x.trim().split(" ").filter(w => !LITTLE.has(w)))), said = new Set(t.trim().split(" ")); return only(sets.map((s, i) => ({ i, n: [...s].filter(w => said.has(w) && sets.filter(z => z.has(w)).length === 1).length })).filter(x => x.n));
}
export function day(text, today = new Date()) {
  const t = digits(text), rx = new RegExp(`\\b(?:(${MONTHS.join("|")})\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?|(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTHS.join("|")}))\\b(?:,?\\s+(\\d{4})\\b)?`, "g"), all = [...t.matchAll(rx)]; if (all.length !== 1 || NO.test(text)) return null;
  const m = all[0], mo = MONTHS.indexOf(m[1] || m[4]), d = +(m[2] || m[3]); let y = +m[5] || today.getFullYear(); if (!m[5] && new Date(y, mo, d) < new Date(today.getFullYear(), today.getMonth(), today.getDate())) y++;
  const at = new Date(y, mo, d); return at.getMonth() === mo && at.getDate() === d ? `${y}-${String(mo + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null;
}
export function time(text) {
  if (NO.test(text)) return null; const t = digits(text), all = [...t.matchAll(/\b(\d{1,2})(?:[:\s](\d{2}))?\s*([ap])\.?\s?m\b/g)]; if (!all.length) { const n = /\bnoon\b/.test(t), k = /\bmidnight\b/.test(t); return n !== k ? n ? "12:00" : "00:00" : null; }
  const h = +all[0][1], min = +(all[0][2] || 0); return all.length > 1 || h < 1 || h > 12 || min > 59 ? null : `${String(h % 12 + (all[0][3] === "p" ? 12 : 0)).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}
export function count(text) { const all = digits(text).match(/\d[\d,]*(?:\.\d+)?/g) || []; return all.length === 1 && !NO.test(text) ? all[0].replace(/,/g, "") : null; }
export function fit(field, text, today) {
  if (field.kind === "choice") return choose(field.options, text); if (field.kind === "check") return YES.test(text.trim()) ? true : NEG.test(text.trim()) ? false : null;
  return field.kind === "date" ? day(text, today) : field.kind === "time" ? time(text) : field.kind === "number" ? count(text) : text;
}
// The value as words, to read, to sign back and to list at the end.
export function tell(field, value) {
  if (field.kind === "choice") return field.options[value] ?? ""; if (field.kind === "check") return value ? "Yes" : "No";
  if (field.kind === "date" && value) return new Date(value + "T12:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  if (field.kind === "time" && value) return new Date("2000-01-01T" + value).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); return String(value ?? "");
}
// What the avatar signs for a question: the page's own words, and the choices if there are only a few.
export const question = f => f.kind === "choice" && f.options.length <= 5 ? `${/[.?!:]$/.test(f.label) ? f.label : f.label + "."} ${f.options.join(", or ")}?` : f.label;
