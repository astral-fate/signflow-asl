// One interview: the demo interviewer asks, the candidate signs, checks and approves, and only then does the interviewer hear it.
import { signer } from "./sign.js"; import { risky, merge } from "./risky.js"; import { api } from "./live.js"; import { el, post } from "./ui.js";
const study = new URLSearchParams(location.search).has("study"); // our own signer test: 12 sentences to sign instead of questions, and a fuller download
const $ = id => document.getElementById(id), Q = await (await fetch(`interview/${study ? "study" : "questions"}.json`)).json(), calm = matchMedia("(prefers-reduced-motion: reduce)").matches, sleep = ms => new Promise(r => setTimeout(r, ms));
if (study) { $("sample").hidden = $("ask").hidden = $("again").hidden = true; $("themH").textContent = "Sign this sentence"; }
let set, cam, at = -1, draft, log = [], tries = 1, firstRead;
const say = (box, t = "") => box.querySelector(".err").textContent = t, sees = t => $("sees").textContent = t;

// A sample signer: a saved clip takes the place of the webcam and goes through the same live reader.
function sampler(clip) {
  const v = el("video", { src: clip, muted: true, playsInline: true, preload: "auto" });
  return { async open() { await new Promise((ok, no) => { if (v.readyState >= 2) return ok(); v.onloadeddata = ok; v.onerror = no; v.load(); }); const c = el("canvas", { width: v.videoWidth, height: v.videoHeight }), x = c.getContext("2d"), s = c.captureStream(30), draw = () => { x.drawImage(v, 0, 0); if (s.active) setTimeout(draw, 33); }; draw(); return s; }, play: () => new Promise(ok => { v.onended = ok; v.currentTime = 0; v.play().catch(ok); }) };
}
function begin(sample) {
  set = { sample, job: $("job").value.trim(), names: $("names").value.split(",").map(s => s.trim()).filter(Boolean), voice: document.querySelector("[name=voice]:checked").value };
  $("intro").hidden = true; $("room").hidden = false; at = -1; log = []; $("log").replaceChildren(); $("none").hidden = false; next();
}
$("start").onsubmit = e => { e.preventDefault(); if (!$("agree").checked) { say($("start"), "Please tick the box to agree first."); return $("agree").focus(); } begin(false); };
$("sample").onclick = () => begin(true);

function next() {
  if (++at >= Q.length) return finish(); const n = at + 1; $("step").textContent = `Question ${n} of ${Q.length}`; $("question").textContent = Q[at].text; $("question").hidden = false; if (!study) $("ask").src = `interview/q${n}.mp4`; cam?.end();
  $("check").hidden = true; const stage = el("div"); stage.id = "stage"; $("stage").replaceWith(stage); stage.classList.toggle("sample", set.sample); sees("Asking the question"); if (!study) ask();
  cam = signer(stage, { label: "Start signing", seconds: 60, source: set.sample && sampler(`interview/a${n}.mp4`), onText: heard, onState: on => sees(on ? "The candidate is answering" : "Waiting for the answer") }); cam.prepare(); $("question").focus({ preventScroll: true });
}
async function play(src) { const a = $("sound"); a.src = src; await new Promise(ok => { a.onended = a.onerror = ok; a.onpause = () => a.ended || ok(); a.play().catch(ok); }); }
function ask() { const v = $("ask"); v.currentTime = 0; if (calm) v.controls = true; else v.play().catch(() => {}); if (set.voice) play(`interview/q${at + 1}.mp3`); }
$("again").onclick = ask;

function heard(text, clip) {
  if (draft?.url) URL.revokeObjectURL(draft.url); const d = draft = { raw: text, text, url: URL.createObjectURL(clip), odd: [], waiting: true, since: Date.now(), tries }; firstRead ??= text;
  $("sound").pause(); $("mine").src = d.url; $("backFig").hidden = true; $("truth").hidden = !set.sample; $("truth").textContent = `The sample signer was asked to sign: “${Q[at].sample}” Below is what the AI understood.`; $("stage").hidden = true; $("check").hidden = false; say($("check")); editing(false); draw(); $("checkH").focus(); sees("The candidate is checking the answer"); if (study) $("question").hidden = true; // no copying from the prompt
  post("/flag", { text, question: study ? "" : Q[at].text, job: [set.job, ...set.names].join(", ") }).then(r => r.flags, () => []).then(f => { if (draft !== d) return; d.waiting = false; if (d.text === d.raw) d.odd = f; draw(); d.marks = [...$("answer").querySelectorAll(".mark")].map(b => b.textContent); });
}
// Draws the answer with a button on every word that must be checked. Words already checked stay checked.
function draw() {
  const d = draft; d.done ??= new Set(); const marks = merge([...risky(d.text, set.names), ...d.odd], d.text), key = m => `${m.at}:${m.text}`, open = () => marks.filter(m => !d.done.has(key(m))).length; let p = 0; const parts = [];
  const count = () => { const n = open(); $("approve").disabled = n > 0 || d.waiting; $("left").textContent = d.waiting ? "Looking for possible mistakes…" : n ? `Press each highlighted word if it is right. ${n} left.` : marks.length ? "All highlighted words checked." : "No common trouble words in this answer."; };
  for (const m of marks) { const b = el("button", { type: "button", className: "mark", textContent: m.text }); b.setAttribute("aria-pressed", d.done.has(key(m))); b.onclick = () => { d.done.has(key(m)) ? d.done.delete(key(m)) : d.done.add(key(m)); b.setAttribute("aria-pressed", d.done.has(key(m))); count(); }; parts.push(d.text.slice(p, m.at), b); p = m.at + m.text.length; }
  const focused = [...$("answer").querySelectorAll(".mark")].findIndex(b => b === document.activeElement); $("answer").replaceChildren(...parts, d.text.slice(p)); if (focused >= 0) $("answer").querySelectorAll(".mark")[focused]?.focus();
  $("odd").replaceChildren(...d.odd.map(f => el("li", {}, el("b", { textContent: f.text }), `: ${f.why}`))); count();
}
function editing(on) { $("edit").hidden = !on; $("answer").hidden = $("acts").hidden = $("left").hidden = $("odd").hidden = on; if (on) { $("words").value = draft.text; $("words").focus(); } }
$("fix").onclick = () => editing(true); $("undo").onclick = () => { editing(false); $("fix").focus(); };
$("edit").onsubmit = e => { e.preventDefault(); const t = $("words").value.trim(); if (!t) return; if (t !== draft.text) { draft.text = t; draft.done = new Set(); draft.odd = []; $("backFig").hidden = true; } editing(false); draw(); $("checkH").focus(); };
$("redo").onclick = () => { draft.tries = (draft.tries || 1) + 1; tries = draft.tries; $("question").hidden = false; $("check").hidden = true; $("stage").hidden = false; $("stage").querySelector(".go").click(); };
$("see").onclick = async () => {
  const b = $("see"), d = draft, text = d.text; b.disabled = true; b.textContent = "Making the signs…"; say($("check"));
  try { const { clip } = await post("/sign", { text }), r = await api(`/clip/${clip}`), url = URL.createObjectURL(await r.blob()); if (draft === d && d.text === text) { $("back").src = url; $("backFig").hidden = false; if (!calm) $("back").play().catch(() => {}); } } catch (e) { say($("check"), e.message); } finally { b.disabled = false; b.textContent = "Show it to me in ASL"; }
};
$("approve").onclick = async () => {
  const d = draft; if ($("approve").disabled) return; $("approve").disabled = true; $("mine").pause(); $("back").pause(); const q = Q[at].text, row = { question: q, answer: d.text, raw: d.raw, first: firstRead, tries: d.tries, marks: d.marks, check_s: (Date.now() - d.since) / 1000 }; tries = 1; firstRead = null;
  let voice = null; if (set.voice) { sees("Getting the voice ready"); voice = await api("/voice", { method: "POST", body: JSON.stringify({ text: d.text, voice: set.voice }) }).then(r => r.blob()).catch(e => (sees(e.message), null)); }
  log.push(row); if (study) try { localStorage.setItem("study", JSON.stringify(log)); } catch {} $("none").hidden = true; const li = item(row); $("log").append(li); $("check").hidden = true; $("stage").hidden = false; cam.cue("The interviewer is hearing your answer"); $("stage").querySelector(".go").hidden = true;
  if (voice) { sees("Listening to the answer"); li.classList.add("now"); const u = URL.createObjectURL(voice); await play(u); URL.revokeObjectURL(u); li.classList.remove("now"); } else await sleep(1800); draft = null; next();
};
const item = r => el("li", {}, el("p", { className: "q", textContent: r.question }), el("p", { className: "a", textContent: r.answer }));
function finish() {
  cam?.end(); cam = null; $("ask").pause(); $("room").hidden = true; $("end").hidden = false; $("step").textContent = ""; const n = log.filter(r => r.answer !== r.raw).length;
  $("sum").textContent = n ? `You corrected ${n} of ${log.length} answers before the interviewer heard them.` : `The interviewer heard ${log.length} answers, each approved by you.`; $("final").replaceChildren(...log.map(item)); $("endH").focus();
}
$("save").onclick = () => { const text = study ? JSON.stringify(log, null, 1) : log.map(r => `Interviewer: ${r.question}\nCandidate (signed in ASL, approved in English): ${r.answer}\n`).join("\n"), a = el("a", { href: URL.createObjectURL(new Blob([text], { type: "text/plain" })), download: study ? "study.json" : "interview.txt" }); a.click(); };
$("restart").onclick = () => { $("end").hidden = true; $("intro").hidden = false; $("job").focus(); };
