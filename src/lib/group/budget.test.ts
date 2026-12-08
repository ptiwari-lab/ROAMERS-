import { test } from "node:test";
import assert from "node:assert/strict";
import { budgetSummary, exceedsBudget } from "./budget.ts";

test("paid and committed are counted once; planned is separate", () => {
  const s = budgetSummary(1_000_000, [
    { amount: 300_000, status: "paid", kind: "standard" },
    { amount: 200_000, status: "paid", kind: "compulsory" },
    { amount: 150_000, status: "planned", kind: "optional" },
    { amount: 400_000, status: "planned", kind: "standard" },
  ]);
  assert.equal(s.actualPaid, 500_000);
  assert.equal(s.committed, 150_000);
  assert.equal(s.planned, 400_000);
  assert.equal(s.used, 650_000);
  assert.equal(s.remaining, 350_000);
  assert.equal(s.percentUsed, 65);
  assert.equal(s.alertLevel, 0);
});

test("a commitment that gets paid moves from committed to paid — no double counting", () => {
  const before = budgetSummary(100_000, [{ amount: 50_000, status: "planned", kind: "optional" }]);
  const after = budgetSummary(100_000, [{ amount: 50_000, status: "paid", kind: "optional" }]);
  assert.equal(before.used, after.used);
  assert.equal(before.committed + before.actualPaid, after.committed + after.actualPaid);
});

test("alert thresholds at exactly 75 / 90 / 100 %", () => {
  const at = (used: number) => budgetSummary(1_000, [{ amount: used, status: "paid" }]).alertLevel;
  assert.equal(at(749), 0);
  assert.equal(at(750), 75);
  assert.equal(at(899), 75);
  assert.equal(at(900), 90);
  assert.equal(at(999), 90);
  assert.equal(at(1_000), 100);
  assert.equal(at(5_000), 100);
});

test("over budget: negative remaining, percent above 100", () => {
  const s = budgetSummary(1_000, [{ amount: 1_250, status: "paid" }]);
  assert.equal(s.remaining, -250);
  assert.equal(s.percentUsed, 125);
});

test("percent is floored, never rounded up into the next alert", () => {
  const s = budgetSummary(3, [{ amount: 2, status: "paid" }]);
  assert.equal(s.percentUsed, 66);
});

test("exceedsBudget", () => {
  const s = budgetSummary(1_000, [{ amount: 600, status: "paid" }]);
  assert.equal(exceedsBudget(s, 400), false);
  assert.equal(exceedsBudget(s, 401), true);
});

test("rejects bad input", () => {
  assert.throws(() => budgetSummary(0, []));
  assert.throws(() => budgetSummary(1.5, []));
  assert.throws(() => budgetSummary(100, [{ amount: 0.5, status: "paid" }]));
});
