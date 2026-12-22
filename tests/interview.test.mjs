import test from "node:test"; import assert from "node:assert/strict"; import http from "node:http"; import { risky, merge } from "../app/public/risky.js"; import { createFlag, clean } from "../app/lib/flag.mjs"; import { createApp } from "../app/server.mjs"; import { Budget } from "../app/lib/budget.mjs";
const k = (t, n) => risky(t, n).map(d => `${d.kind}:${d.text}`), listen = s => new Promise(r => s.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${s.address().port}`)));
test("risky: numbers, dates, times, names and 'not'", () => {
  assert.deepEqual(k("I led a team of 5 for 3 years."), ["number:5", "number:3"]);
  assert.deepEqual(k("I can start on March 3. I do not want to work at night."), ["date:March 3", "not:not"]);
  assert.deepEqual(k("My name is Sara. I'm a software engineer in Boston."), ["name:Sara", "name:Boston"]);
  assert.deepEqual(k("We had twenty five people and 3 million users in 2021."), ["number:twenty five", "number:3 million", "number:2021"]);
  assert.deepEqual(k("It ran in the 1990s."), ["number:1990s"]);
  assert.deepEqual(k("We may march on, and nobody left."), ["not:nobody"]); assert.deepEqual(k("It grew 40% on Tuesday at 2:30 p.m."), ["number:40%", "day:Tuesday", "time:2:30 p.m."]);
});
test("risky: listed names are found anywhere, in any case, and odd characters are safe", () => { assert.deepEqual(k("Kubernetes was hard. I like c++ too.", ["kubernetes", "C++", " "]), ["name:Kubernetes", "name:c++"]); assert.deepEqual(k(""), []); assert.deepEqual(k("I like it."), []); });
test("risky: every mark is where it says it is", () => { const t = "In May I didn't lead two teams at Acme, Sara did, twice."; for (const d of risky(t)) assert.equal(t.slice(d.at, d.at + d.text.length), d.text); });
test("merge: a model flag never replaces a longer rule", () => { const t = "I start on March 3 at night"; assert.deepEqual(merge([...risky(t), { kind: "odd", text: "March", at: 11 }], t).map(d => d.text), ["March 3"]); const u = "It took three years"; assert.deepEqual(merge([...risky(u), { kind: "odd", text: u, at: 0 }], u).map(d => d.text), ["three"]); });
test("flag: invented, whole-answer and malformed phrases are dropped", () => { assert.deepEqual(clean([{ phrase: "sick bus", why: "x" }, { phrase: "nephew", why: "y" }, null, { phrase: "My nephew was very ill today" }], "My nephew was very ill today, sadly").map(f => f.text), ["nephew"]); assert.deepEqual(clean("no", "a b"), []); });
test("flag: slow, broken or missing model means rules only", async t => {
  const up = http.createServer((q, s) => { if (q.url === "/slow") return; s.end("not json"); }), base = await listen(up); t.after(() => { up.closeAllConnections(); up.close(); });
  for (const o of [{ key: "x", url: base + "/slow", timeout: 50 }, { key: "x", url: base + "/bad" }, {}]) assert.deepEqual(await createFlag(o)({ text: "a b" }), { flags: [], checked: false });
});
async function setup(t, { total = 5, voice = 200 } = {}) {
  const log = [], up = http.createServer(async (q, s) => { let b = ""; for await (const c of q) b += c; log.push([q.url, b]); s.writeHead(voice, { "Content-Type": voice === 200 ? "audio/mpeg" : "application/json" }); s.end(voice === 200 ? "mp3" : "{}"); });
  const api = await listen(up) + "/v1", budget = new Budget({ total, perVisitor: 5 }), app = createApp({ key: "k", api, budget, embed: async () => [], flag: async o => ({ flags: clean([{ phrase: "nephew", why: "odd" }], o.text), checked: true }) }), base = await listen(app);
  t.after(() => { for (const x of [app, up]) { x.closeAllConnections(); x.close(); } }); return { log, budget, post: (p, o) => fetch(base + p, { method: "POST", body: typeof o === "string" ? o : JSON.stringify(o) }) };
}
test("voice: returns audio, charges for it, and offers two voices", async t => {
  const x = await setup(t), r = await x.post("/api/voice", { text: "I led a team of five.", voice: "default-male" }); assert.equal(r.headers.get("content-type"), "audio/mpeg"); assert.equal(await r.text(), "mp3"); assert.ok(x.budget.spent > 0 && x.budget.spent < 0.02);
  assert.deepEqual(JSON.parse(x.log[0][1]), { input: "I led a team of five.", voice: "default-male" }); await x.post("/api/voice", { text: "Hi", voice: "../x" }); assert.equal(JSON.parse(x.log[1][1]).voice, "default-female");
});
test("voice and flag: bad input, no credit and failures are refused, and a failure is not charged", async t => {
  const x = await setup(t); for (const p of ["voice", "flag"]) { for (const o of ["", "{", {}, { text: " " }, { text: 5 }]) assert.equal((await x.post("/api/" + p, o)).status, 400); assert.equal((await x.post("/api/" + p, { text: "x".repeat(1201) })).status, 413); }
  const poor = await setup(t, { total: 0 }); assert.equal((await poor.post("/api/voice", { text: "Hi" })).status, 429); const down = await setup(t, { voice: 500 }); assert.equal((await down.post("/api/voice", { text: "Hi" })).status, 502); assert.equal(down.budget.spent, 0);
});
test("flag: returns marks for the page", async t => { const x = await setup(t), r = await (await x.post("/api/flag", { text: "My nephew was ill.", question: "Why?", job: "nurse" })).json(); assert.deepEqual(r, { flags: [{ text: "nephew", why: "odd", kind: "odd", at: 3 }], checked: true }); });
