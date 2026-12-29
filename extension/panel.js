// The side panel. Web page: press a paragraph to see it signed, or ask a question and get the page's own sentences back. Speech to sign: tab sound -> sentences -> text -> signer on the page. Sign to speech: camera -> text -> the person checks it -> voice in the call.
import { api } from "./live.js"; import { signer, sampler } from "./sign.js"; import { rms } from "./voice.js"; import { risky } from "./risky.js"; import { sentences, base64 } from "./cut.js"; import { parts } from "./parts.js"; import { describe } from "./voice.js"; import { analyzeAudioTurn } from "./intel.js"; import { build, signs, sheets, json, clock, NOTES } from "./report.js"; import { xlsx } from "./xlsx.js";
const $ = q => document.querySelector(q), SERVER = globalThis.SIGNFLOW_SERVER, sleep = ms => new Promise(r => setTimeout(r, ms)), store = chrome.storage.session, show = (q, on) => $(q).hidden = !on;
const post = (path, o) => api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(o) });
const fixed = +new URLSearchParams(location.search).get("tab"), target = async () => fixed || (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id; let hearing = null, mouth, asker, home;
const tell = (signer, o = {}) => chrome.runtime.sendMessage({ signer, tab: home, ...o }).catch(() => {});
chrome.runtime.onMessage.addListener((m, from, reply) => { if (m.signer === "hello") reply({ tab: from.tab?.id }); });
const oops = e => $("#oops").textContent = e ? /activeTab|not been invoked|Cannot access|cannot be scripted|gallery/i.test(e.message) ? "Click the SignFlow icon while you are on the page you want, then try again. Browser settings pages can’t be translated." : /active stream/i.test(e.message) ? "This tab is already being translated or recorded. Close the other SignFlow panel or recorder, refresh the page and try again." : e.message : "";

async function open() {
  if (!(await chrome.storage.local.get("agreed2")).agreed2) { show("#hello", true); return; } show("#hello", false);
  sessionStorage.code ||= (await store.get("code")).code || ""; if (!sessionStorage.code) delete sessionStorage.code;
  try { const h = await (await api("/health")).json(); if (h.mode !== "live") throw new Error("Translation is switched off right now. Please try again later."); if (h.access_code) await post("/access", {}); } catch (e) { if (e.code !== "access_code") { oops(e instanceof TypeError ? new Error("SignFlow can’t be reached. Check your connection and open the panel again.") : e); return; } show("#gate", true); return $("#code").focus(); }
  oops(); show("#gate", false); show("#work", true); mouth ??= signer($("#stage"), { label: "Start signing", onSign: signing("me"), onText: ready }); asker ??= signer($("#askStage"), { label: "Ask in ASL", onText: t => { $("#q").value = t; $("#q").focus(); $("#answer").textContent = "Is this what you asked? Fix it if you need to, then find the answer."; } }); asked();
}
$("#agree").onclick = async () => { await chrome.storage.local.set({ agreed2: true }); open(); };
$("#gate").onsubmit = async e => { e.preventDefault(); sessionStorage.code = $("#code").value.trim(); try { await post("/access", {}); await store.set({ code: sessionStorage.code }); open(); } catch (x) { delete sessionStorage.code; $("#gate .err").textContent = x.message; } };

const tabs = [$("#t0"), $("#t1"), $("#t2"), $("#t3")]; function pick(i) { tabs.forEach((t, k) => { t.setAttribute("aria-selected", k === i); t.tabIndex = k === i ? 0 : -1; show("#p" + k, k === i); }); if (i !== 2) { mouth?.end(); camera(); } if (i !== 0) asker?.end(); }
tabs.forEach((t, i) => { t.onclick = () => pick(i); t.onkeydown = e => { if (["ArrowLeft", "ArrowRight"].includes(e.key)) { const n = (i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length; pick(n); tabs[n].focus(); } }; });

// ---- report. Lines are kept in the browser's memory (storage.session): closing the panel keeps them, Clear or closing the browser removes them.
function now() { return (performance.timeOrigin + performance.now()) / 1000; } var signed = null, saving = Promise.resolve(); // var: the camera can start before this line has run
function signing(who) { return on => { if (on) signed = { who, start: now(), end: now() }; else if (signed) signed.end = now(); }; }
function note(turn) { return saving = saving.then(async () => { const { turns = [] } = await store.get("turns"); await store.set({ turns: [...turns, turn] }); }).catch(() => {}); }
function forget() { return saving = saving.then(() => store.remove("turns")).catch(() => {}); }
const el = (tag, o = {}, ...kids) => { const e = Object.assign(document.createElement(tag), o); e.append(...kids.filter(Boolean)); return e; }; let made = null;
async function draw() {
  const { turns = [] } = await store.get("turns"), r = made = build(turns, analyzeAudioTurn); show("#none", !r); show("#report", Boolean(r)); if (!r) return $("#rlines").replaceChildren(); const s = n => Math.round(n) + " s", pc = n => n / (r.length || 1) * 100 + "%";
  $("#numbers").replaceChildren(...[[s(r.signedSec), "signed"], [s(r.spokenSec), "spoken by others"], [r.talkedOver, `${r.talkedOver === 1 ? "time" : "times"} the signer was talked over`], [r.pauses, r.pauses === 1 ? "long pause" : "long pauses"], [r.repeats, r.repeats === 1 ? "repeated word" : "repeated words"], [clock(r.length), "from first line to last"]].map(([n, t]) => el("div", {}, el("b", { textContent: n }), t)));
  $("#lanes").setAttribute("aria-label", `Timeline. Signed for ${s(r.signedSec)}, spoken for ${s(r.spokenSec)}.`); $("#lanes").replaceChildren(...[["signed", "Signing"], ["spoken", "Speaking"]].map(([k, t]) => el("div", { className: k }, el("span", { textContent: t }), el("div", {}, ...r.lines.filter(l => l.kind === k).map(l => { const b = el("i"); b.style.left = pc(l.start); b.style.width = pc(l.end - l.start); return b; })))));
  $("#rlines").replaceChildren(...r.lines.map(l => { const c = signs(l); return el("li", { className: l.kind }, el("small", { textContent: `${clock(l.start)} · ${l.who}` }), el("p", { textContent: l.text || "Talking that could not be written down" }), c.length && el("ul", { className: "chips" }, ...c.map(x => el("li", { className: "chip", textContent: x })))); }));
}
store.onChanged.addListener(c => c.turns && draw()); $("#notes").replaceChildren(...NOTES.map(n => el("li", { textContent: n })));
function save(blob, ending) { const d = made.began, two = n => String(n).padStart(2, "0"), a = el("a", { href: URL.createObjectURL(blob), download: `signflow-report-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.${ending}` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000); }
$("#excel").onclick = () => save(xlsx(sheets(made)), "xlsx"); $("#json").onclick = () => save(new Blob([json(made)], { type: "application/json" }), "json");

// ---- web page
let wire, blocks = [], turn = 0; const waiting = new Map(), send = o => { try { wire?.port.postMessage(o); } catch {} };
chrome.runtime.onMessage.addListener(m => { if (!m.signed || m.tab !== home) return; if (m.signed === "gone") { for (const f of waiting.values()) f(false); return; } waiting.get(m.signed)?.(true); });
function unplug(text) { const w = wire; wire = null; w?.port.disconnect(); $("#page").textContent = "Sign this page"; $("#page").classList.remove("on"); if (text) $("#pstate").textContent = text; }
// Joins this panel to the page that is open, and puts the hands on it. The page is only touched after a press in the panel.
async function plug() {
  const tab = await target(); if (wire?.tab === tab) return; unplug(); await chrome.scripting.insertCSS({ target: { tabId: tab }, files: ["page.css"] }); await chrome.scripting.executeScript({ target: { tabId: tab }, files: ["page.js"] });
  const port = chrome.tabs.connect(tab, { name: "signflow-page", frameId: 0 }), w = wire = { tab, port }; let ok, bad; const ready = new Promise((a, b) => { ok = a; bad = b; });
  port.onMessage.addListener(m => { if (m.blocks) { blocks = m.blocks; w.got?.(); } if (m.ready) ok(); if (m.pick !== undefined) { $("#answer").replaceChildren(); play(parts(m.text).map(p => ({ ...p, id: m.pick }))); } });
  port.onDisconnect.addListener(() => { bad(new Error("The page changed. Please try again.")); if (wire === w) { halt(); unplug("The page changed. Press “Sign this page” to start again."); } });
  port.postMessage({ do: "on" }); await ready; $("#page").textContent = "Remove the hands"; $("#page").classList.add("on"); $("#pstate").textContent = blocks.length ? "Press a blue hand on the page to see that paragraph signed." : "We found no paragraphs here. Highlight some text, right-click it and choose “Sign this with SignFlow”.";
}
$("#page").onclick = async () => { oops(); if (wire && wire.tab === await target()) { halt(); return unplug("A blue hand will appear beside each paragraph."); } $("#page").disabled = true; try { await plug(); } catch (e) { unplug(); oops(e); } $("#page").disabled = false; };
function halt() { turn++; for (const f of waiting.values()) f(false); show("#now", false); send({ do: "clear" }); tell("cut"); } $("#halt").onclick = halt;
// Signs sentences one after another. Two are prepared ahead, so stopping early spends little.
async function play(list) {
  halt(); const mine = turn, live = () => mine === turn, make = p => p && (p.clip ??= (async () => { const url = SERVER + (await (await post("/suite/generate", { text: p.text })).json()).videoUrl; if (!(await fetch(url, { method: "HEAD" })).ok) throw new Error("That sentence could not be signed. Please try again."); return url; })()), early = p => make(p)?.catch(() => {});
  oops(); try {
    await overlay(); for (let i = 0; i < list.length; i++) {
      if (!live()) return; const p = list[i], key = crypto.randomUUID(); show("#now", true); $("#line").textContent = p.text; $("#care").replaceChildren(...[...new Set(risky(p.text).filter(d => d.kind !== "name").map(d => (/[$£€]/.exec(p.text[d.at - 1])?.[0] || "") + d.text))].slice(0, 6).map(w => Object.assign(document.createElement("li"), { className: "chip look", textContent: "Check: " + w })));
      if (p.id !== undefined) send({ do: "mark", id: p.id, at: p.at, end: p.end }); tell("caption", { text: p.text }); tell("wait", { text: "Signing in a moment…" }); early(p); early(list[i + 1]); early(list[i + 2]); const url = await make(p); if (!live()) return;
      const done = new Promise(ok => { waiting.set(key, ok); setTimeout(ok, 90_000, true); }); tell("play", { url, text: p.text, id: key }); const went = await done; waiting.delete(key); if (live() && !went) return halt();
    } if (live()) { show("#now", false); send({ do: "clear" }); }
  } catch (e) { if (live()) { halt(); oops(e); } }
}
$("#ask").onsubmit = async e => {
  e.preventDefault(); const question = $("#q").value.trim(), out = $("#answer"), b = $("#find"); if (!question) return $("#q").focus(); b.disabled = true; oops(); halt(); out.textContent = "Reading the page…";
  try {
    await plug(); await new Promise(ok => { wire.got = ok; send({ do: "read" }); setTimeout(ok, 2000); }); const all = blocks.flatMap(x => parts(x.text).map(p => ({ ...p, id: x.id, head: x.head }))), list = []; let n = 0; for (const p of all) { if (list.length >= 400 || (n += p.text.length) > 38_000) break; list.push(p); }
    if (!list.length) throw new Error("We found no text to read on this page."); const { lines } = await (await post("/ask", { question, sentences: list.map(p => p.text) })).json(), picked = lines.map(i => list[i]), found = picked.some(p => !p.head) ? picked.filter(p => !p.head) : picked, part = list.length < all.length ? " Only the first part of this long page was read." : "";
    if (!found.length) out.textContent = "This page doesn’t seem to say. Try asking in another way." + part; else { const h = document.createElement("b"), q = document.createElement("blockquote"); h.textContent = "The page says:"; q.textContent = found.map(p => p.text).join(" "); out.replaceChildren(h, q); if (part) out.append(part.trim()); play(found); }
  } catch (x) { out.replaceChildren(); oops(x); } b.disabled = false;
};

// ---- speech to sign
// A box that does not answer was left by an older copy of the extension, so it is taken away before a new one is added.
const overlay = async () => {
  home = await target(); const alive = () => chrome.runtime.sendMessage({ signer: "ping", tab: home }).catch(() => null); if (await alive()) return;
  await chrome.scripting.executeScript({ target: { tabId: home }, func: () => document.getElementById("signflow-signer")?.remove() }); await chrome.scripting.executeScript({ target: { tabId: home }, files: ["overlay.js"] });
  for (let i = 0; i < 40; i++) { if (await alive()) return; await sleep(100); } throw new Error("The signer could not open on this page. Refresh the page, click the SignFlow icon and try again.");
};
let chain = Promise.resolve();
const doing = (run, t) => { if (!run.over && (hearing === run || !hearing)) $("#state").textContent = t; };
async function signLine(text, run) { // the clip is asked for at once, but lines always play in the order they were said
  if (!$("#avatar").checked) return; tell("wait", { text: "Signing in a moment…" }); doing(run, "Making the signs. This takes about 10 seconds…"); const made = post("/suite/generate", { text }).then(r => r.json()); made.catch(() => {});
  chain = chain.then(async () => { const url = SERVER + (await made).videoUrl; if (!(await fetch(url, { method: "HEAD" })).ok) throw new Error("That sentence could not be signed. Please try again."); if (run.over) return; tell("play", { url, text }); doing(run, hearing ? "Listening" : "Stopped"); }).catch(e => { if (run.over) return; tell("wait", { text: "This line could not be signed" }); doing(run, hearing ? "Listening" : "Stopped"); oops(e); }); return chain;
}
function line(text, note = "") { const li = document.createElement("li"), s = document.createElement("small"); li.textContent = text; s.textContent = note; if (note) li.append(s); $("#lines").prepend(li); while ($("#lines").children.length > 60) $("#lines").lastChild.remove(); return li; }
async function hear(blob, run, when) {
  const { id } = await (await api("/listen", { method: "POST", headers: { "Content-Type": "audio/webm" }, body: blob })).json();
  for (;;) { await sleep(500); if (run.over) return; const r = await (await api("/listen/" + id)).json(); if (!r.done) continue; const text = r.text?.trim(); if (run.over) return; if (!text) { tell("wait", { text: "" }); return doing(run, hearing ? "Listening" : "Stopped"); } line(text); note({ who: "call", ...when, text }); tell("caption", { text }); doing(run, hearing ? "Listening" : "Stopped"); signLine(text, run); return; } // also after Stop: what was already said still gets signed
}
async function start() {
  oops(); $("#hear").disabled = true; const run = {};
  try {
    home = await target(); if ($("#avatar").checked) await overlay().catch(oops); const id = await chrome.tabCapture.getMediaStreamId({ targetTabId: home }); // asked for last, because it expires within seconds; captions still work if the signer cannot open
    run.stream = await navigator.mediaDevices.getUserMedia({ audio: { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: id } } }); run.ctx = new AudioContext(); await run.ctx.resume();
    const src = run.ctx.createMediaStreamSource(run.stream), an = run.ctx.createAnalyser(), buf = new Float32Array(an.fftSize = 1024); src.connect(an); src.connect(run.ctx.destination); // capturing a tab mutes it, so play it back
    let rec, parts; const roll = () => { parts = []; const mine = parts; rec = new MediaRecorder(run.stream, { mimeType: "audio/webm;codecs=opus" }); rec.ondataavailable = e => mine.push(e.data); rec.start(); return rec; }; roll();
    const cut = sentences(); hearing = run; run.at = performance.now(); run.levels = []; let order = Promise.resolve();
    run.timer = setInterval(() => { an.getFloatTimeDomainData(buf); const level = rms(buf); run.levels.push({ t: now(), level }); const what = cut(performance.now() / 1000, level); if (what === "send") { run.heard = true; tell("wait", { text: "Heard you. Writing it down…" }); doing(run, "Heard you. Writing it down…"); } else if (!run.heard && performance.now() - run.at > 10_000) $("#state").textContent = "No speech from this tab yet. SignFlow hears the other people on the call, not your own microphone."; if (!what) return; const old = rec, mine = parts, heard = run.levels.splice(0), v = describe(heard), when = { start: v?.start ?? heard[0].t, end: v?.end ?? heard.at(-1).t }; old.onstop = () => { if (what !== "send") return; const blob = new Blob(mine, { type: "audio/webm" }); order = order.then(() => !run.over && hear(blob, run, when)).catch(e => { if (run.over) return; note({ who: "call", ...when, text: "" }); tell("wait", { text: "" }); doing(run, hearing ? "Listening" : "Stopped"); oops(e); if (["limit", "access_code"].includes(e.code)) stop(true); }); }; old.stop(); roll(); }, 50);
    run.stream.getAudioTracks()[0].onended = () => stop(); run.stopRec = () => rec.state !== "inactive" && rec.stop(); $("#state").textContent = "Listening"; $("#hear").textContent = "Stop translating"; $("#hear").classList.add("on");
  } catch (e) { run.stream?.getTracks().forEach(t => t.stop()); oops(e); } $("#hear").disabled = false;
}
function stop(now) { const r = hearing; if (now) (r || last || {}).over = true; if (!r) return; last = r; // sentences already on their way still reach the report, unless told to drop them
  hearing = null; clearInterval(r.timer); r.stopRec(); r.stream.getTracks().forEach(t => t.stop()); r.ctx.close(); $("#hear").textContent = "Start translating this tab"; $("#hear").classList.remove("on"); $("#state").textContent = "Stopped"; if (now) tell("clear"); }
$("#hear").onclick = () => hearing ? stop() : start(); let last;
async function asked() { const { ask } = await store.get("ask"); if (!ask || $("#work").hidden || Date.now() - ask.at > 60_000) return; await store.remove("ask"); pick(0); await play(parts(ask.text)); }
store.onChanged.addListener(c => c.ask?.newValue && asked());

// ---- sign to speech
const looks = () => $("#look").replaceChildren(...[...new Set(risky($("#mine").value).map(d => d.text))].map(w => Object.assign(document.createElement("li"), { className: "chip look", textContent: "Check: " + w })));
function ready(text) { if (signed) signed.read = text; $("#mine").value = text; looks(); show("#check", true); $("#said").textContent = ""; $("#mine").focus(); } $("#mine").oninput = looks;
$("#again").onclick = () => { show("#check", false); (sample ? $("#try") : $("#stage .go")).click(); };
// A sample signer, for anyone without a camera or without ASL: a recorded person takes the webcam's place and goes through the same live reader. The dataset's own sentence is shown beside the result.
const MEANT = { 943: "Volunteering while travelling is a great way to make a difference but it’s not just about giving.", 672: "Thus, a backcountry permit for any start date in May becomes available on 1 Jan.", 864: "Also, in warmer climates bacteria both grow more quickly and survive longer outside the body." }; let sample;
function camera() { sample?.end(); sample = null; $("#sampleStage").replaceChildren(); show("#sampleStage", false); show("#stage", true); show("#meant", false); $("#try").disabled = false; }
$("#samples").onsubmit = async e => {
  e.preventDefault(); const id = $("#sample").value; mouth?.end(); camera(); oops(); show("#check", false); $("#said").textContent = ""; $("#try").disabled = true;
  try {
    const r = await fetch(`${SERVER}/samples/${id}.mp4`); if (!r.ok) throw new Error("The sample did not load. Please try again."); const file = await r.blob(), url = URL.createObjectURL(file); show("#stage", false); show("#sampleStage", true);
    sample = signer($("#sampleStage"), { label: "Play it again", source: sampler(url, file), onSign: signing("sample"), onState: on => { $("#try").disabled = on; }, onText: t => { ready(t); $("#meant p").textContent = MEANT[id]; show("#meant", true); } }); $("#sampleStage .go").click();
  } catch (x) { camera(); oops(x); }
};
chrome.storage.local.get("listen").then(o => $("#listen").checked = o.listen !== false); $("#listen").onchange = () => chrome.storage.local.set({ listen: $("#listen").checked });
// Shows the voice while it speaks, with bars that follow its real loudness, so it can be seen as well as heard. The same sound plays here if the person wants it, or if no call took it.
let voice; const hush = () => { try { voice?.stop(); } catch {} voice = null; show("#speak", false); };
async function speak(ctx, sound, title, text, aloud) {
  const n = ctx.createBufferSource(), eye = ctx.createAnalyser(), g = ctx.createGain(), wave = new Float32Array(eye.fftSize), bars = [...document.querySelectorAll("#speak i")]; n.buffer = sound; g.gain.value = aloud ? 1 : 0; n.connect(eye).connect(g).connect(ctx.destination);
  voice = n; $("#speak b").textContent = title; $("#speak p").textContent = `“${text}”`; $("#speak").dataset.aloud = aloud; show("#speak", true); const done = new Promise(ok => { n.onended = ok; setTimeout(ok, sound.duration * 1000 + 1500); }); n.start();
  const timer = setInterval(() => { eye.getFloatTimeDomainData(wave); const v = Math.min(1, rms(wave) * 6); bars.forEach((x, i) => x.style.transform = `scaleY(${Math.max(.12, v * [.55, .85, 1, .8, .5][i])})`); }, 60);
  await done; clearInterval(timer); const mine = voice === n; if (mine) hush(); return mine;
}
$("#check").onsubmit = async e => {
  e.preventDefault(); const text = $("#mine").value.trim(), b = $("#check .main"), ctx = new AudioContext(); if (!text) return ctx.close(); b.disabled = true; b.textContent = "Making the voice…"; oops(); hush(); $("#said").textContent = "";
  try {
    const sound = await (await post("/voice", { text })).arrayBuffer(), here = await ctx.decodeAudioData(sound.slice(0)); await ctx.resume(); const r = await Promise.race([chrome.tabs.sendMessage(await target(), { say: base64(sound) }).catch(() => null), sleep(1500)]);
    if (r?.muted) throw new Error("You are muted in your call, so nobody heard that. Unmute, then press “Say it” again.");
    if (signed) note({ who: signed.who, start: signed.start, end: signed.end, text, corrected: text !== signed.read, heard: Boolean(r?.heard) }); show("#check", false); if (await speak(ctx, here, r?.heard ? "Speaking in your call…" : "Speaking on this computer only…", text, !r?.heard || $("#listen").checked)) $("#said").textContent = r?.heard ? `✓ Said in your call: “${text}”` : `Played on this computer only: “${text}”. To say it in a call, join with your microphone on. Already in one? Refresh the call page, join again and try once more.`;
  } catch (x) { oops(x); } ctx.close(); b.disabled = false; b.textContent = "Say it";
};
$("#wipe").onclick = () => { stop(true); signed = null; forget(); halt(); hush(); mouth?.end(); camera(); asker?.end(); $("#q").value = ""; $("#answer").replaceChildren(); $("#lines").replaceChildren(); $("#mine").value = ""; show("#check", false); $("#said").textContent = ""; $("#state").textContent = "Cleared"; oops(); tell("clear"); };
addEventListener("pagehide", () => stop(true)); draw(); open();
