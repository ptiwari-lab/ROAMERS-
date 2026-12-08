/**
 * Balances, debt simplification and settlement progress.
 *
 * - Money is integer minor units (paise). No floating point.
 * - Only PAID expenses count; their STORED shares are used as-is, so
 *   historical splits (late joiners, early leavers, admin overrides) are
 *   respected exactly and never recomputed.
 * - Recorded settlement payments never touch expenses. They are applied
 *   on top: sender's remaining balance + amount, receiver's − amount.
 * - The SQL function public._trip_balances() computes the same numbers on
 *   the server; pages compare the two and refuse to show a settlement if
 *   they disagree or if the balances don't sum to zero.
 */
import { computeBalances, settleUp, summarize, sumShares, type ExpenseRecord, type Transfer } from "../expenses/engine.ts";

export type { Transfer };

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export interface RecordedSettlement {
  id: string;
  from: string;
  to: string;
  amountMinor: number;
  status: "settled" | "voided";
  settledAt: string;
  recordedBy: string;
  voidedAt: string | null;
  voidedBy: string | null;
  voidReason: string | null;
}

export type BalanceState = "owed" | "owes" | "settled";

export interface MemberPosition {
  userId: string;
  /** Sum of paid expenses this person paid for. */
  paidMinor: number;
  /** Sum of this person's shares of paid expenses. */
  consumedMinor: number;
  /** paid − consumed. Positive: should receive. Negative: should pay. */
  netMinor: number;
  /** Settlement payments recorded as sent / received. */
  sentMinor: number;
  receivedMinor: number;
  /** net + sent − received: what is still outstanding. */
  remainingMinor: number;
  state: BalanceState;
}

export interface SettlementPlan {
  positions: MemberPosition[];
  totals: {
    /** Total of paid expenses (= total paid = total consumed when valid). */
    expenditureMinor: number;
    totalPaidMinor: number;
    totalConsumedMinor: number;
    plannedMinor: number;
    plannedCount: number;
    /** Sum of what debtors still owe. */
    outstandingMinor: number;
    /** Sum of settlement payments recorded (not voided). */
    settledMinor: number;
  };
  transfers: Transfer[];
}

export const stateOf = (n: number): BalanceState => (n > 0 ? "owed" : n < 0 ? "owes" : "settled");

const isInt = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n);
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Per-person paid / consumed / net, plus the effect of recorded payments. */
export function computePositions(userIds: string[], expenses: ExpenseRecord[], settlements: RecordedSettlement[] = []): MemberPosition[] {
  const base = computeBalances(userIds, expenses);
  const sent = new Map<string, number>();
  const received = new Map<string, number>();
  for (const s of settlements) {
    if (s.status !== "settled") continue;
    sent.set(s.from, (sent.get(s.from) ?? 0) + s.amountMinor);
    received.set(s.to, (received.get(s.to) ?? 0) + s.amountMinor);
  }
  const ids = [...new Set([...base.map((b) => b.userId), ...sent.keys(), ...received.keys()])].sort(cmp);
  return ids.map((userId) => {
    const b = base.find((x) => x.userId === userId);
    const paidMinor = b?.paidMinor ?? 0;
    const consumedMinor = b?.shareMinor ?? 0;
    const netMinor = paidMinor - consumedMinor;
    const sentMinor = sent.get(userId) ?? 0;
    const receivedMinor = received.get(userId) ?? 0;
    const remainingMinor = netMinor + sentMinor - receivedMinor;
    return { userId, paidMinor, consumedMinor, netMinor, sentMinor, receivedMinor, remainingMinor, state: stateOf(remainingMinor) };
  });
}

/** The core invariant: balances must sum to exactly zero. */
export function checkZeroSum(balances: { userId: string; amountMinor: number }[]): Result<true> {
  for (const b of balances) {
    if (!isInt(b.amountMinor)) return { ok: false, error: `Balance for ${b.userId} isn't a whole number of paise.` };
  }
  const total = balances.reduce((s, b) => s + b.amountMinor, 0);
  if (total !== 0) {
    return { ok: false, error: `Balances don't add up: they sum to ${total} paise instead of 0. A settlement can't be calculated until this is fixed.` };
  }
  return { ok: true, value: true };
}

/** Validates the balances, then simplifies debts. Never returns an incorrect settlement. */
export function simplifyDebts(balances: { userId: string; amountMinor: number }[]): Result<Transfer[]> {
  if (new Set(balances.map((b) => b.userId)).size !== balances.length) return { ok: false, error: "A person appears twice in the balances." };
  const zero = checkZeroSum(balances);
  if (!zero.ok) return zero;
  const transfers = settleUp(balances.map((b) => ({ userId: b.userId, netMinor: b.amountMinor })));
  const problems = verifyTransfers(balances, transfers);
  if (problems.length) return { ok: false, error: `Internal settlement check failed: ${problems.join("; ")}` };
  return { ok: true, value: transfers };
}

/** Independent check that a set of transfers exactly settles the balances. Returns a list of problems (empty = valid). */
export function verifyTransfers(balances: { userId: string; amountMinor: number }[], transfers: Transfer[]): string[] {
  const p: string[] = [];
  const left = new Map(balances.map((b) => [b.userId, b.amountMinor]));
  let out = 0;
  let inn = 0;
  for (const t of transfers) {
    if (t.from === t.to) p.push(`${t.from} pays themselves`);
    if (!isInt(t.amountMinor) || t.amountMinor <= 0) p.push(`non-positive or fractional transfer ${t.amountMinor}`);
    if (!left.has(t.from) || !left.has(t.to)) p.push(`unknown person in transfer ${t.from}→${t.to}`);
    if ((balances.find((b) => b.userId === t.from)?.amountMinor ?? 0) >= 0) p.push(`${t.from} pays but isn't a debtor`);
    if ((balances.find((b) => b.userId === t.to)?.amountMinor ?? 0) <= 0) p.push(`${t.to} receives but isn't a creditor`);
    left.set(t.from, (left.get(t.from) ?? 0) + t.amountMinor);
    left.set(t.to, (left.get(t.to) ?? 0) - t.amountMinor);
    out += t.amountMinor;
    inn += t.amountMinor;
  }
  const owed = balances.filter((b) => b.amountMinor > 0).reduce((s, b) => s + b.amountMinor, 0);
  if (out !== owed || inn !== owed) p.push(`payments total ${out}, but creditors are owed ${owed}`);
  for (const [id, v] of left) if (v !== 0) p.push(`${id} is left with ${v}`);
  if (transfers.length > Math.max(0, balances.filter((b) => b.amountMinor !== 0).length - 1)) p.push("more than n − 1 transfers");
  return p;
}

/** Expenses whose stored shares don't add up to their amount (would break the zero-sum invariant). */
export function brokenExpenses(expenses: ExpenseRecord[]) {
  return expenses.filter((e) => e.status === "paid" && sumShares(e.shares) !== e.amountMinor);
}

/** Everything the Balances and Settlement pages show, computed once. */
export function buildSettlementPlan(userIds: string[], expenses: ExpenseRecord[], settlements: RecordedSettlement[] = []): Result<SettlementPlan> {
  const broken = brokenExpenses(expenses);
  if (broken.length) {
    return {
      ok: false,
      error: `These expenses have shares that don't add up to their amount: ${broken.map((e) => `"${e.title}"`).join(", ")}. Edit them before settling up.`,
    };
  }
  for (const s of settlements) {
    if (!isInt(s.amountMinor) || s.amountMinor <= 0 || s.from === s.to) return { ok: false, error: "A recorded payment is invalid." };
  }
  const positions = computePositions(userIds, expenses, settlements);
  const zeroNet = checkZeroSum(positions.map((p) => ({ userId: p.userId, amountMinor: p.netMinor })));
  if (!zeroNet.ok) return zeroNet;
  const transfers = simplifyDebts(positions.map((p) => ({ userId: p.userId, amountMinor: p.remainingMinor })));
  if (!transfers.ok) return transfers;
  const sum = summarize(expenses);
  const totalPaidMinor = positions.reduce((s, p) => s + p.paidMinor, 0);
  const totalConsumedMinor = positions.reduce((s, p) => s + p.consumedMinor, 0);
  return {
    ok: true,
    value: {
      positions,
      transfers: transfers.value,
      totals: {
        expenditureMinor: sum.paidMinor,
        totalPaidMinor,
        totalConsumedMinor,
        plannedMinor: sum.plannedMinor,
        plannedCount: sum.plannedCount,
        outstandingMinor: positions.filter((p) => p.remainingMinor < 0).reduce((s, p) => s - p.remainingMinor, 0),
        settledMinor: settlements.filter((s) => s.status === "settled").reduce((s, x) => s + x.amountMinor, 0),
      },
    },
  };
}

/**
 * Can `from` pay `to` this amount now? Mirrors record_settlement() in SQL:
 * the payer must still owe at least that much and the receiver must still be
 * owed at least that much. This rules out duplicates, over-payment, payments
 * in the wrong direction and paying yourself.
 */
export function validatePayment(positions: MemberPosition[], from: string, to: string, amountMinor: number): Result<true> {
  if (from === to) return { ok: false, error: "Nobody can pay themselves." };
  if (!isInt(amountMinor) || amountMinor <= 0) return { ok: false, error: "Amount must be more than zero." };
  const f = positions.find((p) => p.userId === from);
  const t = positions.find((p) => p.userId === to);
  if (!f || !t) return { ok: false, error: "Both people must be part of this trip." };
  if (f.remainingMinor >= 0) return { ok: false, error: "That person doesn't owe anything right now." };
  if (t.remainingMinor <= 0) return { ok: false, error: "That person isn't owed anything right now." };
  if (amountMinor > -f.remainingMinor) return { ok: false, error: "That's more than the payer still owes." };
  if (amountMinor > t.remainingMinor) return { ok: false, error: "That's more than the receiver is still owed." };
  return { ok: true, value: true };
}
