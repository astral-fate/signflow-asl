import test from "node:test"; import assert from "node:assert/strict"; import http from "node:http"; import { createApp } from "../app/server.mjs"; import { Budget } from "../app/lib/budget.mjs"; import { details, words, dayIn, local } from "../app/public/details.js";
const CLS = "11111111-0000-0000-0000-000000000000", listen = s => new Promise(r => s.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${s.address().port}`)));
async function setup(t, { total = 5 } = {}) {
  const log = [], up = http.createServer(async (q, s) => {
    let b = ""; for await (const c of q) b += c; log.push(`${q.method} ${q.url}`); const j = o => { s.writeHead(200, { "Content-Type": "application/json" }); s.end(JSON.stringify(o)); };
    if (q.url === "/v1/text/translations") { const o = JSON.parse(b); return j({ text: `${o.target_language}:${o.text}` }); }
    if (q.url === "/v1/sign/generations") return j({ id: "g1", status: "completed", output: { url: "clip", file_id: "file_9", duration_sec: 2 } });
    j({});
  });
  const api = await listen(up) + "/v1", budget = new Budget({ total, perVisitor: 5 }), app = createApp({ key: "k", api, budget, embed: async () => [], poll: 5, fetchClip: async () => Buffer.from("0123456789") }), base = await listen(app);
  t.after(() => { for (const x of [app, up]) { x.closeAllConnections(); x.close(); } });
  const post = async (p, o) => { const r = await fetch(base + p, { method: "POST", headers: { "X-Class": CLS }, body: JSON.stringify(o) }); return { status: r.status, ...await r.json() }; };
  return { base, log, budget, post };
}
test("a message from home is translated, and shown back to its writer", async t => { const x = await setup(t), r = await x.post("/api/say", { text: "hola", from: "es" }); assert.equal(r.en, "en:hola"); assert.equal(r.back, "es:en:hola"); });
test("a signed clip can be played in parts, and is made once", async t => {
  const x = await setup(t), a = await x.post("/api/sign", { text: "Hello" }), b = await x.post("/api/sign", { text: "Hello" }); assert.equal(a.clip, b.clip);
  const r = await fetch(`${x.base}/api/clip/${a.clip}`, { headers: { Range: "bytes=2-4" } }); assert.equal(r.status, 206); assert.equal(await r.text(), "234");
  assert.equal(x.log.filter(l => l.includes("generations")).length, 1); assert.ok(Math.abs(x.budget.spent - 2 * 1.65 / 60) < 1e-9);
});
test("a school update reaches a family, and the answer reaches the school", async t => {
  const x = await setup(t), u = await x.post("/api/updates", { text: "No school Friday" }); assert.equal(u.texts.ar, "ar:No school Friday"); assert.ok(!("owner" in u));
  await x.post(`/api/updates/${u.id}/reply`, { kind: "question" }); assert.equal((await (await fetch(`${x.base}/api/updates`, { headers: { "X-Class": CLS } })).json()).updates[0].replies.question, 1);
  assert.equal((await (await fetch(`${x.base}/api/updates`, { headers: { "X-Class": CLS.replace("1", "2") } })).json()).updates.length, 0); assert.equal((await fetch(`${x.base}/api/updates`)).status, 400); assert.equal((await x.post(`/api/updates/${u.id}/reply`, { kind: "x" })).status, 400);
});
test("bad input and no credit are refused in plain words", async t => {
  const x = await setup(t, { total: 0 }); for (const o of [{}, { text: " ", from: "ar" }, { text: "x", from: "fr" }]) assert.equal((await x.post("/api/say", o)).status, 400);
  assert.equal((await x.post("/api/say", { text: "x".repeat(301), from: "ar" })).status, 413); assert.equal((await x.post("/api/sign", { text: "Hi" })).status, 429); assert.equal((await fetch(x.base + "/api/clip/00000000-0000-0000-0000-000000000000")).status, 404);
});
test("days, times, numbers and 'not' are found", () => {
  const k = t => details(t).map(d => `${d.kind}:${d.text}`); assert.deepEqual(k("Grandmother visits on Friday."), ["day:Friday"]); assert.deepEqual(k("Doctor tomorrow at 3:00 pm"), ["time:tomorrow", "time:3:00 pm"]);
  assert.deepEqual(k("Don't take 2 pills before 3 o'clock"), ["not:Don't", "number:2", "time:3 o'clock"]); assert.deepEqual(k("Someone told me about money"), []);
});
test("words to learn, and a weekday in the home language", () => { assert.deepEqual(words("Your grandmother will visit us on Friday."), ["grandmother", "visit", "Friday"]); assert.equal(dayIn("es", "friday"), "viernes"); assert.notEqual(dayIn("ar", "Friday"), "Friday");
  const t = { tomorrow: "manana", not: "no" }, l = s => details(s).map(d => local("es", d, t)); assert.deepEqual(l("Don't come tomorrow at three o'clock with two cakes"), ["no", "manana", "3:00", "2"]); assert.match(l("at 2 PM")[0], /^2:00/); });
