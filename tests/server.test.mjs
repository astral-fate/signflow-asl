import test from "node:test"; import assert from "node:assert/strict"; import http from "node:http"; import { createApp } from "../app/server.mjs"; import { Budget } from "../app/lib/budget.mjs";
const KEY = "s8k_sk_test", wait = ms => new Promise(r => setTimeout(r, ms)), listen = s => new Promise(r => s.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${s.address().port}`)));
async function setup(t, { duration = 5, failRead = false, total = 60, liveSeconds = 60, hearSeconds = 90 } = {}) {
  const log = []; let n = 0;
  const up = http.createServer(async (q, s) => {
    let sent = ""; for await (const x of q) sent += x; log.push(`${q.method} ${q.url}`); if (q.url === "/v1/realtime/client_secrets") log.push(JSON.parse(sent).session); const j = (c, o, h = {}) => { s.writeHead(c, { "Content-Type": "application/json", ...h }); s.end(JSON.stringify(o)); };
    if (q.url === "/v1/realtime/client_secrets") return j(200, { client_secret: { value: "s8k_cs_secret" }, ice_servers: [] });
    if (q.url === "/v1/realtime/calls") { s.writeHead(201, { Location: `/v1/realtime/calls/call_${++n}` }); return s.end("v=0 answer"); }
    if (q.url.startsWith("/v1/realtime/calls/")) return j(200, {});
    if (q.url === "/v1/files") return j(201, { id: "file_1", status: "ready", duration_sec: duration });
    if (q.url === "/v1/files/file_1") return j(200, {});
    if (q.url === "/v1/sign/translations") return failRead ? j(500, {}) : j(202, { id: "t1", status: "completed", text: "hello", confidence: 0.9, segments: [] });
    j(404, {});
  });
  const api = await listen(up) + "/v1", budget = new Budget({ total, perVisitor: 60 }), app = createApp({ key: KEY, api, budget, embed: async x => x.map(() => [1, 0]), liveSeconds, hearSeconds, poll: 5 }), base = await listen(app);
  t.after(async () => { await app.endAll(); app.closeAllConnections(); app.close(); up.closeAllConnections(); up.close(); });
  const read = async (type = "video/mp4") => { const r = await fetch(base + "/api/read", { method: "POST", headers: { "Content-Type": type }, body: "x" }); if (r.status !== 202) return { status: r.status, ...await r.json() }; const { id } = await r.json(); for (;;) { const g = await fetch(`${base}/api/read/${id}`), o = await g.json(); if (o.done || o.error) return { status: g.status, ...o }; await wait(5); } };
  return { base, log, budget, read, open: (what = "") => fetch(base + "/api/live" + what, { method: "POST" }) };
}
test("live: no secret reaches the browser, a third visitor is told to record, hanging up frees a place", async t => {
  const x = await setup(t), a = await x.open(), text = await a.text(); assert.equal(a.status, 200); assert.ok(!/s8k_/.test(text)); const { id } = JSON.parse(text);
  assert.equal((await fetch(`${x.base}/api/live/${id}`, { method: "POST", body: "v=0" })).status, 201);
  assert.equal((await x.open()).status, 200); const c = await x.open(); assert.equal(c.status, 503); assert.equal((await c.json()).error.code, "busy");
  await fetch(`${x.base}/api/live/${id}`, { method: "DELETE" }); assert.ok(x.log.includes("DELETE /v1/realtime/calls/call_1")); assert.equal((await x.open()).status, 200);
});
test("live: an abandoned call is ended and charged by the server", async t => {
  const x = await setup(t, { liveSeconds: 0.1 }), { id } = await (await x.open()).json(); await fetch(`${x.base}/api/live/${id}`, { method: "POST", body: "v=0" }); await wait(250);
  assert.ok(x.log.includes("DELETE /v1/realtime/calls/call_1")); assert.ok(x.budget.spent > 0 && x.budget.spent <= 0.1 * 0.55 / 60 + 1e-9);
});
test("live: speech in, words and a signer out, ended and charged at the avatar's rate", async t => {
  const x = await setup(t, { hearSeconds: 0.1 }), o = await (await x.open("?for=hear")).json(); assert.deepEqual(x.log.find(l => l.modalities).modalities, ["asr", "slg"]); assert.equal(o.seconds, 0.1); assert.ok(!/s8k_/.test(JSON.stringify(o)));
  await fetch(`${x.base}/api/live/${o.id}`, { method: "POST", body: "v=0" }); await wait(250); assert.ok(x.log.includes("DELETE /v1/realtime/calls/call_1")); assert.ok(x.budget.spent > 0.05 * 1.7 / 60 && x.budget.spent <= 0.1 * 1.7 / 60 + 1e-9);
});
test("read: returns text and deletes the upload", async t => { const x = await setup(t), r = await x.read(); assert.equal(r.text, "hello"); await wait(20); assert.ok(x.log.includes("DELETE /v1/files/file_1")); });
test("read: too long is refused before reading, and deleted", async t => { const x = await setup(t, { duration: 121 }), r = await x.read(); assert.equal(r.error.code, "too_long"); await wait(20); assert.ok(!x.log.some(l => l.includes("translations"))); assert.ok(x.log.includes("DELETE /v1/files/file_1")); assert.equal(x.budget.spent, 0); });
test("read: deletes the upload when reading fails", async t => { const x = await setup(t, { failRead: true }), r = await x.read(); assert.equal(r.status, 502); await wait(20); assert.ok(x.log.includes("DELETE /v1/files/file_1")); });
test("out of credit: signing refused, typed search works", async t => { const x = await setup(t, { total: 0 }); assert.equal((await x.open()).status, 429); assert.equal((await x.read()).error.code, "limit"); const r = await fetch(x.base + "/api/embed", { method: "POST", body: JSON.stringify({ texts: ["hi"] }) }); assert.deepEqual(await r.json(), { vectors: [[1, 0]] }); });
test("bad input: wrong type, empty text, other sites and path tricks", async t => {
  const x = await setup(t); assert.equal((await x.read("text/plain")).status, 415);
  for (const b of ["", "{}", '{"texts":[]}', '{"texts":[" "]}', '{"texts":[5]}']) assert.equal((await fetch(x.base + "/api/embed", { method: "POST", body: b })).status, 400);
  assert.equal((await fetch(x.base + "/api/live", { method: "POST", headers: { Origin: "https://evil.example" } })).status, 403);
  for (const p of ["/..%2fserver.mjs", "/%2e%2e/server.mjs", "/..%5cserver.mjs"]) assert.equal((await fetch(x.base + p)).status, 404);
});
