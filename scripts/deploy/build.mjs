// Gathers the pages and the browser libraries into dist/ for Vercel. Run by `npm run build`.
import { cpSync, mkdirSync, rmSync } from "node:fs"; import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url"; import { VENDOR } from "../../app/server.mjs";
const root = fileURLToPath(new URL("../../", import.meta.url)), out = join(root, "dist");
rmSync(out, { recursive: true, force: true }); cpSync(join(root, "app/public"), out, { recursive: true, filter: f => !/[\\/]library[\\/].+\.mp4$/.test(f) });
for (const [url, file] of Object.entries(VENDOR)) { const to = join(out, url); mkdirSync(dirname(to), { recursive: true }); cpSync(join(root, "node_modules", file), to); }
console.log("dist/ is ready");
