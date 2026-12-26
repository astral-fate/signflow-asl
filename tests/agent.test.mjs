import test from "node:test"; import assert from "node:assert/strict"; import http from "node:http"; import { chat, complete, modelFrom, parseJson, shaped } from "../app/lib/model.mjs"; import { createAsk } from "../app/lib/ask.mjs"; import { connect, run, spends } from "../mcp/agent.mjs"; import { createApp } from "../app/server.mjs"; import { Budget } from "../app/lib/budget.mjs";
const listen = s => new Promise(r => s.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${s.address().port}`)));
async function service(t, answers) { // stands in for any model service: gives the listed answers in order
  const got = [], up = http.createServer(async (q, s) => { let b = ""; for await (const c of q) b += c; got.push({ url: q.url, key: q.headers.authorization, body: JSON.parse(b) }); const a = answers[Math.min(got.length, answers.length) - 1]; s.writeHead(a.status || 200, { "Content-Type": "application/json" }); s.end(JSON.stringify(a.status ? {} : { choices: [{ finish_reason: a.why || "stop", message: a }], usage: { prompt_tokens: 10, completion_tokens: 2 } })); });
  const base = await listen(up); t.after(() => { up.closeAllConnections(); up.close(); }); return { got, model: modelFrom({ MODEL_BASE_URL: base + "/v1/", MODEL_API_KEY: "k", MODEL_NAME: "any" }) };
}
const call = (name, args, id = "c1") => ({ role: "assistant", content: null, tool_calls: [{ id, type: "function", function: { name, arguments: typeof args === "string" ? args : JSON.stringify(args) } }] }), say = content => ({ role: "assistant", content });
const PAID = { name: "sign_speak_generate_asl", description: "", inputSchema: { type: "object" }, annotations: { openWorldHint: true } }, FREE = { name: "chunk_document_for_asl", description: "", inputSchema: { type: "object" }, annotations: {} };
const tools = () => { const done = []; return { done, about: "", tools: [PAID, FREE], call: async (n, a) => { done.push([n, a]); return { content: [{ type: "text", text: "ok" }], structuredContent: { ok: true } }; } }; };

test("model: OpenRouter unless another service is set, and its key never goes elsewhere", () => {
  const a = modelFrom({ OPENROUTER_API_KEY: "or" }); assert.equal(new URL(a.url).hostname, "openrouter.ai"); assert.equal(a.key, "or"); assert.ok(a.model);
  const b = modelFrom({ OPENROUTER_API_KEY: "or", MODEL_BASE_URL: "https://models.example/v1", MODEL_NAME: "m" }); assert.equal(b.url, "https://models.example/v1/chat/completions"); assert.equal(b.key, "");
  assert.equal(modelFrom({ MODEL_BASE_URL: "http://localhost:11434/v1", MODEL_NAME: "m" }).key, "none"); assert.throws(() => modelFrom({ MODEL_BASE_URL: "http://models.example/v1", MODEL_NAME: "m" }), /https/); assert.throws(() => modelFrom({ MODEL_BASE_URL: "https://models.example/v1" }), /MODEL_NAME/);
});
test("model: another service gets a plain request, and answers in several forms are read", async t => {
  const x = await service(t, [say('```json\n{"lines":[2]}\n```'), { ...say(null), why: "length" }]), ask = createAsk({ ...x.model }), sentences = ["The class is on Monday.", "It costs $5."];
  assert.deepEqual(await ask({ question: "How much?", sentences }), [1]); const b = x.got[0].body; assert.equal(x.got[0].url, "/v1/chat/completions"); assert.equal(x.got[0].key, "Bearer k"); assert.equal(b.model, "any"); assert.ok(!("provider" in b) && !("reasoning" in b)); assert.match(b.messages[0].content, /"lines"/);
  await assert.rejects(complete({ ...x.model, timeout: 2000, system: "s", name: "n", schema: {}, content: "c" }), /ran out of room/);
  assert.deepEqual(parseJson('<think>{"a":0}</think> {"a":1}'), { a: 1 }); assert.throws(() => parseJson("no idea"), /JSON/); assert.throws(() => parseJson(null), /JSON/);
});
test("model: only OpenRouter is sent its own settings, and thinking is off unless asked for", async t => {
  const o = shaped({ system: "s", name: "n", schema: {}, content: "c" }); assert.equal(o.provider.data_collection, "deny"); assert.equal(o.reasoning.effort, "low"); assert.equal(o.messages[0].content, "s"); assert.equal(shaped({ url: "https://models.example/v1", system: "s", name: "n", schema: {}, content: "c" }).provider, undefined);
  const x = await service(t, [say("a"), say("b"), { status: 400 }, say("c"), say("d")]); await chat(x.model, {}, 2000); await chat({ ...x.model, thinking: true }, {}, 2000); assert.equal((await chat(x.model, {}, 2000)).status, 200); await chat(x.model, {}, 2000); assert.deepEqual(x.got.map(g => g.body.reasoning_effort), ["none", undefined, "none", undefined, undefined]);
});
test("agent: nothing that spends credits runs without a yes", async t => {
  assert.equal(spends(PAID, {}), true); assert.equal(spends(FREE, {}), false); const audit = { name: "audit_asl_coverage", annotations: { openWorldHint: true } }; assert.equal(spends(audit, { moments: [] }), false); assert.equal(spends(audit, { video: "a.mp4" }), true);
  const x = await service(t, [call(PAID.name, { text: "Hi" }), say("May I?")]), m = tools(), r = await run({ model: x.model, mcp: m, request: "Make a clip" }); assert.equal(m.done.length, 0); assert.equal(r.answer, "May I?"); assert.equal(r.calls[0].approved, false); assert.match(x.got[1].body.messages.at(-1).content, /not agreed/);
  const y = await service(t, [call(PAID.name, { text: "Hi" }), say("Done")]), n = tools(), asked = []; await run({ model: y.model, mcp: n, request: "Make a clip", approve: async (...a) => { asked.push(a); return true; } }); assert.deepEqual(asked, [[PAID.name, { text: "Hi" }]]); assert.equal(n.done.length, 1);
});
test("agent: invented tools and broken arguments go back to the model as words", async t => {
  const x = await service(t, [call("example_function_name", {}), call(FREE.name, "{oops"), call(FREE.name, { text: "Hi" }), say("Done")]), m = tools(), r = await run({ model: x.model, mcp: m, request: "Split" }); assert.deepEqual(r.calls.map(c => c.error), [true, true, false]); assert.equal(m.done.length, 1); assert.equal(r.answer, "Done"); assert.deepEqual(r.usage, { in: 40, out: 8 });
});
test("agent: a busy service is tried again, a refusal is not, and it never runs forever", async t => {
  const x = await service(t, [{ status: 429 }, { status: 503 }, say("Hi")]), r = await run({ model: x.model, mcp: tools(), request: "Hi", wait: 1 }); assert.equal(r.answer, "Hi"); assert.equal(r.retries, 2);
  const y = await service(t, [{ status: 401 }]); await assert.rejects(run({ model: y.model, mcp: tools(), request: "Hi", wait: 1 }), /401/); assert.equal(y.got.length, 1);
  const z = await service(t, [call(FREE.name, {})]); assert.equal((await run({ model: z.model, mcp: tools(), request: "Hi", steps: 3 })).stopped, "too many steps"); assert.equal(z.got.length, 3);
});
test("agent: the real tools work on this computer and by web", async t => {
  const app = createApp({ key: "", budget: new Budget({ total: 0, perVisitor: 0 }), embed: async () => { throw new Error("off"); } }), base = await listen(app); t.after(() => { app.closeAllConnections(); app.close(); }); const env = { ...process.env, LOCAL_MODEL: "", OPENROUTER_API_KEY: "", SIGN_SPEAK_API_KEY: "" };
  for (const [where, count] of [[{ url: base + "/mcp" }, 5], [{ env }, 6]]) { const mcp = await connect(where), x = await service(t, [call(FREE.name, { text: "The exam is on Friday. Bring a pen." }), say("Two sentences.")]); try { assert.equal(mcp.tools.length, count); const r = await run({ model: x.model, mcp, request: "Split it" }); assert.equal(r.calls[0].error, false); assert.match(JSON.stringify(r.calls[0].result), /Friday/); assert.equal(x.got[0].body.tools.length, count); } finally { mcp.close(); } }
});
