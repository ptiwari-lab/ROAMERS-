/**
 * ROAMERS financial engine.
 *
 * Rules
 * - Money is always an integer number of MINOR units (paise for INR).
 *   No floating-point arithmetic touches money; amounts typed by people
 *   are parsed from strings straight into integers.
 * - Everything is deterministic: same input → same output, no randomness,
 *   no locale-dependent ordering, no LLMs.
 * - The SQL function save_expense() (supabase/migrations/20261207000005_expenses.sql)
 *   applies the same split and eligibility rules on the server, which is
 *   the source of truth for saved data. Keep the two in step.
 *
 * This file has no imports so Node can test it directly (engine.test.ts).
 */

// ---------- Types --------------------------------------------------------

export type SplitType = "equal" | "exact";
export type ExpenseStatus = "planned" | "paid";
export type ExpenseCategory = "stay" | "food" | "transport" | "activities" | "shopping" | "other";

export const CATEGORIES: ExpenseCategory[] = ["stay", "food", "transport", "activities", "shopping", "other"];
export const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  stay: "Stay",
  food: "Food",
  transport: "Transport",
  activities: "Activities",
  shopping: "Shopping",
  other: "Other",
};

/** Upper bound for a single expense (10^11 minor units = ₹1,00,00,00,000). */
export const MAX_AMOUNT_MINOR = 100_000_000_000;

/** One period of membership. A person who leaves and rejoins has two. */
export interface MembershipPeriod {
  userId: string;
  /** ISO timestamp. */
  joinedAt: string;
  /** ISO timestamp, or null while still a member. */
  leftAt: string | null;
}

export interface ExpenseShare {
  userId: string;
  shareMinor: number;
  /** True when the person wasn't on the trip at the expense's date and an admin included them anyway. */
  explicitlyIncluded: boolean;
}

export interface ExpenseRecord {
  id: string;
  title: string;
  amountMinor: number;
  currency: string;
  category: ExpenseCategory;
  /** YYYY-MM-DD in the trip's time zone. */
  expenseDate: string;
  /** HH:MM (24h) in the trip's time zone, or null for "some time that day". */
  expenseTime: string | null;
  paidBy: string;
  splitType: SplitType;
  status: ExpenseStatus;
  createdBy: string;
  notes?: string | null;
  shares: ExpenseShare[];
  /** Group-travel expense type: standard, or confirmed from a compulsory/optional request (locked). */
  kind?: "standard" | "compulsory" | "optional";
  requestId?: string | null;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = <T>(error: string): Result<T> => ({ ok: false, error });

// ---------- Amounts --------------------------------------------------------

/** Number of decimal places in a currency's minor unit. */
export function minorDigits(currency: string): number {
  return ["JPY", "KRW", "VND", "CLP", "ISK"].includes(currency.toUpperCase()) ? 0 : 2;
}

export function isValidMinor(n: unknown): n is number {
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0 && n <= MAX_AMOUNT_MINOR;
}

/**
 * Parse a typed amount ("1,234.5", "₹ 900", "100") into minor units without
 * floating point. Rejects zero, negatives, too many decimals and junk.
 */
export function parseAmountToMinor(input: string, digits = 2): Result<number> {
  const cleaned = input.replace(/[\s,₹$€£¥]/g, "");
  if (cleaned === "") return fail("Enter an amount.");
  if (cleaned.startsWith("-")) return fail("Amount can't be negative.");
  const pattern = digits === 0 ? /^\d+$/ : new RegExp(`^\\d*(\\.\\d{0,${digits}})?$`);
  if (!pattern.test(cleaned) || cleaned === ".") {
    return fail(digits === 0 ? "Use whole numbers only." : `Use a number with at most ${digits} decimal places.`);
  }
  const [whole = "", frac = ""] = cleaned.split(".");
  const wholeDigits = whole.replace(/^0+(?=\d)/, "") || "0";
  if (wholeDigits.length > 13) return fail("That amount is too large.");
  const minorStr = wholeDigits + frac.padEnd(digits, "0");
  const value = Number(minorStr); // integer string → exact for anything ≤ 2^53
  if (value === 0) return fail("Amount must be more than zero.");
  if (value > MAX_AMOUNT_MINOR) return fail("That amount is too large.");
  return ok(value);
}

/** Minor units → plain decimal string for inputs ("1234.50"). */
export function minorToInput(minor: number, digits = 2): string {
  if (digits === 0) return String(minor);
  const s = String(Math.abs(minor)).padStart(digits + 1, "0");
  return `${minor < 0 ? "-" : ""}${s.slice(0, -digits)}.${s.slice(-digits)}`;
}

// ---------- Splits ----------------------------------------------------------

/** Byte-wise ordering of ids; matches Postgres uuid ordering for lowercase UUIDs. */
function compareIds(a: string, b: string) {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
}

/**
 * Deterministic order used when handing out leftover paise:
 * the payer first (if they're in the split), then everyone else by id.
 */
export function splitOrder(userIds: string[], payerId: string | null): string[] {
  return [...userIds].sort((a, b) => {
    if (a === payerId) return -1;
    if (b === payerId) return 1;
    return compareIds(a, b);
  });
}

/**
 * Equal split in integer minor units. Each person gets floor(total / n); the
 * remaining r paise (r < n) go one each to the first r people in splitOrder().
 * The shares always add up to exactly `totalMinor`.
 */
export function splitEqual(totalMinor: number, userIds: string[], payerId: string | null = null): Result<ExpenseShare[]> {
  if (!isValidMinor(totalMinor)) return fail("Amount must be a positive whole number of paise.");
  if (userIds.length === 0) return fail("Choose at least one person to split with.");
  if (new Set(userIds).size !== userIds.length) return fail("A person appears twice in the split.");
  const n = userIds.length;
  if (totalMinor < n) return fail(`The amount is too small to split between ${n} people.`);
  const base = Math.floor(totalMinor / n); // exact: both operands are safe integers
  const remainder = totalMinor - base * n;
  const shares = splitOrder(userIds, payerId).map((userId, i) => ({
    userId,
    shareMinor: base + (i < remainder ? 1 : 0),
    explicitlyIncluded: false,
  }));
  return ok(shares);
}

/** Exact split: every share must be a positive integer and they must add up to the total. */
export function validateExactSplit(totalMinor: number, shares: { userId: string; shareMinor: number }[]): Result<ExpenseShare[]> {
  if (!isValidMinor(totalMinor)) return fail("Amount must be a positive whole number of paise.");
  if (shares.length === 0) return fail("Choose at least one person to split with.");
  if (new Set(shares.map((s) => s.userId)).size !== shares.length) return fail("A person appears twice in the split.");
  for (const s of shares) {
    if (!Number.isSafeInteger(s.shareMinor) || s.shareMinor <= 0) return fail("Each person's share must be more than zero.");
  }
  const sum = shares.reduce((acc, s) => acc + s.shareMinor, 0);
  if (sum !== totalMinor) {
    const diff = totalMinor - sum;
    return fail(diff > 0 ? `Shares are ${diff} paise short of the total.` : `Shares are ${-diff} paise more than the total.`);
  }
  return ok(shares.map((s) => ({ userId: s.userId, shareMinor: s.shareMinor, explicitlyIncluded: false })));
}

export function sumShares(shares: { shareMinor: number }[]) {
  return shares.reduce((acc, s) => acc + s.shareMinor, 0);
}

// ---------- Time zones (for join/leave eligibility) ------------------------

function zonedParts(ms: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour"), mi: get("minute"), s: get("second") };
}

/** Calendar date (YYYY-MM-DD) of an instant, as seen in `timeZone`. */
export function localDateInZone(iso: string, timeZone: string): string {
  const p = zonedParts(Date.parse(iso), timeZone);
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

/** The instant (ms) at which wall-clock `date time` happens in `timeZone`. */
export function zonedTimeToInstant(date: string, time: string, timeZone: string): number {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const [h, mi] = time.split(":").map(Number) as [number, number];
  const wall = Date.UTC(y, m - 1, d, h, mi);
  const offsetAt = (t: number) => {
    const p = zonedParts(t, timeZone);
    return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - t;
  };
  let t = wall - offsetAt(wall);
  t = wall - offsetAt(t); // second pass handles DST boundaries
  return t;
}

// ---------- Eligibility (late joiners / early leavers) ---------------------

export type Ineligibility = { reason: "not-member" } | { reason: "joined-later"; at: string } | { reason: "left-earlier"; at: string };

/**
 * Is a person on the trip for an expense?
 * - Expense with a time: joined_at ≤ expense instant < left_at.
 * - Expense without a time (just a date): the join day and the leave day both
 *   count, i.e. join_date ≤ expense_date ≤ leave_date in the trip's time zone.
 * Any one membership period is enough (people can leave and rejoin).
 * Mirrors public.is_eligible_for_expense() in SQL.
 */
export function eligibility(
  periods: MembershipPeriod[],
  expense: { expenseDate: string; expenseTime: string | null },
  timeZone: string,
): { eligible: true } | ({ eligible: false } & Ineligibility) {
  if (periods.length === 0) return { eligible: false, reason: "not-member" };
  const inPeriod = (p: MembershipPeriod) => {
    if (expense.expenseTime) {
      const t = zonedTimeToInstant(expense.expenseDate, expense.expenseTime, timeZone);
      return Date.parse(p.joinedAt) <= t && (p.leftAt === null || t < Date.parse(p.leftAt));
    }
    const joinDate = localDateInZone(p.joinedAt, timeZone);
    const leaveDate = p.leftAt ? localDateInZone(p.leftAt, timeZone) : null;
    return joinDate <= expense.expenseDate && (leaveDate === null || expense.expenseDate <= leaveDate);
  };
  if (periods.some(inPeriod)) return { eligible: true };
  // Explain using the period closest to the expense.
  const sorted = [...periods].sort((a, b) => Date.parse(a.joinedAt) - Date.parse(b.joinedAt));
  const firstJoin = sorted[0]!;
  const beforeFirst = expense.expenseTime
    ? zonedTimeToInstant(expense.expenseDate, expense.expenseTime, timeZone) < Date.parse(firstJoin.joinedAt)
    : expense.expenseDate < localDateInZone(firstJoin.joinedAt, timeZone);
  if (beforeFirst) return { eligible: false, reason: "joined-later", at: firstJoin.joinedAt };
  const lastLeft = [...sorted].reverse().find((p) => p.leftAt)!;
  return { eligible: false, reason: "left-earlier", at: lastLeft.leftAt! };
}

export function periodsFor(memberships: MembershipPeriod[], userId: string) {
  return memberships.filter((m) => m.userId === userId);
}

/** People on the trip at the expense's date — the default participants for a new expense. */
export function defaultParticipants(
  memberships: MembershipPeriod[],
  expense: { expenseDate: string; expenseTime: string | null },
  timeZone: string,
): string[] {
  const ids = [...new Set(memberships.map((m) => m.userId))];
  return ids.filter((id) => eligibility(periodsFor(memberships, id), expense, timeZone).eligible).sort(compareIds);
}

// ---------- Building a full expense (mirror of save_expense) ----------------

export interface ExpenseDraft {
  amountMinor: number;
  splitType: SplitType;
  paidBy: string;
  expenseDate: string;
  expenseTime: string | null;
  /** Selected participants; shareMinor is used only for exact splits. */
  participants: { userId: string; shareMinor?: number }[];
}

export interface BuildContext {
  memberships: MembershipPeriod[];
  timeZone: string;
  callerIsAdmin: boolean;
  /**
   * When editing: the expense as saved. If the date/time is unchanged, people
   * already in its split may stay (with their stored flag) even if their
   * membership has changed since; moving the date re-checks everyone.
   */
  previous?: { expenseDate: string; expenseTime: string | null; shares: { userId: string; explicitlyIncluded: boolean }[] };
  nameOf?: (userId: string) => string;
}

/**
 * Validates a draft and produces the exact shares that will be stored.
 * Non-admins can't include someone who wasn't on the trip at the expense's
 * date; admins can, and those shares are flagged explicitlyIncluded.
 */
export function buildExpenseShares(draft: ExpenseDraft, ctx: BuildContext): Result<ExpenseShare[]> {
  const name = ctx.nameOf ?? ((id: string) => id);
  if (!isValidMinor(draft.amountMinor)) return fail("Amount must be more than zero.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.expenseDate)) return fail("Choose a date.");
  if (draft.expenseTime !== null && !/^\d{2}:\d{2}$/.test(draft.expenseTime)) return fail("Enter a valid time.");
  if (periodsFor(ctx.memberships, draft.paidBy).length === 0) return fail("The payer must be a member of this trip.");

  const ids = draft.participants.map((p) => p.userId);
  if (ids.length === 0) return fail("Choose at least one person to split with.");
  if (new Set(ids).size !== ids.length) return fail("A person appears twice in the split.");

  const prev = ctx.previous;
  const sameWhen = !!prev && prev.expenseDate === draft.expenseDate && prev.expenseTime === draft.expenseTime;
  const kept = (id: string) => (sameWhen ? prev!.shares.find((s) => s.userId === id) : undefined);
  const explicit = new Set<string>();
  for (const id of ids) {
    const e = eligibility(periodsFor(ctx.memberships, id), draft, ctx.timeZone);
    if (e.eligible) continue;
    if (e.reason === "not-member") return fail(`${name(id)} isn't a member of this trip.`);
    const k = kept(id);
    if (k) {
      if (k.explicitlyIncluded) explicit.add(id);
      continue;
    }
    if (!ctx.callerIsAdmin) {
      return fail(
        e.reason === "joined-later"
          ? `${name(id)} joined after this expense. Only a trip admin can include them.`
          : `${name(id)} had left before this expense. Only a trip admin can include them.`,
      );
    }
    explicit.add(id);
  }

  const shares =
    draft.splitType === "equal"
      ? splitEqual(draft.amountMinor, ids, draft.paidBy)
      : validateExactSplit(
          draft.amountMinor,
          draft.participants.map((p) => ({ userId: p.userId, shareMinor: p.shareMinor ?? 0 })),
        );
  if (!shares.ok) return shares;
  return ok(shares.value.map((s) => ({ ...s, explicitlyIncluded: explicit.has(s.userId) })));
}

// ---------- Totals, balances, settlement ------------------------------------

export interface ExpenseTotals {
  paidMinor: number;
  plannedMinor: number;
  totalMinor: number;
  count: number;
  paidCount: number;
  plannedCount: number;
}

/**
 * Each expense is one row whose status moves planned → paid, so it's counted
 * exactly once: in `plannedMinor` before payment, in `paidMinor` after.
 */
export function summarize(expenses: Pick<ExpenseRecord, "amountMinor" | "status">[]): ExpenseTotals {
  let paidMinor = 0;
  let plannedMinor = 0;
  let paidCount = 0;
  for (const e of expenses) {
    if (e.status === "paid") {
      paidMinor += e.amountMinor;
      paidCount++;
    } else plannedMinor += e.amountMinor;
  }
  return {
    paidMinor,
    plannedMinor,
    totalMinor: paidMinor + plannedMinor,
    count: expenses.length,
    paidCount,
    plannedCount: expenses.length - paidCount,
  };
}

export interface Balance {
  userId: string;
  /** Total this person paid for others and themselves. */
  paidMinor: number;
  /** Their own share of all expenses. */
  shareMinor: number;
  /** paid − share. Positive: gets money back. Negative: owes. */
  netMinor: number;
}

/**
 * Balances from PAID expenses only (planned ones haven't been paid yet).
 * A payer's own share cancels out against what they paid, so nobody ever
 * "owes themselves". Shares are read from the stored records, so
 * membership changes never alter history.
 */
export function computeBalances(userIds: string[], expenses: ExpenseRecord[]): Balance[] {
  const paid = new Map<string, number>(userIds.map((id) => [id, 0]));
  const share = new Map<string, number>(userIds.map((id) => [id, 0]));
  for (const e of expenses) {
    if (e.status !== "paid") continue;
    paid.set(e.paidBy, (paid.get(e.paidBy) ?? 0) + e.amountMinor);
    for (const s of e.shares) share.set(s.userId, (share.get(s.userId) ?? 0) + s.shareMinor);
  }
  const all = [...new Set([...userIds, ...paid.keys(), ...share.keys()])];
  return all.map((userId) => {
    const p = paid.get(userId) ?? 0;
    const s = share.get(userId) ?? 0;
    return { userId, paidMinor: p, shareMinor: s, netMinor: p - s };
  });
}

/** Who owes whom, per expense, excluding a payer's own share. */
export function directDebts(expenses: ExpenseRecord[]): { from: string; to: string; amountMinor: number }[] {
  const owed = new Map<string, number>();
  for (const e of expenses) {
    if (e.status !== "paid") continue;
    for (const s of e.shares) {
      if (s.userId === e.paidBy) continue; // your own share isn't a debt
      const key = `${s.userId}→${e.paidBy}`;
      owed.set(key, (owed.get(key) ?? 0) + s.shareMinor);
    }
  }
  return [...owed.entries()]
    .map(([k, amountMinor]) => {
      const [from, to] = k.split("→") as [string, string];
      return { from, to, amountMinor };
    })
    .sort((a, b) => compareIds(a.from, b.from) || compareIds(a.to, b.to));
}

export interface Transfer {
  from: string;
  to: string;
  amountMinor: number;
}

/**
 * Debt simplification (a practical heuristic, not a proven global minimum):
 *  1. pair any debtor and creditor whose amounts are exactly equal (one payment each);
 *  2. then repeatedly let the largest debtor pay the largest creditor as much as possible.
 * Ties are broken by id, so the same balances always give the same transfers.
 * Produces at most n − 1 transfers, all positive, never to oneself, and no cycles
 * (money only flows from people with negative balances to people with positive ones).
 * Assumes the balances sum to zero — use simplifyDebts() in lib/settlement to validate first.
 */
export function settleUp(balances: Pick<Balance, "userId" | "netMinor">[]): Transfer[] {
  const byAmount = (a: { id: string; amt: number }, b: { id: string; amt: number }) => b.amt - a.amt || compareIds(a.id, b.id);
  let creditors = balances.filter((b) => b.netMinor > 0).map((b) => ({ id: b.userId, amt: b.netMinor })).sort(byAmount);
  let debtors = balances.filter((b) => b.netMinor < 0).map((b) => ({ id: b.userId, amt: -b.netMinor })).sort(byAmount);
  const transfers: Transfer[] = [];

  // 1. Exact matches
  for (const d of debtors) {
    const c = creditors.find((x) => x.amt === d.amt && x.amt > 0);
    if (c && d.amt > 0) {
      transfers.push({ from: d.id, to: c.id, amountMinor: d.amt });
      c.amt = 0;
      d.amt = 0;
    }
  }
  creditors = creditors.filter((x) => x.amt > 0);
  debtors = debtors.filter((x) => x.amt > 0);

  // 2. Greedy largest-to-largest
  while (creditors.length && debtors.length) {
    creditors.sort(byAmount);
    debtors.sort(byAmount);
    const c = creditors[0]!;
    const d = debtors[0]!;
    const amountMinor = Math.min(c.amt, d.amt);
    transfers.push({ from: d.id, to: c.id, amountMinor });
    c.amt -= amountMinor;
    d.amt -= amountMinor;
    if (c.amt === 0) creditors.shift();
    if (d.amt === 0) debtors.shift();
  }
  return transfers;
}

export function spendByCategory(expenses: Pick<ExpenseRecord, "amountMinor" | "category" | "status">[], status: ExpenseStatus | "all" = "paid") {
  const map = new Map<ExpenseCategory, number>();
  for (const e of expenses) {
    if (status !== "all" && e.status !== status) continue;
    map.set(e.category, (map.get(e.category) ?? 0) + e.amountMinor);
  }
  return [...map.entries()].map(([category, amountMinor]) => ({ category, amountMinor })).sort((a, b) => b.amountMinor - a.amountMinor);
}

/**
 * People whose stored share no longer matches their membership dates
 * (e.g. someone left before a planned hotel booking they're still split on).
 * Stored splits are never changed automatically; the UI flags these instead.
 */
export function membershipConflicts(e: ExpenseRecord, memberships: MembershipPeriod[], timeZone: string) {
  return e.shares
    .filter((s) => !s.explicitlyIncluded)
    .map((s) => ({ userId: s.userId, e: eligibility(periodsFor(memberships, s.userId), e, timeZone) }))
    .filter((x) => !x.e.eligible)
    .map((x) => x.userId);
}
