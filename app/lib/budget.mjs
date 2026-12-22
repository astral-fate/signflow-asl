// Keeps spending inside a total and a per-visitor daily limit. Credits are reserved before a call and corrected after it.
const DAY = 86_400_000;
export class Budget {
  constructor({ total, perVisitor, now = Date.now }) { Object.assign(this, { total, perVisitor, now, spent: 0, visitors: new Map() }); }
  #visitor(id) {
    for (const [k, v] of this.visitors) if (this.now() - v.since >= DAY) this.visitors.delete(k);
    if (!this.visitors.has(id)) this.visitors.set(id, { since: this.now(), spent: 0 });
    return this.visitors.get(id);
  }
  reserve(id, credits) {
    const v = this.#visitor(id);
    if (this.spent + credits > this.total) return { ok: false, reason: "total" };
    if (v.spent + credits > this.perVisitor) return { ok: false, reason: "visitor" };
    this.spent += credits; v.spent += credits;
    return { ok: true, v, credits, open: true };
  }
  settle(t, actual) { if (!t.open) return; t.open = false; this.spent += actual - t.credits; t.v.spent += actual - t.credits; }
}
