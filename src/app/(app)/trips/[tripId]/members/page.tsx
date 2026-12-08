import type { Metadata } from "next";
import { Suspense } from "react";
import { loadTrip } from "@/lib/data/load-trip";
import { getExpenses } from "@/lib/data/queries";
import { memberMoney } from "@/lib/members/money";
import { PanelSkeleton } from "@/components/ui/panel-skeleton";
import { MembersManager } from "@/components/trips/members-manager";
import { InvitePanel } from "@/components/trips/invite-panel";
import { getTripGroupData } from "@/lib/data/group";
import { JoinRequestsCard, LeaderCard } from "@/components/group/trip-management";

export const metadata: Metadata = { title: "Members" };

export default function MembersPage({ params }: PageProps<"/trips/[tripId]/members">) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Members params={params} />
    </Suspense>
  );
}

async function Members({ params }: { params: Promise<{ tripId: string }> }) {
  const { trip, members, isAdmin, isLeader, leaderId } = await loadTrip(params, "/members");
  const manager = isAdmin || isLeader;
  const [expenses, group] = await Promise.all([getExpenses(trip.id), getTripGroupData(trip, manager)]);
  const names = Object.fromEntries(members.map((m) => [m.userId, m.name]));
  const active = members.filter((m) => m.status === "active");
  const money = expenses.ok ? memberMoney(members.map((m) => m.userId), expenses.expenses) : undefined;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px] [&>*]:min-w-0">
      <MembersManager members={members} isAdmin={isAdmin} money={money} currency={trip.base_currency} leaderId={leaderId} />
      <div className="space-y-6">
        {group.available && (
          <LeaderCard
            tripId={trip.id}
            leaderId={leaderId}
            canTransfer={manager && trip.status === "active"}
            members={active.map((m) => ({ userId: m.userId, name: m.name, isYou: m.isYou }))}
            history={group.leadership}
            names={names}
          />
        )}
        {manager && group.available && (trip.visibility === "public" || group.joinRequests.length > 0) && (
          <JoinRequestsCard requests={group.joinRequests} capacity={trip.capacity} activeCount={active.length} />
        )}
        <InvitePanel tripId={trip.id} code={trip.invite_code} isAdmin={isAdmin} closed={trip.status === "closed"} />
      </div>
    </div>
  );
}
