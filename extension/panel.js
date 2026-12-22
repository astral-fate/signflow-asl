// The side panel. Web page: press a paragraph to see it signed, or ask a question and get the page's own sentences back. Speech to sign: tab sound -> sentences -> text -> signer on the page. Sign to speech: camera -> text -> the person checks it -> voice in the call.
import { api } from "./live.js"; import { signer } from "./sign.js"; import { rms } from "./voice.js"; import { risky } from "./risky.js"; import { sentences, base64 } from "./cut.js"; import { parts } from "./parts.js";
const $ = q => document.querySelector(q), SERVER = globalThis.SIGNFLOW_SERVER, sleep = ms => new Promise(r => setTimeout(r, ms)), store = chrome.storage.session, show = (q, on) => $(q).hidden = !on;
const post = (path, o) => api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(o) });
const fixed = +new URLSearchParams(location.search).get("tab"), target = async () => fixed || (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id; let hearing = null, mouth, asker, home;
const tell = (signer, o = {}) => chrome.runtime.sendMessage({ signer, tab: home, ...o }).catch(() => {});
chrome.runtime.onMessage.addListener((m, from, reply) => { if (m.signer === "hello") reply({ tab: from.tab?.id }); });
const oops = e => $("#oops").textContent = e ? /activeTab|not been invoked|Cannot access|cannot be scripted|gallery/i.test(e.message) ? "Click the SignFlow icon while you are on the page you want, then try again. Browser settings pages can’t be translated." : e.message : "";

async function open() {
  if (!(await chrome.storage.local.get("agreed2")).agreed2) { show("#hello", true); return; } show("#hello", false);
  sessionStorage.code ||= (await store.get("code")).code || ""; if (!sessionStorage.code) delete sessionStorage.code;
  try { const h = await (await api("/health")).json(); if (h.mode !== "live") throw new Error("Translation is switched off right now. Please try again later."); if (h.access_code) await post("/access", {}); } catch (e) { if (e.code !== "access_code") { oops(e instanceof TypeError ? new Error("SignFlow can’t be reached. Check your connection and open the panel again.") : e); return; } show("#gate", true); return $("#code").focus(); }
  oops(); show("#gate", false); show("#work", true); mouth ??= signer($("#stage"), { label: "Start signing", onText: ready }); asker ??= signer($("#askStage"), { label: "Ask in ASL", onText: t => { $("#q").value = t; $("#q").focus(); $("#answer").textContent = "Is this what you asked? Fix it if you need to, then find the answer."; } }); asked();
}
$("#agree").onclick = async () => { await chrome.storage.local.set({ agreed2: true }); open(); };
$("#gate").onsubmit = async e => { e.preventDefault(); sessionStorage.code = $("#code").value.trim(); try { await post("/access", {}); await store.set({ code: sessionStorage.code }); open(); } catch (x) { delete sessionStorage.code; $("#gate .err").textContent = x.message; } };

const tabs = [$("#t0"), $("#t1"), $("#t2")]; function pick(i) { tabs.forEach((t, k) => { t.setAttribute("aria-selected", k === i); t.tabIndex = k === i ? 0 : -1; show("#p" + k, k === i); }); if (i !== 2) mouth?.end(); if (i !== 0) asker?.end(); }
tabs.forEach((t, i) => { t.onclick = () => pick(i); t.onkeydown = e => { if (["ArrowLeft", "ArrowRight"].includes(e.key)) { const n = (i + (e.key === "ArrowRight" ? 1 : 2)) % 3; pick(n); tabs[n].focus(); } }; });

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
const overlay = async () => { home = await target(); await chrome.scripting.executeScript({ target: { tabId: home }, files: ["overlay.js"] }); for (let i = 0; i < 30 && !await chrome.runtime.sendMessage({ signer: "ping", tab: home }).catch(() => null); i++) await sleep(100); };
let chain = Promise.resolve();
async function signLine(text) { // the clip is asked for at once, but lines always play in the order they were said
  if (!$("#avatar").checked) return; tell("wait", { text: "Signing in a moment…" }); const made = post("/suite/generate", { text }).then(r => r.json()); made.catch(() => {});
  chain = chain.then(async () => { const url = SERVER + (await made).videoUrl; await fetch(url, { method: "HEAD" }); tell("play", { url, text }); }).catch(oops); return chain;
}
function line(text, note = "") { const li = document.createElement("li"), s = document.createElement("small"); li.textContent = text; s.textContent = note; if (note) li.append(s); $("#lines").prepend(li); while ($("#lines").children.length > 60) $("#lines").lastChild.remove(); return li; }
async function hear(blob, run) {
  const { id } = await (await api("/listen", { method: "POST", headers: { "Content-Type": "audio/webm" }, body: blob })).json();
  for (;;) { await sleep(500); if (hearing !== run) return; const r = await (await api("/listen/" + id)).json(); if (!r.done) continue; const text = r.text?.trim(); if (text) { line(text); tell("caption", { text }); $("#state").textContent = "Listening"; signLine(text); } return; }
}
async function start() {
  oops(); $("#hear").disabled = true; const run = {};
  try {
    home = await target(); const id = await chrome.tabCapture.getMediaStreamId({ targetTabId: home }); if ($("#avatar").checked) await overlay();
    run.stream = await navigator.mediaDevices.getUserMedia({ audio: { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: id } } }); run.ctx = new AudioContext(); await run.ctx.resume();
    const src = run.ctx.createMediaStreamSource(run.stream), an = run.ctx.createAnalyser(), buf = new Float32Array(an.fftSize = 1024); src.connect(an); src.connect(run.ctx.destination); // capturing a tab mutes it, so play it back
    let rec, parts; const roll = () => { parts = []; const mine = parts; rec = new MediaRecorder(run.stream, { mimeType: "audio/webm;codecs=opus" }); rec.ondataavailable = e => mine.push(e.data); rec.start(); return rec; }; roll();
    const cut = sentences(); hearing = run; let order = Promise.resolve();
    run.timer = setInterval(() => { an.getFloatTimeDomainData(buf); const what = cut(performance.now() / 1000, rms(buf)); if (!what) return; const old = rec, mine = parts; old.onstop = () => { if (what !== "send") return; const blob = new Blob(mine, { type: "audio/webm" }); order = order.then(() => hearing === run && hear(blob, run)).catch(e => { oops(e); if (["limit", "access_code"].includes(e.code)) stop(); }); }; old.stop(); roll(); }, 50);
    run.stream.getAudioTracks()[0].onended = stop; run.stopRec = () => rec.state !== "inactive" && rec.stop(); $("#state").textContent = "Listening"; $("#hear").textContent = "Stop translating"; $("#hear").classList.add("on");
  } catch (e) { run.stream?.getTracks().forEach(t => t.stop()); oops(e); } $("#hear").disabled = false;
}
function stop() { const r = hearing; if (!r) return; hearing = null; clearInterval(r.timer); r.stopRec(); r.stream.getTracks().forEach(t => t.stop()); r.ctx.close(); $("#hear").textContent = "Start translating this tab"; $("#hear").classList.remove("on"); $("#state").textContent = "Stopped"; tell("clear"); }
$("#hear").onclick = () => hearing ? stop() : start();
async function asked() { const { ask } = await store.get("ask"); if (!ask || $("#work").hidden || Date.now() - ask.at > 60_000) return; await store.remove("ask"); pick(0); await play(parts(ask.text)); }
store.onChanged.addListener(c => c.ask?.newValue && asked());

// ---- sign to speech
const looks = () => $("#look").replaceChildren(...[...new Set(risky($("#mine").value).map(d => d.text))].map(w => Object.assign(document.createElement("li"), { className: "chip look", textContent: "Check: " + w })));
function ready(text) { $("#mine").value = text; looks(); show("#check", true); $("#said").textContent = ""; $("#mine").focus(); } $("#mine").oninput = looks;
$("#again").onclick = () => { show("#check", false); $("#stage .go").click(); };
$("#check").onsubmit = async e => {
  e.preventDefault(); const text = $("#mine").value.trim(), b = $("#check .main"); if (!text) return; b.disabled = true; oops();
  try { const sound = await (await post("/voice", { text })).arrayBuffer(), r = await Promise.race([chrome.tabs.sendMessage(await target(), { say: base64(sound) }).catch(() => null), sleep(1500)]);
    if (!r?.heard) await new Audio(URL.createObjectURL(new Blob([sound], { type: "audio/mpeg" }))).play(); show("#check", false); $("#said").textContent = r?.heard ? `Said in your call: “${text}”` : `Played on your speakers: “${text}”`; } catch (x) { oops(x); } b.disabled = false;
};
$("#wipe").onclick = () => { stop(); halt(); mouth?.end(); asker?.end(); $("#q").value = ""; $("#answer").replaceChildren(); $("#lines").replaceChildren(); $("#mine").value = ""; show("#check", false); $("#said").textContent = ""; $("#state").textContent = "Cleared"; oops(); tell("clear"); };
addEventListener("pagehide", stop); open();
