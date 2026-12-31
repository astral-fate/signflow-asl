// SignFlow server. Holds the Sign-Speak key, enforces limits and serves the page. Keeps no visitor video.
import http from "node:http"; import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { Readable } from "node:stream"; import { createReadStream, existsSync, readFileSync, statSync } from "node:fs"; import { extname, join, resolve, sep } from "node:path"; import { fileURLToPath } from "node:url";
import { Budget } from "./lib/budget.mjs"; import { check, split } from "./lib/check.mjs"; import { createFamily } from "./lib/family.mjs"; import { createFlag } from "./lib/flag.mjs"; import { createAsk, MOST } from "./lib/ask.mjs"; import { createRecap, MOST_LINES } from "./lib/recap.mjs"; import { auditDocument, buildWidgetHtml, chunkDocument } from "./lib/suite.mjs"; import { analyzeMeeting, SAMPLE_MEETING } from "./lib/intel.mjs"; import { extensionId, files, zip } from "./lib/extension.mjs"; import { createMcp } from "./lib/mcp.mjs";
const EXTENSIONS = new Set([extensionId(), ...(process.env.EXTENSION_IDS || "").split(",").filter(Boolean)].map(id => `chrome-extension://${id}`)); // our own extension may call the API; other sites may not
const PUBLIC = resolve(fileURLToPath(import.meta.url), "../public"), MODULES = resolve(PUBLIC, "../../node_modules");
// The only library files the browser may load, served from here so no page calls an outside site.
export const VENDOR = { "/vendor/vision/vision_bundle.mjs": "@mediapipe/tasks-vision/vision_bundle.mjs", ...Object.fromEntries(["vision_wasm_internal", "vision_wasm_module_internal"].flatMap(n => ["js", "wasm"].map(x => [`/vendor/vision/wasm/${n}.${x}`, `@mediapipe/tasks-vision/wasm/${n}.${x}`]))), "/vendor/scan/tesseract.esm.min.js": "tesseract.js/dist/tesseract.esm.min.js", "/vendor/scan/worker.min.js": "tesseract.js/dist/worker.min.js", "/vendor/scan/eng.traineddata.gz": "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", ...Object.fromEntries(["", "-simd", "-relaxedsimd"].map(x => [`/vendor/scan/core/tesseract-core${x}-lstm.wasm.js`, `tesseract.js-core/tesseract-core${x}-lstm.wasm.js`])), "/vendor/pdf/pdf.min.mjs": "pdfjs-dist/build/pdf.min.mjs", "/vendor/pdf/pdf.worker.min.mjs": "pdfjs-dist/build/pdf.worker.min.mjs" };
const saved = name => { try { return JSON.parse(readFileSync(join(PUBLIC, name), "utf8")); } catch { return null; } };
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".css": "text/css", ".mp4": "video/mp4", ".mp3": "audio/mpeg", ".json": "application/json", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".gz": "application/gzip", ".pdf": "application/pdf" };
const MODEL = "iris.5.glance", RATE = 0.55 / 60; // credits per second of signing, just above the measured 0.52 per minute
const HEAR_RATE = 1.7 / 60; // a live call that hears speech and signs it, above the measured 1.61 for the avatar and 0.03 for the words, per minute
const LISTEN_RATE = 0.04 / 60; // speech to text, above the measured 0.03 per minute
const VOICE_RATE = 0.14 / 60, FLAG_COST = 0.002; // voice is just above the measured 0.13 per minute; the flag cost only stops floods
const MAX_SECONDS = 120, sleep = ms => new Promise(r => setTimeout(r, ms));
class Refuse extends Error { constructor(status, code, message) { super(message); Object.assign(this, { status, code }); } }
const OUT_OF_CREDIT = () => new Refuse(429, "limit", "This demo has reached its limit for today. Please try again tomorrow.");

async function body(req, max) {
  if (+req.headers["content-length"] > max) throw new Refuse(413, "too_big", "That file is too large.");
  const parts = []; let n = 0;
  for await (const c of req) { if ((n += c.length) > max) throw new Refuse(413, "too_big", "That file is too large."); parts.push(c); }
  return Buffer.concat(parts);
}

export function createApp({ key, api = "https://api.sign-speak.com/v1", budget, embed, maxLive = 2, liveSeconds = 60, hearSeconds = 90, poll = 1500, fetchClip, flag = createFlag({}), ask = createAsk({}), recap = createRecap({}), accessCode = "", openExtension = false, maxBytes = 30e6, seal, background = () => {} }) { // `seal` and `background` are for hosts with several copies of the server (see lib/seal.mjs)
  const calls = new Map(), jobs = new Map(), salt = seal?.salt || randomBytes(16), wrong = new Map(), hash = t => createHash("sha256").update(salt).update(String(t)).digest();
  // Everything that spends Sign-Speak credits passes here. Samples, checks and exports never do.
  function spend(req) {
    if (!key) throw new Refuse(503, "no_key", "Live signing is off right now. The demos still work.");
    if (!accessCode || openExtension && EXTENSIONS.has(req.headers.origin)) return; const who = visitor(req), w = wrong.get(who), given = req.headers["x-access-code"];
    if (w && Date.now() - w.at > 600_000) wrong.delete(who); else if (w?.n >= 10) throw new Refuse(429, "slow_down", "Too many wrong codes. Please wait ten minutes.");
    if (given && timingSafeEqual(hash(given), hash(accessCode))) return;
    if (given) wrong.set(who, { n: (wrong.get(who)?.n || 0) + 1, at: Date.now() });
    throw new Refuse(401, "access_code", given ? "That code is not right." : "Please enter your access code. The demos are open to everyone.");
  }
  const json = async (req, max = 200_000) => { try { const o = JSON.parse(await body(req, max)); return o && typeof o === "object" ? o : {}; } catch (e) { if (e instanceof Refuse) throw e; return {}; } };
  const words = t => typeof t === "string" && t.trim() && t.length <= 40_000;
  const visitor = req => createHash("sha256").update(salt).update(String(req.headers["x-forwarded-for"] || req.socket.remoteAddress).split(",")[0].trim()).digest("hex");
  const ss = async (method, path, data, headers = {}) => {
    const plain = data && !(data instanceof FormData);
    const r = await fetch(api + path, { method, headers: { Authorization: `Bearer ${key}`, ...(plain && { "Content-Type": "application/json" }), ...headers }, body: plain ? JSON.stringify(data) : data, signal: AbortSignal.timeout(60_000) });
    const o = await r.json().catch(() => ({}));
    if (!r.ok) { console.error("sign-speak", method, path.replace(/[\w-]{12,}/g, "…"), r.status, o.error?.code); throw r.status === 402 || o.error?.code === "quota_exceeded" ? OUT_OF_CREDIT() : new Refuse(502, "upstream", "The sign reader is not responding. Please try again."); }
    return o;
  };

  const family = createFamily({ ss, budget, Refuse, noCredit: OUT_OF_CREDIT, poll: Math.min(poll, 1000), fetchClip, seal });

  // A call as this copy of the server knows it, or as its sealed id describes it.
  function findCall(id) {
    if (!seal) return calls.get(id); const t = seal.open(id); if (!t?.call) return;
    const c = calls.get(t.call) || { n: t.call, hear: t.hear, secret: t.secret, owner: t.owner }; if (t.upstream) { c.upstream = t.upstream; c.started ??= t.started; } return c;
  }
  const longest = c => c.hear ? hearSeconds : liveSeconds, rateOf = c => c.hear ? HEAR_RATE : RATE;
  const callId = c => seal ? seal.pack({ call: c.n, hear: c.hear, secret: c.secret, owner: c.owner, upstream: c.upstream, started: c.started }, 600_000) : c.n;
  async function endCall(c) {
    if (!c || c.ended) return; c.ended = true;
    calls.delete(c.n); clearTimeout(c.timer); c.release?.();
    if (c.ticket) budget.settle(c.ticket, c.started ? Math.min((Date.now() - c.started) / 1000, longest(c)) * rateOf(c) : 0);
    if (c.upstream) await fetch(c.upstream, { method: "DELETE", headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) }).catch(e => console.error("hang up failed", e.message));
  }
  async function openCall(req, hear) { // hear: speech comes in, words and the signing avatar come back. Otherwise signing comes in and words come back.
    if (calls.size >= maxLive) throw new Refuse(503, "busy", "Live signing is busy. Record your question instead.");
    const c = { n: randomUUID(), hear, owner: visitor(req) }, ticket = c.ticket = budget.reserve(c.owner, longest(c) * rateOf(c)); if (!ticket.ok) throw OUT_OF_CREDIT();
    calls.set(c.n, c); c.timer = setTimeout(endCall, 30_000, c); // freed if no offer follows
    try { const s = await ss("POST", "/realtime/client_secrets", { session: hear ? { modalities: ["asr", "slg"], asr: { model: "asr.1" }, slg: { model: "slg.3.md", fps: 25, background: "solid", background_color: "#F6F8F3" } } : { modalities: ["slr"], slr: { model: MODEL, interim: { model: "iris.5.glimpse", rate_hz: 3 } } } }); c.secret = s.client_secret.value; return { id: callId(c), ice_servers: s.ice_servers, seconds: longest(c) }; }
    catch (e) { await endCall(c); throw e; }
  }
  async function offer(c, sdp, res) {
    if (c.started) throw new Refuse(409, "used", "This call is already open.");
    c.started = Date.now(); clearTimeout(c.timer); c.timer = setTimeout(endCall, longest(c) * 1000, c); background(new Promise(done => c.release = done));
    const r = await fetch(`${api}/realtime/calls`, { method: "POST", headers: { Authorization: `Bearer ${c.secret}`, "Content-Type": "application/sdp" }, body: sdp, signal: AbortSignal.timeout(20_000) }).catch(() => null);
    const loc = r?.headers.get("location"); if (loc) c.upstream = new URL(loc, api).href;
    if (r?.status !== 201) { await endCall(c); throw new Refuse(502, "upstream", "Live signing could not start. Record your question instead."); }
    if (c.ended) { await fetch(c.upstream, { method: "DELETE", headers: { Authorization: `Bearer ${key}` } }).catch(() => {}); throw new Refuse(410, "ended", "The call ended."); }
    res.writeHead(201, { "Content-Type": "application/sdp", ...(seal && { "X-Call": callId(c) }) }); res.end(await r.text());
  }

  // Signing or speech to text. The upload is deleted from Sign-Speak as soon as it has been read.
  async function read(job, bytes, type) {
    const speech = job.kind === "listen", rate = speech ? LISTEN_RATE : RATE, path = speech ? "/audio/transcriptions" : "/sign/translations";
    let file, ticket, actual = 0;
    try {
      const f = new FormData(); f.append("purpose", "input"); f.append("file", new Blob([bytes], { type }), type.includes("webm") ? "clip.webm" : "clip.mp4");
      let r = await ss("POST", "/files", f); file = r.id;
      for (let i = 0; r.status === "processing" && i < 60; i++) { await sleep(poll / 2); r = await ss("GET", `/files/${file}`); }
      if (r.status !== "ready") { if (r.status === "rejected") file = null; throw new Refuse(422, "bad_file", speech ? "We could not open that sound." : "We could not open that video. Try an MP4 or WebM file."); }
      if (!(r.duration_sec <= MAX_SECONDS)) throw new Refuse(422, "too_long", "Please keep it to 2 minutes or less.");
      ticket = budget.reserve(job.owner, r.duration_sec * rate); if (!ticket.ok) { ticket = null; throw OUT_OF_CREDIT(); }
      actual = ticket.credits;
      let t = await ss("POST", path, { model: speech ? "asr.1" : MODEL, input: { file_id: file } }, { "Idempotency-Key": randomUUID() });
      for (let i = 0; ["queued", "in_progress"].includes(t.status) && i < 200; i++) { await sleep(poll); t = await ss("GET", `${path}/${t.id}`); }
      if (t.status !== "completed") throw new Refuse(502, "upstream", "The sign reader could not finish. Please try again.");
      job.result = { text: t.text, confidence: t.confidence, segments: t.segments, seconds: r.duration_sec };
    } catch (e) { if (!(e instanceof Refuse)) console.error(e); job.error = e instanceof Refuse ? e : new Refuse(502, "upstream", "The sign reader is not responding. Please try again."); }
    finally {
      if (ticket) budget.settle(ticket, actual);
      if (file) for (let i = 0; i < 3; i++) { try { await ss("DELETE", `/files/${file}`); break; } catch { if (i === 2) console.error("could not delete an uploaded file"); else await sleep(poll); } }
      job.done = true; setTimeout(() => jobs.delete(job.id), 600_000).unref();
    }
  }

  // Reads an approved answer aloud.
  async function voice(who, text, name) {
    const ticket = budget.reserve(who, Math.max(1, text.split(/\s+/).length / 2) * VOICE_RATE); if (!ticket.ok) throw OUT_OF_CREDIT(); // about two words a second, on the slow side
    try {
      const r = await fetch(`${api}/audio/speech`, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ input: text, voice: name === "default-male" ? name : "default-female" }), signal: AbortSignal.timeout(30_000) });
      if (!r.ok) throw new Error(`speech ${r.status}`); const b = Buffer.from(await r.arrayBuffer()); budget.settle(ticket, ticket.credits); return b;
    } catch (e) { budget.settle(ticket, 0); console.error("voice failed", e.message); throw new Refuse(502, "upstream", "The voice is not working right now. The interviewer can still read your answer."); }
  }

  const send = (res, code, o) => { res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(o)); };
  // Puts one of our own clips inside the exported page, so the page works alone.
  async function inline(url) {
    const id = /^\/api\/clip\/([\w-]{36,})$/.exec(url || "")?.[1], own = /^\/suite\/[\w-]+\.mp4$/.test(url || "") && join(PUBLIC, url);
    const b = id ? await family.clip(id).catch(() => null) : own && existsSync(own) ? readFileSync(own) : null; return b && `data:video/mp4;base64,${b.toString("base64")}`;
  }
  function file(req, res, rel) {
    const lib = Object.hasOwn(VENDOR, rel) && VENDOR[rel], p = lib ? join(MODULES, lib) : resolve(PUBLIC, "." + (rel === "/" ? "/index.html" : rel));
    if (!(lib || p.startsWith(PUBLIC + sep)) || !existsSync(p) || !statSync(p).isFile()) throw new Refuse(404, "not_found", "Not found");
    stream(req, res, statSync(p).size, TYPES[extname(p)] || "application/octet-stream", lib || [".mp4", ".task", ".woff2"].includes(extname(p)) ? "public, max-age=86400" : "no-cache", (start, end) => createReadStream(p, { start, end }));
  }
  function stream(req, res, size, type, cache, open) {
    const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
    const h = { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": cache };
    const start = m ? +m[1] : 0, end = m?.[2] ? Math.min(+m[2], size - 1) : size - 1;
    if (m && start > end) { res.writeHead(416); return res.end(); }
    res.writeHead(m ? 206 : 200, { ...h, "Content-Length": end - start + 1, ...(m && { "Content-Range": `bytes ${start}-${end}/${size}` }) });
    if (req.method === "HEAD") return res.end();
    open(start, end).on("error", () => res.destroy()).pipe(res);
  }

  // The tools for AI assistants, by web address. Free ones are open to all; making a clip passes `spend` like everything else.
  async function assistants(req, res) {
    if (req.method !== "POST") { res.setHeader("Allow", "POST"); throw new Refuse(405, "method", "This address is for AI assistants. See the documents page for how to connect one."); }
    let msg; try { msg = JSON.parse(await body(req, 300_000)); } catch (e) { if (e instanceof Refuse) throw e; return send(res, 400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); }
    const code = /^Bearer (.+)$/i.exec(req.headers.authorization || "")?.[1]; if (code) req.headers["x-access-code"] ??= code;
    const secure = String(req.headers["x-forwarded-proto"] || "http").split(",")[0] === "https", site = `${secure ? "https" : "http"}://${req.headers["x-forwarded-host"] || req.headers.host}`;
    const out = await createMcp({ embed, sign: async text => { spend(req); return { video_url: `${site}/api/clip/${(await family.sign(visitor(req), { text }, 600)).clip}`, expires: "in 1 hour. The link can take up to a minute to open the first time." }; } }).handle(msg, req.headers);
    if (!out) { res.writeHead(202); return res.end(); } send(res, out.status, out.reply);
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://x"), path = decodeURIComponent(url.pathname), m = /^\/api\/(live|read|listen)(?:\/([\w-]{36,}))?$/.exec(path);
      res.setHeader("X-Content-Type-Options", "nosniff"); res.setHeader("Referrer-Policy", "no-referrer");
      if ((path.startsWith("/api/") || path === "/mcp") && req.headers.origin && !EXTENSIONS.has(req.headers.origin) && new URL(req.headers.origin).host !== (req.headers["x-forwarded-host"] || req.headers.host)) throw new Refuse(403, "origin", "Forbidden");
      if (m?.[1] === "live") {
        if (!m[2]) { if (req.method !== "POST") throw new Refuse(405, "method", "Not allowed"); spend(req); return send(res, 200, await openCall(req, url.searchParams.get("for") === "hear")); }
        const c = findCall(m[2]); if (!c || c.owner !== visitor(req)) throw new Refuse(404, "ended", "The call has ended.");
        if (req.method === "DELETE" || url.searchParams.has("end")) { await endCall(c); return send(res, 200, {}); }
        const sdp = await body(req, 100_000);
        if (req.method === "POST") return await offer(c, sdp, res);
        if (req.method === "PATCH" && c.upstream) { const r = await fetch(c.upstream, { method: "PATCH", headers: { Authorization: `Bearer ${c.secret}`, "Content-Type": "application/trickle-ice-sdpfrag" }, body: sdp, signal: AbortSignal.timeout(15_000) }); res.writeHead(r.ok ? 204 : 502); return res.end(); }
        throw new Refuse(405, "method", "Not allowed");
      }
      if (m) {
        if (req.method === "POST" && !m[2]) {
          const kind = m[1], type = String(req.headers["content-type"] || ""); if (!type.startsWith(kind === "read" ? "video/" : "audio/")) throw new Refuse(415, "bad_file", kind === "read" ? "Please choose a video file." : "Please send a sound recording."); spend(req);
          if ([...jobs.values()].filter(j => !j.done).length >= 6) throw new Refuse(503, "busy", "Many people are signing right now. Please try again in a minute.");
          const job = { id: randomUUID(), owner: visitor(req), kind }; jobs.set(job.id, job);
          try { const b = await body(req, maxBytes); if (!b.length) throw new Refuse(422, "bad_file", "That video is empty."); const reading = read(job, b, type); if (seal) { await reading; if (job.error) throw job.error; } } catch (e) { jobs.delete(job.id); throw e; }
          return send(res, 202, { id: seal ? seal.pack({ job: { ...job, done: true } }) : job.id });
        }
        const job = req.method === "GET" && (seal ? seal.open(m[2])?.job : jobs.get(m[2])); if (!job || job.kind !== m[1] || job.owner !== visitor(req)) throw new Refuse(404, "not_found", "Not found");
        if (job.error) throw job.error;
        return send(res, 200, job.done ? { done: true, ...job.result } : { done: false });
      }
      if (path === "/api/embed" && req.method === "POST") {
        let t; try { t = JSON.parse(await body(req, 50_000)).texts; } catch (e) { if (e instanceof Refuse) throw e; }
        if (!Array.isArray(t) || !t.length || t.length > 60 || t.some(s => typeof s !== "string" || !s.trim() || s.length > 1000)) throw new Refuse(400, "bad_text", "Please enter a question.");
        return send(res, 200, { vectors: await embed(t) });
      }
      const f = /^\/api\/(say|tell|sign|word|updates|clip)(?:\/([\w-]{36,}))?(\/reply)?$/.exec(path);
      if (f) {
        const [, what, id, reply] = f, who = visitor(req), cls = () => { const c = req.headers["x-class"]; if (!/^[\w-]{36}$/.test(c || "")) throw new Refuse(400, "no_class", "Please open the school page again."); return c; }; // a random id kept by the browser
        if (req.method === "GET" || req.method === "HEAD") {
          if (what === "clip" && id) { const b = await family.clip(id); return stream(req, res, b.length, "video/mp4", "private, max-age=3600", (a, z) => Readable.from([b.subarray(a, z + 1)])); }
          if (what === "updates") return send(res, 200, id ? family.update(id) : family.mine(cls()));
        } else if (req.method === "POST") {
          let o; try { o = JSON.parse(await body(req, 20_000)); } catch (e) { if (e instanceof Refuse) throw e; } if (!o || typeof o !== "object") throw new Refuse(400, "bad_text", "Please write a message.");
          if (!reply && what !== "clip") spend(req);
          if (what === "updates" && id && reply) return send(res, 200, family.reply(id, o));
          if (what === "updates" && !id) return send(res, 200, await family.publish(who, cls(), o));
          if (!id && what !== "clip" && what !== "updates") return send(res, 200, await family[what](who, o));
        }
        throw new Refuse(404, "not_found", "Not found");
      }
      if ((path === "/api/voice" || path === "/api/flag") && req.method === "POST") {
        let o; try { o = JSON.parse(await body(req, 20_000)); } catch (e) { if (e instanceof Refuse) throw e; }
        if (typeof o?.text !== "string" || !o.text.trim()) throw new Refuse(400, "bad_text", "There is no answer to read."); if (o.text.length > 1200) throw new Refuse(413, "too_long", "Please keep an answer under 1,200 characters.");
        if (path === "/api/voice") { spend(req); const b = await voice(visitor(req), o.text.trim(), o.voice); res.writeHead(200, { "Content-Type": "audio/mpeg", "Content-Length": b.length, "Cache-Control": "no-store" }); return res.end(b); }
        const t = budget.reserve(visitor(req), FLAG_COST); if (!t.ok) return send(res, 200, { flags: [], checked: false });
        const short = v => typeof v === "string" ? v.slice(0, 300) : ""; return send(res, 200, await flag({ text: o.text, question: short(o.question), job: short(o.job) }));
      }
      if (path === "/api/ask" && req.method === "POST") {
        const o = await json(req), S = o.sentences; if (typeof o.question !== "string" || !o.question.trim() || o.question.length > 500) throw new Refuse(400, "bad_text", "Please ask a question of up to 500 characters.");
        if (!Array.isArray(S) || !S.length || S.length > MOST || S.some(s => typeof s !== "string" || s.length > 600) || S.join("").length > 40_000) throw new Refuse(400, "bad_page", "There is no text to read on this page.");
        spend(req); if (!budget.reserve(visitor(req), FLAG_COST).ok) throw OUT_OF_CREDIT();
        try { return send(res, 200, { lines: await ask({ question: o.question.trim(), sentences: S }) }); } catch (e) { console.error("ask failed:", e.name, e.message.slice(0, 80)); throw new Refuse(502, "upstream", "We could not search this page. Please try again."); }
      }
      if (path === "/api/recap" && req.method === "POST") {
        const { lines: L } = await json(req); if (!Array.isArray(L) || !L.length || L.length > MOST_LINES || L.some(l => typeof l?.text !== "string" || !l.text.trim() || l.text.length > 600) || L.reduce((n, l) => n + l.text.length, 0) > 40_000) throw new Refuse(400, "bad_lines", "There are no lines to read yet.");
        spend(req); if (!budget.reserve(visitor(req), FLAG_COST).ok) throw OUT_OF_CREDIT();
        try { return send(res, 200, await recap(L.map(l => ({ text: l.text, signed: l.signed === true })))); } catch (e) { console.error("recap failed:", e.name, e.message.slice(0, 80)); throw new Refuse(502, "upstream", "We could not find the key points. Please try again."); }
      }
      if (path === "/api/health" && req.method === "GET") return send(res, 200, { ok: true, mode: key ? "live" : "sample", access_code: Boolean(accessCode), max_upload: maxBytes, credits: { limit: budget.total, left: +Math.max(0, budget.total - budget.spent).toFixed(2) } });
      if (path === "/mcp") return await assistants(req, res);
      if (path === "/api/access" && req.method === "POST") { spend(req); return send(res, 200, { ok: true }); }
      if (path === "/api/intel/sample" && req.method === "GET") { const r = analyzeMeeting(SAMPLE_MEETING); return send(res, 200, { ...r, scripted: true, translations: saved("intel/recap.json")?.[r.recap] || {} }); }
      if (path === "/api/intel/analyze" && req.method === "POST") {
        const o = await json(req), T = o.turns; if (!Array.isArray(T) || !T.length || T.length > 500 || T.some(t => !t || typeof t !== "object" || typeof t.speaker !== "string" || !Number.isFinite(t.start) || !Number.isFinite(t.end) || t.end < t.start)) throw new Refuse(400, "bad_turns", "Each turn needs a speaker, a start and an end.");
        return send(res, 200, analyzeMeeting({ title: String(o.title || "Meeting").slice(0, 120), turns: T }));
      }
      if (path === "/api/intel/translate" && req.method === "POST") {
        const o = await json(req, 20_000); if (!words(o.text) || o.text.length > 5000) throw new Refuse(400, "bad_text", "There is no recap to translate."); if (!["ar", "es"].includes(o.to)) throw new Refuse(400, "bad_language", "That language is not available yet.");
        const old = saved("intel/recap.json")?.[o.text]?.[o.to]; if (old) return send(res, 200, { text: old, saved: true });
        spend(req); const t = budget.reserve(visitor(req), 0.003); if (!t.ok) throw OUT_OF_CREDIT(); // free upstream; this only stops floods
        return send(res, 200, { text: (await ss("POST", "/text/translations", { text: o.text, source_language: "en", target_language: o.to })).text, saved: false });
      }
      if (path === "/api/suite/chunk" && req.method === "POST") {
        const o = await json(req); if (!words(o.text)) throw new Refuse(400, "bad_text", "Please add a document of up to 40,000 characters.");
        return send(res, 200, { sections: chunkDocument(o.text, { maxChars: Math.min(600, Math.max(80, Number(o.maxChars) || 200)) }) });
      }
      if (path === "/api/suite/generate" && req.method === "POST") { const o = await json(req, 5000); if (!words(o.text) || o.text.length > 600) throw new Refuse(400, "bad_text", "Please keep a section under 600 characters."); spend(req); return send(res, 200, { videoUrl: "/api/clip/" + (await family.sign(visitor(req), { text: o.text }, 600)).clip }); }
      if (path === "/api/suite/audit" && req.method === "POST") {
        const o = await json(req), time = Number.isFinite; if (!words(o.page) || (o.before !== undefined && !words(o.before))) throw new Refuse(400, "bad_text", "Please add the English text of the document.");
        if (!Array.isArray(o.moments) || !o.moments.length || o.moments.some(m => !words(m?.text) || m.text.length > 1000 || !time(m.start) || !time(m.end))) throw new Refuse(400, "bad_moments", "Please add an ASL video or its timed text first.");
        const lines = split(o.page); if (lines.length + o.moments.length > 120 || lines.some(t => t.length > 1000)) throw new Refuse(413, "too_long", "That document is too long to check in one go. Please split it.");
        return send(res, 200, await auditDocument({ page: o.page, before: o.before, moments: o.moments, embed }));
      }
      if (path === "/api/suite/export" && req.method === "POST") {
        const o = await json(req), list = Array.isArray(o.sections) && o.sections.length ? o.sections : chunkDocument(words(o.text) ? o.text : ""); if (!list.length || list.length > 200 || list.some(x => !words(x?.text))) throw new Refuse(400, "bad_text", "Nothing to export.");
        const sections = await Promise.all(list.map(async x => ({ text: x.text, videoUrl: await inline(x.videoUrl) }))), html = buildWidgetHtml({ title: String(o.title || "Accessible ASL document").slice(0, 120), sections });
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Disposition": 'attachment; filename="asl-bundle.html"', "Cache-Control": "no-store" }); return Readable.from([html]).pipe(res); // streamed, because some hosts limit a whole reply to 4.5 MB
      }
      if (path === "/api/check" && req.method === "POST") {
        let o; try { o = JSON.parse(await body(req, 200_000)); } catch (e) { if (e instanceof Refuse) throw e; }
        const time = Number.isFinite;
        if (!words(o?.page) || (o.before !== undefined && !words(o.before))) throw new Refuse(400, "bad_text", "Please add the English text of the page.");
        if (!Array.isArray(o.moments) || !o.moments.length || o.moments.some(m => !words(m?.text) || m.text.length > 1000 || !time(m.start) || !time(m.end))) throw new Refuse(400, "bad_moments", "Please add a signed video first.");
        const lines = split(o.page); if (lines.length + o.moments.length > 120 || lines.some(t => t.length > 1000)) throw new Refuse(413, "too_long", "That page is too long to check in one go. Please split it.");
        return send(res, 200, await check({ page: o.page, before: o.before, moments: o.moments, embed }));
      }
      if (path === "/signflow-extension.zip" && req.method === "GET") {
        const host = String(req.headers["x-forwarded-host"] || req.headers.host), secure = String(req.headers["x-forwarded-proto"] || "http").split(",")[0] === "https"; let b; try { b = zip(files(`${secure ? "https" : "http"}://${host}`)); } catch { throw new Refuse(400, "bad_host", "Please open SignFlow at its usual address."); }
        res.writeHead(200, { "Content-Type": "application/zip", "Content-Disposition": 'attachment; filename="signflow-extension.zip"', "Content-Length": b.length }); return res.end(b);
      }
      if (path.startsWith("/api/") || !["GET", "HEAD"].includes(req.method)) throw new Refuse(404, "not_found", "Not found");
      file(req, res, path);
    } catch (e) {
      if (!(e instanceof Refuse)) console.error(e);
      if (res.headersSent) return res.destroy();
      send(res, e.status || 500, { error: { code: e.code && e.status ? e.code : "server", message: e instanceof Refuse ? e.message : "Something went wrong. Please try again." } });
    }
  });
  server.endAll = () => Promise.all([...calls.values()].map(endCall));
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const env = join(PUBLIC, "../../.env"), secret = n => process.env[n] || (existsSync(env) && readFileSync(env, "utf8").match(new RegExp(`^${n}=(.+)$`, "m"))?.[1].trim()), key = process.env.SAMPLE_ONLY ? "" : secret("SIGN_SPEAK_API_KEY"); // SAMPLE_ONLY=1 runs the samples even when a key exists
  if (!key) console.log("No SIGN_SPEAK_API_KEY: samples only, live signing is off");
  const { embed, warm } = await import("./lib/embed.mjs"), { modelFrom, SETTINGS } = await import("./lib/model.mjs"), model = modelFrom(Object.fromEntries(SETTINGS.map(n => [n, secret(n)]))), port = +process.env.PORT || 7860;
  const app = createApp({ key, embed, accessCode: secret("ACCESS_CODE") || "", openExtension: process.env.OPEN_EXTENSION === "1", liveSeconds: +process.env.LIVE_SECONDS || 90, hearSeconds: +process.env.HEAR_SECONDS || 90, flag: createFlag(model), ask: createAsk(model), recap: createRecap(model), budget: new Budget({ total: +process.env.CREDIT_LIMIT || 60, perVisitor: +process.env.VISITOR_LIMIT || 6 }) });
  app.listen(port, process.env.HOST || "127.0.0.1", () => console.log(`SignFlow: http://localhost:${port}`)); if (process.env.WARM_SEARCH) warm().then(() => console.log("search model ready"), e => console.error("search model failed", e.message));
  for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => app.endAll().finally(() => process.exit(0)));
}
