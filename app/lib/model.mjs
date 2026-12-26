// One question to a language model, answered in a fixed shape. Works with any service that speaks the OpenAI chat format.
// Not set up: OpenRouter with OPENROUTER_API_KEY. Any other service: MODEL_BASE_URL (ends in /v1), MODEL_API_KEY and MODEL_NAME.
export const SETTINGS = ["MODEL_BASE_URL", "MODEL_API_KEY", "MODEL_NAME", "MODEL_THINKING", "OPENROUTER_API_KEY", "FLAG_MODEL"];
const HOME = "https://openrouter.ai/api/v1/chat/completions", USUAL = "anthropic/claude-haiku-5.5";
export function modelFrom(env) {
  if (!env.MODEL_BASE_URL) return { key: env.OPENROUTER_API_KEY, url: HOME, model: env.MODEL_NAME || env.FLAG_MODEL || USUAL };
  const u = new URL(env.MODEL_BASE_URL), here = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  if (u.protocol !== "https:" && !here) throw new Error("MODEL_BASE_URL must start with https://");
  if (!env.MODEL_NAME) throw new Error("Set MODEL_NAME to one of the service's models");
  return { key: env.MODEL_API_KEY || (here ? "none" : ""), url: u.href.replace(/\/+$/, "") + "/chat/completions", model: env.MODEL_NAME, thinking: env.MODEL_THINKING === "1" }; // the OpenRouter key never goes to another service
}
// Some models wrap their JSON in a code block or put a thought before it.
export function parseJson(text) { const s = String(text ?? "").replace(/<think>[\s\S]*?<\/think>/g, ""); try { return JSON.parse(s); } catch { const a = s.indexOf("{"), b = s.lastIndexOf("}"); if (a < 0 || b < a) throw new Error("the model did not answer in JSON"); return JSON.parse(s.slice(a, b + 1)); } }
const refused = new Set(), isRouter = url => new URL(url).hostname === "openrouter.ai";
/** Sends one request. Thinking is off unless MODEL_THINKING=1: it made answers slower and sometimes cut them short. A service that does not know the setting is asked again without it. */
export async function chat({ key, url = HOME, model = USUAL, thinking }, body, timeout) {
  const id = url + model, send = quiet => fetch(url, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "User-Agent": "SignFlow" }, signal: AbortSignal.timeout(timeout), body: JSON.stringify({ model, ...body, ...(quiet && { reasoning_effort: "none" }) }) });
  const quiet = !thinking && !body.reasoning && !refused.has(id); let r = await send(quiet); if (quiet && (r.status === 400 || r.status === 422)) { r = await send(false); if (r.ok) refused.add(id); } return r;
}
/** The request for one fixed-shape answer. Only OpenRouter gets its own extra settings, which also ask that the text is not kept or trained on. */
export function shaped({ url = HOME, system, name, schema, content }) {
  const router = isRouter(url); return { max_tokens: router ? 1000 : 8000, ...(router && { reasoning: { effort: "low" }, provider: { data_collection: "deny" } }), response_format: { type: "json_schema", json_schema: { name, strict: true, schema } },
    messages: [{ role: "system", content: router ? system : `${system}\nAnswer only with JSON in this shape: ${JSON.stringify(schema)}` }, { role: "user", content }] };
}
export async function complete({ timeout, system, name, schema, content, ...service }) {
  const r = await chat(service, shaped({ url: service.url, system, name, schema, content }), timeout); if (!r.ok) throw new Error(`status ${r.status}`);
  const c = (await r.json()).choices[0]; if (c.finish_reason === "length" && !c.message.content) throw new Error("the model ran out of room while thinking"); return parseJson(c.message.content);
}
