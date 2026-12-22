// Written home language <-> English <-> signed ASL, and school updates. Everything a family writes lives in memory only and expires.
import { randomUUID } from "node:crypto";
export const HOME = ["ar", "es"], SIGN_RATE = 1.65 / 60; // credits per second of avatar video, just above the measured 1.61 per minute
const HOUR = 3_600_000, TEXT_COST = 0.003, sleep = ms => new Promise(r => setTimeout(r, ms));
export function createFamily({ ss, budget, Refuse, noCredit, poll = 1000, seal, fetchClip = async url => { const r = await fetch(url, { signal: AbortSignal.timeout(60_000) }); if (!r.ok) throw new Error("clip " + r.status); return Buffer.from(await r.arrayBuffer()); } }) {
  const clips = new Map(), updates = new Map(), later = (map, id, ms) => setTimeout(() => map.delete(id), ms).unref();
  const clean = (t, max = 300) => { if (typeof t !== "string" || !t.trim()) throw new Refuse(400, "bad_text", "Please write a message."); if (t.length > max) throw new Refuse(413, "too_long", `Please keep it under ${max} characters.`); return t.trim(); };
  const lang = l => { if (l !== "en" && !HOME.includes(l)) throw new Refuse(400, "bad_language", "That language is not available yet."); return l; };
  async function translate(who, text, from, to) {
    if (from === to) return text;
    const t = budget.reserve(who, TEXT_COST); if (!t.ok) throw noCredit(); // translation is not metered upstream; this only stops floods
    return (await ss("POST", "/text/translations", { text, source_language: from, target_language: to })).text;
  }
  const begin = text => ss("POST", "/sign/generations", { model: "slg.3.md", input: { text } }, { "Idempotency-Key": randomUUID() });
  async function finish(clip, g) {
    for (let i = 0; ["queued", "in_progress"].includes(g.status) && i < 120; i++) { await sleep(poll); g = await ss("GET", `/sign/generations/${g.id}`); }
    if (g.status !== "completed") throw new Refuse(502, "upstream", "The signing could not be made. Please try again.");
    clip.seconds = g.output.duration_sec || g.usage?.input_seconds || 0; return fetchClip(g.output.url); // Sign-Speak keeps results for 30 days and has no way to delete them sooner
  }
  // Starts a clip and returns its id at once; GET /api/clip/:id waits for the bytes.
  async function sign(who, text) {
    const known = [...clips.values()].find(c => c.text === text && !c.failed); if (known) return known.id;
    const t = budget.reserve(who, Math.max(2, text.split(/\s+/).length * 0.8) * SIGN_RATE); if (!t.ok) throw noCredit();
    if (seal) { try { return seal.pack({ clip: (await begin(text)).id }, HOUR); } catch (e) { budget.settle(t, 0); throw e; } } // the id names a clip already being made, so asking twice never costs twice
    const c = { id: randomUUID(), text }; clips.set(c.id, c); later(clips, c.id, HOUR);
    c.ready = begin(text).then(g => finish(c, g)).finally(() => budget.settle(t, (c.seconds || 0) * SIGN_RATE)); c.ready.catch(() => { c.failed = true; }); return c.id;
  }
  return {
    async clip(id) { if (seal) { const g = seal.open(id)?.clip; if (!g) throw new Refuse(404, "expired", "This clip has expired."); return finish({}, await ss("GET", `/sign/generations/${g}`)); } const c = clips.get(id); if (!c) throw new Refuse(404, "expired", "This clip has expired."); return c.ready; },
    // A written message from home. `back` shows the writer what will really be signed.
    async say(who, { text, from }) { text = clean(text); lang(from); const en = await translate(who, text, from, "en"); return { en, back: await translate(who, en, "en", from) }; },
    async tell(who, { text, to }) { return { text: await translate(who, clean(text), "en", lang(to)) }; },
    sign: async (who, { text }, max) => ({ clip: await sign(who, clean(text, max)) }),
    async word(who, { word, to }) { word = clean(word, 40); return { meaning: await translate(who, word, "en", lang(to)), clip: await sign(who, word) }; },
    async publish(who, cls, { text }) {
      if ([...updates.values()].filter(u => u.owner === cls).length >= 20) throw new Refuse(429, "limit", "You can keep 20 updates in this demo.");
      text = clean(text, 600); const out = await Promise.all(HOME.map(l => translate(who, text, "en", l)));
      const u = { id: randomUUID(), owner: cls, at: Date.now(), en: text, texts: Object.fromEntries(HOME.map((l, i) => [l, out[i]])), clip: await sign(who, text), replies: { understood: 0, question: 0 } };
      updates.set(u.id, u); later(updates, u.id, 24 * HOUR); return pub(u);
    },
    update(id) { const u = updates.get(id); if (!u) throw new Refuse(404, "expired", "This update has expired. Please ask the school to send it again."); return pub(u); },
    mine: cls => ({ updates: [...updates.values()].filter(u => u.owner === cls).reverse().map(pub) }),
    reply(id, { kind }) { const u = updates.get(id); if (!u) throw new Refuse(404, "expired", "This update has expired."); if (!["understood", "question"].includes(kind)) throw new Refuse(400, "bad_reply", "Unknown answer."); u.replies[kind]++; return {}; },
  };
  function pub({ owner, ...u }) { return u; }
}
