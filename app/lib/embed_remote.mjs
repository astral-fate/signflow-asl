// The same bge-m3 sentence model as embed.mjs, run by OpenRouter for hosts that are too small to hold it.
export const createEmbed = ({ key, url = "https://openrouter.ai/api/v1/embeddings" }) => async texts => {
  if (!key) throw new Error("no key for the sentence model");
  const r = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "baai/bge-m3", input: texts }), signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`embeddings ${r.status}`); const d = (await r.json()).data; if (d?.length !== texts.length) throw new Error("embeddings: wrong count");
  return d.sort((a, b) => a.index - b.index).map(({ embedding: v }) => { const n = Math.hypot(...v); return v.map(x => x / n); });
};
