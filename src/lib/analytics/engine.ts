/**
 * Trip analytics, derived only from saved expenses and recorded payments.
 *
 * - "Actual" spend = PAID expenses only. Planned ones are reported separately.
 * - Every paid expense is counted exactly once in each breakdown (by category,
 *   by day), so each breakdown sums to the actual total — checked below.
 * - Member figures come from the settlement engine (saved shares), so they
 *   always agree with the Balances and Settlement pages.
 * Integer minor units (paise) throughout.
 */
import { CATEGORIES, type ExpenseCategory, type ExpenseRecord } from "../expenses/engine.ts";
import { buildSettlementPlan, type BalanceState, type RecordedSettlement, type Result } from "../settlement/engine.ts";

export interface CategorySlice {
  category: ExpenseCategory;
  amountMinor: number;
  count: number;
  /** Whole-percent share of actual spend; the slices' percentages always add to 100. */
  percent: number;
}

export interface DaySpend {
  date: string;
  /** 1-based trip day, or null for dates outside the trip's dates. */
  dayNumber: number | null;
  actualMinor: number;
  plannedMinor: number;
  count: number;
}

export interface MemberStat {
  userId: string;
  paidMinor: number;
  consumedMinor: number;
  netMinor: number;
  remainingMinor: number;
  state: BalanceState;
  /** Paid expenses this person paid for. */
  paidCount: number;
}

export interface TripAnalytics {
  totals: {
    actualMinor: number;
    plannedMinor: number;
    paidCount: number;
    plannedCount: number;
    expenseCount: number;
    memberCount: number;
    activeMemberCount: number;
    tripDays: number;
    /** Actual spend ÷ trip days, rounded to the nearest paise. */
    perDayMinor: number;
    biggestDay: DaySpend | null;
  };
  members: MemberStat[];
  categories: CategorySlice[];
  daily: DaySpend[];
  settlement: {
    settledMinor: number;
    outstandingMinor: number;
    /** settled ÷ (settled + outstanding), whole percent, floored (100 only when nothing is outstanding). */
    progressPercent: number;
    transfersRemaining: number;
    paymentsRecorded: number;
  };
}

const DAY = 86_400_000;
const toUtc = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
const fromUtc = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Every date from start to end inclusive (YYYY-MM-DD). */
export function datesBetween(start: string, end: string): string[] {
  const out: string[] = [];
  for (let t = toUtc(start), last = toUtc(end); t <= last; t += DAY) out.push(fromUtc(t));
  return out;
}

/**
 * Whole percentages that always add up to 100 (largest-remainder method),
 * so a donut legend never shows 99% or 101%.
 */
export function wholePercents(amounts: number[]): number[] {
  const total = amounts.reduce((s, a) => s + a, 0);
  if (total <= 0) return amounts.map(() => 0);
  const raw = amounts.map((a) => (a * 100) / total);
  const floors = raw.map(Math.floor);
  let left = 100 - floors.reduce((s, f) => s + f, 0);
  const order = raw.map((r, i) => ({ i, rem: r - Math.floor(r) })).sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    floors[i]!++;
    left--;
  }
  return floors;
}

export function buildAnalytics(input: {
  userIds: string[];
  activeUserIds: string[];
  expenses: ExpenseRecord[];
  settlements: RecordedSettlement[];
  startDate: string;
  endDate: string;
}): Result<TripAnalytics> {
  const plan = buildSettlementPlan(input.userIds, input.expenses, input.settlements);
  if (!plan.ok) return plan;
  const { positions, totals, transfers } = plan.value;

  const paid = input.expenses.filter((e) => e.status === "paid");
  const planned = input.expenses.filter((e) => e.status === "planned");
  const actualMinor = paid.reduce((s, e) => s + e.amountMinor, 0);
  const plannedMinor = planned.reduce((s, e) => s + e.amountMinor, 0);

  // Categories (paid only), in the app's fixed category order so colours never move.
  const catTotals = new Map<ExpenseCategory, { amountMinor: number; count: number }>();
  for (const e of paid) {
    const c = catTotals.get(e.category) ?? { amountMinor: 0, count: 0 };
    c.amountMinor += e.amountMinor;
    c.count++;
    catTotals.set(e.category, c);
  }
  const present = CATEGORIES.filter((c) => (catTotals.get(c)?.amountMinor ?? 0) > 0);
  const pcts = wholePercents(present.map((c) => catTotals.get(c)!.amountMinor));
  const categories: CategorySlice[] = present.map((c, i) => ({ category: c, ...catTotals.get(c)!, percent: pcts[i]! }));

  // Days: every trip day (so quiet days show as zero), plus any expense dated outside the trip.
  const tripDates = datesBetween(input.startDate, input.endDate);
  const byDate = new Map<string, DaySpend>();
  tripDates.forEach((d, i) => byDate.set(d, { date: d, dayNumber: i + 1, actualMinor: 0, plannedMinor: 0, count: 0 }));
  for (const e of input.expenses) {
    const day = byDate.get(e.expenseDate) ?? { date: e.expenseDate, dayNumber: null, actualMinor: 0, plannedMinor: 0, count: 0 };
    if (e.status === "paid") {
      day.actualMinor += e.amountMinor;
      day.count++;
    } else day.plannedMinor += e.amountMinor;
    byDate.set(e.expenseDate, day);
  }
  const daily = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));

  // Invariants: no double counting anywhere.
  const catSum = categories.reduce((s, c) => s + c.amountMinor, 0);
  const daySum = daily.reduce((s, d) => s + d.actualMinor, 0);
  const dayPlanned = daily.reduce((s, d) => s + d.plannedMinor, 0);
  if (catSum !== actualMinor || daySum !== actualMinor || dayPlanned !== plannedMinor || totals.expenditureMinor !== actualMinor) {
    return { ok: false, error: "The spending breakdowns don't add up to the trip total, so analytics aren't shown. Please report this." };
  }

  const paidCountBy = new Map<string, number>();
  for (const e of paid) paidCountBy.set(e.paidBy, (paidCountBy.get(e.paidBy) ?? 0) + 1);
  const members: MemberStat[] = positions.map((p) => ({
    userId: p.userId,
    paidMinor: p.paidMinor,
    consumedMinor: p.consumedMinor,
    netMinor: p.netMinor,
    remainingMinor: p.remainingMinor,
    state: p.state,
    paidCount: paidCountBy.get(p.userId) ?? 0,
  }));

  const base = totals.settledMinor + totals.outstandingMinor;
  const tripDays = Math.max(1, tripDates.length);
  const biggest = daily.reduce<DaySpend | null>((m, d) => (d.actualMinor > (m?.actualMinor ?? 0) ? d : m), null);

  return {
    ok: true,
    value: {
      totals: {
        actualMinor,
        plannedMinor,
        paidCount: paid.length,
        plannedCount: planned.length,
        expenseCount: input.expenses.length,
        memberCount: input.userIds.length,
        activeMemberCount: input.activeUserIds.length,
        tripDays,
        perDayMinor: Math.round(actualMinor / tripDays),
        biggestDay: biggest,
      },
      members,
      categories,
      daily,
      settlement: {
        settledMinor: totals.settledMinor,
        outstandingMinor: totals.outstandingMinor,
        progressPercent: base === 0 ? 100 : Math.floor((totals.settledMinor * 100) / base),
        transfersRemaining: transfers.length,
        paymentsRecorded: input.settlements.filter((s) => s.status === "settled").length,
      },
    },
  };
}
