// Vercel may send every request to a different copy of the server. Here each request goes to the next of three copies.
import test from "node:test"; import assert from "node:assert/strict"; import http from "node:http"; import { createApp } from "../app/server.mjs"; import { Budget } from "../app/lib/budget.mjs"; import { createSeal } from "../app/lib/seal.mjs";
const KEY = "s8k_sk_test", listen = s => new Promise(r => s.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${s.address().port}`)));
async function setup(t, options = {}) {
  const log = [], held = []; let n = 0, polls = 0;
  const up = http.createServer(async (q, s) => {
    for await (const _ of q); log.push(`${q.method} ${q.url}`); const j = (c, o, h = {}) => { s.writeHead(c, { "Content-Type": "application/json", ...h }); s.end(JSON.stringify(o)); };
    if (q.url === "/v1/realtime/client_secrets") return j(200, { client_secret: { value: "s8k_cs_secret" }, ice_servers: [] });
    if (q.url === "/v1/realtime/calls") { s.writeHead(201, { Location: `/v1/realtime/calls/call_${++n}` }); return s.end("v=0 answer"); }
    if (q.url.startsWith("/v1/realtime/calls/") || q.method === "DELETE") return j(200, {});
    if (q.url === "/v1/files") return j(201, { id: "file_1", status: "ready", duration_sec: 5 });
    if (q.url === "/v1/sign/translations") return j(202, { id: "t1", status: "completed", text: "hello", confidence: 0.9, segments: [] });
    if (q.url === "/v1/sign/generations") return j(202, { id: "gen_1", status: "queued" });
    if (q.url === "/v1/sign/generations/gen_1") return j(200, ++polls < 3 ? { id: "gen_1", status: "in_progress" } : { id: "gen_1", status: "completed", output: { url: "clip", duration_sec: 2 } });
    j(404, {});
  });
  const api = await listen(up) + "/v1", apps = [0, 1, 2].map(() => createApp({ key: KEY, api, budget: new Budget({ total: 60, perVisitor: 60 }), embed: async x => x, poll: 5, seal: createSeal(KEY), background: p => held.push(p), fetchClip: async () => Buffer.from("video bytes"), maxBytes: 1000, ...options })), bases = await Promise.all(apps.map(listen));
  t.after(async () => { for (const a of apps) { await a.endAll(); a.closeAllConnections(); a.close(); } up.closeAllConnections(); up.close(); });
  let turn = 0; return { log, held, go: (path, init) => fetch(bases[turn++ % 3] + "/api" + path, init) };
}
const post = o => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(o) });
test("copies: a live call opens, connects and hangs up on three different copies, and shows no secret", async t => {
  const x = await setup(t), a = await x.go("/live", { method: "POST" }), text = await a.text(); assert.ok(!/s8k_/.test(text)); const { id } = JSON.parse(text);
  const b = await x.go(`/live/${id}`, { method: "POST", body: "v=0" }); assert.equal(b.status, 201); const next = b.headers.get("x-call"); assert.ok(next && next !== id);
  assert.equal((await x.go(`/live/${next}`, { method: "PATCH", body: "a=1" })).status, 204);
  assert.equal((await x.go(`/live/${next}?end=1`, { method: "POST" })).status, 200); assert.ok(x.log.includes("DELETE /v1/realtime/calls/call_1"));
});
test("copies: a call nobody hangs up is still ended", async t => {
  const x = await setup(t, { liveSeconds: 0.1 }), { id } = await (await x.go("/live", { method: "POST" })).json(); await x.go(`/live/${id}`, { method: "POST", body: "v=0" });
  await Promise.all(x.held); await new Promise(r => setTimeout(r, 50)); assert.equal(x.held.length, 1); assert.ok(x.log.includes("DELETE /v1/realtime/calls/call_1"));
});
test("copies: a recording is read, deleted, and its text found from another copy", async t => {
  const x = await setup(t), video = { method: "POST", headers: { "Content-Type": "video/mp4" }, body: "x" }, { id } = await (await x.go("/read", video)).json(), r = await (await x.go(`/read/${id}`)).json();
  assert.equal(r.done, true); assert.equal(r.text, "hello"); assert.ok(x.log.includes("DELETE /v1/files/file_1")); assert.equal((await x.go(`/listen/${id}`)).status, 404);
  assert.equal((await x.go("/read", { ...video, body: "x".repeat(1001) })).status, 413);
});
test("copies: a clip is made once, however often it is fetched", async t => {
  const x = await setup(t), { clip } = await (await x.go("/sign", post({ text: "Hello there" }))).json(); for (let i = 0; i < 3; i++) assert.equal(await (await x.go(`/clip/${clip}`)).text(), "video bytes");
  assert.equal(x.log.filter(l => l === "POST /v1/sign/generations").length, 1); assert.equal((await x.go(`/clip/${clip.slice(0, -2)}AA`)).status, 404);
});
test("seal: old, changed and foreign ids do not open", () => {
  let now = 0; const s = createSeal("a", () => now), id = s.pack({ x: 1 }, 1000); assert.equal(s.open(id).x, 1); assert.equal(createSeal("b", () => now).open(id), null); assert.equal(s.open("nonsense"), null); now = 1001; assert.equal(s.open(id), null);
});
