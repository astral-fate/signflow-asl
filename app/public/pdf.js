// Reads a PDF inside the browser and writes it as Markdown: headings, paragraphs, lists and tables, page by page.
// Nothing is uploaded. Structure is worked out from where the words sit and how big they are, so odd layouts can still come out wrong.
const BULLET = /^[•◦▪●○‣∙·–-]\s+/, NUMBER = /^\(?\d{1,2}[.)]\s+(?=\S)/, END = /[.!?:;)"”]$/, tidy = t => t.replace(/\s+/g, " ").trim();
// Words of one page, in the order the file gives them, to lines. A wide gap inside a line starts a new cell.
export function toLines(items) { // [{ str, x, y, w, h }]
  const out = [];
  for (const i of items) {
    if (!i.str) continue; const p = out.at(-1), end = i.x + (i.w || 0);
    if (p && Math.abs(p.y - i.y) < Math.max(2, Math.max(i.h, p.h) * 0.5) && i.x > p.x - 2) { if (!i.str.trim()) { p.cells[p.cells.length - 1] += " "; continue; } if (i.w !== undefined && i.x - p.end > 1.3 * p.h) { p.cells.push(i.str); p.xs.push(i.x); } else p.cells[p.cells.length - 1] += (i.w !== undefined && i.x - p.end > 0.18 * p.h && !/\s$/.test(p.cells.at(-1)) ? " " : "") + i.str; p.end = Math.max(p.end, end); if (i.h > p.h) { p.h = i.h; p.y = i.y; } }
    else if (i.str.trim()) out.push({ cells: [i.str], xs: [i.x], x: i.x, y: i.y, h: i.h, end });
  }
  for (const l of out) { l.cells = l.cells.map(tidy); l.xs = l.xs.filter((_, k) => l.cells[k]); l.cells = l.cells.filter(Boolean); l.text = l.cells.join(" "); } return out.filter(l => l.text);
}
// The text size most of the document uses. Anything clearly bigger is a heading.
export function bodySize(pages) { const n = new Map(); for (const l of pages.flat()) { const k = Math.round(l.h * 2) / 2; n.set(k, (n.get(k) || 0) + l.text.length); } return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || 12; }
// Running titles and page numbers repeat at the top or bottom of pages. They are not part of the text.
export function dropRepeats(pages) {
  const key = l => l.text.replace(/\d+/g, "#"), edge = p => { const s = [...p].sort((a, b) => b.y - a.y); return new Set([...s.slice(0, 2), ...s.slice(-2)]); }, seen = new Map(), edges = pages.map(edge);
  edges.forEach(e => new Set([...e].map(key)).forEach(k => seen.set(k, (seen.get(k) || 0) + 1))); const many = Math.max(3, pages.length * 0.3);
  return pages.map((p, i) => p.filter(l => !(edges[i].has(l) && (seen.get(key(l)) >= many || (pages.length > 1 && /^(page )?\d{1,4}( (of|\/) \d{1,4})?$/i.test(l.text))))));
}
// The usual distance between two lines of one paragraph, in text heights. A bigger step starts a new paragraph.
export function pitch(pages, body) { const n = new Map(); for (const p of pages) for (let i = 1; i < p.length; i++) { const d = (p[i - 1].y - p[i].y) / body; if (Math.abs(p[i].h - body) < 0.6 && Math.abs(p[i - 1].h - body) < 0.6 && p[i].cells.length === 1 && d > 0.8 && d < 2.6) { const k = Math.round(d * 20) / 20; n.set(k, (n.get(k) || 0) + p[i].text.length); } } if (!n.size) return 1.25; const top = Math.max(...n.values()); return Math.min(...[...n].filter(([, v]) => v >= top * 0.15).map(([k]) => k)); }
// A table starts at a line with several cells. Cells that wrap, or come one at a time, are put back in their row and column by position.
function readTable(lines, i, big) {
  const first = lines[i], cols = [...first.xs], near = x => cols.findIndex(c => Math.abs(c - x) < 4), rows = []; let row = null, k = i;
  for (; k < lines.length; k++) {
    const l = lines[k], h = l.h, p = lines[k - 1]; if (big(l) || l.cells.some(c => c.length > 200) || (k > i && p.y - l.y > 5 * h)) break;
    const many = l.cells.length > 1; if (many && Math.abs(l.cells.length - cols.length) > 1) break; const at = l.xs.map(near);
    if (!many) { if (at[0] < 0) break; const wraps = row && row.low - l.y < 1.6 * h && row.top - l.y > -2; if (!wraps) { let ok = false; for (let q = k + 1; q < Math.min(k + 6, lines.length); q++) { const m = lines[q]; if (near(m.x) > 0 && m.y > l.y - 1.6 * h * (q - k) && m.y <= l.y + 2) ok = true; if (m.cells.length > 1 || ok) break; } if (at[0] !== 0 || !ok) break; } }
    if (!row || (many && at[0] <= 0) || row.low - l.y >= 1.6 * h) rows.push(row = { cells: [], top: l.y, low: l.y });
    l.cells.forEach((c, j) => { let col = at[j]; if (col < 0) col = many && l.cells.length === cols.length ? j : cols.filter(x => x <= l.xs[j] + 4).length - 1; col = Math.max(0, col); if (many && l.cells.length > cols.length) col = j; row.cells[col] = row.cells[col] ? row.cells[col] + " " + c : c; }); row.low = Math.min(row.low, l.y);
  }
  return { rows: rows.map(r => Array.from(r.cells, c => c || "")), next: k };
}
const table = rows => { const n = Math.max(...rows.map(r => r.length)), row = r => "| " + Array.from({ length: n }, (_, k) => (r[k] || "").replaceAll("|", "\\|")).join(" | ") + " |"; return [row(rows[0]), "|" + " --- |".repeat(n), ...rows.slice(1).map(row)].join("\n"); };
export function pageMarkdown(lines, body, sizes, step = 1.25) {
  const xs = new Map(); for (const l of lines) if (Math.abs(l.h - body) < 0.6) { const k = Math.round(l.x); xs.set(k, (xs.get(k) || 0) + 1); } const often = Math.max(0, ...xs.values()), left = Math.min(...[...xs].filter(([, n]) => n >= Math.max(2, often * 0.15)).map(([x]) => x));
  const out = []; let cur = null; const push = () => { if (cur) out.push(cur); cur = null; };
  const big = l => l.h > body * 1.12 && l.text.length < 200 && /\p{L}/u.test(l.text);
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], p = lines[i - 1];
    if (l.cells.length > 1 && !big(l) && !BULLET.test(l.text) && !NUMBER.test(l.text)) { const t = readTable(lines, i, big); if (t.rows.length > 1) { push(); out.push({ type: "table", text: table(t.rows) }); i = t.next - 1; continue; } }
    if (big(l)) { const level = Math.min(4, 1 + Math.max(0, sizes.findIndex(s => Math.abs(s - l.h) < 0.6))); if (cur?.type === "h" && cur.level === level && Math.abs(p.y - l.y) < 1.9 * l.h) cur.text += " " + l.text; else { push(); cur = { type: "h", level, text: l.text }; } continue; }
    if (BULLET.test(l.text) || NUMBER.test(l.text)) { push(); cur = { type: "li", text: BULLET.test(l.text) ? "- " + l.text.replace(BULLET, "") : l.text }; continue; }
    const jump = p && l.y > p.y + p.h, gap = p && !jump && p.y - l.y > (step + 0.2) * Math.max(p.h, l.h), size = p && Math.abs(p.h - l.h) > 1.5, indent = p && !jump && l.x > p.x + 0.8 * l.h && END.test(p.text) && cur?.type === "p";
    if (cur && cur.type !== "h" && (jump ? !END.test(cur.text) && /^[\p{Ll}\d(]/u.test(l.text) : !size && !indent && (!gap || (cur.type === "p" && p.y - l.y < 2.6 * Math.max(p.h, l.h) && !END.test(cur.text) && /^\p{Ll}/u.test(l.text))))) cur.text = /\p{L}-$/u.test(cur.text) && /^\p{Ll}/u.test(l.text) ? cur.text.slice(0, -1) + l.text : cur.text + " " + l.text; // a word split over two lines
    else { push(); cur = { type: "p", text: l.text, x: l.x, min: l.x }; } if (cur.type === "p") cur.min = Math.min(cur.min, l.x);
  }
  push();
  // Some PDFs draw the bullets as shapes. Two or more short paragraphs indented by the same step are a list.
  const inset = b => b?.type === "p" && b.x - left > 0.9 * body && b.x - left < 4 * body && b.min > b.x - 1; out.map((b, k) => inset(b) && [out[k - 1], out[k + 1]].some(o => inset(o) && Math.abs(o.x - b.x) < 1)).forEach((yes, k) => { if (yes) Object.assign(out[k], { type: "li", text: "- " + out[k].text }); });
  return out.map((b, k) => (b.type === "h" ? "#".repeat(b.level) + " " : "") + b.text + (b.type === "li" && out[k + 1]?.type === "li" ? "\n" : "\n\n")).join("").trim();
}
const SCANS = 100; // the most scanned pages read from one file
export const MARK = n => `<!-- page ${n} -->`;
export async function toMarkdown(data, { pdf, onPage, onScan, stopped = () => false } = {}) {
  if (!pdf) { pdf = await import("/vendor/pdf/pdf.min.mjs"); pdf.GlobalWorkerOptions.workerSrc = "/vendor/pdf/pdf.worker.min.mjs"; } let d;
  try { d = await pdf.getDocument({ data, verbosity: 0 }).promise; } catch (e) { throw new Error(e.name === "PasswordException" ? "That PDF is locked with a password." : "We could not open that file as a PDF."); }
  if (d.numPages > 300) throw new Error("Please use a PDF of 300 pages or fewer."); let pages = [];
  for (let n = 1; n <= d.numPages; n++) { onPage?.(n, d.numPages); const c = await (await d.getPage(n)).getTextContent(); pages.push(toLines(c.items.filter(i => i.str !== undefined && Math.abs(i.transform[1]) < 0.01).map(i => ({ str: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: i.height || Math.abs(i.transform[3]) })))); }
  const bare = pages.flatMap((p, i) => p.reduce((n, l) => n + l.text.length, 0) < 20 ? [i + 1] : []), todo = onScan ? bare.slice(0, SCANS) : [], scanned = [];
  if (todo.length) { // pages that are only a picture
    onScan(0, todo.length); const { openScanner } = await import("./scan.js"), s = await openScanner(Math.min(todo.length, Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 2))))); let next = 0, done = 0;
    try { await Promise.all(Array.from({ length: s.size }, async (_, k) => { while (next < todo.length && !stopped()) { const n = todo[next++], l = toLines(await s.read(await d.getPage(n), k)); if (l.length) { pages[n - 1] = l; scanned.push(n); } onScan(++done, todo.length); } })); } finally { await s.close(); }
  }
  scanned.sort((a, b) => a - b); const empty = pages.flatMap((p, i) => p.length ? [] : [i + 1]); if (empty.length === pages.length) throw new Error("We could not find any words in that PDF.");
  pages = dropRepeats(pages); const body = bodySize(pages), step = pitch(pages, body), sizes = [...new Set(pages.flat().filter(l => l.h > body * 1.12).map(l => Math.round(l.h * 2) / 2))].sort((a, b) => b - a).filter((s, i, a) => !i || a[i - 1] - s > 0.6);
  return { markdown: pages.map((p, i) => `${MARK(i + 1)}\n\n${pageMarkdown(p, body, sizes, step)}`).join("\n\n"), pages: pages.length, empty, scanned };
}
// ---- from Markdown to the part that will be signed
export function pagesOf(md) { const parts = md.split(/<!-- page (\d+) -->/); if (parts.length === 1) return [{ n: 1, md: md.trim() }]; const out = parts[0].trim() ? [{ n: 1, md: parts[0].trim() }] : []; for (let i = 1; i < parts.length; i += 2) out.push({ n: +parts[i], md: parts[i + 1].trim() }); return out; }
const seg = new Intl.Segmenter("en", { granularity: "sentence" });
// Plain sentences, without Markdown signs or [12] style references. No sentence is longer than the avatar accepts.
export function sentencesOf(md) {
  const text = md.replace(/([^\s.!?:;>|])\s*<!-- page \d+ -->\s*(?=\p{Ll})/gu, "$1 ").replace(/<!-- page \d+ -->/g, "\n\n"), out = [];
  for (let line of text.split(/\n+/)) {
    line = line.trim(); if (!line || /^\|[\s|:-]+\|$/.test(line)) continue; if (line.startsWith("|")) line = line.replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map(c => c.trim()).filter(Boolean).join(", ");
    line = tidy(line.replace(/^#{1,6}\s+|^[-*+]\s+/, "").replace(/\*\*|__|`/g, "").replace(/\s*\[\d+(?:\s*[,–-]\s*\d+)*\]/g, ""));
    let hold = ""; for (const { segment } of seg.segment(line)) { hold += segment; if (/\b(?:et al|e\.g|i\.e|Fig|Eq|Sec|vs|cf|Dr|Mr|Mrs|Ms|No)\.\s*$/.test(hold)) continue; out.push(hold.trim()); hold = ""; } if (hold.trim()) out.push(hold.trim());
  }
  return out.flatMap(s => { const parts = []; while (s.length > 400) { const cut = Math.max(s.lastIndexOf(", ", 400), s.lastIndexOf("; ", 400), 0) || s.lastIndexOf(" ", 400), at = cut > 0 ? cut + 1 : 400; parts.push(s.slice(0, at).trim()); s = s.slice(at).trim(); } return [...parts, s]; }).filter(s => /[\p{L}\d]/u.test(s));
}
export function pick(md, { count = 3, unit = "sentences", from = 1 } = {}) {
  const pages = pagesOf(md).filter(p => p.n >= from), join = l => l.map(p => `${MARK(p.n)}\n\n${p.md}`).join("\n\n"); if (unit === "pages") return sentencesOf(join(pages.slice(0, count)));
  const all = sentencesOf(join(pages)); if (unit === "sentences") return all.slice(0, count); if (unit === "all") return all;
  const out = []; let left = count; for (const s of all) { if (left <= 0) break; const w = s.split(" "); out.push(w.slice(0, left).join(" ")); left -= w.length; } return out;
}
