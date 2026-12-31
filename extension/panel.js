// The side panel. Web page: press a paragraph to see it signed, or ask a question and get the page's own sentences back. Speech to sign: tab sound -> sentences -> text -> signer on the page. Sign to speech: camera -> text -> the person checks it -> voice in the call.
import { api, Live } from "./live.js"; import { signer, sampler } from "./sign.js"; import { rms } from "./voice.js"; import { risky } from "./risky.js"; import { differ } from "./details.js"; import { sentences, base64 } from "./cut.js"; import { parts } from "./parts.js"; import { describe } from "./voice.js"; import { analyzeAudioTurn } from "./intel.js"; import { build, signs, sheets, json, clock, pointed, POINTS, NOTES } from "./report.js"; import { xlsx } from "./xlsx.js"; import { filler } from "./fill.js";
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
  oops(); show("#gate", false); show("#work", true); mouth ??= signer($("#stage"), { label: "Start signing", onState: on => on && greeting()?.catch(() => {}), onSign: on => { signing("me")(on); if (on) announce(); }, onText: ready }); asker ??= signer($("#askStage"), { label: "Ask in ASL", onText: t => { $("#q").value = t; $("#q").focus(); $("#answer").textContent = "Is this what you asked? Fix it if you need to, then find the answer."; } }); asked();
}
$("#agree").onclick = async () => { await chrome.storage.local.set({ agreed2: true }); open(); };
$("#gate").onsubmit = async e => { e.preventDefault(); sessionStorage.code = $("#code").value.trim(); try { await post("/access", {}); await store.set({ code: sessionStorage.code }); open(); } catch (x) { delete sessionStorage.code; $("#gate .err").textContent = x.message; } };

const tabs = [$("#t0"), $("#t1"), $("#t2"), $("#t3")]; function pick(i) { tabs.forEach((t, k) => { t.setAttribute("aria-selected", k === i); t.tabIndex = k === i ? 0 : -1; show("#p" + k, k === i); }); if (i !== 1) quiet(); if (i !== 2) { mouth?.end(); camera(); } if (i !== 0) { asker?.end(); form.rest(); } }
tabs.forEach((t, i) => { t.onclick = () => pick(i); t.onkeydown = e => { if (["ArrowLeft", "ArrowRight"].includes(e.key)) { const n = (i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length; pick(n); tabs[n].focus(); } }; });

// ---- report. Lines are kept in the browser's memory (storage.session): closing the panel keeps them, Clear or closing the browser removes them.
function now() { return (performance.timeOrigin + performance.now()) / 1000; } var signed = null, saving = Promise.resolve(); // var: the camera can start before this line has run
function signing(who) { return on => { if (on) signed = { who, start: now(), end: now() }; else if (signed) signed.end = now(); }; }
function note(turn) { return saving = saving.then(async () => { const { turns = [] } = await store.get("turns"); await store.set({ turns: [...turns, turn] }); }).catch(() => {}); }
let wiped = 0, points = null; function forget() { wiped++; return saving = saving.then(() => store.remove(["turns", "points"])).catch(() => {}); }
const el = (tag, o = {}, ...kids) => { const e = Object.assign(document.createElement(tag), o); e.append(...kids.filter(Boolean)); return e; }; let made = null;
async function draw() {
  const { turns = [], points: kept = null } = await store.get(["turns", "points"]), r = made = build(turns, analyzeAudioTurn); points = kept; engaged(r); show("#none", !r); show("#report", Boolean(r)); if (!r) return $("#rlines").replaceChildren(); const s = n => Math.round(n) + " s", pc = n => n / (r.length || 1) * 100 + "%";
  $("#numbers").replaceChildren(...[[s(r.signedSec), "signed"], [s(r.spokenSec), "spoken by others"], [r.talkedOver, `${r.talkedOver === 1 ? "time" : "times"} the signer was talked over`], [r.pauses, r.pauses === 1 ? "long pause" : "long pauses"], [r.repeats, r.repeats === 1 ? "repeated word" : "repeated words"], [clock(r.length), "from first line to last"]].map(([n, t]) => el("div", {}, el("b", { textContent: n }), t)));
  $("#lanes").setAttribute("aria-label", `Timeline. Signed for ${s(r.signedSec)}, spoken for ${s(r.spokenSec)}.`); $("#lanes").replaceChildren(...[["signed", "Signing"], ["spoken", "Speaking"]].map(([k, t]) => el("div", { className: k }, el("span", { textContent: t }), el("div", {}, ...r.lines.filter(l => l.kind === k).map(l => { const b = el("i"); b.style.left = pc(l.start); b.style.width = pc(l.end - l.start); return b; })))));
  $("#rlines").replaceChildren(...r.lines.map(l => { const c = signs(l); return el("li", { className: l.kind }, el("small", { textContent: `${clock(l.start)} · ${l.who}` }), el("p", { textContent: l.text || "Talking that could not be written down" }), c.length && el("ul", { className: "chips" }, ...c.map(x => el("li", { className: "chip", textContent: x })))); }));
}
function engaged(r) {
  $("#found").replaceChildren(); if (!r) return; const g = r.engagement, box = (n, t) => el("div", {}, el("b", { textContent: n }), t), s = n => `${Math.round(n)} s`, most = Math.max(1, ...g.over.map(p => p.signed + p.spoken));
  const [a, b] = $("#share").children; a.style.flex = g.signedShare; b.style.flex = 100 - g.signedShare; $("#share").setAttribute("aria-label", `Signing took ${g.signedShare}% of the talking time, speaking ${100 - g.signedShare}%.`);
  $("#engaged").replaceChildren(box(`${g.signedShare}%`, "of talking time was signed"), box(g.switches, g.switches === 1 ? "change between signing and speaking" : "changes between signing and speaking"), box(g.askedSpoken, g.askedSpoken === 1 ? "question spoken" : "questions spoken"), box(g.askedSigned, g.askedSigned === 1 ? "question signed" : "questions signed"), box(g.replySec === null ? "–" : `${g.replySec} s`, "to start signing an answer"), box(s(g.quietSec), "nobody signing or speaking"));
  $("#over").setAttribute("aria-label", g.over.map(p => `From ${clock(p.from)}: signed ${s(p.signed)}, spoken ${s(p.spoken)}.`).join(" ")); $("#over").replaceChildren(...g.over.map(p => el("div", { title: `${clock(p.from)} to ${clock(p.to)}: signed ${s(p.signed)}, spoken ${s(p.spoken)}` }, ...["spoken", "signed"].filter(k => p[k]).map(k => { const i = el("i", { className: k }); i.style.height = p[k] / most * 100 + "%"; return i; }))));
  if (points) $("#found").replaceChildren(...pointed(r, points).map(x => el("section", {}, el("h4", { textContent: x.title }), x.lines.length ? el("ul", {}, ...x.lines.map(l => el("li", {}, l.text, " ", el("small", { textContent: `${clock(l.start)} · ${l.who}` })))) : el("small", { textContent: "None found" })))); $("#points").textContent = points ? "Find them again" : "Find the key points";
}
$("#points").onclick = async () => {
  const mine = wiped, lines = []; let n = 0; for (const l of (made?.lines || []).filter(l => l.text.trim()).reverse()) { if (lines.length >= 400 || (n += Math.min(600, l.text.length)) > 38_000) break; lines.unshift(l); } oops(); if (!lines.length) return oops(new Error("There are no written lines yet."));
  $("#points").disabled = true; $("#points").textContent = "Reading the call…"; try { const got = await (await post("/recap", { lines: lines.map(l => ({ text: l.text.slice(0, 600), signed: l.kind === "signed" })) })).json(); if (mine === wiped) await store.set({ points: Object.fromEntries(POINTS.map(([k]) => [k, got[k].map(i => lines[i].key)])) }); } catch (e) { if (mine === wiped) oops(e); } $("#points").disabled = false; draw();
};
store.onChanged.addListener(c => (c.turns || c.points) && draw()); $("#notes").replaceChildren(...NOTES.map(n => el("li", { textContent: n })));
function save(blob, ending) { const d = made.began, two = n => String(n).padStart(2, "0"), a = el("a", { href: URL.createObjectURL(blob), download: `signflow-report-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.${ending}` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000); }
$("#excel").onclick = () => save(xlsx(sheets(made, points)), "xlsx"); $("#json").onclick = () => save(new Blob([json(made, points)], { type: "application/json" }), "json");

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
const form = filler({ target, play: t => play(parts(t)), halt, clipOf: t => clipOf(t), oops, before: () => { asker?.end(); unplug("A blue hand will appear beside each paragraph."); } });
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
// Live: one call hears the tab and signs it as people talk. A call lasts a minute or two, so the next one is opened before it ends.
async function connect(run, later) {
  const l = new Live(); l.mic = run.stream.getAudioTracks()[0].clone(); l.mic.enabled = !later; l.left = 0; l.when = {}; l.turn = Promise.resolve(); const on = (t, f) => l.addEventListener(t, e => f(e.detail || {}));
  const ready = new Promise((ok, no) => { on("session.admitted", ok); on("picture", s => l.picture = s); for (const t of ["failed", "session.ended"]) on(t, () => { no(new Error("ended")); lost(run, l); }); on("error", e => { if (e.fatal || e.error?.fatal) { no(new Error("ended")); lost(run, l); } }); setTimeout(no, 9000, new Error("busy")); }); ready.catch(() => {});
  on("asr.transcript.delta", e => { if (run.over || !e.text?.trim()) return; run.heard = true; l.when[e.item_id] ??= now() - 1; tell("words", { text: e.text }); doing(run, "Listening"); });
  on("asr.transcript.done", e => { const text = e.text?.trim(), start = l.when[e.item_id] ?? now() - 2; delete l.when[e.item_id]; if (run.over || !text) return; line(text); note({ who: "call", start, end: now(), text }); tell("words", { text }); if ($("#avatar").checked) { l.left++; l.turn = l.turn.then(() => l.send("slg.render", { text })); } });
  on("slg.render.done", () => { l.left = Math.max(0, l.left - 1); l.calm = performance.now(); });
  try { await l.open(new MediaStream([l.mic]), { hear: true }); await ready; if (run.over || hearing !== run) throw new Error("stopped"); } catch (e) { finish(l); throw e; } return l;
}
async function hand(l) { // hands the avatar to the signer on the page
  if (!l.picture || !$("#avatar").checked) return; const pc = new RTCPeerConnection(); l.beam = pc; l.picture.getTracks().forEach(t => pc.addTrack(t, l.picture)); await pc.setLocalDescription(await pc.createOffer());
  await new Promise(ok => { const done = () => pc.iceGatheringState === "complete" && ok(); pc.onicegatheringstatechange = done; done(); setTimeout(ok, 1500); }); const sdp = await chrome.runtime.sendMessage({ signer: "live", tab: home, sdp: pc.localDescription.sdp }).catch(() => null); if (!sdp) throw new Error("no signer"); await pc.setRemoteDescription({ type: "answer", sdp });
}
const drained = async (l, most) => { const end = performance.now() + most; while (performance.now() < end && !l.closed && l.left > 0) await sleep(200); if (!l.closed && l.calm) await sleep(700); };
const finish = l => { l.done = true; l.mic.stop(); l.close(); l.beam?.close(); };
async function live(run) {
  const l = run.live = await connect(run); await hand(l); if (l.done || l.closed) throw new Error("ended");
  const again = () => run.renew = setTimeout(async () => { if (hearing !== run) return; const old = run.live; try { const n = await connect(run, true), wait = performance.now() + 5000; while (Object.keys(old.when).length && !old.closed && performance.now() < wait) await sleep(100); // swap between two sentences
    n.mic.enabled = true; old.mic.enabled = false; n.turn = sleep(1500).then(() => drained(old, 9000)).then(() => { old.done = true; return hand(n); }).then(() => finish(old)); run.live = n; again(); n.turn.catch(() => lost(run, n)); } catch { finish(old); if (hearing === run) clips(run); } }, Math.max(20, l.seconds - 14) * 1000); again();
}
function lost(run, l) { if (l.done || run.live !== l) return; finish(l); clearTimeout(run.renew); if (hearing === run) { tell("off"); clips(run); } } // the slower way takes over
async function start() {
  oops(); $("#hear").disabled = true; const run = {};
  try {
    home = await target(); if ($("#avatar").checked) await overlay().catch(oops); const id = await chrome.tabCapture.getMediaStreamId({ targetTabId: home }); // asked for last, because it expires within seconds; captions still work if the signer cannot open
    run.stream = await navigator.mediaDevices.getUserMedia({ audio: { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: id } } }); run.ctx = new AudioContext(); await run.ctx.resume();
    const src = run.ctx.createMediaStreamSource(run.stream), an = run.ctx.createAnalyser(), buf = new Float32Array(an.fftSize = 1024); src.connect(an); src.connect(run.ctx.destination); // capturing a tab mutes it, so play it back
    hearing = run; run.at = performance.now(); run.levels = []; run.an = an; run.buf = buf; $("#state").textContent = "Connecting…"; $("#hear").textContent = "Stop translating"; $("#hear").classList.add("on"); $("#hear").disabled = false; run.stream.getAudioTracks()[0].onended = () => stop();
    try { await live(run); if (hearing !== run) return finish(run.live); $("#state").textContent = "Listening"; tell("wait", { text: "" }); run.timer = setInterval(() => { if (!run.heard && performance.now() - run.at > 14_000) $("#state").textContent = QUIET; }, 1000); }
    catch (e) { if (hearing !== run) return; if (run.live) finish(run.live); run.live = null; if (["limit", "access_code"].includes(e.code)) { stop(true); throw e; } tell("off"); clips(run); }
  } catch (e) { if (hearing === run) stop(true); run.stream?.getTracks().forEach(t => t.stop()); oops(e); } $("#hear").disabled = false;
}
const QUIET = "No speech from this tab yet. SignFlow hears the other people on the call, not your own microphone.";
// The slower way, for when no live call is free: each sentence is written down, then made into a clip.
function clips(run) {
    clearInterval(run.timer); clearTimeout(run.renew); run.live = null; const { an, buf } = run; run.levels = [];
    let rec, parts; const roll = () => { parts = []; const mine = parts; rec = new MediaRecorder(run.stream, { mimeType: "audio/webm;codecs=opus" }); rec.ondataavailable = e => mine.push(e.data); rec.start(); return rec; }; roll();
    const cut = sentences(); let order = Promise.resolve();
    run.timer = setInterval(() => { an.getFloatTimeDomainData(buf); const level = rms(buf); run.levels.push({ t: now(), level }); const what = cut(performance.now() / 1000, level); if (what === "send") { run.heard = true; tell("wait", { text: "Heard you. Writing it down…" }); doing(run, "Heard you. Writing it down…"); } else if (!run.heard && performance.now() - run.at > 10_000) $("#state").textContent = QUIET; if (!what) return; const old = rec, mine = parts, heard = run.levels.splice(0), v = describe(heard), when = { start: v?.start ?? heard[0].t, end: v?.end ?? heard.at(-1).t }; old.onstop = () => { if (what !== "send") return; const blob = new Blob(mine, { type: "audio/webm" }); order = order.then(() => !run.over && hear(blob, run, when)).catch(e => { if (run.over) return; note({ who: "call", ...when, text: "" }); tell("wait", { text: "" }); doing(run, hearing ? "Listening" : "Stopped"); oops(e); if (["limit", "access_code"].includes(e.code)) stop(true); }); }; old.stop(); roll(); }, 50);
    run.stopRec = () => rec.state !== "inactive" && rec.stop(); $("#state").textContent = "Listening";
}
function stop(now) { const r = hearing; if (now) (r || last || {}).over = true; if (!r) return; last = r; // sentences already on their way still reach the report, unless told to drop them
  hearing = null; clearInterval(r.timer); clearTimeout(r.renew); r.stopRec?.(); const l = r.live; if (l) { if (now) { finish(l); tell("off"); } else sleep(1500).then(() => drained(l, 30_000)).then(() => { finish(l); if (!hearing) tell("off"); }); } r.stream.getTracks().forEach(t => t.stop()); r.ctx.close(); $("#hear").textContent = "Start translating this tab"; $("#hear").classList.remove("on"); $("#state").textContent = "Stopped"; if (now) tell("clear"); }
$("#hear").onclick = () => hearing ? stop() : start(); let last;
async function asked() { const { ask } = await store.get("ask"); if (!ask || $("#work").hidden || Date.now() - ask.at > 60_000) return; await store.remove("ask"); pick(0); await play(parts(ask.text)); }
store.onChanged.addListener(c => c.ask?.newValue && asked());

// A sample voice, for trying this without a call: a recorded sentence goes through the same listening and signing. It plays here in the panel, so it works on any page, and it stays out of the meeting report.
const SAID = { 1: "Thanks for joining me today. What is your name, and what do you do now?", 2: "Tell me about a project you led. How many people were on the team, and how long did it take?", 3: "Tell me about a hard problem at work. What did you do?", 4: "When can you start? Is there anything you do not want in your next job?" }; const signs1h = new Map(); let trying = 0, sound;
async function clipOf(text) { // the same sentence is not made twice while its clip still works
  let clip = signs1h.get(text); if (!clip || Date.now() - clip.at > 3_000_000) { clip = { at: Date.now(), url: SERVER + (await (await post("/suite/generate", { text })).json()).videoUrl }; signs1h.set(text, clip); }
  const made = await fetch(clip.url); if (!made.ok) { signs1h.delete(text); throw new Error("That sentence could not be signed. Please try again."); } await made.arrayBuffer(); return clip.url;
}
function quiet() { trying++; sound?.pause(); sound = null; $("#vsign").pause(); $("#vsign").removeAttribute("src"); show("#vsign", false); show("#vout", false); $("#vstate").textContent = ""; $("#tryVoice").disabled = false; }
$("#voices").onsubmit = async e => {
  e.preventDefault(); quiet(); oops(); const mine = trying, id = $("#spoken").value, live = () => mine === trying, step = t => { if (live()) $("#vstate").textContent = t; }; $("#tryVoice").disabled = true;
  try {
    step("Playing the voice…"); const r = await fetch(`${SERVER}/interview/q${id}.mp3`); if (!r.ok) throw new Error("The sample did not load. Please try again."); const file = await r.blob(); if (!live()) return;
    const url = URL.createObjectURL(file); sound = new Audio(url); sound.onended = () => URL.revokeObjectURL(url); sound.play().catch(() => {});
    const job = await (await api("/listen", { method: "POST", headers: { "Content-Type": "audio/mpeg" }, body: file })).json(); let text; for (;;) { await sleep(500); if (!live()) return; const a = await (await api("/listen/" + job.id)).json(); if (a.done) { text = a.text?.trim(); break; } } if (!live()) return;
    if (!text) throw new Error("No words were heard. Please try again."); $("#vheard").textContent = text; $("#vmeant").textContent = SAID[id]; show("#vout", true); step("Making the signs. This takes about 10 seconds…");
    const url2 = await clipOf(text); if (!live()) return;
    const v = $("#vsign"); v.onplaying = () => step("Signing"); v.onended = () => step("Done. Pick another, or play it again."); v.onerror = () => { if (live() && v.src) { step(""); oops(new Error("That sentence could not be signed. Please try again.")); } }; v.src = url2; show("#vsign", true); await v.play().catch(() => step("Ready. Press play to see it signed."));
  } catch (x) { if (live()) { step(""); oops(x); } } if (live()) $("#tryVoice").disabled = false;
};

// ---- sign to speech
const looks = () => $("#look").replaceChildren(...[...new Set(risky($("#mine").value).map(d => d.text))].map(w => Object.assign(document.createElement("li"), { className: "chip look", textContent: "Check: " + w })));
export function ready(text, clip, draft = "") {
  if (signed) signed.read = text; $("#mine").value = text; looks(); unsee(); const words = differ(draft, text); show("#two", words.length); $("#two p").textContent = words.length ? "Check: " + words.join(", ") : ""; $("#two q").textContent = draft;
  show("#check", true); $("#said").textContent = ""; $("#mine").focus();
} $("#mine").oninput = () => { looks(); unsee(); };
// Shows the words in ASL before anyone hears them, so checking does not depend on reading English.
let seeing = 0; function unsee() { seeing++; const v = $("#mirror"); v.pause(); v.removeAttribute("src"); show("#mirror", false); $("#seen").textContent = ""; $("#see").disabled = false; }
$("#see").onclick = async () => {
  const text = $("#mine").value.trim(); if (!text) return $("#mine").focus(); unsee(); oops(); const mine = seeing, live = () => mine === seeing; $("#see").disabled = true; $("#seen").textContent = "Making the signs. This takes about 10 seconds…";
  try { const url = await clipOf(text); if (!live()) return; const v = $("#mirror"); v.onplaying = () => live() && ($("#seen").textContent = "The avatar can make mistakes too. If it looks wrong, fix the words or sign again."); v.onerror = () => { if (live() && v.src) { unsee(); oops(new Error("That could not be signed. Please try again.")); } }; v.src = url; show("#mirror", true); await v.play().catch(() => {}); } catch (e) { if (live()) { unsee(); oops(e); } }
  if (live()) $("#see").disabled = false;
};
// If the person asked for it, the call hears that they have started signing, so people wait. It says nothing about what is being signed.
let hello = {}, toldAt = -1e9; const line1 = () => `${$("#name").value.trim() || "Someone"} is signing. One moment, please.`;
function greeting() { if (!$("#announce").checked) return null; const text = line1(); if (hello.text !== text) { const h = hello = { text }; h.sound = post("/voice", { text }).then(r => r.arrayBuffer()); h.sound.catch(() => { if (hello === h) hello = {}; }); } return hello.sound; }
async function announce() {
  const sound = greeting(), told = t => $("#told").textContent = t; if (!sound) return told(""); if (performance.now() - toldAt < 60_000) return; told(""); const text = line1(); // signing the same answer again does not repeat it
  try { const r = await Promise.race([chrome.tabs.sendMessage(await target(), { say: base64(await sound) }).catch(() => null), sleep(1500)]); if (r?.heard && !r.muted) toldAt = performance.now(); told(r?.muted ? "You are muted, so the call was not told that you are signing." : r?.heard ? `✓ The call heard: “${text}”` : "No call was found, so nobody was told that you are signing."); } catch { told("The call could not be told that you are signing. You can keep signing."); }
}
const names = () => { show("#who", $("#announce").checked); $("#hears").textContent = line1(); }; $("#turn").onsubmit = e => e.preventDefault();
chrome.storage.local.get(["announce", "name"]).then(o => { $("#announce").checked = o.announce === true; $("#name").value = o.name || ""; names(); }); $("#announce").onchange = $("#name").oninput = () => { names(); $("#told").textContent = ""; chrome.storage.local.set({ announce: $("#announce").checked, name: $("#name").value.trim() }); };
$("#again").onclick = () => { unsee(); show("#check", false); (sample ? $("#try") : $("#stage .go")).click(); };
// A sample signer, for anyone without a camera or without ASL: a recorded person takes the webcam's place and goes through the same live reader. The dataset's own sentence is shown beside the result.
const MEANT = { 943: "Volunteering while travelling is a great way to make a difference but it’s not just about giving.", 672: "Thus, a backcountry permit for any start date in May becomes available on 1 Jan.", 864: "Also, in warmer climates bacteria both grow more quickly and survive longer outside the body." }; let sample;
function camera() { sample?.end(); sample = null; $("#sampleStage").replaceChildren(); show("#sampleStage", false); show("#stage", true); show("#meant", false); $("#try").disabled = false; }
$("#samples").onsubmit = async e => {
  e.preventDefault(); const id = $("#sample").value; mouth?.end(); camera(); oops(); show("#check", false); $("#said").textContent = ""; $("#try").disabled = true;
  try {
    const r = await fetch(`${SERVER}/samples/${id}.mp4`); if (!r.ok) throw new Error("The sample did not load. Please try again."); const file = await r.blob(), url = URL.createObjectURL(file); show("#stage", false); show("#sampleStage", true);
    sample = signer($("#sampleStage"), { label: "Play it again", source: sampler(url, file), onSign: signing("sample"), onState: on => { $("#try").disabled = on; }, onText: (t, clip, draft) => { ready(t, clip, draft); $("#meant p").textContent = MEANT[id]; show("#meant", true); } }); $("#sampleStage .go").click();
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
    if (signed) note({ who: signed.who, start: signed.start, end: signed.end, text, corrected: text !== signed.read, heard: Boolean(r?.heard) }); unsee(); toldAt = -1e9; show("#check", false); if (await speak(ctx, here, r?.heard ? "Speaking in your call…" : "Speaking on this computer only…", text, !r?.heard || $("#listen").checked)) $("#said").textContent = r?.heard ? `✓ Said in your call: “${text}”` : `Played on this computer only: “${text}”. To say it in a call, join with your microphone on. Already in one? Refresh the call page, join again and try once more.`;
  } catch (x) { oops(x); } ctx.close(); b.disabled = false; b.textContent = "Say it";
};
$("#wipe").onclick = () => { stop(true); quiet(); signed = null; forget(); halt(); hush(); mouth?.end(); camera(); asker?.end(); form.close(); $("#q").value = ""; $("#answer").replaceChildren(); $("#lines").replaceChildren(); $("#mine").value = ""; $("#told").textContent = ""; unsee(); show("#check", false); $("#said").textContent = ""; $("#state").textContent = "Cleared"; oops(); tell("clear"); };
addEventListener("pagehide", () => stop(true)); draw(); open();
