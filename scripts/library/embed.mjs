// Library step 4: vectors for every moment, from the same model and precision the server uses for questions.
import { readFileSync, writeFileSync } from "node:fs"; import { embed } from "../../app/lib/embed.mjs";
const dir = new URL("../../app/public/library/", import.meta.url), { moments } = JSON.parse(readFileSync(new URL("library.json", dir), "utf8")), out = [];
for (let i = 0; i < moments.length; i += 8) out.push(...(await embed(moments.slice(i, i + 8).map(m => m.text))).flat());
writeFileSync(new URL("vectors.bin", dir), new Uint8Array(Float32Array.from(out).buffer)); console.log(moments.length, "moments,", out.length / moments.length, "numbers each");
