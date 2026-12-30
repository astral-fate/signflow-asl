// Finds the words a family must not get wrong: days, times, numbers and "not". Sign reading can miss these while reporting full confidence (results/e8_family).
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], NUM = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred";
const RX = new RegExp([`(?<day>\\b(?:${DAYS.join("|")})\\b)`, `(?<time>\\b(?:\\d{1,2}:\\d{2}(?:\\s?[ap]\\.?m\\b\\.?)?|(?:\\d{1,2}|${NUM})\\s?(?:[ap]\\.?m\\b\\.?|o['’]clock)|noon|midnight|today|tonight|tomorrow|yesterday)(?!\\w))`, `(?<number>\\b(?:\\d[\\d,.]*\\d|\\d|${NUM})\\b)`, `(?<not>\\b(?:not|never|no|cannot|without)\\b|\\b\\w+n['’]t\\b)`].join("|"), "gi");
export { DAYS };
export function details(text) { return [...text.matchAll(RX)].map(m => { const kind = Object.keys(m.groups).find(k => m.groups[k]); return { kind, text: m[0], at: m.index }; }); }
// Where the live draft and the final reading of the same signing disagree on a day, time, number or "not". The draft can stop early, so what only the final has counts once the draft is nearly as long.
const PLAIN = Object.fromEntries("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ").map((w, i) => [w, String(i)]));
export function differ(draft, final) {
  const list = t => details(t).map(d => ({ ...d, same: d.kind === "not" ? "not" : d.text.toLowerCase().replace(/[\s.,]/g, "").replace(/^[a-z]+(?=[ap]m$|o['’]clock$)|^[a-z]+$/, w => PLAIN[w] ?? w) })), size = t => (t.match(/\S+/g) || []).length;
  const a = list(draft), b = list(final), only = (x, y) => x.filter(d => !y.some(o => o.same === d.same)), late = size(draft) < size(final) * .8, out = [...only(a, b), ...(late ? [] : only(b, a))];
  return [...new Set(out.map(d => d.kind === "not" ? "not" : d.text))];
}
// A weekday in the reader's own language; other details stay as written.
export function dayIn(lang, day) { const i = DAYS.findIndex(d => d.toLowerCase() === day.toLowerCase()); return i < 0 ? day : new Intl.DateTimeFormat(lang, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2023, 0, 1 + i))); } // 1 Jan 2023 was a Sunday
const SKIP = new Set("a an the and or but if is are was were be been am do does did have has had will would can could should may might must i you he she it we they me him her us them my your his its our their this that these those there here to of in on at by for from with as so very too just not no yes don't with up out about than then who what when where why how anyone someone at".split(" "));
// The words worth learning from a sentence, in order, each once.
export function words(text, max = 5) { const seen = new Set(); return (text.match(/[A-Za-z][A-Za-z'’]+/g) || []).map(w => w.replace(/['’]s$/, "")).filter(w => { const k = w.toLowerCase(); return !SKIP.has(k) && !/['’]/.test(k) && !seen.has(k) && seen.add(k); }).slice(0, max); }

// A detail as the parent should read it: weekday, time and number in the home language, "not" in plain words.
const COUNT = Object.fromEntries("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ").map((w, i) => [w, i]));
export function local(lang, d, t) {
  const w = d.text.toLowerCase(); if (d.kind === "day") return dayIn(lang, d.text); if (d.kind === "not") return t.not; if (t[w]) return t[w];
  const m = /^(\d{1,2}|[a-z]+)(?::(\d{2}))?\s?(?:([ap])\.?m\.?|o['\u2019]clock)?$/.exec(w), h = m && (COUNT[m[1]] ?? +m[1]);
  if (d.kind === "time" && Number.isFinite(h)) return m[3] ? new Intl.DateTimeFormat(lang, { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "UTC" }).format(new Date(Date.UTC(2023, 0, 1, h % 12 + (m[3] === "p" ? 12 : 0), +(m[2] || 0)))) : `${h}:${m[2] || "00"}`;
  return String(COUNT[w] ?? d.text);
}
