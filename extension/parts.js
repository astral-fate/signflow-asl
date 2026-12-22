// Cuts a paragraph into sentences short enough to sign, and remembers where each one sits so the page can highlight it.
const TITLE = /(?:^|\s)(?:Mr|Mrs|Ms|Dr|Prof|St|No|vs|e\.g|i\.e|a\.m|p\.m)\.\s*$/i;
export function parts(raw, max = 400) {
  const text = raw.replace(/\s/g, " "), out = [];
  for (const s of new Intl.Segmenter("en", { granularity: "sentence" }).segment(text)) {
    const p = out.at(-1), end = s.index + s.segment.length, title = p && TITLE.exec(text.slice(p.at, p.end)), time = title && /[ap]\.m/i.test(title[0]);
    if (title && (!time || /^[a-z(]/.test(s.segment)) && end - p.at <= max) p.end = end; else out.push({ at: s.index, end }); // "Dr. Lee" and "3 p.m. on Friday" are not two sentences
  }
  return out.flatMap(p => { const r = []; let at = p.at; while (p.end - at > max) { const cut = text.slice(at, at + max), k = Math.max(cut.lastIndexOf(", "), cut.lastIndexOf("; ")), n = (k > max / 3 ? k : cut.lastIndexOf(" ") > 0 ? cut.lastIndexOf(" ") : max - 1) + 1; r.push({ at, end: at + n }); at += n; } return [...r, { at, end: p.end }]; })
    .map(p => { const cut = text.slice(p.at, p.end), lead = cut.length - cut.trimStart().length; return { at: p.at + lead, end: p.at + cut.trimEnd().length, text: cut.trim().replace(/ {2,}/g, " ") }; }).filter(p => /[\p{L}\d]/u.test(p.text));
}
