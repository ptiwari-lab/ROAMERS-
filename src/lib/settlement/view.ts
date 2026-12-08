import type { ExpenseRecord } from "../expenses/engine";
import type { ExpensePerson } from "../expenses/types";
import { buildSettlementPlan, type RecordedSettlement, type Result, type SettlementPlan } from "./engine";

export interface StatusEventView {
  id: string;
  action: "closed" | "reopened";
  actor: string;
  reason: string | null;
  createdAt: string;
}

export interface ServerBalanceView {
  userId: string;
  paid: number;
  consumed: number;
  net: number;
  sent: number;
  received: number;
  remaining: number;
}

/** Everything the Balances / Settlement screens need. Real trips and the demo both produce this. */
export interface SettlementViewData {
  tripId: string;
  tripName: string;
  currency: string;
  /** Trip time zone, for showing when payments and closures happened. */
  timeZone: string;
  /** Trip dates (YYYY-MM-DD), for day-by-day analytics. */
  startDate: string;
  endDate: string;
  status: "active" | "closed";
  people: ExpensePerson[];
  expenses: ExpenseRecord[];
  settlements: RecordedSettlement[];
  events: StatusEventView[];
  me: string;
  isAdmin: boolean;
  /** The database's own calculation (get_trip_balances); null for the demo. */
  serverBalances: ServerBalanceView[] | null;
}

/**
 * Builds the settlement plan and, for real trips, checks it against the
 * database's independent calculation. Any disagreement is reported as an
 * error instead of showing payment instructions that might be wrong.
 */
export function computeView(data: SettlementViewData): Result<SettlementPlan> {
  const ids = [...new Set([...data.people.map((p) => p.userId), ...(data.serverBalances ?? []).map((b) => b.userId)])];
  const plan = buildSettlementPlan(ids, data.expenses, data.settlements);
  if (!plan.ok || !data.serverBalances) return plan;
  const name = (id: string) => data.people.find((p) => p.userId === id)?.name ?? "someone";
  for (const p of plan.value.positions) {
    const s = data.serverBalances.find((b) => b.userId === p.userId);
    const sv = s ?? { paid: 0, consumed: 0, net: 0, sent: 0, received: 0, remaining: 0 };
    if (
      sv.paid !== p.paidMinor ||
      sv.consumed !== p.consumedMinor ||
      sv.net !== p.netMinor ||
      sv.sent !== p.sentMinor ||
      sv.received !== p.receivedMinor ||
      sv.remaining !== p.remainingMinor
    ) {
      return {
        ok: false,
        error: `The app's balance for ${name(p.userId)} doesn't match the database's own calculation. This usually means the data changed while the page loaded. Refresh the page; if it persists, don't settle up until it's fixed.`,
      };
    }
  }
  return plan;
}

export function personLookup(people: ExpensePerson[]) {
  const map = new Map(people.map((p) => [p.userId, p]));
  return (id: string): ExpensePerson =>
    map.get(id) ?? { userId: id, name: "Former member", avatarClass: "bg-ink/10 text-ink-soft", isAdmin: false, active: false, isYou: false };
}

export type SettlementApiResult = { ok: true } | { ok: false; error: string };

/** Implemented by the live (Supabase) and demo (in-memory) bindings. */
export interface SettlementApi {
  record(from: string, to: string, amountMinor: number, requestId: string): Promise<SettlementApiResult>;
  voidPayment(settlementId: string, reason: string): Promise<SettlementApiResult>;
  close(note: string): Promise<SettlementApiResult>;
  reopen(reason: string): Promise<SettlementApiResult>;
}
