import test from "node:test"; import assert from "node:assert/strict"; import { Budget } from "../app/lib/budget.mjs";
test("refuses past the total and the visitor limit, and settles once", () => {
  let now = 0; const b = new Budget({ total: 10, perVisitor: 4, now: () => now });
  const t = b.reserve("a", 3); assert.ok(t.ok); assert.equal(b.reserve("a", 2).reason, "visitor");
  b.settle(t, 1); b.settle(t, 1); assert.equal(b.spent, 1); assert.ok(b.reserve("a", 3).ok);
  assert.ok(b.reserve("b", 4).ok); assert.equal(b.reserve("c", 3).reason, "total");
  now = 86_400_000; assert.equal(b.reserve("a", 2).ok, true); assert.equal(b.reserve("d", 1).reason, "total");
});
