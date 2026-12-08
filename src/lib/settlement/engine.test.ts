// Settlement engine tests. Run: npm run test:settlement
import { test } from "node:test";
import assert from "node:assert/strict";
import { splitEqual, type ExpenseRecord } from "../expenses/engine.ts";
import {
  buildSettlementPlan, checkZeroSum, computePositions, simplifyDebts, validatePayment, verifyTransfers, type RecordedSettlement,
} from "./engine.ts";

const ok = <T>(r: { ok: true; value: T } | { ok: false; error: string }): T => {
  if (!r.ok) throw new Error(`expected ok, got: ${r.error}`);
  return r.value;
};
let n = 0;
const exp = (amountMinor: number, paidBy: string, ids: string[], status: "paid" | "planned" = "paid", shares?: Record<string, number>): ExpenseRecord => ({
  id: `e${++n}`, title: `Expense ${n}`, amountMinor, currency: "INR", category: "food", expenseDate: "2026-12-05", expenseTime: null,
  paidBy, splitType: shares ? "exact" : "equal", status, createdBy: paidBy,
  shares: shares
    ? Object.entries(shares).map(([userId, shareMinor]) => ({ userId, shareMinor, explicitlyIncluded: false }))
    : ok(splitEqual(amountMinor, ids, paidBy)),
});
const bal = (o: Record<string, number>) => Object.entries(o).map(([userId, amountMinor]) => ({ userId, amountMinor }));
const pos = (plan: ReturnType<typeof buildSettlementPlan>, id: string) => ok(plan).positions.find((p) => p.userId === id)!;
const settlement = (from: string, to: string, amountMinor: number, status: "settled" | "voided" = "settled"): RecordedSettlement => ({
  id: `s-${from}-${to}-${amountMinor}`, from, to, amountMinor, status, settledAt: "2026-12-12T10:00:00Z", recordedBy: "aman",
  voidedAt: status === "voided" ? "2026-12-12T11:00:00Z" : null, voidedBy: status === "voided" ? "aman" : null, voidReason: null,
});
const three = ["aman", "riya", "karan"];

test("1. one member pays an expense shared by three", () => {
  const plan = buildSettlementPlan(three, [exp(90000, "aman", three)]);
  assert.equal(pos(plan, "aman").paidMinor, 90000);
  assert.equal(pos(plan, "aman").consumedMinor, 30000);
  assert.equal(pos(plan, "aman").netMinor, 60000);
  assert.equal(pos(plan, "riya").netMinor, -30000);
  assert.deepEqual(ok(plan).transfers, [
    { from: "karan", to: "aman", amountMinor: 30000 },
    { from: "riya", to: "aman", amountMinor: 30000 },
  ]);
});

test("2. payer who participates: own share is not owed to themselves", () => {
  const plan = ok(buildSettlementPlan(three, [exp(240000, "riya", three)]));
  const riya = plan.positions.find((p) => p.userId === "riya")!;
  assert.equal(riya.netMinor, 160000, "Riya paid 2,400, consumed 800 → +1,600 (not +2,400)");
  assert.equal(plan.transfers.reduce((s, t) => s + t.amountMinor, 0), 160000);
  assert.ok(plan.transfers.every((t) => t.to === "riya" && t.from !== "riya"));
});

test("3. two members with equal and opposite balances → one payment", () => {
  assert.deepEqual(ok(simplifyDebts(bal({ aman: 50000, riya: -50000 }))), [{ from: "riya", to: "aman", amountMinor: 50000 }]);
});

test("4. circular debts collapse (no circular payments)", () => {
  // A paid for B, B paid for C, C paid for A — same amounts → everyone is even
  const e = [exp(10000, "aman", [], "paid", { riya: 10000 }), exp(10000, "riya", [], "paid", { karan: 10000 }), exp(10000, "karan", [], "paid", { aman: 10000 })];
  const plan = ok(buildSettlementPlan(three, e));
  assert.ok(plan.positions.every((p) => p.netMinor === 0));
  assert.deepEqual(plan.transfers, [], "no payments needed");
  // Uneven cycle: A→B 300, B→C 200, C→A 100 (who owes whom) → 2 payments, not 3
  const e2 = [exp(30000, "riya", [], "paid", { aman: 30000 }), exp(20000, "karan", [], "paid", { riya: 20000 }), exp(10000, "aman", [], "paid", { karan: 10000 })];
  const t = ok(buildSettlementPlan(three, e2)).transfers;
  assert.ok(t.length <= 2);
  assert.deepEqual(verifyTransfers(bal({ aman: -20000, riya: 10000, karan: 10000 }), t), []);
  // No one both pays and receives
  const payers = new Set(t.map((x) => x.from));
  assert.ok(t.every((x) => !payers.has(x.to)));
});

test("5. multiple creditors and debtors", () => {
  const b = bal({ a: 70000, b: 30000, c: -40000, d: -35000, e: -25000 });
  const t = ok(simplifyDebts(b));
  assert.deepEqual(verifyTransfers(b, t), []);
  assert.ok(t.length <= 4);
  assert.deepEqual(t, ok(simplifyDebts([...b].reverse())), "deterministic regardless of input order");
});

test("6. unequal balances with paise-level amounts", () => {
  const e = [exp(10000, "aman", three), exp(285000, "karan", ["aman", "riya", "karan", "neha"]), exp(333, "riya", three)];
  const plan = ok(buildSettlementPlan([...three, "neha"], e));
  const sum = plan.positions.reduce((s, p) => s + p.netMinor, 0);
  assert.equal(sum, 0);
  assert.ok(plan.transfers.every((t) => Number.isSafeInteger(t.amountMinor)));
  assert.deepEqual(verifyTransfers(plan.positions.map((p) => ({ userId: p.userId, amountMinor: p.remainingMinor })), plan.transfers), []);
  assert.equal(plan.positions.find((p) => p.userId === "neha")!.netMinor, -71250, "Neha owes ₹712.50");
});

test("7. zero balances → settled, no transfers", () => {
  const plan = ok(buildSettlementPlan(three, [exp(30000, "aman", ["aman"])]));
  assert.deepEqual(plan.transfers, []);
  assert.ok(plan.positions.every((p) => p.state === "settled"));
  assert.deepEqual(ok(simplifyDebts(bal({ a: 0, b: 0 }))), []);
  assert.deepEqual(ok(buildSettlementPlan(three, [])).transfers, [], "no expenses at all");
});

test("8. invalid balances that don't sum to zero are refused with a useful error", () => {
  const r = simplifyDebts(bal({ a: 100, b: -99 }));
  assert.equal(r.ok, false);
  assert.match((r as { error: string }).error, /sum to 1 paise instead of 0/);
  assert.equal(checkZeroSum(bal({ a: 0.5, b: -0.5 })).ok, false, "fractional paise rejected");
  // A corrupt expense (shares ≠ amount) is named, no settlement produced
  const broken = { ...exp(30000, "aman", three), title: "Broken dinner" };
  broken.shares = broken.shares.map((s, i) => (i === 0 ? { ...s, shareMinor: s.shareMinor + 1 } : s));
  const p = buildSettlementPlan(three, [broken]);
  assert.equal(p.ok, false);
  assert.match((p as { error: string }).error, /"Broken dinner"/);
  assert.equal(simplifyDebts(bal({ a: 1, a2: -1 })).ok, true);
  assert.equal(simplifyDebts([{ userId: "a", amountMinor: 1 }, { userId: "a", amountMinor: -1 }]).ok, false, "duplicate person rejected");
});

test("9. no person pays themselves; 10. outgoing equals incoming (randomised)", () => {
  let seed = 42;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  for (let round = 0; round < 500; round++) {
    const people = Array.from({ length: 2 + Math.floor(rnd() * 8) }, (_, i) => `p${i}`);
    const balances = people.map((userId) => ({ userId, amountMinor: Math.floor(rnd() * 2_000_000) - 1_000_000 }));
    const fix = balances.reduce((s, b) => s + b.amountMinor, 0);
    balances[0]!.amountMinor -= fix; // make it sum to zero
    const t = ok(simplifyDebts(balances));
    assert.ok(t.every((x) => x.from !== x.to), "nobody pays themselves");
    assert.ok(t.every((x) => x.amountMinor > 0 && Number.isSafeInteger(x.amountMinor)), "all positive integers");
    const out = t.reduce((s, x) => s + x.amountMinor, 0);
    const owed = balances.filter((b) => b.amountMinor > 0).reduce((s, b) => s + b.amountMinor, 0);
    const owing = balances.filter((b) => b.amountMinor < 0).reduce((s, b) => s - b.amountMinor, 0);
    assert.equal(out, owed, "total paid out = total creditors receive");
    assert.equal(out, owing, "= total debtors owe");
    assert.deepEqual(verifyTransfers(balances, t), []);
    assert.ok(t.length <= balances.filter((b) => b.amountMinor !== 0).length - 1 || t.length === 0);
  }
});

test("11. planned expenses are excluded from balances and settlement", () => {
  const plan = ok(buildSettlementPlan(three, [exp(90000, "aman", three), exp(2250000, "riya", three, "planned")]));
  assert.equal(plan.totals.expenditureMinor, 90000);
  assert.equal(plan.totals.plannedMinor, 2250000);
  assert.equal(plan.totals.plannedCount, 1);
  assert.equal(plan.positions.find((p) => p.userId === "riya")!.paidMinor, 0);
  assert.equal(plan.transfers.reduce((s, t) => s + t.amountMinor, 0), 60000);
});

test("12. recorded payments don't modify expense records, only what's outstanding", () => {
  const expenses = [exp(90000, "aman", three), exp(60000, "riya", ["riya", "karan"])];
  const snapshot = JSON.stringify(expenses);
  const before = ok(buildSettlementPlan(three, expenses));
  const pay = settlement("karan", "aman", 30000);
  const after = ok(buildSettlementPlan(three, expenses, [pay]));
  assert.equal(JSON.stringify(expenses), snapshot, "expense records untouched");
  for (const p of after.positions) {
    const b = before.positions.find((x) => x.userId === p.userId)!;
    assert.equal(p.netMinor, b.netMinor, "historical net balance unchanged");
    assert.equal(p.paidMinor, b.paidMinor);
    assert.equal(p.consumedMinor, b.consumedMinor);
  }
  // Aman +600, Riya 0, Karan −600. After Karan pays ₹300, he still owes Aman ₹300.
  assert.equal(after.positions.find((p) => p.userId === "karan")!.remainingMinor, -30000, "Karan's outstanding drops from ₹600 to ₹300");
  assert.equal(after.totals.settledMinor, 30000);
  assert.equal(after.totals.outstandingMinor, before.totals.outstandingMinor - 30000);
  assert.deepEqual(after.transfers, [{ from: "karan", to: "aman", amountMinor: 30000 }], "only the unpaid remainder is suggested");
  // Voided payments are ignored
  const voided = ok(buildSettlementPlan(three, expenses, [settlement("karan", "aman", 30000, "voided")]));
  assert.deepEqual(voided.transfers, before.transfers);
  // Fully settled
  const all = ok(buildSettlementPlan(three, expenses, before.transfers.map((t) => settlement(t.from, t.to, t.amountMinor))));
  assert.deepEqual(all.transfers, []);
  assert.equal(all.totals.outstandingMinor, 0);
  assert.ok(all.positions.every((p) => p.state === "settled"));
});

test("payment validation blocks duplicates, over-payment, wrong direction and self-payment", () => {
  const expenses = [exp(90000, "aman", three)];
  const p0 = computePositions(three, expenses);
  assert.equal(validatePayment(p0, "karan", "aman", 30000).ok, true);
  assert.equal(validatePayment(p0, "karan", "aman", 30001).ok, false, "more than owed");
  assert.equal(validatePayment(p0, "aman", "karan", 100).ok, false, "wrong direction");
  assert.equal(validatePayment(p0, "karan", "karan", 100).ok, false, "self");
  assert.equal(validatePayment(p0, "karan", "riya", 100).ok, false, "Riya isn't owed");
  assert.equal(validatePayment(p0, "karan", "aman", 0).ok, false);
  const p1 = computePositions(three, expenses, [settlement("karan", "aman", 30000)]);
  assert.equal(validatePayment(p1, "karan", "aman", 30000).ok, false, "recording the same payment twice is refused");
  assert.equal(validatePayment(p1, "riya", "aman", 30000).ok, true);
});

test("late joiners and early leavers: only their stored shares count", () => {
  // Neha joined later: not in the first expense; Karan left early: not in the last
  const e = [exp(240000, "riya", three), exp(160000, "karan", [...three, "neha"]), exp(90000, "aman", ["aman", "riya", "neha"])];
  const plan = ok(buildSettlementPlan([...three, "neha"], e));
  const neha = plan.positions.find((p) => p.userId === "neha")!;
  assert.equal(neha.consumedMinor, 40000 + 30000, "Neha only pays for what she shared");
  const karan = plan.positions.find((p) => p.userId === "karan")!;
  assert.equal(karan.consumedMinor, 80000 + 40000, "Karan isn't charged for the later expense");
});
