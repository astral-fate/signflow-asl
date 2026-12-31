// Entry point on Vercel. Pages and libraries are static files there (see scripts/deploy/build.mjs); this answers /api and the extension download.
import { waitUntil } from "@vercel/functions"; import { createApp } from "../app/server.mjs"; import { Budget } from "../app/lib/budget.mjs"; import { createFlag } from "../app/lib/flag.mjs"; import { createAsk } from "../app/lib/ask.mjs"; import { createRecap } from "../app/lib/recap.mjs"; import { modelFrom } from "../app/lib/model.mjs"; import { createEmbed } from "../app/lib/embed_remote.mjs"; import { createSeal } from "../app/lib/seal.mjs";
const env = process.env, code = env.ACCESS_CODE || "", model = modelFrom(env);
const key = env.SAMPLE_ONLY || !code ? "" : env.SIGN_SPEAK_API_KEY; // a public site never spends credits without an access code
if (env.SIGN_SPEAK_API_KEY && !code) console.warn("ACCESS_CODE is not set: samples only");
const app = createApp({ key, accessCode: code, openExtension: env.OPEN_EXTENSION === "1", embed: createEmbed({ key: env.OPENROUTER_API_KEY }), flag: createFlag(model), ask: createAsk(model), recap: createRecap(model), seal: createSeal(env.SIGN_SPEAK_API_KEY || "samples"), background: waitUntil, maxBytes: 4_200_000, liveSeconds: +env.LIVE_SECONDS || 90, hearSeconds: +env.HEAR_SECONDS || 90,
  budget: new Budget({ total: +env.CREDIT_LIMIT || 30, perVisitor: +env.VISITOR_LIMIT || 12 }) }); // counted per copy of the server, so the real ceiling is the credit limit on the Sign-Speak key
export default (req, res) => { app.emit("request", req, res); };
