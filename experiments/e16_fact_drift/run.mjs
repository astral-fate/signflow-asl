// E16: does the fact comparison stay quiet when nothing changed, and speak up when something did? No Sign-Speak calls.
// Uses saved IRIS 5 readings of real signers. The signers translated freely, so some differences are real rather than reading mistakes.
import { readFileSync, writeFileSync } from "node:fs"; import { detectFactDrift, digits, extractFacts } from "../../app/lib/suite.mjs";
const lines = f => readFileSync(f, "utf8").trim().split("\n").map(JSON.parse).filter(r => r.ok && r.model === "iris.5.glance"), sel = JSON.parse(readFileSync("data/flores_asl/library_selection.json", "utf8")).flatMap(a => a.clips), ref = new Map(sel.map(c => [c.file, c.reference]));
const pairs = [...new Map([...lines("results/e3_human_signers/trials.jsonl"), ...lines("results/library/readings.jsonl")].map(r => [r.clip, { clip: r.clip, page: r.reference || ref.get(r.clip), read: r.text }])).values()].filter(p => p.page && p.read);
const pct = (a, b) => ({ hits: a, of: b, pct: b ? +(100 * a / b).toFixed(1) : null }), out = { at: new Date().toISOString(), pairs: pairs.length, unchanged: {}, changed: {} };
const any = (p, k) => detectFactDrift(p.page, p.read).some(i => i.kind.startsWith(k)), F = p => extractFacts(digits(p.page));
out.unchanged.any_alarm = pct(pairs.filter(p => detectFactDrift(p.page, p.read).length).length, pairs.length);
out.unchanged.number_alarm = pct(pairs.filter(p => F(p).numbers.length && any(p, "number")).length, pairs.filter(p => F(p).numbers.length).length);
out.unchanged.negation_alarm = pct(pairs.filter(p => any(p, "negation")).length, pairs.length);
const had = pairs.filter(p => F(p).negations.length); out.negation_lost_in_reading = pct(had.filter(p => detectFactDrift(p.page, p.read).some(i => i.kind === "negation_dropped")).length, had.length); // the reference has a "not", the reading has none
// Change the page after signing, only where the unchanged page raised no alarm of that kind.
const num = pairs.filter(p => F(p).numbers.length && !any(p, "number")).map(p => ({ ...p, page: digits(p.page).replace(/\b\d+\b/, n => String(+n + 7)) })); out.changed.number_changed_and_flagged = pct(num.filter(p => any(p, "number")).length, num.length);
const neg = pairs.filter(p => F(p).negations.length && !any(p, "negation")).map(p => ({ ...p, page: p.page.replace(/\b(not|no|never|none|neither|nor|cannot|without)\b|n['’]t\b/gi, "") })); out.changed.not_removed_and_flagged = pct(neg.filter(p => any(p, "negation")).length, neg.length);
writeFileSync("results/e16_fact_drift/summary.json", JSON.stringify(out, null, 1)); writeFileSync("results/e16_fact_drift/alarms_on_unchanged.json", JSON.stringify(pairs.map(p => ({ ...p, issues: detectFactDrift(p.page, p.read) })).filter(p => p.issues.length), null, 1)); console.log(JSON.stringify(out, null, 1));
