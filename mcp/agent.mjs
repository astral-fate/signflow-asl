#!/usr/bin/env node
// Lets any language model use the SignFlow tools. It works with any service that speaks the OpenAI chat format with tools.
//   MODEL_BASE_URL=https://.../v1 MODEL_API_KEY=... MODEL_NAME=... node mcp/agent.mjs "Your request"
// The tools come from mcp/server.mjs on this computer, or from MCP_URL (for example https://your-site/mcp). Tools that spend Sign-Speak credits ask you first.
import { spawn } from "node:child_process"; import readline from "node:readline"; import { fileURLToPath, pathToFileURL } from "node:url"; import { chat, modelFrom } from "../app/lib/model.mjs";
const HELLO = { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "signflow-agent", version: "1.0.0" } };

/** Connects to an MCP server: { url } on the web, or { env } to start mcp/server.mjs here. */
export async function connect({ url, env = process.env, headers = {} } = {}) {
  let send, close = () => {}, n = 0;
  if (url) send = async (method, params, note) => { const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": HELLO.protocolVersion, ...headers }, body: JSON.stringify({ jsonrpc: "2.0", ...(!note && { id: ++n }), method, params }), signal: AbortSignal.timeout(120_000) }); return note ? null : r.json(); };
  else {
    const p = spawn(process.execPath, [fileURLToPath(new URL("server.mjs", import.meta.url))], { env, stdio: ["pipe", "pipe", "inherit"] }), wait = new Map(); let gone = false;
    readline.createInterface({ input: p.stdout }).on("line", l => { const o = JSON.parse(l); wait.get(o.id)?.(o); wait.delete(o.id); }); p.on("exit", () => { gone = true; for (const f of wait.values()) f({ error: { message: "The tool server stopped" } }); });
    send = (method, params, note) => new Promise(ok => { if (gone) return ok({ error: { message: "The tool server stopped" } }); const m = { jsonrpc: "2.0", ...(!note && { id: ++n }), method, params }; if (note) ok(null); else wait.set(m.id, ok); p.stdin.write(JSON.stringify(m) + "\n"); }); close = () => p.stdin.end();
  }
  const ask = async (method, params = {}) => { const r = await send(method, params); if (r.error) throw new Error(r.error.message); return r.result; };
  const hello = await ask("initialize", HELLO); await send("notifications/initialized", {}, true);
  return { about: hello.instructions || "", tools: (await ask("tools/list")).tools, call: (name, args) => ask("tools/call", { name, arguments: args }), close };
}
// Reading a video or making a clip leaves this computer and costs credits. Checking text that we already have does not.
export const spends = (tool, args) => Boolean(tool?.annotations?.openWorldHint) && !(tool.name === "audit_asl_coverage" && !args?.video);

/** Gives the model a request and the tools, until it answers. approve(name, args) decides on anything that spends credits. */
export async function run({ model, mcp, request, approve = async () => false, steps = 12, timeout = 120_000, wait = 2000 }) {
  const messages = [{ role: "system", content: `You are a helpful assistant with the SignFlow tools. ${mcp.about} Answer in a few short plain sentences.` }, { role: "user", content: request }], calls = [], usage = { in: 0, out: 0 }; let retries = 0;
  const tools = mcp.tools.map(t => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.inputSchema } }));
  for (let i = 0; i < steps; i++) {
    let r; for (let tries = 0; ; tries++) {
      r = await chat(model, { max_tokens: 8000, messages, tools }, timeout);
      if (r.ok || tries === 4 || !(r.status === 429 || r.status >= 500)) break; retries++; await new Promise(k => setTimeout(k, Math.min(65_000, Math.max(+r.headers.get("retry-after") * 1000 || 0, wait * 2 ** tries)))); // wait as long as the service asks
    }
    if (!r.ok) throw new Error(`The model service answered with status ${r.status}`);
    const d = await r.json(), m = d.choices?.[0]?.message; if (!m) throw new Error("The model service sent an empty answer"); usage.in += d.usage?.prompt_tokens || 0; usage.out += d.usage?.completion_tokens || 0;
    if (!m.tool_calls?.length) { const answer = String(m.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim(); return { answer, calls, usage, retries, stopped: answer ? null : "empty answer" }; }
    messages.push(m); // sent back as it came, because some services need their own extra fields
    for (const c of m.tool_calls) {
      const name = c.function?.name, tool = mcp.tools.find(t => t.name === name); let args, out, approved; try { args = JSON.parse(c.function.arguments || "{}"); } catch { args = null; }
      if (!tool) out = { isError: true, content: [{ type: "text", text: `There is no tool called ${name}. The tools are: ${mcp.tools.map(t => t.name).join(", ")}.` }] };
      else if (!args) out = { isError: true, content: [{ type: "text", text: "The arguments were not valid JSON. Please try again." }] };
      else if (spends(tool, args) && !(approved = await approve(name, args))) out = { isError: true, content: [{ type: "text", text: "Not done. The person has not agreed to spend credits on this. Do not try again. Tell them what it would do, and ask." }] };
      else out = await mcp.call(name, args);
      const text = (out.content || []).map(x => x.text || "").join("\n"); calls.push({ tool: name, input: args, ...(approved !== undefined && { approved: Boolean(approved) }), error: Boolean(out.isError), result: out.structuredContent ?? text }); messages.push({ role: "tool", tool_call_id: c.id, content: text });
    }
  }
  return { answer: "", calls, usage, retries, stopped: "too many steps" };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const request = process.argv.slice(2).join(" ").trim(), model = modelFrom(process.env); if (!request || !model.key) { console.error('Set MODEL_BASE_URL, MODEL_API_KEY and MODEL_NAME (or OPENROUTER_API_KEY), then: node mcp/agent.mjs "Your request"'); process.exit(1); }
  const mcp = await connect({ url: process.env.MCP_URL }), rl = readline.createInterface({ input: process.stdin, output: process.stderr });
  const approve = (name, args) => new Promise(ok => { rl.once("close", () => ok(false)); rl.question(`\n${name} uses Sign-Speak credits.\n${JSON.stringify(args)}\nAllow it? (y/n) `, a => ok(/^y(es)?$/i.test(a.trim()))); });
  try { const r = await run({ model, mcp, request, approve }); for (const c of r.calls) console.error(`- ${c.tool}${c.error ? " (not done)" : ""}`); console.log(r.answer || `Stopped: ${r.stopped}`); } catch (e) { console.error(e.message); process.exitCode = 1; } finally { rl.close(); mcp.close(); }
}
