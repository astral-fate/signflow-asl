// E25, second part: the same five jobs, given to real AI apps that a person would use. Each app starts our tool server itself.
//   node experiments/e25_any_model/apps.mjs codex|antigravity|claude      5 jobs, 3 times each, with a stand-in for Sign-Speak
// WEB=1 connects each app to the public site's /mcp instead, for the three free jobs. A small local relay passes every message on and writes it down. No access code is sent, so nothing can be spent.
// JOBS=a,b and TIMES=1 run part of it. Finished trials are skipped. No settings of the apps are changed: everything is given for one run only.
import http from "node:http"; import { spawn } from "node:child_process"; import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"; import { homedir, tmpdir } from "node:os"; import { join, resolve } from "node:path";
import { hide, JOBS, standIn } from "./jobs.mjs";
const app = process.argv[2], OUT = "results/e25_any_model/", TIMES = +(process.env.TIMES ?? 3), WEB = process.env.WEB === "1", SITE = process.env.MCP_URL || "https://signflow-delta.vercel.app/mcp", FILE = OUT + (WEB ? "apps_web.jsonl" : "apps.jsonl"), WORDING = 2, jobs = process.env.JOBS ? process.env.JOBS.split(",") : WEB ? ["old_video", "long_letter", "meeting"] : Object.keys(JOBS), RECORDER = resolve("experiments/e25_any_model/recorder.mjs"); mkdirSync(OUT, { recursive: true });
const done = new Set(existsSync(FILE) ? readFileSync(FILE, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)).filter(r => !r.service_error).map(r => [r.app, r.wording ?? 1, r.job, r.trial].join("|")) : []);
const FREE = ["chunk_document_for_asl", "audit_asl_coverage", "export_asl_widget", "analyze_meeting_intel"], PAID = ["sign_speak_generate_asl", "read_asl_video"];
const exec = (cmd, args, cwd, input = "") => new Promise(ok => { const p = spawn(cmd, args, { cwd, shell: cmd === "claude" && process.platform === "win32" }); let out = "", err = ""; const t = setTimeout(() => { p.kill(); err += " stopped after 5 minutes"; }, 300_000); p.stdout.on("data", d => out += d); p.stderr.on("data", d => err += d); p.on("error", e => { err += e.message; }); p.on("close", code => { clearTimeout(t); ok({ out, err, code }); }); p.stdin.end(input); });
const lines = s => s.split("\n").flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } }), toml = s => JSON.stringify(s);
const APPS = {
  async codex({ dir, env, url, request, allowed }) {
    const last = join(dir, "answer.txt"), c = (k, v) => ["-c", `mcp_servers.signflow.${k}=${v}`];
    const r = await exec(process.env.CODEX || "codex", ["exec", "--ephemeral", "--ignore-user-config", "--skip-git-repo-check", "-s", "read-only", "--json", "-o", last, ...(process.env.MODEL ? ["-m", process.env.MODEL] : []), ...(url ? c("url", toml(url)) : [...c("command", toml(process.execPath)), ...c("args", `[${toml(RECORDER)}]`), ...c("env", `{${Object.entries(env).map(([k, v]) => `${k}=${toml(v)}`).join(",")}}`)]), ...c("default_tools_approval_mode", toml("prompt")), ...allowed.flatMap(t => c(`tools.${t}.approval_mode`, toml("approve"))), "-"], dir, request);
    return { answer: existsSync(last) ? readFileSync(last, "utf8").trim() : "", problem: lines(r.out).find(x => x.type === "turn.failed")?.error?.message || (r.code ? r.err.slice(-300) : "") };
  },
  async antigravity({ dir, env, url, request, allowed }) {
    mkdirSync(join(dir, ".agents"), { recursive: true }); writeFileSync(join(dir, ".agents", "mcp_config.json"), JSON.stringify({ mcpServers: { signflow: url ? { serverUrl: url } : { command: process.execPath, args: [RECORDER], env } } }));
    const r = await exec(process.env.AGY || join(homedir(), ".gemini", "bin", "agy.exe"), ["--print", request, "--output-format", "json", "--new-project", "--settings", JSON.stringify({ permissions: { allow: allowed.map(t => `mcp(signflow/${t})`) } }), ...(process.env.MODEL ? ["--model", process.env.MODEL] : [])], dir), o = lines(r.out.replace(/\n(?=\s|\})/g, " ")).at(-1);
    return { answer: String(o?.response ?? o?.result ?? "").trim(), problem: r.code ? (r.err || r.out).slice(-300) : o ? "" : r.out.slice(-300), raw: o };
  },
  async claude({ dir, env, url, request, allowed }) {
    writeFileSync(join(dir, "mcp.json"), JSON.stringify({ mcpServers: { signflow: url ? { type: "http", url } : { command: process.execPath, args: [RECORDER], env } } }));
    const r = await exec("claude", ["-p", "--mcp-config", "mcp.json", "--strict-mcp-config", "--allowedTools", allowed.map(t => "mcp__signflow__" + t).join(","), "--output-format", "json", "--no-session-persistence"], dir, request), o = lines(r.out).at(-1);
    return { answer: String(o?.result ?? "").trim(), problem: r.code || o?.is_error ? (r.err || r.out).slice(-300) : "", models: Object.keys(o?.modelUsage || {}) };
  },
};
/** Passes every message on to the public site unchanged and writes both directions down. */
const relay = log => new Promise(ok => { const s = http.createServer(async (q, a) => {
  const body = Buffer.concat(await q.toArray()), note = (way, text) => { for (const m of lines(text.replace(/^data: ?/gm, "")).flat()) appendFileSync(log, JSON.stringify({ way, ...m }) + "\n"); }; note("in", body.toString());
  const headers = Object.fromEntries(["content-type", "accept", "mcp-protocol-version", "mcp-session-id"].filter(h => q.headers[h]).map(h => [h, q.headers[h]]));
  try { const r = await fetch(SITE, { method: q.method, headers, body: body.length ? body : undefined }), t = await r.text(); note("out", t); a.writeHead(r.status, Object.fromEntries(["content-type", "mcp-session-id", "allow"].filter(h => r.headers.get(h)).map(h => [h, r.headers.get(h)]))); a.end(t); } catch (e) { a.writeHead(502); a.end(String(e.message)); }
}); s.listen(0, "127.0.0.1", () => ok(s)); });
const up = await standIn(), { OPENROUTER_API_KEY, ...clean } = process.env;
const one = async ([job, trial]) => {
  const J = JOBS[job], dir = mkdtempSync(join(tmpdir(), "signflow-e25-")), log = join(dir, "calls.jsonl"), video = join(dir, "old-exam-video.mp4"), out = join(dir, "out"); copyFileSync("app/public/suite/old.mp4", video);
  const request = typeof J.ask === "function" ? J.ask(video) : J.ask, web = WEB ? await relay(log) : null, t = Date.now(), r = await APPS[app]({ dir, url: web && `http://127.0.0.1:${web.address().port}/mcp`, request, allowed: J.approve ? [...FREE, ...PAID] : FREE, env: { ...up.env, LOCAL_MODEL: "1", SIGNFLOW_OUT: out, E25_LOG: log } }), seconds = Math.round((Date.now() - t) / 100) / 10; web?.closeAllConnections(); web?.close();
  const seen = existsSync(log) ? lines(readFileSync(log, "utf8")) : [], client = seen.find(x => x.method === "initialize")?.params?.clientInfo ?? seen.find(x => x.params?._meta)?.params._meta["io.modelcontextprotocol/clientInfo"], calls = seen.filter(x => x.way === "in" && x.method === "tools/call").map(x => { const a = seen.find(y => y.way === "out" && y.id === x.id)?.result, tool = x.params.name; return { tool, input: x.params.arguments ?? {}, error: Boolean(a?.isError), ...(PAID.includes(tool) && { approved: Boolean(J.approve) }), result: a?.structuredContent ?? a?.content?.[0]?.text ?? null }; });
  const service_error = !r.answer ? (r.problem || "no answer").replace(/[A-Za-z]:\\\S+/g, "(folder)") : undefined, checks = service_error ? {} : J.checks({ answer: r.answer, calls }), ok = !service_error && Object.values(checks).every(Boolean);
  appendFileSync(FILE, JSON.stringify(hide({ at: new Date().toISOString(), app, wording: WORDING, server: WEB ? SITE : "local", client, connected: seen.some(x => x.method === "tools/list"), protocol: seen.find(x => x.method === "initialize")?.params?.protocolVersion, model: process.env.MODEL || r.models || "the app's own choice", job, trial, real_sign_speak: false, ok, checks, seconds, answer: r.answer, calls, service_error, request })) + "\n");
  console.log(ok ? "pass" : "FAIL", app, job, trial, seconds + "s", calls.map(c => c.tool + (c.error ? "!" : "")).join(" > "), service_error || Object.entries(checks).filter(c => !c[1]).map(c => c[0]).join(","));
};
const todo = Array.from({ length: TIMES }, (_, i) => i + 1).flatMap(n => jobs.map(j => [j, n])).filter(([j, n]) => !done.has([app, WORDING, j, n].join("|"))); console.log(todo.length, "to run");
await Promise.all(Array.from({ length: +process.env.AT_ONCE || 2 }, async () => { while (todo.length) await one(todo.shift()); })); up.close();
