// Camera to English text. Reads live, and keeps a local recording so a failed call never means signing twice.
import { Live, api } from "./live.js";
const sleep = ms => new Promise(r => setTimeout(r, ms));
let limit = 30e6; api("/health").then(r => r.json()).then(h => limit = h.max_upload || limit).catch(() => {}); // some hosts accept only small uploads, so record smaller there
function recorder(stream, seconds) {
  const type = ["video/mp4;codecs=avc1.42E01F", "video/webm;codecs=vp8", "video/mp4", "video/webm"].find(t => MediaRecorder.isTypeSupported(t)), r = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: Math.min(4_000_000, Math.floor(limit * 7 / seconds)) }), parts = [];
  r.ondataavailable = e => e.data.size && parts.push(e.data); const ended = new Promise(ok => r.onstop = ok);
  return { start: () => r.start(), async stop() { if (r.state !== "inactive") { r.stop(); await ended; } return new Blob(parts, { type: type.split(";")[0] }); } };
}
async function readFile(blob, alive) {
  const { id } = await (await api("/read", { method: "POST", headers: { "Content-Type": blob.type }, body: blob })).json();
  for (;;) { await sleep(1200); if (!alive()) return null; const r = await (await api(`/read/${id}`)).json(); if (r.done) return r.text; }
}
// Opens the live reader on a stream. `ready` says whether it can be used, `final` gives the text after slr.stop (null if the call fails).
function connect(stream) {
  const l = new Live(), c = { live: l };
  c.final = new Promise(ok => { const lost = () => { c.dead = true; ok(null); }; l.addEventListener("slr.transcript.done", e => ok(e.detail.text || "")); for (const t of ["failed", "session.ended"]) l.addEventListener(t, lost); l.addEventListener("error", e => e.detail.fatal && lost()); });
  c.ready = Promise.race([new Promise(ok => { l.addEventListener("session.admitted", () => ok(true)); c.final.then(() => ok(false)); l.open(stream).catch(() => { c.dead = true; ok(false); }); }), sleep(9000).then(() => false)]);
  return c;
}
const webcam = () => navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
// The live draft sometimes invents a caption credit while nobody is signing. Drafts only: the final text is never changed.
export const tidy = draft => !draft || /captioned by|\baslcaptions\b/i.test(draft) ? "Sign now" : draft;
const halt = stream => stream?.getTracks().forEach(t => t.stop());
const trouble = (e, sample) => sample ? "The sample did not load. Please try again." : e.name === "NotAllowedError" ? "Your camera is blocked. Allow it in your browser and try again." : "We could not find a camera.";
// A sample signer: a saved clip takes the place of the webcam and goes through the same live reader.
export function sampler(clip, file) { // `file` is the clip itself: if live reading fails it is sent as it is, so it is not recorded again
  const v = Object.assign(document.createElement("video"), { src: clip, muted: true, playsInline: true, preload: "auto" });
  return { file, async open() { await new Promise((ok, no) => { if (v.readyState >= 2) return ok(); v.onloadeddata = ok; v.onerror = no; v.load(); }); const c = Object.assign(document.createElement("canvas"), { width: v.videoWidth, height: v.videoHeight }), x = c.getContext("2d"), s = c.captureStream(30), draw = () => { x.drawImage(v, 0, 0); if (s.active) setTimeout(draw, 33); }; draw(); return s; }, play: () => new Promise(ok => { v.onended = ok; v.currentTime = 0; v.play().catch(ok); }) };
}
// Fills `stage` with the camera and its buttons. onText(text, clip, draft) gets the reading and the last live draft of it; onState(busy) says when the camera is in use, onSign(on) when signing starts and stops.
// `source` replaces the webcam with { open(): stream, play(): promise } for a sample signer. prepare() opens the camera and the reader early, so signing can start at once.
export function signer(stage, { label, onText, onState = () => {}, onSign = () => {}, seconds = 45, source }) {
  stage.classList.add("stage"); stage.innerHTML = `<video muted playsinline></video><p class="cue" role="status" aria-live="polite"></p><div class="controls"><button type="button" class="main go"></button><button type="button" class="main done" hidden>Done signing</button><button type="button" class="stop" hidden>Cancel</button></div>`;
  const [cam, cueEl, go, done, stop] = ["video", ".cue", ".go", ".done", ".stop"].map(q => stage.querySelector(q)), cue = t => cueEl.textContent = t; go.textContent = label; let session, early;
  const open = () => source ? source.open() : webcam(), show = stream => { cam.srcObject = stream; cam.play().catch(() => {}); };
  function drop() { const w = early; early = null; w?.link?.live.close(); w?.opening.then(halt, () => {}); }
  function prepare() {
    if (session || early) return; const w = early = { opening: open() };
    w.opening.then(stream => { if (early !== w) return; show(stream); stage.classList.add("live"); w.link = connect(stream); }, e => { if (early === w) { early = null; cue(trouble(e, source)); } });
  }
  function end() { drop(); if (session) { clearTimeout(session.timer); session.link?.live.close(); halt(session.stream); session = null; onState(false); } cam.srcObject = null; stage.classList.remove("live", "on"); go.hidden = false; done.hidden = stop.hidden = true; }
  const quit = t => { end(); cue(t); go.focus({ preventScroll: true }); };
  async function start() {
    const w = early; early = null; if (!w) end(); const s = session = {}, alive = () => session === s; onState(true); go.hidden = true; stop.hidden = false; stage.classList.add("live"); cue(source ? "Starting the sample…" : "Starting your camera…");
    try { s.stream = await (w?.opening ?? open()); } catch (e) { if (alive()) quit(trouble(e, source)); return; }
    if (!alive()) { w?.link?.live.close(); return halt(s.stream); }
    show(s.stream); cue("Get ready…"); s.rec = source?.file ? { start() {}, stop: async () => source.file } : recorder(s.stream, seconds); if (w?.link?.dead) w.link.live.close();
    const c = s.link = w?.link && !w.link.dead ? w.link : connect(s.stream), l = c.live; s.isLive = await c.ready && !c.dead;
    if (!alive()) return; if (!s.isLive) l.close(); else l.addEventListener("slr.transcript.delta", e => alive() && !s.stopped && cue(tidy(e.detail.text))); l.addEventListener("slr.transcript.delta", e => { if (e.detail.text) s.draft = e.detail.text; }); // drafts can still arrive after "Done"
    s.rec.start(); if (s.isLive) l.send("slr.start"); cue("Sign now"); stage.classList.add("on"); onSign(true); done.hidden = false; done.focus({ preventScroll: true }); s.timer = setTimeout(finish, seconds * 1000);
    if (source) source.play().then(() => sleep(400)).then(() => alive() && finish());
  }
  async function finish() {
    const s = session; if (!s || s.stopped) return; s.stopped = true; const alive = () => session === s; clearTimeout(s.timer); done.hidden = true; stage.classList.remove("on"); onSign(false); cue("Reading your signing…"); if (s.isLive) s.link.live.send("slr.stop");
    const clip = await s.rec.stop(); let text = s.isLive ? await Promise.race([s.link.final, sleep(10_000).then(() => null)]) : null; if (!alive()) return;
    try { if (text === null) { s.link.live.close(); halt(s.stream); cue("Reading your recording. This takes about 20 seconds…"); text = await readFile(clip, alive); } } catch (e) { if (alive()) quit(e.message); return; }
    if (!alive()) return; if (!text?.trim()) return quit("We could not read that. Try again with your hands and face in view."); end(); cue(""); onText(text.trim(), clip, tidy(s.draft) === s.draft ? s.draft : "");
  }
  go.onclick = start; done.onclick = finish; stop.onclick = () => quit(""); addEventListener("pagehide", end); return { end, cue, prepare };
}
