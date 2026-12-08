// Trip-level money helpers for screens. All arithmetic is delegated to the
// integer-paise engine in ./expenses/engine.ts.
import type { Member, MemberBalance, Transfer, Trip, TripStatus } from "./types";
import { parseISODate } from "./format";
import { computeBalances as engineBalances, settleUp, spendByCategory as engineSpend, summarize, type ExpenseRecord } from "./expenses/engine";

/** Total of PAID expenses, in minor units. Planned ones aren't spent yet. */
export function totalSpend(expenses: ExpenseRecord[]) {
  return summarize(expenses).paidMinor;
}

export function plannedSpend(expenses: ExpenseRecord[]) {
  return summarize(expenses).plannedMinor;
}

/** Balances from paid expenses, using each expense's stored shares. */
export function computeBalances(members: Member[], expenses: ExpenseRecord[]): MemberBalance[] {
  const byId = new Map(members.map((m) => [m.id, m]));
  return engineBalances(
    members.map((m) => m.id),
    expenses,
  )
    .filter((b) => byId.has(b.userId))
    .map((b) => ({ member: byId.get(b.userId)!, paidMinor: b.paidMinor, shareMinor: b.shareMinor, netMinor: b.netMinor }));
}

/** Fewest payments that settle every balance. */
export function computeSettlements(balances: MemberBalance[]): Transfer[] {
  const byId = new Map(balances.map((b) => [b.member.id, b.member]));
  return settleUp(balances.map((b) => ({ userId: b.member.id, paidMinor: b.paidMinor, shareMinor: b.shareMinor, netMinor: b.netMinor }))).map((t) => ({
    from: byId.get(t.from)!,
    to: byId.get(t.to)!,
    amountMinor: t.amountMinor,
  }));
}

export function spendByCategory(expenses: ExpenseRecord[]) {
  return engineSpend(expenses, "paid");
}

export function tripStatus(trip: Pick<Trip, "startDate" | "endDate">, today: Date): TripStatus {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  if (t < parseISODate(trip.startDate).getTime()) return "upcoming";
  if (t > parseISODate(trip.endDate).getTime()) return "past";
  return "active";
}
