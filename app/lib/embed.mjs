// bge-m3 sentence vectors. The library and every question must use this same model and precision.
let ready;
const load = () => ready ??= (async () => {
  const { pipeline, env } = await import("@huggingface/transformers");
  if (process.env.MODEL_DIR) env.cacheDir = process.env.MODEL_DIR;
  return pipeline("feature-extraction", "Xenova/bge-m3", { dtype: "q8" });
})().catch(e => { ready = undefined; throw e; });
export const warm = load;
export async function embed(texts) { return (await (await load())(texts, { pooling: "cls", normalize: true })).tolist(); }
