import test from "node:test"; import assert from "node:assert/strict"; import { createApp } from "../app/server.mjs"; import { Budget } from "../app/lib/budget.mjs"; import { extensionId } from "../app/lib/extension.mjs";
test("the extension works without a code only when that is switched on; everyone else still needs one", async () => {
  for (const openExtension of [false, true]) {
    const app = createApp({ key: "k", accessCode: "right", openExtension, budget: new Budget({ total: 1, perVisitor: 1 }), embed: async a => a.map(() => [1]) }); await new Promise(r => app.listen(0, "127.0.0.1", r)); const url = `http://127.0.0.1:${app.address().port}/api/access`, ask = async headers => (await fetch(url, { method: "POST", headers })).status;
    try { const ours = `chrome-extension://${extensionId()}`; assert.equal(await ask({ Origin: ours }), openExtension ? 200 : 401); assert.equal(await ask({ Origin: ours, "X-Access-Code": "right" }), 200); assert.equal(await ask({}), 401); assert.equal(await ask({ Origin: "chrome-extension://" + "a".repeat(32) }), 403); } finally { app.closeAllConnections(); app.close(); }
  }
});
