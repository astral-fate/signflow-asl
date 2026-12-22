#!/usr/bin/env node
// SignFlow MCP server: five tools over stdio, no dependencies. Works with any MCP client.
// Only sign_speak_generate_asl calls Sign-Speak, and it spends the credits of the key you give it. The rest runs on this computer.
import readline from "node:readline";
import { chunkDocument, detectFactDrift, buildWidgetHtml, SAMPLE_BUNDLE } from "../app/lib/suite.mjs";
import { analyzeMeeting, SAMPLE_MEETING } from "../app/lib/intel.mjs";
import { split } from "../app/lib/check.mjs";
import { pathToFileURL } from "node:url";

const SERVER_INFO = { name: "signflow-mcp", version: "1.0.0" };
const API_BASE = process.env.SIGN_SPEAK_BASE_URL || "https://api.sign-speak.com/v1";
const API_KEY = process.env.SIGN_SPEAK_API_KEY || "";

const TOOLS = [
  {
    name: "chunk_document_for_asl",
    description: "Split document text into sections short enough to sign, and list the facts to double-check in each: times, dates, days, numbers and \"not\".",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string", description: "Document or PDF text to chunk. Omit to use the built-in sample syllabus." },
        maxChars: { type: "number", description: "Maximum characters per signing section (default 320)." },
      },
    },
  },
  {
    name: "audit_asl_coverage",
    description: "Compare an English document with the timed English reading of its ASL video. Flags sentences that seem unsigned and facts that differ. Matches on shared words, so it is rougher than the web app, which matches on meaning. A person must confirm every flag.",
    inputSchema: {
      type: "object",
      required: ["page", "moments"],
      properties: {
        page: { type: "string", description: "Current English document/page text." },
        moments: {
          type: "array",
          description: "Timed ASL transcript segments from Sign-Speak POST /v1/sign/translations.",
          items: {
            type: "object",
            required: ["start", "end", "text"],
            properties: {
              start: { type: "number" },
              end: { type: "number" },
              text: { type: "string" },
            },
          },
        },
      },
    },
  },
  {
    name: "export_asl_widget",
    description: "Make one self-contained HTML page with the English text and a list of key facts for each section, with space for ASL videos.",
    inputSchema: {
      type: "object",
      required: ["title", "text"],
      properties: {
        title: { type: "string" },
        text: { type: "string" },
      },
    },
  },
  {
    name: "analyze_meeting_intel",
    description: "Report on a meeting between Deaf and hearing people: who spoke or signed for how long, who was talked over, pauses, and signed lines whose English should be checked. Turns can carry face signals from 0 to 1 (nmm).",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        turns: { type: "array", description: "Array of meeting turns. Omit to analyze the built-in mixed Deaf-hearing sample meeting." },
      },
    },
  },
  {
    name: "sign_speak_generate_asl",
    description: "Ask Sign-Speak to sign up to 500 characters of English with an avatar. Spends credits. Without SIGN_SPEAK_API_KEY it only shows the request it would send.",
    inputSchema: {
      type: "object",
      required: ["text"],
      properties: {
        text: { type: "string", description: "English text to render in ASL (<= 500 chars recommended per clip)." },
        model: { type: "string", description: "Avatar model (default slg.3.md)." },
      },
    },
  },
];

function simpleMatchAudit(page, moments) {
  const lines = split(page);
  const toks = s => new Set(String(s).toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(w => w.length > 2));
  const rows = lines.map(line => {
    const a = toks(line);
    let best = null;
    let bestScore = 0;
    for (const m of moments) {
      const b = toks(m.text);
      const inter = [...a].filter(w => b.has(w)).length;
      const score = inter / Math.max(1, Math.min(a.size, b.size));
      if (score > bestScore) { bestScore = score; best = m; }
    }
    if (!best || bestScore < 0.35) return { text: line, status: "missing", moment: null, factIssues: [] };
    const factIssues = detectFactDrift(line, best.text);
    return {
      text: line,
      status: factIssues.length ? "fact_drift" : "signed",
      moment: best,
      factIssues,
    };
  });
  const count = st => rows.filter(r => r.status === st).length;
  return {
    ok: count("missing") === 0 && count("fact_drift") === 0,
    summary: { signed: count("signed"), factDrift: count("fact_drift"), missing: count("missing") },
    rows,
  };
}

export async function handleRpc(msg) {
  const { id, method, params = {} } = msg;
  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        serverInfo: SERVER_INFO,
        capabilities: { tools: {} },
      },
    };
  }
  if (id === undefined || id === null) return null; // a notification gets no answer
  if (method === "ping") return { jsonrpc: "2.0", id, result: {} };
  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  }
  if (method === "tools/call") {
    const name = params.name;
    const args = params.arguments || {};
    const fail = text => ({ jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text }] } }), text = v => typeof v === "string" && v.trim();
    const tool = TOOLS.find(t => t.name === name), missing = tool?.inputSchema.required?.filter(k => args[k] === undefined || args[k] === "");
    if (missing?.length) return fail(`Missing: ${missing.join(", ")}`);
    if (name === "audit_asl_coverage" && (!text(args.page) || !Array.isArray(args.moments) || args.moments.some(m => !text(m?.text)))) return fail("page must be text, and every moment needs text");
    let payload;
    if (name === "chunk_document_for_asl") {
      const text = args.text || SAMPLE_BUNDLE.documentText;
      payload = { sections: chunkDocument(text, { maxChars: args.maxChars || 320 }) };
    } else if (name === "audit_asl_coverage") {
      payload = simpleMatchAudit(args.page, args.moments || []);
    } else if (name === "export_asl_widget") {
      const sections = chunkDocument(args.text);
      payload = { html: buildWidgetHtml({ title: args.title, sections }), sectionCount: sections.length };
    } else if (name === "analyze_meeting_intel") {
      const turns = Array.isArray(args.turns) && args.turns.length ? args.turns : SAMPLE_MEETING.turns;
      payload = analyzeMeeting({ title: args.title || SAMPLE_MEETING.title, turns });
    } else if (name === "sign_speak_generate_asl") {
      const body = { model: args.model || "slg.3.md", input: { text: String(args.text) } };
      if (body.input.text.length > 500) return fail("Please keep the text under 500 characters.");
      if (!API_KEY) {
        payload = { dryRun: true, endpoint: `${API_BASE}/sign/generations`, request: body, note: "Set SIGN_SPEAK_API_KEY to execute live." };
      } else {
        const res = await fetch(`${API_BASE}/sign/generations`, {
          method: "POST",
          headers: { Authorization: `Bearer ${API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(30_000),
        });
        payload = { status: res.status, response: await res.json().catch(() => ({})), next: `Poll GET ${API_BASE}/sign/generations/{id} until status is completed` };
      }
    } else {
      return { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${name}` } };
    }
    return {
      jsonrpc: "2.0",
      id,
      result: { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }] },
    };
  }
  return { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown method: ${method}` } };
}

// Start stdio loop only when invoked directly
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", async line => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg; try { msg = JSON.parse(trimmed); } catch { return process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n"); }
    try {
      const reply = await handleRpc(msg);
      if (reply) process.stdout.write(JSON.stringify(reply) + "\n");
    } catch (err) {
      process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id ?? null, error: { code: -32603, message: String(err.message || err) } }) + "\n");
    }
  });
}
