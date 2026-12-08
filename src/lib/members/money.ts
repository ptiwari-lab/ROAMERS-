import type { ExpenseRecord } from "../expenses/engine";
import { buildSettlementPlan } from "../settlement/engine";
import type { MemberMoney } from "@/components/trips/members-manager";

/** Paid / consumed / net per member, or undefined if the saved shares don't add up (Balances shows the error). */
export function memberMoney(userIds: string[], expenses: ExpenseRecord[]): Record<string, MemberMoney> | undefined {
  const plan = buildSettlementPlan(userIds, expenses);
  if (!plan.ok) return undefined;
  return Object.fromEntries(plan.value.positions.map((p) => [p.userId, { paidMinor: p.paidMinor, consumedMinor: p.consumedMinor, netMinor: p.netMinor }]));
}
