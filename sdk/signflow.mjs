#!/usr/bin/env node
// SignFlow SDK. In code:  import { check } from "./signflow.mjs"
// In a build step:       node sdk/signflow.mjs page.txt moments.json [page-before.txt]   (exits 1 when something needs signing again)
import { readFileSync } from "node:fs"; import { pathToFileURL } from "node:url";
export async function check({ page, before, moments, server = process.env.SIGNFLOW_URL || "http://localhost:7860" }) {
  const r = await fetch(new URL("/api/check", server), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page, before, moments }) }), o = await r.json();
  if (!r.ok) throw new Error(o.error?.message || `SignFlow answered ${r.status}`); return o;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [page, moments, before] = process.argv.slice(2), read = f => readFileSync(f, "utf8"), clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  if (!moments) { console.error("Usage: signflow page.txt moments.json [page-before.txt]"); process.exit(2); }
  try {
    const r = await check({ page: read(page), moments: JSON.parse(read(moments)), before: before && read(before) });
    for (const x of r.rows) if (x.status !== "signed") console.log(x.status === "missing" ? `not signed     ${x.text}` : `changed  ${clock(x.moment.start)}  ${x.text}`);
    for (const x of r.leftover) console.log(`leftover ${clock(x.start)}  ${x.text}`);
    console.log(r.ok ? "The ASL covers this page." : "The ASL needs attention."); process.exitCode = r.ok ? 0 : 1;
  } catch (e) { console.error(e.message); process.exitCode = 2; }
}
