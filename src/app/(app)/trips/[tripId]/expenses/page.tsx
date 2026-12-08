import type { Metadata } from "next";
import { Suspense } from "react";
import { DatabaseZap } from "lucide-react";
import { loadTrip } from "@/lib/data/load-trip";
import { getExpenses } from "@/lib/data/queries";
import { buildBoardData } from "@/lib/expenses/board";
import { LiveExpenseBoard } from "@/components/expenses/live-expense-board";
import { getTripGroupData } from "@/lib/data/group";
import { ExpenseRequestsPanel } from "@/components/group/expense-requests";
import { PanelSkeleton } from "@/components/ui/panel-skeleton";

export const metadata: Metadata = { title: "Expenses" };

export default function ExpensesPage({ params }: PageProps<"/trips/[tripId]/expenses">) {
  return (
    <Suspense fallback={<PanelSkeleton rows={3} />}>
      <Expenses params={params} />
    </Suspense>
  );
}

async function Expenses({ params }: { params: Promise<{ tripId: string }> }) {
  const { trip, members, isAdmin, isLeader, leaderId, user } = await loadTrip(params, "/expenses");
  const [result, group] = await Promise.all([getExpenses(trip.id), getTripGroupData(trip, isAdmin || isLeader)]);

  if (!result.ok) {
    return (
      <div className="flex flex-col items-center rounded-2xl border border-dashed border-amber-300 bg-amber-50/50 px-6 py-12 text-center">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
          <DatabaseZap className="size-6" />
        </span>
        <p className="mt-4 text-lg font-semibold text-ink">One database step left</p>
        <p className="mt-1.5 max-w-lg text-sm text-ink-muted">
          Expenses need the migration <code className="rounded bg-canvas px-1.5 py-0.5 text-[13px]">supabase/migrations/20261207000005_expenses.sql</code>.
          Open your Supabase project → SQL Editor, paste the whole file, and click Run. Then refresh this page.
        </p>
      </div>
    );
  }

  const data = buildBoardData({
    tripId: trip.id,
    currency: trip.base_currency,
    timeZone: trip.time_zone ?? "Asia/Kolkata",
    startDate: trip.start_date,
    endDate: trip.end_date,
    members: members.map((m) => ({
      userId: m.userId,
      name: m.name,
      avatarClass: m.avatarClass,
      role: m.role,
      status: m.status,
      joinedAt: m.joinedAt,
      leftAt: m.leftAt,
    })),
    expenses: result.expenses,
    me: user.id,
    isAdmin,
    canEdit: trip.status === "active",
  });
  const active = members.filter((m) => m.status === "active");
  return (
    <div className="space-y-8">
      {group.available && (
        <ExpenseRequestsPanel
          tripId={trip.id}
          currency={trip.base_currency}
          members={active.map((m) => ({ userId: m.userId, name: m.name, avatarClass: m.avatarClass }))}
          names={Object.fromEntries(members.map((m) => [m.userId, m.name]))}
          me={user.id}
          isLeader={isLeader}
          leaderName={members.find((m) => m.userId === leaderId)?.name ?? "the Team Leader"}
          canEdit={trip.status === "active"}
          requests={group.requests}
          budget={group.budgetUse}
        />
      )}
      <LiveExpenseBoard data={data} budget={group.budgetUse} />
    </div>
  );
}
