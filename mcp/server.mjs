#!/usr/bin/env node
// SignFlow for AI assistants, on your own computer: `node mcp/server.mjs`, over stdio. The tools are in app/lib/mcp.mjs.
// SIGN_SPEAK_API_KEY turns on signing and reading video, up to CREDIT_LIMIT credits (3 if not set) each time the server starts.
// OPENROUTER_API_KEY, or LOCAL_MODEL=1, lets the video check match by meaning. Files are written to SIGNFLOW_OUT, or a SignFlow folder in your home folder.
import readline from "node:readline"; import { mkdir, readFile, stat, writeFile } from "node:fs/promises"; import { homedir } from "node:os"; import { extname, join, parse, resolve } from "node:path"; import { pathToFileURL } from "node:url";
import { createMcp } from "../app/lib/mcp.mjs"; import { createEmbed } from "../app/lib/embed_remote.mjs";
const env = process.env, KEY = env.SIGN_SPEAK_API_KEY || "", LIMIT = +env.CREDIT_LIMIT || 3, OUT = resolve(env.SIGNFLOW_OUT || join(homedir(), "SignFlow")), TYPES = { ".mp4": "video/mp4", ".webm": "video/webm" };
const refuse = m => Object.assign(new Error(m), { status: 400 });

// Signing and reading go through the same server code as the website, on a private local port: same limits, and uploads are deleted after reading.
let web; const server = () => web ??= (async () => {
  const [{ createApp }, { Budget }] = await Promise.all([import("../app/server.mjs"), import("../app/lib/budget.mjs")]), budget = new Budget({ total: LIMIT, perVisitor: LIMIT });
  const app = createApp({ key: KEY, budget, embed: null, ...(env.SIGN_SPEAK_BASE_URL && { api: env.SIGN_SPEAK_BASE_URL }) }); await new Promise((ok, no) => app.once("error", no).listen(0, "127.0.0.1", ok)); const base = `http://127.0.0.1:${app.address().port}`;
  return { app, budget, async get(path, o) { const r = await fetch(base + path, o); if (r.ok) return r; const e = (await r.json().catch(() => ({}))).error; throw refuse(e?.code === "limit" ? `This would pass the limit of ${LIMIT} credits. Ask the person before raising CREDIT_LIMIT.` : e?.message || "Sign-Speak is not responding. Please try again."); } };
})();
const metered = async work => { const w = await server(), before = w.budget.spent, r = await work(w); return { ...r, credits_used: +Math.max(0, w.budget.spent - before).toFixed(3), credits_left: +Math.max(0, LIMIT - w.budget.spent).toFixed(2) }; };
let turn = Promise.resolve(); const queue = f => { const p = turn.then(f); turn = p.catch(() => {}); return p; }; // one paid job at a time, so each one's cost is counted correctly

async function open(path, types) { const p = resolve(path), type = types[extname(p).toLowerCase()]; if (!type) throw refuse(`Please give a path ending in ${Object.keys(types).join(" or ")}.`); const s = await stat(p).catch(() => null); if (!s?.isFile()) throw refuse(`There is no file at ${p}`); if (s.size > 30e6) throw refuse("That video is over 30 MB."); return { type, bytes: await readFile(p) }; }
async function save(name, data) { // never replaces a file
  await mkdir(OUT, { recursive: true }); const { name: base, ext } = parse(name), safe = base.replace(/[^\p{L}\p{N} _-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "SignFlow";
  for (let n = 1; ; n++) { const p = join(OUT, `${safe}${n > 1 ? ` (${n})` : ""}${ext}`); try { await writeFile(p, data, { flag: "wx" }); return p; } catch (e) { if (e.code !== "EEXIST") throw refuse(`The file could not be saved in ${OUT}`); } }
}
const OFF = "Signing is off, because SIGN_SPEAK_API_KEY is not set for this server.";
export const mcp = createMcp({
  save, video: async p => `data:video/mp4;base64,${(await open(p, { ".mp4": TYPES[".mp4"] })).bytes.toString("base64")}`,
  embed: env.LOCAL_MODEL ? async t => (await import("../app/lib/embed.mjs")).embed(t) : env.OPENROUTER_API_KEY ? createEmbed({ key: env.OPENROUTER_API_KEY }) : undefined,
  sign: text => { if (!KEY) throw refuse(OFF); return queue(() => metered(async w => { const { videoUrl } = await (await w.get("/api/suite/generate", { method: "POST", body: JSON.stringify({ text }) })).json(), clip = Buffer.from(await (await w.get(videoUrl)).arrayBuffer()); return { file: await save(text.split(/\s+/).slice(0, 6).join(" ") + ".mp4", clip) }; })); },
  read: async path => { const f = await open(path, TYPES); if (!KEY) throw refuse(OFF); return queue(() => metered(async w => {
    const { id } = await (await w.get("/api/read", { method: "POST", headers: { "Content-Type": f.type }, body: f.bytes })).json(); let r; do { await new Promise(k => setTimeout(k, 500)); r = await (await w.get("/api/read/" + id)).json(); } while (!r.done);
    const timed = (r.segments || []).filter(s => s.text?.trim()).map(({ start, end, text }) => ({ start, end, text })); return { moments: timed.length ? timed : r.text?.trim() ? [{ start: 0, end: r.seconds, text: r.text }] : [] };
  })); },
});
export const handleRpc = async msg => (await mcp.handle(msg))?.reply ?? null;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const say = o => process.stdout.write(JSON.stringify(o) + "\n"), busy = new Set(), rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", line => { if (!line.trim()) return; let msg; try { msg = JSON.parse(line); } catch { return say({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); } const p = handleRpc(msg).then(r => r && say(r)).finally(() => busy.delete(p)); busy.add(p); });
  rl.on("close", async () => { await Promise.allSettled(busy); if (web) { const { app } = await web; await app.endAll(); app.closeAllConnections(); app.close(); } });
}
