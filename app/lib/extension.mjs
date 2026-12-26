// Packs the browser extension for one server address. The same files work in Chrome and Edge.
import { crc32 } from "node:zlib"; import { createHash } from "node:crypto"; import { readFileSync, readdirSync } from "node:fs"; import { fileURLToPath } from "node:url";
const HERE = fileURLToPath(new URL("../../extension/", import.meta.url)), PUBLIC = fileURLToPath(new URL("../public/", import.meta.url)), SHARED = ["live.js", "sign.js", "voice.js", "risky.js", "details.js", "flow.css", "icons.svg", "fonts/readex-latin.woff2"];
export function files(server) {
  if (!/^https?:\/\/[\w.-]+(:\d+)?$/.test(server)) throw new Error("bad server address"); const out = {};
  for (const f of readdirSync(HERE).filter(f => /\.(js|html|css|json|png)$/.test(f))) out[f] = readFileSync(HERE + f); for (const f of SHARED) out[f] = readFileSync(PUBLIC + f); out["intel.js"] = readFileSync(new URL("./intel.mjs", import.meta.url)); // the same counting as the meeting page
  // Match patterns may not carry a port, so the manifest gets the address without it.
  out["manifest.json"] = Buffer.from(String(out["manifest.json"]).replaceAll("SERVER", server.replace(/:\d+$/, ""))); out["config.js"] = Buffer.from(String(out["config.js"]).replace('"SERVER"', JSON.stringify(server))); return out;
}
// The id that Chrome and Edge give the extension, worked out from the public key in its manifest.
export const extensionId = () => [...createHash("sha256").update(Buffer.from(JSON.parse(readFileSync(HERE + "manifest.json")).key, "base64")).digest("hex").slice(0, 32)].map(c => String.fromCharCode(97 + parseInt(c, 16))).join("");
export function zip(entries) {
  const parts = [], list = []; let at = 0; for (const [name, data] of Object.entries(entries)) {
    const n = Buffer.from("signflow/" + name), h = Buffer.alloc(30), c = Buffer.alloc(46); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x5c21, 12); h.writeUInt32LE(crc32(data), 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 30); c.writeUInt32LE(at, 42); list.push(c, n); parts.push(h, n, data); at += 30 + n.length + data.length; }
  const dir = Buffer.concat(list), e = Buffer.alloc(22), n = Object.keys(entries).length; e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(n, 8); e.writeUInt16LE(n, 10); e.writeUInt32LE(dir.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([...parts, dir, e]);
}
