// Financial engine tests. Run: npm run test:money
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildExpenseShares, computeBalances, defaultParticipants, directDebts, eligibility, localDateInZone, membershipConflicts,
  minorToInput, parseAmountToMinor, periodsFor, settleUp, splitEqual, splitOrder, summarize, sumShares, validateExactSplit,
  zonedTimeToInstant, type ExpenseRecord, type MembershipPeriod,
} from "./engine.ts";

const TZ = "Asia/Kolkata";
const shareOf = (shares: { userId: string; shareMinor: number }[], id: string) => shares.find((s) => s.userId === id)?.shareMinor;
const unwrap = <T>(r: { ok: true; value: T } | { ok: false; error: string }): T => {
  if (!r.ok) throw new Error(`expected ok, got: ${r.error}`);
  return r.value;
};

// Aman, Riya, Karan from before Day 1 (4 Dec); Neha joins on Day 4 (7 Dec, 10:00 IST); Karan leaves 10 Dec 08:00 IST.
const members: MembershipPeriod[] = [
  { userId: "aman", joinedAt: "2026-12-01T09:00:00+05:30", leftAt: null },
  { userId: "riya", joinedAt: "2026-12-01T09:05:00+05:30", leftAt: null },
  { userId: "karan", joinedAt: "2026-12-01T09:10:00+05:30", leftAt: "2026-12-10T08:00:00+05:30" },
  { userId: "neha", joinedAt: "2026-12-07T10:00:00+05:30", leftAt: null },
];
const ctx = { memberships: members, timeZone: TZ, callerIsAdmin: false };
const draft = (over: Partial<Parameters<typeof buildExpenseShares>[0]> = {}) => ({
  amountMinor: 240000,
  splitType: "equal" as const,
  paidBy: "riya",
  expenseDate: "2026-12-05",
  expenseTime: null,
  participants: [{ userId: "aman" }, { userId: "riya" }, { userId: "karan" }],
  ...over,
});
const record = (over: Partial<ExpenseRecord>): ExpenseRecord => ({
  id: "x", title: "x", amountMinor: 0, currency: "INR", category: "food", expenseDate: "2026-12-05", expenseTime: null,
  paidBy: "riya", splitType: "equal", status: "paid", createdBy: "riya", shares: [], ...over,
});

// ---- The 12 required scenarios ---------------------------------------------

test("1. ₹900 split equally among three people → ₹300 each", () => {
  const s = unwrap(splitEqual(90000, ["aman", "riya", "karan"]));
  assert.deepEqual(s.map((x) => x.shareMinor), [30000, 30000, 30000]);
  assert.equal(sumShares(s), 90000);
});

test("2. ₹100 split equally among three → 33.34 + 33.33 + 33.33, exact to the paisa", () => {
  const s = unwrap(splitEqual(10000, ["aman", "riya", "karan"], "riya"));
  assert.equal(sumShares(s), 10000);
  assert.equal(shareOf(s, "riya"), 3334, "leftover paisa goes to the payer first");
  assert.equal(shareOf(s, "aman"), 3333);
  assert.equal(shareOf(s, "karan"), 3333);
  // Deterministic regardless of input order
  assert.deepEqual(unwrap(splitEqual(10000, ["karan", "aman", "riya"], "riya")), s);
  // Without the payer in the split: leftover goes by id order
  const t = unwrap(splitEqual(10000, ["karan", "aman", "neha"], "riya"));
  assert.deepEqual(t.map((x) => [x.userId, x.shareMinor]), [["aman", 3334], ["karan", 3333], ["neha", 3333]]);
});

test("3. exact split where amounts match the total", () => {
  const s = unwrap(validateExactSplit(150000, [{ userId: "aman", shareMinor: 100000 }, { userId: "riya", shareMinor: 50000 }]));
  assert.equal(sumShares(s), 150000);
  const b = unwrap(buildExpenseShares(draft({ splitType: "exact", amountMinor: 150000, participants: [{ userId: "aman", shareMinor: 100000 }, { userId: "riya", shareMinor: 50000 }] }), ctx));
  assert.equal(shareOf(b, "aman"), 100000);
});

test("4. exact split where amounts don't match is rejected (not saved)", () => {
  const short = validateExactSplit(150000, [{ userId: "aman", shareMinor: 100000 }, { userId: "riya", shareMinor: 49999 }]);
  assert.equal(short.ok, false);
  assert.match((short as { error: string }).error, /1 paise short/);
  const over = validateExactSplit(150000, [{ userId: "aman", shareMinor: 100000 }, { userId: "riya", shareMinor: 60000 }]);
  assert.match((over as { error: string }).error, /10000 paise more/);
  assert.equal(buildExpenseShares(draft({ splitType: "exact", participants: [{ userId: "aman", shareMinor: 1 }] }), ctx).ok, false);
});

test("5. expense shared by only selected participants", () => {
  const s = unwrap(buildExpenseShares(draft({ amountMinor: 420000, participants: [{ userId: "riya" }, { userId: "karan" }] }), ctx));
  assert.deepEqual(s.map((x) => x.userId).sort(), ["karan", "riya"]);
  assert.equal(shareOf(s, "aman"), undefined);
  const bal = computeBalances(["aman", "riya", "karan"], [record({ amountMinor: 420000, shares: s })]);
  assert.equal(bal.find((b) => b.userId === "aman")!.netMinor, 0, "unselected member owes nothing");
});

test("6. payer is also a participant: their own share is never owed to themselves", () => {
  const s = unwrap(splitEqual(240000, ["aman", "riya", "karan"], "riya"));
  const e = record({ amountMinor: 240000, paidBy: "riya", shares: s });
  const debts = directDebts([e]);
  assert.deepEqual(debts, [
    { from: "aman", to: "riya", amountMinor: 80000 },
    { from: "karan", to: "riya", amountMinor: 80000 },
  ]);
  const riya = computeBalances(["aman", "riya", "karan"], [e]).find((b) => b.userId === "riya")!;
  assert.equal(riya.netMinor, 160000, "Riya is owed 2,400 − her own 800");
});

test("7. late joiner excluded from earlier expenses by default", () => {
  // Riya's ₹2,400 dinner on Day 2 (5 Dec); Neha joins Day 4
  assert.equal(eligibility(periodsFor(members, "neha"), { expenseDate: "2026-12-05", expenseTime: "20:00" }, TZ).eligible, false);
  assert.deepEqual(defaultParticipants(members, { expenseDate: "2026-12-05", expenseTime: "20:00" }, TZ), ["aman", "karan", "riya"]);
  const r = buildExpenseShares(draft({ participants: [{ userId: "aman" }, { userId: "riya" }, { userId: "karan" }, { userId: "neha" }] }), ctx);
  assert.equal(r.ok, false, "a regular member can't add Neha to the Day 2 dinner");
  assert.match((r as { error: string }).error, /joined after this expense/);
  // Same day as joining but earlier time → still excluded
  assert.equal(eligibility(periodsFor(members, "neha"), { expenseDate: "2026-12-07", expenseTime: "09:30" }, TZ).eligible, false);
});

test("8. late joiner included in later expenses by default", () => {
  // Day 4 scooter rental split among all four
  const exp = { expenseDate: "2026-12-07", expenseTime: "11:00" };
  assert.deepEqual(defaultParticipants(members, exp, TZ), ["aman", "karan", "neha", "riya"]);
  const s = unwrap(buildExpenseShares(draft({ amountMinor: 160000, paidBy: "karan", ...exp, participants: ["aman", "riya", "karan", "neha"].map((userId) => ({ userId })) }), ctx));
  assert.equal(shareOf(s, "neha"), 40000);
  assert.ok(s.every((x) => !x.explicitlyIncluded));
  // Date-only expense on the joining day counts (join day is inclusive)
  assert.equal(eligibility(periodsFor(members, "neha"), { expenseDate: "2026-12-07", expenseTime: null }, TZ).eligible, true);
});

test("9. early leaver excluded from later expenses, kept on earlier ones", () => {
  const after = { expenseDate: "2026-12-10", expenseTime: "12:00" };
  assert.equal(eligibility(periodsFor(members, "karan"), after, TZ).eligible, false);
  assert.deepEqual(defaultParticipants(members, { expenseDate: "2026-12-11", expenseTime: null }, TZ), ["aman", "neha", "riya"]);
  const r = buildExpenseShares(draft({ ...after, participants: [{ userId: "aman" }, { userId: "karan" }] }), ctx);
  assert.match((r as { error: string }).error, /had left before this expense/);
  // Before leaving: still responsible
  assert.equal(eligibility(periodsFor(members, "karan"), { expenseDate: "2026-12-10", expenseTime: "07:59" }, TZ).eligible, true);
  // Rejoining opens a new period
  const rejoined = [...members, { userId: "karan", joinedAt: "2026-12-11T09:00:00+05:30", leftAt: null }];
  assert.equal(eligibility(periodsFor(rejoined, "karan"), { expenseDate: "2026-12-11", expenseTime: "10:00" }, TZ).eligible, true);
  assert.equal(eligibility(periodsFor(rejoined, "karan"), { expenseDate: "2026-12-10", expenseTime: "12:00" }, TZ).eligible, false);
});

test("10. an admin can explicitly include a late joiner in an earlier expense", () => {
  const all = ["aman", "riya", "karan", "neha"].map((userId) => ({ userId }));
  const s = unwrap(buildExpenseShares(draft({ participants: all }), { ...ctx, callerIsAdmin: true }));
  assert.equal(shareOf(s, "neha"), 60000);
  assert.equal(s.find((x) => x.userId === "neha")!.explicitlyIncluded, true);
  assert.ok(s.filter((x) => x.userId !== "neha").every((x) => !x.explicitlyIncluded));
  // A non-admin editing that expense later (same date) keeps the admin's override
  const previous = { expenseDate: "2026-12-05", expenseTime: null, shares: s };
  const kept = unwrap(buildExpenseShares(draft({ participants: all, amountMinor: 300000 }), { ...ctx, previous }));
  assert.equal(kept.find((x) => x.userId === "neha")!.explicitlyIncluded, true);
  // …but moving it to another date re-checks eligibility
  assert.equal(buildExpenseShares(draft({ participants: all, expenseDate: "2026-12-04" }), { ...ctx, previous }).ok, false);
  // …and can't add a new override
  assert.equal(buildExpenseShares(draft({ participants: all }), { ...ctx, previous: { ...previous, shares: [] } }).ok, false);
  // Non-members can't be included even by admins
  assert.equal(buildExpenseShares(draft({ participants: [{ userId: "stranger" }] }), { ...ctx, callerIsAdmin: true }).ok, false);
});

test("11. historical shares don't change when someone joins later", () => {
  const before = [members[0]!, members[1]!, members[2]!];
  const dinner = record({
    amountMinor: 240000,
    shares: unwrap(buildExpenseShares(draft(), { ...ctx, memberships: before })),
  });
  const snapshot = JSON.stringify(dinner);
  const balBefore = computeBalances(["aman", "riya", "karan"], [dinner]);
  // Neha joins → new membership list
  const balAfter = computeBalances(["aman", "riya", "karan", "neha"], [dinner]);
  assert.equal(JSON.stringify(dinner), snapshot, "record untouched");
  for (const b of balBefore) assert.equal(balAfter.find((x) => x.userId === b.userId)!.netMinor, b.netMinor);
  assert.equal(balAfter.find((x) => x.userId === "neha")!.netMinor, 0);
  assert.deepEqual(membershipConflicts(dinner, members, TZ), []);
});

test("12. a planned expense isn't double-counted after it's marked paid", () => {
  const hotel = record({ id: "hotel", amountMinor: 2250000, status: "planned", paidBy: "aman", shares: unwrap(splitEqual(2250000, ["aman", "riya", "karan"], "aman")) });
  const food = record({ id: "food", amountMinor: 90000, shares: unwrap(splitEqual(90000, ["aman", "riya", "karan"], "riya")) });
  const t1 = summarize([hotel, food]);
  assert.deepEqual([t1.paidMinor, t1.plannedMinor, t1.totalMinor], [90000, 2250000, 2340000]);
  const plannedBal = computeBalances(["aman", "riya", "karan"], [hotel, food]);
  assert.equal(plannedBal.find((b) => b.userId === "aman")!.paidMinor, 0, "planned expenses don't create debts yet");

  const paidHotel = { ...hotel, status: "paid" as const }; // same row, status changes
  const t2 = summarize([paidHotel, food]);
  assert.deepEqual([t2.paidMinor, t2.plannedMinor, t2.totalMinor], [2340000, 0, 2340000], "total unchanged, moved from planned to paid");
  const bal = computeBalances(["aman", "riya", "karan"], [paidHotel, food]);
  assert.equal(bal.find((b) => b.userId === "aman")!.paidMinor, 2250000, "counted exactly once");
  assert.equal(bal.reduce((a, b) => a + b.netMinor, 0), 0);
});

// ---- Extra edge cases ----------------------------------------------------

test("amount parsing never uses floating point and rejects bad input", () => {
  assert.equal(unwrap(parseAmountToMinor("900")), 90000);
  assert.equal(unwrap(parseAmountToMinor("0.1")), 10);
  assert.equal(unwrap(parseAmountToMinor("1,234.56")), 123456);
  assert.equal(unwrap(parseAmountToMinor("₹ 2400.5")), 240050);
  assert.equal(unwrap(parseAmountToMinor("0.29")), 29); // 0.29*100 = 28.999… in floats
  assert.equal(unwrap(parseAmountToMinor("1500", 0)), 1500);
  for (const bad of ["", "0", "0.00", "-5", "abc", "1.234", "1e5", ".", "12.3.4"]) assert.equal(parseAmountToMinor(bad).ok, false, bad);
  assert.equal(parseAmountToMinor("99999999999999").ok, false);
  assert.equal(minorToInput(123456), "1234.56");
  assert.equal(minorToInput(5), "0.05");
});

test("zero, negative, fractional and tiny amounts are rejected safely", () => {
  assert.equal(splitEqual(0, ["a"]).ok, false);
  assert.equal(splitEqual(-300, ["a"]).ok, false);
  assert.equal(splitEqual(10.5, ["a"]).ok, false);
  assert.equal(splitEqual(Number.NaN, ["a"]).ok, false);
  assert.equal(splitEqual(2, ["a", "b", "c"]).ok, false, "can't give someone a zero share");
  assert.equal(splitEqual(100, []).ok, false);
  assert.equal(splitEqual(100, ["a", "a"]).ok, false);
  assert.equal(validateExactSplit(100, [{ userId: "a", shareMinor: 100 }, { userId: "b", shareMinor: 0 }]).ok, false);
  assert.equal(validateExactSplit(100, [{ userId: "a", shareMinor: 150 }, { userId: "b", shareMinor: -50 }]).ok, false);
});

test("equal split always sums exactly (exhaustive small cases)", () => {
  const ids = ["p1", "p2", "p3", "p4", "p5", "p6", "p7"];
  for (let n = 1; n <= ids.length; n++) {
    for (let total = n; total <= 2000; total += 7) {
      const s = unwrap(splitEqual(total, ids.slice(0, n), "p3"));
      assert.equal(sumShares(s), total);
      const max = Math.max(...s.map((x) => x.shareMinor));
      const min = Math.min(...s.map((x) => x.shareMinor));
      assert.ok(max - min <= 1, "shares differ by at most one paisa");
    }
  }
});

test("settlement: fewest transfers, deterministic, balances sum to zero", () => {
  const e1 = record({ amountMinor: 240000, paidBy: "riya", shares: unwrap(splitEqual(240000, ["aman", "riya", "karan"], "riya")) });
  const e2 = record({ amountMinor: 160000, paidBy: "karan", shares: unwrap(splitEqual(160000, ["aman", "riya", "karan", "neha"], "karan")) });
  const e3 = record({ amountMinor: 10000, paidBy: "aman", shares: unwrap(splitEqual(10000, ["aman", "riya", "karan"], "aman")) });
  const bal = computeBalances(["aman", "riya", "karan", "neha"], [e1, e2, e3]);
  assert.equal(bal.reduce((a, b) => a + b.netMinor, 0), 0);
  const t = settleUp(bal);
  assert.ok(t.length <= 3);
  // Applying the transfers zeroes every balance
  const net = new Map(bal.map((b) => [b.userId, b.netMinor]));
  for (const x of t) {
    net.set(x.from, net.get(x.from)! + x.amountMinor);
    net.set(x.to, net.get(x.to)! - x.amountMinor);
  }
  assert.ok([...net.values()].every((v) => v === 0));
  assert.deepEqual(settleUp([...bal].reverse()), t, "order of input doesn't matter");
});

test("time-zone helpers", () => {
  assert.equal(localDateInZone("2026-12-06T20:00:00Z", TZ), "2026-12-07"); // 01:30 IST next day
  assert.equal(new Date(zonedTimeToInstant("2026-12-07", "10:00", TZ)).toISOString(), "2026-12-07T04:30:00.000Z");
  assert.equal(new Date(zonedTimeToInstant("2026-03-08", "03:30", "America/New_York")).toISOString(), "2026-03-08T07:30:00.000Z"); // after DST jump
});

test("editing keeps people whose membership changed later (same date), like the SQL", () => {
  const hotel = unwrap(splitEqual(30000, ["aman", "riya", "karan"]));
  const previous = { expenseDate: "2026-12-11", expenseTime: null, shares: hotel };
  const r = unwrap(buildExpenseShares(draft({ amountMinor: 30000, expenseDate: "2026-12-11", participants: [{ userId: "aman" }, { userId: "riya" }, { userId: "karan" }] }), { ...ctx, previous }));
  assert.equal(r.find((x) => x.userId === "karan")!.explicitlyIncluded, false);
  assert.equal(buildExpenseShares(draft({ amountMinor: 30000, expenseDate: "2026-12-12", participants: [{ userId: "aman" }, { userId: "karan" }] }), { ...ctx, previous }).ok, false);
});

test("an expense whose member later left is flagged, not silently changed", () => {
  // Planned Day 7 hotel split among all three, created before Karan left
  const hotel = record({ expenseDate: "2026-12-11", status: "planned", amountMinor: 30000, shares: unwrap(splitEqual(30000, ["aman", "riya", "karan"])) });
  assert.deepEqual(membershipConflicts(hotel, members, TZ), ["karan"]);
  assert.equal(hotel.shares.length, 3);
});

test("split order puts the payer first, then ids", () => {
  assert.deepEqual(splitOrder(["c", "b", "a"], "b"), ["b", "a", "c"]);
  assert.deepEqual(splitOrder(["c", "b", "a"], "z"), ["a", "b", "c"]);
});
