import type { Metadata } from "next";
import { Suspense } from "react";
import { loadTrip } from "@/lib/data/load-trip";
import { getRoute } from "@/lib/data/queries";
import { PanelSkeleton } from "@/components/ui/panel-skeleton";
import { LiveRoutePlanner } from "@/components/route/live-route-planner";
import { MigrationNeeded } from "@/components/route/migration-needed";
import { routeProblems } from "@/lib/route";

export const metadata: Metadata = { title: "Itinerary" };

export default function ItineraryPage({ params }: PageProps<"/trips/[tripId]/itinerary">) {
  return (
    <Suspense fallback={<PanelSkeleton rows={4} />}>
      <Itinerary params={params} />
    </Suspense>
  );
}

async function Itinerary({ params }: { params: Promise<{ tripId: string }> }) {
  const { trip, isAdmin } = await loadTrip(params, "/itinerary");
  const route = await getRoute(trip.id);
  // A route without origin/destination stops means migration 0004 hasn't been run yet.
  if (route.stops.length === 0 || routeProblems(route).length > 0) return <MigrationNeeded problems={routeProblems(route)} />;
  return (
    <LiveRoutePlanner
      tripId={trip.id}
      route={route}
      canEdit={trip.status === "active"}
      isAdmin={isAdmin}
      startDate={trip.start_date}
      endDate={trip.end_date}
    />
  );
}
