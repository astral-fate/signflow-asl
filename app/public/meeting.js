// The meeting page: replays a scripted meeting, or runs a live one on this computer, and shows the report.
import { api } from "./live.js"; import { signer } from "./sign.js"; import { track, warm } from "./face.js"; import { levels } from "./nmm.js"; import { describe, listen, talking } from "./voice.js"; import { $, h, post, clock, unlock } from "./shell.js"; import { dots } from "./dots.js"; import { risky } from "./risky.js";
let turns = [], report = null, title = "", scripted = false, saved = {}, lang = "en", room = null, playing = 0, asked = 0;
const status = t => $("#status").textContent = t, name = l => { const n = new Intl.DisplayNames([l], { type: "language" }).of(l); return n[0].toUpperCase() + n.slice(1); };
const secs = n => `${Math.round(n)} s`;

function clear(keepCode) {
  leave(); cancelAnimationFrame(playing); turns = []; report = null; saved = {}; scripted = false; lang = "en"; asked++; if (keepCode !== true) delete sessionStorage.code; for (const s of ["#report", "#setup", "#room", "#clear"]) $(s).hidden = true; for (const s of ["#numbers", "#lanes", "#turns", "#recap", "#langs", "#recapNote", "#scripted", "#heard"]) $(s).replaceChildren();
}
async function sample() {
  clear(true); status("Opening the demo…"); try { const r = await (await api("/intel/sample")).json(); scripted = true; saved = { [r.recap]: r.translations }; title = r.title; turns = r.turns.map(({ analysis, ...t }) => t); show(r); status("Demo ready."); $("#reportH").focus(); } catch (e) { status(e.message); }
}
async function refresh() { if (!turns.length) return; show(await (await post("/intel/analyze", { title, turns })).json()); }

function show(r) {
  report = r; const m = r.metrics, end = Math.max(...r.turns.map(t => t.end)), first = Math.min(...r.turns.map(t => t.start)), span = end - first || 1, pc = t => (t - first) / span * 100 + "%"; $("#report").hidden = $("#clear").hidden = false; $("#reportH").textContent = r.title;
  $("#scripted").textContent = scripted ? "This demo is scripted, to show what a report looks like." : "";
  $("#numbers").replaceChildren(...[[`${secs(m.signerSec)} / ${secs(m.hearingSec)}`, "signed / spoken"], [m.signerCutoffCount, m.signerCutoffCount === 1 ? "time the signer was talked over" : "times the signer was talked over"], [m.nmmAlertCount, m.nmmAlertCount === 1 ? "line that may be wrong" : "lines that may be wrong"], [m.longGapCount, m.longGapCount === 1 ? "pause of 2 seconds or more" : "pauses of 2 seconds or more"]].map(([n, t]) => h("div", {}, h("b", {}, n), t)));
  const block = (t, i) => { const b = h("button", { type: "button", class: t.analysis.alerts?.length ? "flag" : "", "aria-label": `${t.speaker}, ${clock(t.start)}. Go to this line`, onclick: () => { const li = $("#turns").children[i]; li.scrollIntoView({ block: "center" }); li.focus({ preventScroll: true }); mark(i); } }, String(i + 1)); b.style.left = pc(t.start); b.style.width = (t.end - t.start) / span * 100 + "%"; return b; };
  const inner = h("div", { class: "inner" }), lane = (kind, label) => h("div", { class: "lane " + kind }, h("span", {}, label), h("div", { class: "track" }, r.turns.map((t, i) => t.modality === kind && block(t, i))));
  for (const x of r.interruptions) { const d = h("div", { class: "mark" }); d.style.left = pc(x.atSec); d.style.width = x.overlapSec / span * 100 + "%"; inner.append(d); }
  $("#lanes").replaceChildren(lane("asl", "Signing"), lane("audio", "Speaking"), inner, h("div", { class: "axis" }, h("span", {}, clock(first)), h("span", {}, r.interruptions.length ? "Dashed: two people at once" : ""), h("span", {}, clock(end))));
  $("#turns").replaceChildren(...r.turns.map(line)); recap();
}
function mark(i) { [...$("#turns").children].forEach((li, k) => li.classList.toggle("now", k === i)); document.querySelectorAll("#lanes button").forEach(b => b.classList.toggle("now", b.textContent === String(i + 1))); }
function line(t, i) {
  const mine = t.modality === "asl", mineTurn = turns.find(x => x.id === t.id), a = t.analysis, li = h("li", { class: t.modality, tabindex: "-1" }, h("p", { class: "by" }, `${i + 1}. ${t.speaker}, ${clock(t.start)}`), h("p", { class: "words" }, t.text || "Talked, but not recorded"), mineTurn.fixed && h("p", { class: "fixed" }, "Corrected by the signer"), a.alerts?.map(x => h("p", { class: "alert" }, x.message)), h("ul", { class: "chips" }, mine && !mineTurn.fixed && [...new Set(risky(t.text).map(d => d.text))].map(w => h("li", { class: "chip look" }, `Check: ${w}`)), (a.cues || a.grammarTags || []).map(c => h("li", { class: "chip" }, c.label))));
  if (mine) li.append(h("button", { type: "button", onclick: e => { const id = "fix" + i, box = h("textarea", { id, rows: 3, maxlength: 1000 }); box.value = t.text; const f = h("form", { onsubmit: async ev => { ev.preventDefault(); if (!box.value.trim()) return box.focus(); mineTurn.text = box.value.trim(); mineTurn.fixed = true; delete mineTurn.nmm; try { await refresh(); $("#turns").children[i].focus(); status("Line corrected. The report and recap are updated."); } catch (x) { status(x.message); } } }, h("label", { for: id }, "What was really signed"), box, scripted && t.meant && h("p", { class: "small" }, `In this script, the signer meant: “${t.meant}”`), h("div", { class: "row" }, h("button", { class: "main" }, "Save the correction"))); e.target.replaceWith(f); box.focus(); } }, "Correct this line"));
  return li;
}
async function recap() {
  $("#langs").replaceChildren(...["en", "ar", "es"].map(l => h("button", { type: "button", lang: l, "aria-pressed": String(l === lang), onclick: () => { lang = l; recap(); $(`#langs [lang=${l}]`).focus(); } }, name(l)))); const p = $("#recap"), text = report.recap, n = ++asked; p.lang = lang; p.dir = lang === "ar" ? "rtl" : "ltr"; $("#recapNote").textContent = lang === "en" ? "Made only from counts and the lines on this page. No AI wrote it." : "Translated by Sign-Speak. Names and numbers can change in translation, so check them.";
  if (lang === "en") return p.textContent = text; const have = saved[text]?.[lang]; if (have) return p.textContent = have; p.textContent = "Translating…";
  try { const t = (await (await post("/intel/translate", { text, to: lang })).json()).text; (saved[text] ??= {})[lang] = t; if (n === asked) p.textContent = t; } catch (e) { if (n === asked) { p.dir = "ltr"; p.lang = "en"; p.textContent = `${e.message} The English recap is still here.`; } }
}
function play() {
  cancelAnimationFrame(playing); if ($("#play").textContent.startsWith("Stop")) return stop(); const T = report.turns, first = Math.min(...T.map(t => t.start)), end = Math.max(...T.map(t => t.end)), began = performance.now(), head = h("div", { class: "head" }); document.querySelector(".head")?.remove(); $("#lanes .inner").append(head); $("#play").textContent = "Stop the replay"; let at = -1;
  function stop() { cancelAnimationFrame(playing); document.querySelector(".head")?.remove(); $("#play").textContent = "Play the replay"; mark(-1); }
  (function step() { const t = first + (performance.now() - began) / 1000 * 2; if (t > end || !$("#lanes .inner")?.contains(head)) return stop(); head.style.left = (t - first) / (end - first) * 100 + "%"; const i = T.findLastIndex(x => t >= x.start && t <= x.end); if (i >= 0 && i !== at) { mark(at = i); status(`${T[i].speaker}: ${T[i].text}`); } playing = requestAnimationFrame(step); })();
}

// ---- live meeting
const LABEL = { headshake: "Head side to side", browRaise: "Brows up", browFurrow: "Brows down", mouthEnergy: "Mouth" };
function leave() { if (!room) return; const r = room; room = null; clearInterval(r.timer); r.cam?.end(); r.face?.stop(); if (r.rec?.state === "recording") r.rec.stop(); r.mic?.stop(); $("#stage").replaceChildren(); }
async function begin(e) {
  e.preventDefault(); const err = $("#begin .err"); err.textContent = "";
  try { await unlock(); } catch (x) { return err.textContent = x.message; }
  let mic; try { mic = await listen(); } catch { return err.textContent = "Your microphone is blocked. Allow it in your browser and try again."; }
  clear(true); const r = room = { mic, zero: performance.now() / 1000, signer: `${$("#signerName").value.trim()} (signing)`, speaker: `${$("#speakerName").value.trim()} (speaking)` }; title = "Live meeting"; $("#room").hidden = $("#clear").hidden = false; $("#who1").textContent = r.signer; $("#who2").textContent = r.speaker; $("#roomErr").textContent = ""; $("#roomH").focus(); warm().catch(() => {});
  const bars = Object.fromEntries(Object.entries(LABEL).map(([k, l]) => { const m = h("meter", { min: 0, max: 1, value: 0, "aria-label": l }); return [k, h("p", { class: "meter" }, h("span", {}, l), m)]; })); $("#faceMeters").replaceChildren(...Object.values(bars));
  const now = () => performance.now() / 1000 - r.zero, add = t => { if (room !== r) return; turns.push({ id: "t" + (turns.length + 1), ...t }); turns.sort((a, b) => a.start - b.start); refresh().catch(x => $("#roomErr").textContent = x.message); }; let from = 0, to = 0, nmm;
  r.cam = signer($("#stage"), { label: "Sign", seconds: 60, onSign: async on => {
    if (on) { from = now(); nmm = undefined; try { const f = await track($("#stage video"), () => {}); if (room !== r || to > from) return f.stop(); r.face = f; } catch { $("#fps").textContent = "The face check could not start. Everything else still works."; } return; }
    to = now(); if (r.face) { nmm = levels(r.face.signals()); if (!$("#shake").checked) delete nmm.headshake; r.face.stop(); r.face = null; }
  }, onState: busy => { $("#speak").disabled = busy && !r.rec; }, onText: text => {
    add({ speaker: r.signer, role: "signer", start: from, end: to, text, nmm }); if (r.usedMic) return; // talking heard while the other person signed
    for (const s of talking(mic.since(from + r.zero, to + r.zero))) add({ speaker: r.speaker, role: "hearing", start: s.start - r.zero, end: s.end - r.zero, text: "" });
  } });
  r.timer = setInterval(() => { $("#mic").value = mic.level(); if (!r.face) return; const l = levels(r.face.signals()), f = r.face.fps(); for (const k in bars) { bars[k].lastChild.value = l[k]; bars[k].classList.toggle("seen", l[k] >= 0.6); } $("#fps").textContent = f === null ? "Watching for face movement…" : f < 25 ? `Your camera is giving ${f} frames a second. Below 25, quick movements can be missed.` : `${f} frames a second.`; }, 300);
}
async function speak() {
  const r = room, b = $("#speak"); if (r.rec) return r.rec.stop(); const type = ["audio/webm;codecs=opus", "audio/mp4"].find(t => MediaRecorder.isTypeSupported(t)), rec = r.rec = new MediaRecorder(r.mic.stream, { mimeType: type }), parts = [], from = performance.now() / 1000; r.usedMic = true; rec.ondataavailable = e => parts.push(e.data);
  const limit = setTimeout(() => rec.state === "recording" && rec.stop(), 60_000); b.textContent = "Stop speaking"; b.classList.add("on"); $("#heard").textContent = "Listening…"; rec.start();
  rec.onstop = async () => {
    clearTimeout(limit); r.rec = null; b.textContent = "Speak"; b.classList.remove("on"); r.usedMic = false; if (room !== r) return; const v = describe(r.mic.since(from), { usual: r.usual }); if (!v) return $("#heard").textContent = "We did not hear anything. Try again closer to the microphone."; r.usual ??= v.peak; b.disabled = true; $("#heard").textContent = "Writing down what was said…";
    try { const { id } = await (await api("/listen", { method: "POST", headers: { "Content-Type": type.split(";")[0] }, body: new Blob(parts, { type }) })).json(); let o; do { await new Promise(k => setTimeout(k, 1000)); o = await (await api("/listen/" + id)).json(); } while (!o.done && room === r); if (room !== r) return; $("#heard").textContent = o.text || "No words were recognised."; turns.push({ id: "t" + (turns.length + 1), speaker: r.speaker, role: "hearing", start: v.start - r.zero, end: v.end - r.zero, text: o.text || "", rmsPeak: v.rmsPeak, internalPauseSec: v.internalPauseSec }); await refresh(); } catch (x) { if (room === r) $("#heard").textContent = x.message; } finally { b.disabled = false; }
  };
}

$("#sample").onclick = sample; $("#clear").onclick = () => { clear(); status("Everything is cleared from this page."); $("#sample").focus(); }; $("#open").onclick = () => { clear(true); status(""); $("#setup").hidden = false; $("#setupH").focus(); }; $("#back").onclick = () => { $("#setup").hidden = true; $("#open").focus(); }; $("#begin").onsubmit = begin; $("#speak").onclick = speak; $("#play").onclick = play;
$("#finish").onclick = () => { leave(); $("#room").hidden = true; if (turns.length) $("#reportH").focus(); else { status("The meeting ended with nothing recorded."); $("#open").focus(); } };
$("#save").onclick = () => { const a = h("a", { href: URL.createObjectURL(new Blob([`${report.title}\n\n${$("#recap").textContent}\n`], { type: "text/plain;charset=utf-8" })), download: `meeting-recap-${lang}.txt` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
addEventListener("pagehide", leave); dots($("#signer"), $("#pause")); if (new URLSearchParams(location.search).has("sample")) sample();
