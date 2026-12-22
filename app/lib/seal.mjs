// On hosts that run several copies of the server, memory is not shared. What a visitor needs next time travels with them instead,
// encrypted so they can neither read nor change it. Ids look random, and stop working after an hour.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto"; import { deflateRawSync, inflateRawSync } from "node:zlib";
export function createSeal(secret, now = Date.now) {
  const derive = name => Buffer.from(hkdfSync("sha256", secret, "", "signflow " + name, 32)), key = derive("seal");
  return {
    salt: derive("visitor"), // the same on every copy, so a visitor is recognised everywhere
    pack(o, ms = 3_600_000) { const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv), b = Buffer.concat([c.update(deflateRawSync(JSON.stringify({ ...o, until: now() + ms }))), c.final()]); return Buffer.concat([iv, c.getAuthTag(), b]).toString("base64url"); },
    open(id) { try { const b = Buffer.from(id, "base64url"), d = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12), { authTagLength: 16 }); d.setAuthTag(b.subarray(12, 28)); const o = JSON.parse(inflateRawSync(Buffer.concat([d.update(b.subarray(28)), d.final()]), { maxOutputLength: 1e6 })); return o.until > now() ? o : null; } catch { return null; } },
  };
}
