import { demoTrip } from "./demo-data";
import { buildBoardData } from "./expenses/board";
import type { SettlementViewData } from "./settlement/view";

/** The demo trip in the shape the Balances / Settlement screens use. Never persisted. */
export function demoSettlementView(): SettlementViewData {
  const trip = demoTrip;
  const byId = new Map(trip.members.map((m) => [m.id, m]));
  const board = buildBoardData({
    tripId: trip.id,
    currency: trip.currency,
    timeZone: trip.timeZone,
    startDate: trip.startDate,
    endDate: trip.endDate,
    members: trip.memberships.map((p) => {
      const m = byId.get(p.userId)!;
      return { ...p, name: m.name, avatarClass: m.avatarClass, role: m.role, status: p.leftAt ? ("left" as const) : ("active" as const) };
    }),
    expenses: trip.expenses,
    me: trip.members[0]!.id,
    isAdmin: true,
    canEdit: true,
  });
  return {
    tripId: trip.id,
    tripName: trip.name,
    currency: trip.currency,
    timeZone: trip.timeZone,
    startDate: trip.startDate,
    endDate: trip.endDate,
    status: "active",
    people: board.people,
    expenses: trip.expenses,
    settlements: [],
    events: [],
    me: board.me,
    isAdmin: true,
    serverBalances: null,
  };
}
