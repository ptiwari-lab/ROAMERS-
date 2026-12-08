import type { Metadata } from "next";
import { demoTrip } from "@/lib/demo-data";
import { buildBoardData } from "@/lib/expenses/board";
import { DemoExpenseBoard } from "@/components/expenses/demo-expense-board";

export const metadata: Metadata = { title: "Expenses" };

export default function DemoExpensesPage() {
  const trip = demoTrip;
  const roleOf = new Map(trip.members.map((m) => [m.id, m]));
  const data = buildBoardData({
    tripId: trip.id,
    currency: trip.currency,
    timeZone: trip.timeZone,
    startDate: trip.startDate,
    endDate: trip.endDate,
    members: trip.memberships.map((p) => {
      const m = roleOf.get(p.userId)!;
      return { ...p, name: m.name, avatarClass: m.avatarClass, role: m.role, status: p.leftAt ? "left" : "active" };
    }),
    expenses: trip.expenses,
    me: trip.members[0]!.id,
    isAdmin: true,
    canEdit: true,
  });
  return <DemoExpenseBoard initial={data} />;
}
