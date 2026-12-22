// E2: drive the lab in Chrome against the live API. Appends each trial to results/e2_realtime/trials.jsonl; reruns skip passes.
// Needs Playwright: set PLAYWRIGHT_DIR to a folder whose node_modules has it.
import { createRequire } from "node:module"; import { appendFileSync, existsSync, readFileSync, mkdirSync } from "node:fs"; import { join, resolve } from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = resolve(fileURLToPath(import.meta.url), "../../.."), OUT = join(ROOT, "results/e2_realtime"); mkdirSync(OUT, { recursive: true });
const { chromium } = createRequire(join(process.env.PLAYWRIGHT_DIR || ROOT, "x.js"))("playwright");
const LOG = join(OUT, "trials.jsonl"), passed = new Set(existsSync(LOG) ? readFileSync(LOG, "utf8").split("\n").filter(Boolean).map(JSON.parse).filter(t => t.ok).map(t => t.trial) : []);
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
const LONG = "/media/sentence_long.mp4";
async function trial(name, fn) {
  if (passed.has(name)) return;
  const p = await browser.newPage({ viewport: { width: 1200, height: 1000 } }), errs = []; p.on("pageerror", e => errs.push(e.message)); p.setDefaultTimeout(60000);
  let rec; try { await p.goto("http://localhost:4173"); await p.waitForSelector("body[data-ready]"); rec = { trial: name, ok: true, ...await fn(p) }; } catch (e) { rec = { trial: name, ok: false, error: e.message.slice(0, 500), status: await p.locator(".status:visible").allTextContents().catch(() => []) }; }
  if (errs.length) { rec.ok = false; rec.page_errors = errs; }
  await p.screenshot({ path: join(OUT, name.replace(/\W+/g, "_") + ".png") }).catch(() => {});
  if (await p.locator("#lclose").isEnabled().catch(() => false)) { await p.click("#lclose").catch(() => {}); await p.waitForTimeout(800); }
  rec.at = new Date().toISOString(); appendFileSync(LOG, JSON.stringify(rec) + "\n"); console.log(JSON.stringify(rec)); await p.close();
}
const live = ({ cont, sad, slg, asr, model = "iris.5.glance", clip = LONG }) => async p => {
  await p.selectOption("#lsrc", clip); await p.selectOption("#lmodel", model);
  await p.setChecked("#cont", !!cont); await p.setChecked("#sad", !!sad); await p.setChecked("#lslg", !!slg); await p.setChecked("#lasr", !!asr);
  const t = Date.now(); await p.click("#lopen"); await p.waitForFunction(() => /^Ready/.test(lstat.textContent) || lstat.classList.contains("bad")); const connect_s = (Date.now() - t) / 1000;
  await p.click("#lstart"); await p.waitForFunction(() => /^Final text/.test(lstat.textContent) || lstat.classList.contains("bad"));
  const o = { connect_s, reference: await p.locator("#lsrc option:checked").textContent(), text: (await p.textContent("#lcap")).trim(), final: await p.textContent("#lstat"), events: await p.evaluate(() => { const n = {}; llog.textContent.split("\n").filter(Boolean).forEach(l => { try { const t = JSON.parse(l).type; n[t] = (n[t] || 0) + 1; } catch {} }); return n; }) };
  if (!o.text) throw new Error("no text: " + JSON.stringify(o));
  if (slg) { await p.click("#lsay button"); await p.waitForFunction(() => /slg\.render\.started/.test(llog.textContent) && avatar.videoWidth > 2); await p.waitForTimeout(1500); o.avatar = await p.evaluate(() => `${avatar.videoWidth}x${avatar.videoHeight}`); }
  return o;
};
const tab = (name, go, st, out) => async p => { await p.click(`#tabs >> text="${name}"`); await p.click(go); await p.waitForFunction(s => { const e = document.querySelector(s); return /^Done/.test(e.textContent) || e.classList.contains("bad"); }, st); const s = await p.textContent(st); if (!s.startsWith("Done")) throw new Error(s); return { status: s, out: (await p.locator(out).allTextContents()).join(" | ").slice(0, 600) }; };
const lanes = [ // at most two live sessions at once (account limit)
  [["live/basic", live({})], ["live/continuous", live({ cont: true })]],
  [["live/handsfree", live({ cont: true, sad: true })], ["live/avatar_and_mic", live({ slg: true, asr: true, clip: "/media/sentence_question.mp4" })]],
  [["tab/video_to_text", tab("Video to text", "#rgo", "#rstat", "#rout tr")], ["tab/usage", tab("Usage", "#ugo", "#ustat", "#uout tr")]],
  [["tab/arabic_to_sign", async p => { await p.click(`#tabs >> text="Text to sign"`); await p.fill("#stext", "\u0623\u0647\u0644\u0627\u064b\u060c \u0645\u0648\u0639\u062f\u0643 \u063a\u062f\u0627\u064b \u0627\u0644\u0633\u0627\u0639\u0629 \u0627\u0644\u062a\u0627\u0633\u0639\u0629 \u0635\u0628\u0627\u062d\u0627\u064b."); return tab("Text to sign", "#sgo", "#sstat", "#sen")(p); }], ["tab/sign_to_arabic", tab("Sign to any language", "#ggo", "#gstat", "#gen,#gout")]],
  [["tab/speak", tab("Speech", "#tgo", "#astat", "#astat")], ["tab/speech_to_sign", async p => { await p.setInputFiles("#afile", join(ROOT, "data/generated/speech_question.mp3")); return tab("Speech", "#ago", "#astat", "#atext")(p); }]],
];
await Promise.all(lanes.map(async l => { for (const [n, f] of l) await trial(n, f); })); await browser.close();
