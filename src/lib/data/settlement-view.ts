import "server-only";
import { loadTrip } from "./load-trip";
import { getExpenses, getSettlementData } from "./queries";
import { buildBoardData } from "@/lib/expenses/board";
import type { SettlementViewData } from "@/lib/settlement/view";

export type SettlementViewResult = { ok: true; data: SettlementViewData; tripId: string } | { ok: false; missing: "expenses" | "settlements"; tripId: string };

/** Loads everything the real Balances / Settlement pages need for the signed-in member. */
export async function loadSettlementView(params: Promise<{ tripId: string }>, subpath: string): Promise<SettlementViewResult> {
  const { trip, members, isAdmin, user } = await loadTrip(params, subpath);
  const [expenses, settle] = await Promise.all([getExpenses(trip.id), getSettlementData(trip.id)]);
  if (!expenses.ok) return { ok: false, missing: "expenses", tripId: trip.id };
  if (!settle.ok) return { ok: false, missing: "settlements", tripId: trip.id };
  const board = buildBoardData({
    tripId: trip.id,
    currency: trip.base_currency,
    timeZone: trip.time_zone ?? "Asia/Kolkata",
    startDate: trip.start_date,
    endDate: trip.end_date,
    members: members.map((m) => ({ userId: m.userId, name: m.name, avatarClass: m.avatarClass, role: m.role, status: m.status, joinedAt: m.joinedAt, leftAt: m.leftAt })),
    expenses: expenses.expenses,
    me: user.id,
    isAdmin,
    canEdit: trip.status === "active",
  });
  return {
    ok: true,
    tripId: trip.id,
    data: {
      tripId: trip.id,
      tripName: trip.name,
      currency: trip.base_currency,
      timeZone: board.timeZone,
      startDate: trip.start_date,
      endDate: trip.end_date,
      status: trip.status,
      people: board.people,
      expenses: expenses.expenses,
      settlements: settle.settlements,
      events: settle.events,
      me: user.id,
      isAdmin,
      serverBalances: settle.serverBalances,
    },
  };
}
