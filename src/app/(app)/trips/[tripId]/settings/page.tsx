import type { Metadata } from "next";
import { Suspense } from "react";
import { ShieldAlert } from "lucide-react";
import { loadTrip } from "@/lib/data/load-trip";
import { PanelSkeleton } from "@/components/ui/panel-skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { LeaveTripCard, SettingsForm } from "@/components/trips/settings-form";
import { getTripGroupData } from "@/lib/data/group";
import { BudgetForm, SharingForm } from "@/components/group/trip-management";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage({ params }: PageProps<"/trips/[tripId]/settings">) {
  return (
    <Suspense fallback={<PanelSkeleton rows={2} />}>
      <Settings params={params} />
    </Suspense>
  );
}

async function Settings({ params }: { params: Promise<{ tripId: string }> }) {
  const { trip, members, me, isAdmin, isLeader } = await loadTrip(params, "/settings");
  const adminCount = members.filter((m) => m.status === "active" && m.role === "admin").length;
  const group = await getTripGroupData(trip, isAdmin || isLeader);
  const names = Object.fromEntries(members.map((m) => [m.userId, m.name]));
  return (
    <div className="max-w-3xl space-y-6">
      {isAdmin ? (
        <SettingsForm trip={trip} />
      ) : (
        <EmptyState
          icon={ShieldAlert}
          title={isLeader ? "Trip details: admins only" : "Admins only"}
          description={isLeader ? "As Team Leader you can manage visibility, joining and the budget below. Name, dates and currency are changed by admins." : "Only trip admins can change trip settings."}
        />
      )}
      {group.available && (isAdmin || isLeader) && <SharingForm trip={trip} />}
      {group.available && <BudgetForm trip={trip} history={group.budgetHistory} names={names} isLeader={isLeader} />}
      <LeaveTripCard tripId={trip.id} isOnlyAdmin={me.role === "admin" && adminCount <= 1} />
    </div>
  );
}
