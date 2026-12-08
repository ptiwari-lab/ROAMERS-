// Analytics tests. Run: npm run test:analytics
import { test } from "node:test";
import assert from "node:assert/strict";
import { splitEqual, type ExpenseCategory, type ExpenseRecord } from "../expenses/engine.ts";
import type { RecordedSettlement } from "../settlement/engine.ts";
import { buildAnalytics, datesBetween, wholePercents } from "./engine.ts";

const ok = <T>(r: { ok: true; value: T } | { ok: false; error: string }): T => {
  if (!r.ok) throw new Error(`expected ok, got: ${r.error}`);
  return r.value;
};
let n = 0;
const exp = (amountMinor: number, paidBy: string, ids: string[], o: { status?: "paid" | "planned"; date?: string; category?: ExpenseCategory } = {}): ExpenseRecord => ({
  id: `e${++n}`, title: `Expense ${n}`, amountMinor, currency: "INR", category: o.category ?? "food", expenseDate: o.date ?? "2026-12-05", expenseTime: null,
  paidBy, splitType: "equal", status: o.status ?? "paid", createdBy: paidBy, shares: ok(splitEqual(amountMinor, ids, paidBy)),
});
const three = ["aman", "riya", "karan"];
const base = { userIds: three, activeUserIds: three, settlements: [] as RecordedSettlement[], startDate: "2026-12-04", endDate: "2026-12-07" };

test("trip dates are inclusive and cross month ends", () => {
  assert.deepEqual(datesBetween("2026-12-30", "2027-01-02"), ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  assert.deepEqual(datesBetween("2026-12-04", "2026-12-04"), ["2026-12-04"]);
});

test("whole percentages always total 100", () => {
  assert.deepEqual(wholePercents([1, 1, 1]), [34, 33, 33]);
  assert.equal(wholePercents([33333, 33333, 33334, 1]).reduce((s, x) => s + x, 0), 100);
  assert.deepEqual(wholePercents([0, 0]), [0, 0]);
});

test("planned expenses are excluded from actual spend, categories and members, but listed separately", () => {
  const a = ok(buildAnalytics({ ...base, expenses: [
    exp(90000, "aman", three, { category: "food" }),
    exp(3000000, "riya", three, { status: "planned", category: "stay", date: "2026-12-06" }),
  ] }));
  assert.equal(a.totals.actualMinor, 90000);
  assert.equal(a.totals.plannedMinor, 3000000);
  assert.equal(a.totals.paidCount, 1);
  assert.equal(a.totals.plannedCount, 1);
  assert.equal(a.totals.expenseCount, 2);
  assert.deepEqual(a.categories.map((c) => c.category), ["food"], "planned hotel is not in the category chart");
  assert.equal(a.members.find((m) => m.userId === "riya")!.paidMinor, 0, "Riya's planned booking isn't counted as paid");
  assert.equal(a.daily.find((d) => d.date === "2026-12-06")!.actualMinor, 0);
  assert.equal(a.daily.find((d) => d.date === "2026-12-06")!.plannedMinor, 3000000);
});

test("no double counting: categories, days and members each sum to the actual total", () => {
  const e = [
    exp(120000, "aman", three, { category: "stay", date: "2026-12-04" }),
    exp(45050, "riya", three, { category: "food", date: "2026-12-04" }),
    exp(9999, "karan", ["karan", "riya"], { category: "transport", date: "2026-12-06" }),
    exp(30000, "aman", ["aman"], { category: "shopping", date: "2026-12-07" }),
  ];
  const a = ok(buildAnalytics({ ...base, expenses: e }));
  const total = 120000 + 45050 + 9999 + 30000;
  assert.equal(a.totals.actualMinor, total);
  assert.equal(a.categories.reduce((s, c) => s + c.amountMinor, 0), total);
  assert.equal(a.daily.reduce((s, d) => s + d.actualMinor, 0), total);
  assert.equal(a.members.reduce((s, m) => s + m.paidMinor, 0), total, "total paid = actual");
  assert.equal(a.members.reduce((s, m) => s + m.consumedMinor, 0), total, "total consumed = actual");
  assert.equal(a.members.reduce((s, m) => s + m.netMinor, 0), 0, "nets sum to zero");
  assert.equal(a.categories.reduce((s, c) => s + c.percent, 0), 100);
  assert.deepEqual(a.categories.map((c) => c.category), ["stay", "food", "transport", "shopping"], "fixed category order");
});

test("every trip day appears (zeros included); expenses outside the dates are kept, not dropped", () => {
  const a = ok(buildAnalytics({ ...base, expenses: [exp(1000, "aman", three, { date: "2026-12-05" }), exp(2000, "aman", three, { date: "2026-12-10" })] }));
  assert.deepEqual(a.daily.map((d) => [d.date, d.dayNumber, d.actualMinor]), [
    ["2026-12-04", 1, 0], ["2026-12-05", 2, 1000], ["2026-12-06", 3, 0], ["2026-12-07", 4, 0], ["2026-12-10", null, 2000],
  ]);
  assert.equal(a.totals.tripDays, 4);
  assert.equal(a.totals.perDayMinor, 750);
  assert.equal(a.totals.biggestDay!.date, "2026-12-10");
});

test("member figures match the saved shares (late joiner only pays for their expenses)", () => {
  // Neha joins later: only part of the second expense.
  const four = [...three, "neha"];
  const a = ok(buildAnalytics({ ...base, userIds: four, activeUserIds: four, expenses: [exp(90000, "aman", three), exp(40000, "riya", four)] }));
  const neha = a.members.find((m) => m.userId === "neha")!;
  assert.equal(neha.consumedMinor, 10000);
  assert.equal(neha.netMinor, -10000);
  assert.equal(neha.state, "owes");
  assert.equal(a.members.find((m) => m.userId === "aman")!.paidCount, 1);
});

test("settlement progress reflects recorded payments; voided ones don't count", () => {
  const e = [exp(90000, "aman", three)];
  const pay = (amountMinor: number, status: "settled" | "voided"): RecordedSettlement => ({
    id: `p${amountMinor}${status}`, from: "riya", to: "aman", amountMinor, status, settledAt: "2026-12-08T10:00:00Z", recordedBy: "aman",
    voidedAt: status === "voided" ? "2026-12-08T11:00:00Z" : null, voidedBy: status === "voided" ? "aman" : null, voidReason: null,
  });
  const a0 = ok(buildAnalytics({ ...base, expenses: e }));
  assert.deepEqual([a0.settlement.settledMinor, a0.settlement.outstandingMinor, a0.settlement.progressPercent, a0.settlement.transfersRemaining], [0, 60000, 0, 2]);
  const a1 = ok(buildAnalytics({ ...base, expenses: e, settlements: [pay(30000, "settled"), pay(30000, "voided")] }));
  assert.deepEqual([a1.settlement.settledMinor, a1.settlement.outstandingMinor, a1.settlement.progressPercent, a1.settlement.paymentsRecorded], [30000, 30000, 50, 1]);
  assert.equal(a1.totals.actualMinor, 90000, "payments never change spending");
});

test("empty trip: zeros everywhere, 100% settled, no categories", () => {
  const a = ok(buildAnalytics({ ...base, expenses: [] }));
  assert.equal(a.totals.actualMinor, 0);
  assert.deepEqual(a.categories, []);
  assert.equal(a.daily.length, 4);
  assert.equal(a.totals.biggestDay, null);
  assert.equal(a.settlement.progressPercent, 100);
});

test("corrupt saved shares are refused rather than charted", () => {
  const bad = exp(10000, "aman", three);
  bad.shares[0]!.shareMinor += 1;
  const r = buildAnalytics({ ...base, expenses: [bad] });
  assert.equal(r.ok, false);
});
