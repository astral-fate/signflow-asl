import test from "node:test"; import assert from "node:assert/strict"; import http from "node:http"; import { parts } from "../extension/parts.js"; import { readFileSync } from "node:fs"; import { createAsk, pickLines } from "../app/lib/ask.mjs"; import { pickPoints } from "../app/lib/recap.mjs"; import { createApp } from "../app/server.mjs"; import { Budget } from "../app/lib/budget.mjs";
const listen = s => new Promise(r => s.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${s.address().port}`)));
test("page: sentences keep their place in the text, and times and titles do not split them", () => {
  const raw = "\n  Ask Dr. Lee by 3:30 p.m. on Friday.  Bring\n a pen! It ends at 5 p.m. Then we eat. ", p = parts(raw); assert.deepEqual(p.map(x => x.text), ["Ask Dr. Lee by 3:30 p.m. on Friday.", "Bring a pen!", "It ends at 5 p.m.", "Then we eat."]);
  for (const x of p) assert.equal(raw.slice(x.at, x.end).replace(/\s+/g, " "), x.text);
});
test("page: very long sentences are cut but nothing is lost, even without spaces", () => { for (const raw of ["One thing, and another thing ".repeat(60).trim() + ".", "x".repeat(1300)]) { const p = parts(raw); assert.ok(p.every(x => x.text.length <= 400)); assert.equal(p.map(x => x.text).join("").replace(/\s/g, ""), raw.replace(/\s/g, "")); } assert.deepEqual(parts(" \n . "), []); });
test("ask: only real sentence numbers survive", () => { assert.deepEqual(pickLines([3, 1, 1, 0, 9, -2, "2", 1.5], 4), [0, 2]); assert.deepEqual(pickLines([1, 2, 3, 4], 9), [0, 1, 2]); assert.deepEqual(pickLines("all", 3), []); });
test("ask: the model sees numbered sentences and its numbers come back from 0", async t => {
  let sent; const up = http.createServer(async (q, s) => { let b = ""; for await (const c of q) b += c; sent = JSON.parse(b); s.end(JSON.stringify({ choices: [{ message: { content: '{"lines":[2]}' } }] })); }), url = await listen(up); t.after(() => { up.closeAllConnections(); up.close(); });
  assert.deepEqual(await createAsk({ key: "k", url })({ question: "When?", sentences: ["Hello.", "It is on Friday."] }), [1]); assert.match(sent.messages[1].content, /2\. It is on Friday\./);
});
test("ask: bad input, a missing code and a failed model are refused in plain words", async t => {
  const make = async o => { const app = createApp({ key: "k", budget: new Budget({ total: 5, perVisitor: 5 }), embed: async () => [], ...o }), base = await listen(app); t.after(() => { app.closeAllConnections(); app.close(); }); return b => fetch(base + "/api/ask", { method: "POST", body: JSON.stringify(b) }); }, good = { question: "When?", sentences: ["It is on Friday."] };
  const ok = await make({ ask: async () => [0] }); assert.deepEqual(await (await ok(good)).json(), { lines: [0] }); for (const b of [{}, { ...good, question: " " }, { ...good, question: "x".repeat(501) }, { ...good, sentences: [] }, { ...good, sentences: [5] }, { ...good, sentences: Array(401).fill("a") }, { ...good, sentences: ["x".repeat(601)] }]) assert.equal((await ok(b)).status, 400);
  assert.equal((await (await make({ accessCode: "c", ask: async () => [0] }))(good)).status, 401); const bad = await (await make({}))(good); assert.equal(bad.status, 502); assert.match((await bad.json()).error.message, /could not search/);
});
test("camera: an invented caption credit never shows as the live draft, and a long draft cannot stretch the picture", async () => {
  globalThis.location ??= new URL("http://localhost/"); const { tidy } = await import("../app/public/sign.js");
  for (const d of ["Captioned by aslcaptions.com", "captioned by someone", "", undefined]) assert.equal(tidy(d), "Sign now"); for (const d of ["I can start on March 3.", "I need captions."]) assert.equal(tidy(d), d);
  assert.match(readFileSync("app/public/flow.css", "utf8"), /\.stage\{[^}]*grid-template-columns:minmax\(0,1fr\)/);
});
test("key points: only real line numbers are kept, and bad input, a missing code and a failed model are refused", async t => {
  assert.deepEqual(pickPoints({ main: [3, 1, 1, 9, 0, "2"], decisions: "x", todo: [2] }, 3), { main: [0, 2], decisions: [], todo: [1], questions: [] }); assert.deepEqual(pickPoints(null, 3).main, []);
  const make = async o => { const app = createApp({ key: "k", budget: new Budget({ total: 5, perVisitor: 5 }), embed: async () => [], ...o }), base = await listen(app); t.after(() => { app.closeAllConnections(); app.close(); }); return b => fetch(base + "/api/recap", { method: "POST", body: JSON.stringify(b) }); }, good = { lines: [{ text: "We start on Friday.", signed: true }] };
  let seen; const ok = await make({ recap: async l => { seen = l; return pickPoints({ main: [1] }, 1); } }); assert.deepEqual((await (await ok(good)).json()).main, [0]); assert.deepEqual(seen, good.lines); for (const b of [{}, { lines: [] }, { lines: [{ text: " " }] }, { lines: [null] }, { lines: Array(401).fill(good.lines[0]) }, { lines: [{ text: "x".repeat(601) }] }]) assert.equal((await ok(b)).status, 400);
  assert.equal((await (await make({ accessCode: "c", recap: async () => ({}) }))(good)).status, 401); assert.equal((await (await make({}))(good)).status, 502);
});
import { differ } from "../app/public/details.js";
test("check: the draft and the final words are compared on days, times, numbers and not", () => {
  assert.deepEqual(differ("I can not start on March 3", "I can start on March 3."), ["not"]); assert.deepEqual(differ("I don't want that job", "I want that job."), ["not"]);
  assert.deepEqual(differ("Meet on Tuesday at 3:30", "Meet on Tuesday at 2:30."), ["3:30", "2:30"]); assert.deepEqual(differ("I led a team of five people", "I led a team of 5 people."), []); assert.deepEqual(differ("I never said no to them", "I did not say no to them."), []);
  assert.deepEqual(differ("See you at three pm Friday", "See you at 3 p.m. Friday."), []); assert.deepEqual(differ("See you at three p.m. Friday", "See you at 3pm Friday."), []);
});
test("check: a draft that stopped early does not warn about words it had not reached, and no draft warns about nothing", () => {
  assert.deepEqual(differ("My name is", "My name is Sara and I can start on Monday."), []); assert.deepEqual(differ("I start Tuesday", "I start Monday, after I finish my old job in the city."), ["Tuesday"]); assert.deepEqual(differ("", "I do not agree."), []);
});
