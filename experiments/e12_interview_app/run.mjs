// E12: the interview page in Chrome. "live" uses the real API with the sample signer (an avatar clip, NOT a person); the other trials fake the paid calls and cost nothing.
// Needs PLAYWRIGHT_DIR and a running server (BASE). ONLY=a,b runs some parts. Appends to results/e12_interview_app/trials.jsonl.
import { createRequire } from "node:module"; import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"; import { join, resolve } from "node:path"; import { fileURLToPath } from "node:url"; import assert from "node:assert/strict";
const ROOT = resolve(fileURLToPath(import.meta.url), "../../.."), OUT = join(ROOT, "results/e12_interview_app"); mkdirSync(OUT, { recursive: true });
const { chromium } = createRequire(join(process.env.PLAYWRIGHT_DIR || ROOT, "x.js"))("playwright"), BASE = process.env.BASE || "http://localhost:7863", only = process.env.ONLY?.split(",");
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const json = (r, o, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(o) }), mp3 = readFileSync(join(ROOT, "app/public/interview/q3.mp3"));
// Fakes the live reader (always busy, so the recording path runs), the recorded reader, the model check and the voice.
async function fake(p, text, { flags = [], voice = 200 } = {}) {
  await p.route("**/api/live", r => json(r, { error: { code: "busy", message: "busy" } }, 503)); await p.route("**/api/read", r => json(r, { id: "x" })); await p.route("**/api/read/x", r => json(r, { done: true, text }));
  await p.route("**/api/flag", r => json(r, { flags: flags.map(f => ({ kind: "odd", ...f, at: text.indexOf(f.text) })), checked: true })); await p.route("**/api/voice", r => voice === 200 ? r.fulfill({ contentType: "audio/mpeg", body: mp3 }) : json(r, { error: { code: "upstream", message: "The voice is not working right now." } }, voice));
}
async function trial(name, fn, view = { width: 1360, height: 900 }) {
  if (only && !only.includes(name)) return; const ctx = await browser.newContext({ viewport: view }), p = await ctx.newPage(), errs = [], voiced = [], t = Date.now(); p.setDefaultTimeout(40_000); p.on("pageerror", e => errs.push(e.message)); p.on("request", r => r.url().endsWith("/api/voice") && voiced.push(JSON.parse(r.postData()).text));
  const shot = n => p.screenshot({ path: join(OUT, n + ".png"), fullPage: true }), fits = async () => { const w = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(w <= 0, `page is ${w}px too wide`); }; let rec;
  try { await p.goto(BASE + "/interview.html"); rec = { trial: name, ok: true, ...await fn(p, { shot, fits, voiced }) }; await fits(); } catch (e) { rec = { trial: name, ok: false, error: e.message.slice(0, 500), shown: await p.locator(".err, .cue").allTextContents().catch(() => []) }; await shot(name + "_failed").catch(() => {}); }
  if (errs.length) Object.assign(rec, { ok: false, page_errors: errs }); rec.seconds = (Date.now() - t) / 1000; rec.at = new Date().toISOString(); appendFileSync(join(OUT, "trials.jsonl"), JSON.stringify(rec) + "\n"); console.log(JSON.stringify(rec, null, 1)); await ctx.close();
}
const checking = p => p.waitForSelector("#check:not([hidden])"), ready = p => p.waitForFunction(() => !document.querySelector("#left").textContent.startsWith("Looking"));
const press = async p => { const b = p.locator("#answer .mark"), n = await b.count(); if (n) assert.ok(await p.isDisabled("#approve"), "could approve before checking the highlighted words"); for (let i = 0; i < n; i++) await b.nth(i).click(); return n; };
const signOnce = async p => { await p.click(".go"); await p.waitForSelector(".done:not([hidden])"); await p.waitForTimeout(600); await p.click(".done"); await checking(p); };
await Promise.all([
  trial("live", async (p, { shot, voiced }) => {
    await shot("start"); await p.click("#sample"); const turns = [];
    for (let i = 0; i < 4; i++) {
      await p.waitForFunction(n => document.querySelector("#step").textContent.startsWith(`Question ${n}`), i + 1); await p.waitForTimeout(4500); let t = Date.now(); await p.click(".go"); await p.waitForSelector(".stage.on"); const connect_s = (Date.now() - t) / 1000; if (i === 1) { await p.waitForTimeout(1500); await shot("signing"); }
      await p.waitForFunction(() => document.querySelector(".cue")?.textContent.startsWith("Reading")); t = Date.now(); await checking(p); const read_s = (Date.now() - t) / 1000, recorded = read_s > 9; await ready(p); const flag_s = (Date.now() - t) / 1000 - read_s;
      assert.equal(voiced.length, i, "a voice was requested before Approve"); assert.equal(await p.locator("#log li").count(), i); const text = await p.textContent("#answer"); if (i === 1) await shot("check"); const marks = await press(p); if (i === 1) await shot("checked"); await p.click("#approve");
      await p.waitForFunction(n => document.querySelectorAll("#log li").length === n, i + 1); assert.equal(voiced[i], text); turns.push({ text, marks, connect_s, read_s, recorded, flag_s });
    }
    await p.waitForSelector("#end:not([hidden])"); await shot("end"); return { turns };
  }),
  process.env.EXPIRED && trial("expired", async p => { // the early connection ends (server started with LIVE_SECONDS=12) while the candidate is still thinking
    await p.goto(process.env.EXPIRED); await p.click("#sample"); await p.waitForTimeout(17_000); const t = Date.now(); await p.click(".go"); await p.waitForSelector(".stage.on"); const connect_s = (Date.now() - t) / 1000;
    await p.waitForFunction(() => document.querySelector(".cue")?.textContent.startsWith("Reading")); const r = Date.now(); await checking(p); assert.ok(await p.isVisible("#truth")); return { connect_s, read_s: (Date.now() - r) / 1000, text: await p.textContent("#answer") };
  }),
  trial("study", async p => {
    await fake(p, "I led a team of six people for three years."); await p.goto(BASE + "/interview.html?study"); await p.check("#agree"); await p.check("[name=voice][value='']"); await p.click("#start .main"); assert.match(await p.textContent("#question"), /six people for two years/); await signOnce(p); await ready(p); assert.ok(!await p.isVisible("#question"), "the prompt is visible while checking");
    await p.click("#redo"); assert.ok(await p.isVisible("#question")); await p.waitForSelector(".done:not([hidden])"); await p.waitForTimeout(500); await p.click(".done"); await checking(p); await ready(p); await p.click("#fix"); await p.fill("#words", "I led a team of six people for two years."); await p.click("#edit .main"); await press(p); await p.click("#approve"); await p.waitForSelector("#log li");
    const rows = JSON.parse(await p.evaluate(() => localStorage.study)); assert.equal(rows[0].tries, 2); assert.deepEqual(rows[0].marks, ["six", "three"]); writeFileSync(join(OUT, "study_fake.json"), JSON.stringify(rows)); return {};
  }),
  trial("edit", async (p, { voiced, shot }) => {
    await fake(p, "I led a team of 5 for 3 years at the sick bus.", { flags: [{ text: "sick bus", why: "does not fit a team" }] }); await p.click("#start .main"); assert.ok(await p.isVisible("#intro"), "started without agreement"); await p.check("#agree"); await p.click("#start .main");
    await signOnce(p); await ready(p); assert.deepEqual(await p.locator(".mark").allTextContents(), ["5", "3", "sick bus"]); await shot("flagged"); await press(p); assert.ok(await p.isEnabled("#approve")); await p.locator(".mark").first().click(); assert.ok(await p.isDisabled("#approve"), "unticking did not block"); await p.locator(".mark").first().click();
    await p.click("#fix"); assert.ok(!await p.isVisible("#approve"), "could approve while editing"); await p.fill("#words", "I led a team of 5 for 2 years."); await p.click("#edit .main"); assert.ok(await p.isDisabled("#approve"), "an edit kept the old checks"); assert.equal(voiced.length, 0); assert.equal(await p.locator("#log li").count(), 0);
    await press(p); await p.click("#approve"); await p.waitForSelector("#log li"); assert.deepEqual(voiced, ["I led a team of 5 for 2 years."]); await p.waitForFunction(() => document.querySelector("#step").textContent.startsWith("Question 2")); return {};
  }),
  trial("keyboard", async (p, { voiced }) => {
    await fake(p, "I work at Acme."); const tab = async sel => { for (let i = 0; i < 40; i++) { if (await p.evaluate(s => document.activeElement?.matches(s), sel)) return; await p.keyboard.press("Tab"); } throw new Error("cannot reach " + sel); };
    await tab("#agree"); await p.keyboard.press("Space"); await tab("#start .main"); await p.keyboard.press("Enter"); await tab(".go"); await p.keyboard.press("Enter"); await p.waitForSelector(".done:not([hidden])"); await p.waitForTimeout(500); assert.ok(await p.evaluate(() => document.activeElement.matches(".done"))); await p.keyboard.press("Enter");
    await checking(p); await ready(p); assert.equal(await p.evaluate(() => document.activeElement.id), "checkH"); await tab(".mark"); await p.keyboard.press("Enter"); await tab("#approve"); await p.keyboard.press("Enter"); await p.waitForSelector("#log li"); assert.equal(voiced.length, 1); return {};
  }),
  trial("phone", async (p, { shot, fits }) => { // the voice is down here: the text must still arrive and the interview go on
    await fake(p, "I can start on March 3.", { voice: 502 }); await fits(); await shot("phone_start"); await p.check("#agree"); await p.click("#start .main"); await fits(); await shot("phone_room"); await signOnce(p); await ready(p); await fits(); await shot("phone_check"); await press(p); await p.click("#approve"); await p.waitForSelector("#log li"); await p.waitForFunction(() => document.querySelector("#step").textContent.startsWith("Question 2")); return {};
  }, { width: 390, height: 844 }),
]);
await browser.close();
