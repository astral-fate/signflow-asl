// The SignFlow tools for AI assistants (Model Context Protocol). One set of tools, two ways in: mcp/server.mjs on a person's own
// computer, and POST /mcp on the web server. Each passes in what it can do; a tool that needs more than that is not listed.
// Speaks the 2026-07-28 protocol, where every request stands alone, and the older ones that start with "initialize".
import { auditDocument, buildWidgetHtml, chunkDocument, detectFactDrift, SAMPLE_BUNDLE } from "./suite.mjs"; import { analyzeMeeting, SAMPLE_MEETING } from "./intel.mjs"; import { split } from "./check.mjs";
export const MODERN = "2026-07-28", OLDER = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"], VERSIONS = [MODERN, ...OLDER], MAX_SIGN = 500;
const INFO = { name: "signflow-mcp", title: "SignFlow", version: "2.0.0" }, META = "io.modelcontextprotocol/";
const INSTRUCTIONS = "SignFlow turns readings into lessons in American Sign Language (ASL). To make a lesson: chunk_document_for_asl, then sign_speak_generate_asl for each section, then write a few short practice questions whose answers are in the reading, make a clip for each, and put it all in one page with export_asl_widget. Show the teacher the questions and answers to check. Before signing or reading video, tell the person that it uses Sign-Speak credits and get their yes. If they already said yes or gave a limit in their request, that is their yes: go ahead and do not ask again. Splitting text, comparing text that you already have, meeting reports and saving a page are free and need no yes. AI signing and sign reading make mistakes: call every flag a line for a person to check, never a proven error. Suggest that a fluent signer checks the result. Do not say that a document meets a law or that this replaces an interpreter.";
class Rpc extends Error { constructor(code, message, status = 400, data) { super(message); Object.assign(this, { code, status, data }); } }
class Bad extends Error {} // a wrong argument: the assistant is told in words, so it can try again

const str = (description, more) => ({ type: "string", description, ...more }), arr = (description, items) => ({ type: "array", description, items }), obj = (properties, required = []) => ({ type: "object", properties, ...(required.length && { required }) });
const MOMENT = obj({ start: { type: "number" }, end: { type: "number" }, text: { type: "string" } }, ["start", "end", "text"]), FREE = { readOnlyHint: true, openWorldHint: false }, PAID = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true };
const AGREE = { type: "boolean", description: "Set to true only after the person confirms that everyone in the video agrees to it going to Sign-Speak, whose terms allow it to improve its models with uploads." };
const text = (v, name, max = 40_000) => { if (typeof v !== "string" || !v.trim()) throw new Bad(`${name} must be text.`); if (v.length > max) throw new Bad(`${name} must be under ${max.toLocaleString("en")} characters.`); return v.trim(); };
const agreed = a => { if (a.everyone_agrees !== true) throw new Bad("Ask first: does everyone in the video agree that it goes to Sign-Speak to be read? Its terms allow it to improve its models with uploads. Then call again with everyone_agrees set to true."); };
const facts = t => t.flatMap(x => x.text ? detectFactDrift(x.text, "").flatMap(i => i.expected) : []);

/** Used when no sentence model is available: a sentence counts as signed when it shares enough words with a moment. */
export function wordAudit(page, moments) {
  const toks = s => new Set(String(s).toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(w => w.length > 2));
  const rows = split(page).map(line => {
    const a = toks(line); let best = null, top = 0;
    for (const m of moments) { const b = toks(m.text), score = [...a].filter(w => b.has(w)).length / Math.max(1, Math.min(a.size, b.size)); if (score > top) { top = score; best = m; } }
    if (!best || top < 0.35) return { text: line, status: "missing", moment: null, factIssues: [] };
    const factIssues = detectFactDrift(line, best.text); return { text: line, status: factIssues.length ? "fact_drift" : "signed", moment: best, factIssues };
  }), n = s => rows.filter(r => r.status === s).length;
  return { ok: !n("missing") && !n("fact_drift"), summary: { signed: n("signed"), changed: 0, missing: n("missing"), factDrift: n("fact_drift") }, rows };
}

/**
 * embed(texts): sentence vectors, for matching by meaning. sign(text): makes a clip and says where it is. read(path): timed English for a video file.
 * save(name, data): writes a file and returns its path. video(path): a clip as a data: address. All are optional.
 */
export function createMcp({ embed, sign, read, save, video } = {}) {
  const TOOLS = [
    { name: "chunk_document_for_asl", title: "Split a document for signing", annotations: FREE, description: "Split document text into sections short enough to sign, and list the facts to double-check in each: times, dates, days, numbers and \"not\". Free.",
      inputSchema: obj({ text: str("The document's text. Leave out to try a made-up sample."), maxChars: { type: "number", description: "Most characters in a section, 80 to 500 (320 if left out)." } }),
      run: a => { const t = a.text === undefined ? SAMPLE_BUNDLE.documentText : text(a.text, "text"); return { sample: a.text === undefined || undefined, sections: chunkDocument(t, { maxChars: Math.min(MAX_SIGN, Math.max(80, Number(a.maxChars) || 320)) }).map(({ videoUrl, ...s }) => s) }; } },
    { name: "audit_asl_coverage", title: "Check an ASL video against a page", annotations: read ? PAID : FREE,
      description: `Compare an English page with the ASL video made for it. Finds sentences that seem unsigned, and dates, times, numbers or a "not" that differ. Give the timed English in moments${read ? ", or the path of the video, which uses Sign-Speak credits" : ""}. Some flags are wrong and some mistakes are missed, so a person must look at the video.`,
      inputSchema: obj({ page: str("The page's English text as it is now."), before: str("The page's text when the video was made, if known. Makes changed lines much easier to find."), moments: arr("What the video says, in English, with times in seconds.", MOMENT), ...(read && { video: str("Path of an MP4 or WebM on this computer, up to 2 minutes and 30 MB. Use instead of moments."), everyone_agrees: AGREE }) }, read ? ["page"] : ["page", "moments"]),
      run: async a => {
        const page = text(a.page, "page"), before = a.before === undefined ? undefined : text(a.before, "before"); let moments = a.moments, spent;
        if (read && a.video !== undefined && !moments) { agreed(a); ({ moments, credits_used: spent } = await read(text(a.video, "video", 1000))); if (!moments.length) throw new Bad("No signing could be read in that video."); }
        if (!Array.isArray(moments) || !moments.length || moments.some(m => typeof m?.text !== "string" || !m.text.trim() || m.text.length > 1000 || !Number.isFinite(m.start) || !Number.isFinite(m.end))) throw new Bad(`moments must be a list, and each needs start, end and text.${read ? " Or give the path of the video." : ""}`);
        const lines = split(page); if (lines.length + moments.length > 120 || lines.some(l => l.length > 1000)) throw new Bad("That is too long to check in one go. Please split it."); moments = moments.map(({ start, end, text }) => ({ start, end, text }));
        let r, by = "meaning"; if (embed) try { r = await auditDocument({ page, before, moments, embed }); } catch (e) { console.error("sentence model failed:", e.message); } if (!r) { r = wordAudit(page, moments); by = "shared words"; }
        return { note: "Every flag needs a person to look. Not every mistake is caught.", matched_by: by, ...(by !== "meaning" && { limits: "The sentence model is off, so this is a rough check. It can miss lines that were signed in other words." + (before ? " The earlier text was not used." : "") }), ...r, ...(spent !== undefined && { read_from_video: moments, credits_used: spent }) };
      } },
    read && { name: "read_asl_video", title: "Read an ASL video", annotations: PAID, description: "Turn an ASL video on this computer into timed English with Sign-Speak IRIS 5. Uses credits, about 0.5 for each minute. The reading can be wrong while looking certain, so a signer should check it.",
      inputSchema: obj({ video: str("Path of an MP4 or WebM, up to 2 minutes and 30 MB."), everyone_agrees: AGREE }, ["video", "everyone_agrees"]),
      run: async a => { const path = text(a.video, "video", 1000); agreed(a); const r = await read(path); return { note: "A draft made by AI. Ask a signer to check it before anyone relies on it.", ...r, check_first: [...new Set(facts(r.moments))] }; } },
    { name: "sign_speak_generate_asl", title: "Make an ASL clip", annotations: PAID, description: `Have a Sign-Speak avatar sign up to ${MAX_SIGN} characters of English, and get the video. Uses credits, about 1.6 for each minute of signing, so ask the person first, unless they already said yes.`,
      inputSchema: obj({ text: str(`The English to sign, up to ${MAX_SIGN} characters. For more, use chunk_document_for_asl first.`, { maxLength: MAX_SIGN }) }, ["text"]),
      run: async a => { const t = text(a.text, "text", MAX_SIGN); return { ...await sign(t), check: facts([{ text: t }]), note: "Signed by an avatar, which can get facts wrong. A fluent signer should check it before it is shared." }; } },
    { name: "export_asl_widget", title: "Make an ASL lesson page", annotations: save ? { ...PAID, openWorldHint: false } : FREE, description: `Make one lesson page for students, with the English, its key facts, practice questions if you give them${save ? ", and your ASL clips inside it. Saved as a file that works offline." : ", and space for ASL clips."} Free.`,
      inputSchema: obj({ title: str("The page's title."), text: str("The document's text. It is split into sections."), ...(save && { sections: arr("Use instead of text when you have clips: the sections in order.", obj({ text: { type: "string" }, video: str("Path of the MP4 for this section.") }, ["text"])) }), questions: arr("Up to 20 practice questions for the end of the page. Take every answer from the reading.", obj({ question: str("A short question."), options: arr("2 to 5 different answers to choose from.", { type: "string" }), answer: str("The right one, written exactly as in options."), section: { type: "number", description: "The section that holds the answer, counted from 1. A student who misses is sent back to it." }, ...(save && { video: str("Path of the MP4 of the question in ASL.") }) }, ["question", "options", "answer"])) }, save ? ["title"] : ["title", "text"]),
      run: async a => {
        const title = text(a.title, "title", 120), own = save && a.sections !== undefined; if (own && (!Array.isArray(a.sections) || !a.sections.length || a.sections.length > 200)) throw new Bad("sections must be a list of 1 to 200.");
        const sections = own ? await Promise.all(a.sections.map(async (s, i) => ({ text: text(s?.text, `sections[${i}].text`), videoUrl: s.video == null || s.video === "" ? null : await video(text(s.video, `sections[${i}].video`, 1000)) }))) : chunkDocument(text(a.text, "text")), Q = a.questions ?? [];
        if (!Array.isArray(Q) || Q.length > 20) throw new Bad("questions must be a list of up to 20.");
        const questions = await Promise.all(Q.map(async (q, i) => { const at = `questions[${i}]`, question = text(q?.question, `${at}.question`, 300); if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 5) throw new Bad(`${at}.options must be a list of 2 to 5 answers.`);
          const options = q.options.map(o => text(o, `${at}.options`, 200)), answer = text(q.answer, `${at}.answer`, 200); if (new Set(options).size < options.length) throw new Bad(`${at}.options must all be different.`); if (!options.includes(answer)) throw new Bad(`${at}.answer must be one of its options, word for word.`);
          if (q.section !== undefined && !(Number.isInteger(q.section) && q.section >= 1 && q.section <= sections.length)) throw new Bad(`${at}.section must be a section number from 1 to ${sections.length}.`);
          return { question, options, answer, section: q.section, videoUrl: save && q.video ? await video(text(q.video, `${at}.video`, 1000)) : null }; }));
        const html = buildWidgetHtml({ title, sections, questions });
        return { sectionCount: sections.length, withVideo: sections.filter(s => s.videoUrl).length, ...(questions.length && { questionCount: questions.length, check: "A teacher should check every question and answer, and a fluent signer the signing." }), ...(save ? { file: await save(title + ".html", html) } : { html }) };
      } },
    { name: "analyze_meeting_intel", title: "Report on a meeting", annotations: FREE, description: "Report on a meeting between Deaf and hearing people: who spoke or signed for how long, who was talked over, pauses, and signed lines whose English should be checked. It never guesses feelings or scores people. Free.",
      inputSchema: obj({ title: { type: "string" }, turns: arr("The meeting's turns. Leave out to try a scripted sample.", obj({ speaker: { type: "string" }, role: { type: "string", enum: ["signer", "hearing"] }, start: { type: "number", description: "Seconds" }, end: { type: "number", description: "Seconds" }, text: { type: "string" } }, ["speaker", "role", "start", "end"])) }),
      run: a => { const T = a.turns, own = T !== undefined; if (own && (!Array.isArray(T) || !T.length || T.length > 500 || T.some(t => typeof t?.speaker !== "string" || !Number.isFinite(t.start) || !Number.isFinite(t.end) || t.end < t.start))) throw new Bad("turns must be a list of up to 500, and each needs a speaker, a start and an end."); return { sample: !own || undefined, ...analyzeMeeting({ title: a.title === undefined ? own ? "Meeting" : SAMPLE_MEETING.title : text(a.title, "title", 120), turns: own ? T : SAMPLE_MEETING.turns }) }; } },
  ].filter(t => t && (t.name !== "sign_speak_generate_asl" || sign));
  // Ready-made requests. Claude Code shows them as commands.
  const PROMPTS = [{ name: "make_asl_lesson", title: "Make an ASL lesson", description: "Turn a reading into an ASL lesson with practice questions.", arguments: [{ name: "reading", description: "The reading, or where to find it.", required: true }, { name: "questions", description: "How many practice questions (3 if left out)." }] }];
  const prompt = ({ name, arguments: a = {} }) => { if (name !== "make_asl_lesson") throw new Rpc(-32602, `Unknown prompt: ${name}`, 200); if (typeof a?.reading !== "string" || !a.reading.trim()) throw new Rpc(-32602, "Missing: reading", 200); const n = Math.min(20, Math.max(1, Math.round(+a.questions) || 3));
    return { description: PROMPTS[0].description, messages: [{ role: "user", content: { type: "text", text: `Use SignFlow to turn this reading into an ASL lesson for my students. Keep its meaning and its facts. Add ${n} short practice question${n > 1 ? "s" : ""}, with every answer taken from the reading. Tell me the cost and wait for my yes before you make any ASL. Then give me the lesson page, and list the questions, the answers and the facts I should check.\n\nThe reading:\n${a.reading.trim().slice(0, 40_000)}` } }] }; };
  const LIST = TOOLS.map(({ run, ...t }) => t);

  async function call({ name, arguments: args = {} }) {
    const tool = TOOLS.find(t => t.name === name); if (!tool) throw new Rpc(-32602, `Unknown tool: ${name}`, 200);
    const fail = m => ({ isError: true, content: [{ type: "text", text: m }] });
    if (!args || typeof args !== "object" || Array.isArray(args)) return fail("The arguments must be an object."); const missing = tool.inputSchema.required?.filter(k => args[k] === undefined || args[k] === ""); if (missing?.length) return fail(`Missing: ${missing.join(", ")}`);
    try { const structuredContent = JSON.parse(JSON.stringify(await tool.run(args))); return { content: [{ type: "text", text: JSON.stringify(structuredContent, null, 2) }], structuredContent }; }
    catch (e) { if (e instanceof Bad || e.status) return fail(e.message); console.error(`${name} failed:`, e.message); return fail("Something went wrong with that tool. Please try again."); } // e.status marks our own refusals, whose words are safe to show
  }
  /** Answers one message, or returns null for a notification. `headers` are the HTTP headers, when there are any. */
  async function handle(msg, headers) {
    const id = msg?.id ?? null;
    try {
      if (!msg || typeof msg !== "object" || Array.isArray(msg) || typeof msg.method !== "string") throw new Rpc(-32600, "Invalid request");
      const { method, params = {} } = msg; if (msg.id === undefined || msg.id === null) return null;
      const meta = params?._meta || {}, asked = meta[META + "protocolVersion"], said = headers?.["mcp-protocol-version"], modern = asked !== undefined || said === MODERN || method === "server/discover";
      if (modern) {
        if (typeof asked !== "string" || typeof meta[META + "clientCapabilities"] !== "object") throw new Rpc(-32602, `Each request needs ${META}protocolVersion and ${META}clientCapabilities in _meta`);
        if (headers) for (const [h, want] of [["mcp-protocol-version", asked], ["mcp-method", method], ...(method === "tools/call" || method === "prompts/get" ? [["mcp-name", params.name]] : [])]) if (headers[h] !== want) throw new Rpc(-32020, `Header ${h} is missing or does not match the body`);
        if (asked !== MODERN) throw new Rpc(-32022, "Unsupported protocol version", 400, { supported: VERSIONS, requested: asked });
      } else if (said && !OLDER.includes(said)) throw new Rpc(-32022, "Unsupported protocol version", 400, { supported: VERSIONS, requested: said });
      const about = { capabilities: { tools: {}, prompts: {} }, instructions: INSTRUCTIONS }, fresh = { ttlMs: 3_600_000, cacheScope: "public" }; let result;
      if (method === "tools/list") result = { tools: LIST, ...(modern && fresh) };
      else if (method === "tools/call") result = await call(params);
      else if (method === "prompts/list") result = { prompts: PROMPTS, ...(modern && fresh) };
      else if (method === "prompts/get") result = prompt(params);
      else if (modern && method === "server/discover") result = { supportedVersions: VERSIONS, ...about, ...fresh, _meta: { [META + "serverInfo"]: INFO } };
      else if (!modern && method === "initialize") result = { protocolVersion: OLDER.includes(params.protocolVersion) ? params.protocolVersion : OLDER[0], serverInfo: INFO, ...about };
      else if (!modern && method === "ping") result = {};
      else throw new Rpc(-32601, `Unknown method: ${method}`, modern ? 404 : 200);
      return { status: 200, reply: { jsonrpc: "2.0", id, result: modern ? { resultType: "complete", ...result } : result } };
    } catch (e) { if (!(e instanceof Rpc)) console.error(e); return { status: e.status || 500, reply: { jsonrpc: "2.0", id, error: { code: e.code ?? -32603, message: e instanceof Rpc ? e.message : "Internal error", ...(e.data && { data: e.data }) } } }; }
  }
  return { handle, tools: LIST };
}
