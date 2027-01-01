// SignFlow Open Suite core: pure-logic document chunking, risky-fact extraction,
// ASL coverage + fact-drift auditing, and standalone accessible HTML widget export.
import { AUDIT_FLOOR, check, split } from "./check.mjs";

const NEGATION_RE = /\b(not|no|never|none|neither|nor|cannot|can't|won't|don't|doesn't|didn't|isn't|aren't|wasn't|weren't|must not|do not|without)\b/gi;
const TIME_RE = /\b(?:\d{1,2}(?::\d{2})?\s*(?:a\.m\.|p\.m\.|(?:a\.?m|p\.?m)\b)|\d{1,2}:\d{2}\b)/gi;
const DAY_RE = /\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/gi;
const DATE_RE = /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?\b/gi;
const MONEY_OR_NUM_RE = /(?:\$\d[\d,]*(?:\.\d{1,2})?|\b\d+(?:\.\d+)?%|\b\d[\d,]*(?:\.\d+)?\b)/g;

function uniq(list) {
  return [...new Set(list.map(s => s.trim()).filter(Boolean))];
}

/**
 * Extracts high-risk tokens (times, days, dates, numbers/fees, negations)
 * that sign reading or signing can get wrong while looking certain.
 */
export function extractFacts(text) {
  const s = String(text || "");
  const times = uniq(s.match(TIME_RE) || []);
  const days = uniq(s.match(DAY_RE) || []);
  const dates = uniq(s.match(DATE_RE) || []);
  const negations = uniq(s.match(NEGATION_RE) || []);
  // Remove already-matched times/dates before extracting bare numbers
  const stripped = s.replace(TIME_RE, " ").replace(DATE_RE, " ");
  const numbers = uniq(stripped.match(MONEY_OR_NUM_RE) || []);
  return {
    times,
    days,
    dates,
    numbers,
    negations,
    hasRisk: Boolean(times.length || days.length || dates.length || numbers.length || negations.length),
  };
}

/**
 * Splits a document into sections short enough to sign, each with its key facts.
 * A sentence is never cut, so one very long sentence can exceed maxChars.
 */
export function chunkDocument(rawText, { maxChars = 320 } = {}) {
  const cleaned = String(rawText || "").replace(/\r\n/g, "\n").trim();
  if (!cleaned) return [];
  const sentences = split(cleaned);
  const sections = [];
  let buf = [];
  let len = 0;

  const flush = () => {
    if (!buf.length) return;
    const text = buf.map((t, i) => i + 1 < buf.length && /[\p{L}\p{N})]$/u.test(t) ? t + "." : t).join(" "); // a heading must not run into the next sentence
    sections.push({
      id: `sec_${sections.length + 1}`,
      index: sections.length + 1,
      text,
      facts: extractFacts(text),
      videoUrl: null,
    });
    buf = [];
    len = 0;
  };

  for (const sent of sentences) {
    if (buf.length && len + sent.length + 1 > maxChars) flush();
    buf.push(sent);
    len += sent.length + 1;
  }
  flush();
  return sections;
}

const WORDS = Object.fromEntries("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ").map((w, i) => [w, i]));
Object.assign(WORDS, { thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 });
const TENS = "twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety", ONES = "one|two|three|four|five|six|seven|eight|nine";

/** Writes spelled numbers as digits ("twenty five" -> "25"), so both sides of a comparison look alike. "one" stays, as it is often a pronoun. */
export function digits(text) {
  return String(text || "")
    .replace(/(\d),(?=\d{3}\b)/g, "$1")
    .replace(new RegExp(`\\b(${TENS})[\\s-](${ONES})\\b`, "gi"), (_, t, o) => String(WORDS[t.toLowerCase()] + WORDS[o.toLowerCase()]))
    .replace(/\b[a-z]+\b/gi, w => { const n = WORDS[w.toLowerCase()]; return n === undefined || n === 1 ? w : String(n); });
}
// One spelling per fact: "3:30 PM" = "3:30 p.m.", "2 pm" = "2:00 p.m.", "Tue" = "Tuesday", "Dec 15" = "December 15th".
const CANON = {
  times: t => { const m = /(\d{1,2})(?::(\d{2}))?\s*([ap])?/i.exec(t); return `${+m[1]}:${m[2] || "00"}${(m[3] || "").toLowerCase()}`; },
  days: d => d.slice(0, 3).toLowerCase(),
  dates: d => { const m = /([a-z]{3})[a-z]*\s+(\d{1,2})/i.exec(d); return m ? `${m[1].toLowerCase()} ${+m[2]}` : d.toLowerCase(); },
  numbers: n => String(+n.replace(/[$,%]/g, "")),
};

/**
 * Compares the facts in a document sentence with the English reading of its ASL.
 * Reports what is on the page but not in the reading, and a "not" on one side only.
 */
export function detectFactDrift(docText, aslText) {
  const a = extractFacts(digits(docText)), b = extractFacts(digits(aslText)), issues = [];
  if (a.negations.length && !b.negations.length) issues.push({ kind: "negation_dropped", expected: a.negations, observed: [] });
  else if (!a.negations.length && b.negations.length) issues.push({ kind: "negation_added", expected: [], observed: b.negations });
  for (const [kind, field] of [["time_mismatch", "times"], ["day_mismatch", "days"], ["date_mismatch", "dates"], ["number_mismatch", "numbers"]]) {
    const seen = new Set(b[field].map(CANON[field]));
    const has = x => seen.has(x) || (field === "times" && seen.has(x.slice(0, -1))); // a reading that leaves out "p.m." still matches
    if (a[field].some(x => !has(CANON[field](x)))) issues.push({ kind, expected: a[field], observed: b[field] });
  }
  return issues;
}

/**
 * Runs semantic coverage check (reusing app/lib/check.mjs) + deterministic
 * fact-drift detection for every matched sentence.
 */
export async function auditDocument({ page, before, moments, embed }) {
  const base = await check({ page, before, moments, embed, floor: AUDIT_FLOOR });
  let factDriftCount = 0;
  const rows = base.rows.map(row => {
    const factIssues = row.moment ? detectFactDrift(row.text, row.moment.text) : [];
    if (factIssues.length) factDriftCount++;
    const status = row.status === "signed" && factIssues.length ? "fact_drift" : row.status;
    return { ...row, status, factIssues };
  });
  return {
    ok: base.ok && factDriftCount === 0,
    summary: { ...base.summary, factDrift: factDriftCount },
    rows,
    leftover: base.leftover,
  };
}

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const CHIP = [["dates", "Date"], ["days", "Day"], ["times", "Time"], ["numbers", "Number"], ["negations", "Not"]];

/**
 * One self-contained page: English text, a card of key facts, and the ASL video for each section.
 * A section's videoUrl must be a data: URI or a path; anything else is left out.
 */
const clipUrl = u => /^(data:video\/mp4;base64,[A-Za-z0-9+/=]+|\/[\w./-]+)$/.test(u || "") ? u : null;
// Practice questions: the answer is marked in the page, so it works offline. It is for practice, not for a graded test.
const QUIZ = `document.querySelectorAll(".q").forEach(q=>q.addEventListener("change",e=>{const ok=e.target.hasAttribute("data-right"),o=q.querySelector("output"),s=q.dataset.section;o.className=ok?"yes":"no";o.textContent=ok?"\\u2713 Right":"Not yet. Try again.";if(!ok&&s){const a=document.createElement("a");a.href="#h-"+s;a.textContent="Go back to section "+s;o.append(" ",a)}}));`;
function quizHtml(questions) {
  if (!questions.length) return "";
  return `<section aria-labelledby="practice"><h2 id="practice">Practice</h2>${questions.map((q, i) => { const n = i + 1, url = clipUrl(q.videoUrl);
    return `<div class="grid q"${q.section ? ` data-section="${+q.section}"` : ""}><div>${url ? `<video controls muted playsinline preload="metadata" src="${url}#t=0.1" aria-label="Question ${n} signed in ASL by an avatar"></video>` : `<p class="none">No ASL video for this question yet.</p>`}</div>
<fieldset><legend>${n}. ${esc(q.question)}</legend>${q.options.map(o => `<label><input type="radio" name="q${n}"${o === q.answer ? " data-right" : ""}> ${esc(o)}</label>`).join("")}<output aria-live="polite"></output></fieldset></div>`; }).join("\n")}</section><script>${QUIZ}</script>`;
}
export function buildWidgetHtml({ title = "Accessible ASL Document Bundle", sections = [], questions = [] }) {
  const cards = sections.map((sec, i) => {
    const n = i + 1, f = extractFacts(sec.text), chips = CHIP.flatMap(([k, label]) => f[k].map(v => `<li class="${k}"><b>${label}:</b> ${esc(v)}</li>`)).join("");
    const url = clipUrl(sec.videoUrl);
    return `<section aria-labelledby="h-${n}"><h2 id="h-${n}">Section ${n}</h2><div class="grid">
<div>${url ? `<video controls muted playsinline preload="metadata" src="${url}#t=0.1" aria-label="Section ${n} signed in ASL by an avatar"></video>` : `<p class="none">No ASL video for this section yet.</p>`}</div>
<div><p class="text">${esc(sec.text)}</p>${chips ? `<h3>Key facts</h3><ul>${chips}</ul>` : ""}</div></div></section>`;
  }).join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>
body{font:1.125rem/1.6 system-ui,sans-serif;color:#0f172a;background:#fff;max-width:62rem;margin:0 auto;padding:1.5rem 1rem 4rem}h1{line-height:1.2}
.about{border-left:.3rem solid #0f766e;padding:.2rem 1rem;color:#334155}section{border-top:2px solid #cbd5e1;padding:1.5rem 0}
.grid{display:grid;grid-template-columns:minmax(14rem,24rem) 1fr;gap:1.5rem;align-items:start}@media(max-width:44rem){.grid{grid-template-columns:1fr}}
video{width:100%;border-radius:.6rem;background:#0f172a}.none{border:2px dashed #64748b;border-radius:.6rem;padding:2rem 1rem;text-align:center;color:#334155}.text{font-size:1.3rem;margin:0 0 1rem}
h3{font-size:1rem;margin:0 0 .5rem}ul{list-style:none;padding:0;margin:0;display:flex;flex-wrap:wrap;gap:.5rem}li{border:2px solid #0f766e;border-radius:.5rem;padding:.2rem .7rem}li.negations{border-color:#b91c1c;background:#fef2f2}
${questions.length ? "fieldset{border:0;padding:0;margin:0}legend{font-size:1.3rem;font-weight:600;padding:0;margin-bottom:.6rem}label{display:block;border:2px solid #64748b;border-radius:.6rem;padding:.6rem .9rem;margin:.5rem 0;cursor:pointer}input{width:1.2rem;height:1.2rem;vertical-align:-.2rem;margin-right:.5rem}.q{margin:1.5rem 0 2.5rem}output{display:block;min-height:1.8rem;font-weight:600}.yes{color:#0f766e}.no{color:#b91c1c}\n" : ""}:focus-visible{outline:4px solid #1d4ed8;outline-offset:3px}
</style></head><body><header><h1>${esc(title)}</h1>
<p class="about">${[...sections, ...questions].some(x => clipUrl(x.videoUrl)) ? "The ASL here is signed by a Sign-Speak avatar and can contain mistakes. A fluent signer should check it before it is published. It does not replace a qualified interpreter." : "This page has no ASL yet. Add a clip to each section before you share it."}</p></header>
<main>${cards}${quizHtml(questions)}</main></body></html>`;
}

/**
 * A made-up syllabus for tests and the MCP server. sampleMoments are written by hand to contain known errors.
 * The web page uses app/public/suite/sample.json instead, where the clips and readings are real.
 */
export const SAMPLE_BUNDLE = {
  title: "CS 101 Fall 2026 Course Syllabus (Sample PDF)",
  documentText: [
    "Welcome to Introduction to Computing (CS 101) for Fall 2026.",
    "The midterm exam is on Tuesday at 3:30 p.m. in Hall 204.",
    "There is no fee to request a qualified ASL interpreter for any lab or exam.",
    "Final project drafts must be submitted by December 15 before 11:59 p.m.",
  ].join("\n"),
  previousText: [
    "Welcome to Introduction to Computing (CS 101) for Fall 2026.",
    "The midterm exam is on Saturday at 2:30 p.m. in Hall 204.",
    "There is no fee to request a qualified ASL interpreter for any lab or exam.",
  ].join("\n"),
  sampleMoments: [
    { start: 0.5, end: 5.2, text: "Welcome to Introduction to Computing CS 101 for Fall 2026." },
    { start: 5.8, end: 11.4, text: "The midterm exam is on Saturday at 2:30 p.m. in Hall 204." },
    { start: 12.0, end: 17.8, text: "There is a fee to request an ASL interpreter for lab or exam." },
  ],
};
