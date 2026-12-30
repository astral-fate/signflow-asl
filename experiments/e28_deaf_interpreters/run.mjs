// E28: 20 clips by Certified Deaf Interpreters through "Sign to speech" in the real extension, with the real Sign-Speak. See README.md. Resumable: one line per clip.
// Run: node --env-file=.env experiments/e28_deaf_interpreters/run.mjs   (LIMIT=2 tries two clips; stops by itself at 4 credits)
import { chromium } from "playwright-core"; import { spawn, execFileSync } from "node:child_process"; import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"; import { resolve } from "node:path"; import { tmpdir } from "node:os";
import { extensionId } from "../../app/lib/extension.mjs";
const OUT = "results/e28_deaf_interpreters/", LOG = OUT + "trials.jsonl", ID = extensionId(), CODE = "try-code", BASE = "http://127.0.0.1:7874", CAP = 4;
mkdirSync(OUT, { recursive: true }); const old = existsSync(LOG) ? readFileSync(LOG, "utf8").trim().split("\n").filter(Boolean).map(l => JSON.parse(l)) : [], spentBefore = old.reduce((n, r) => n + (r.credits || 0), 0);
const todo = JSON.parse(readFileSync("data/fleurs_asl/picked.json", "utf8")).filter(p => !old.some(r => r.clip === p.example_id && r.read) && old.filter(r => r.clip === p.example_id).length < 2).slice(0, +process.env.LIMIT || 99);
const left = CAP - spentBefore; if (left < 0.3) { console.log("credit limit reached"); process.exit(1); }
const server = spawn(process.execPath, ["app/server.mjs"], { env: { ...process.env, PORT: "7874", ACCESS_CODE: CODE, CREDIT_LIMIT: String(left), VISITOR_LIMIT: String(left) } }); server.stderr.on("data", d => process.stderr.write(d)); await new Promise(ok => server.stdout.on("data", d => String(d).includes("http://") && ok()));
const credits = async () => (await (await fetch(BASE + "/api/health")).json()).credits.left, dir = resolve(tmpdir(), "signflow-e28-" + Date.now()); mkdirSync(dir); let ctx;
try {
  writeFileSync(dir + "/x.zip", Buffer.from(await (await fetch(BASE + "/signflow-extension.zip")).arrayBuffer())); execFileSync("C:\\Windows\\System32\\tar.exe", ["-xf", "x.zip"], { cwd: dir });
  ctx = await chromium.launchPersistentContext(dir + "/chrome", { channel: "chrome", headless: false, viewport: { width: 1280, height: 800 }, ignoreDefaultArgs: ["--disable-extensions"], args: ["--lang=en-US", "--enable-unsafe-extension-debugging", "--window-position=-2400,0", `--allowlisted-extension-id=${ID}`] });
  await (await ctx.browser().newBrowserCDPSession()).send("Extensions.loadUnpacked", { path: dir + "/signflow" });
  const call = await ctx.newPage(); await call.goto(BASE + "/call.html"); const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker"), tab = (await sw.evaluate(() => chrome.tabs.query({}))).find(t => t.url?.endsWith("/call.html"))?.id;
  const panel = await ctx.newPage(); await panel.setViewportSize({ width: 380, height: 800 }); panel.setDefaultTimeout(60_000);
  await panel.addInitScript(() => { window.live = []; const make = RTCPeerConnection.prototype.createDataChannel; RTCPeerConnection.prototype.createDataChannel = function (...a) { const c = make.apply(this, a); c.addEventListener("message", e => { const m = JSON.parse(e.data); if (/^slr/.test(m.type)) window.live.push([Math.round(performance.now()), m.type, m.text ?? null]); }); return c; }; });
  await panel.goto(`chrome-extension://${ID}/panel.html?tab=${tab}`); await panel.click("#agree"); await panel.fill("#code", CODE); await panel.click("#gate .main"); await panel.waitForSelector("#work:not([hidden])"); await panel.click("#t2");
  let clip; await panel.route("**/samples/*.mp4", r => r.fulfill({ body: readFileSync(clip), contentType: "video/mp4", headers: { "Access-Control-Allow-Origin": "*" } }));
  for (const p of todo) {
    clip = `data/fleurs_asl/clips/${p.example_id}.mp4`; const before = await credits(), t = Date.now(), r = { clip: p.example_id, signer: p.signer, seconds: p.seconds, meant: p.eng, extension: "0.7.0", browser: "Chrome", at: new Date().toISOString() };
    try {
      await panel.evaluate(() => { window.live = []; document.querySelector("#mine").value = ""; }); await panel.click("#try");
      await panel.waitForFunction(() => !document.querySelector("#check").hidden || document.querySelector("#oops").textContent || /could not read|did not load|too much|again/i.test(document.querySelector("#sampleStage .cue")?.textContent || ""), null, { timeout: 120_000 });
      r.total_s = (Date.now() - t) / 1000; r.read = (await panel.isVisible("#check")) ? await panel.inputValue("#mine") : ""; if (!r.read) r.error = (await panel.textContent("#oops")) || await panel.textContent("#sampleStage .cue");
      await panel.waitForTimeout(5000); r.flagged = await panel.locator("#look li").allTextContents(); r.two_ways = await panel.isVisible("#two") ? await panel.textContent("#two p") : ""; // the word highlights can take 4 s
      const live = await panel.evaluate(() => window.live); r.route = live.some(e => e[1] === "slr.transcript.done" && e[2]) ? "live" : "recording"; r.last_draft = live.filter(e => /delta/.test(e[1]) && e[2]).at(-1)?.[2] || "";
    } catch (e) { r.read ||= ""; r.error = e.message.slice(0, 200); }
    await panel.click("#wipe").catch(() => {}); await panel.waitForTimeout(3000); r.credits = +(before - await credits()).toFixed(3); appendFileSync(LOG, JSON.stringify(r) + "\n");
    console.log(JSON.stringify(r)); if (!r.read && /credit|limit/i.test(r.error || "")) break;
  }
} finally { await ctx?.close().catch(() => {}); server.kill(); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); }
