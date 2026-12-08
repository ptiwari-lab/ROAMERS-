import { Suspense } from "react";
import { Crown, Globe2, Lock, Star, Wallet } from "lucide-react";
import { loadTrip } from "@/lib/data/load-trip";
import { getRoute } from "@/lib/data/queries";
import { toAvatarMember } from "@/lib/members";
import { getTripGroupData } from "@/lib/data/group";
import { formatMinor } from "@/lib/expenses/money";
import { coverFor } from "@/lib/images";
import { HeroBadge, TripHero } from "@/components/trips/trip-header";
import { TripTabs } from "@/components/trips/trip-tabs";

export default function TripLayout({ children, params }: LayoutProps<"/trips/[tripId]">) {
  return (
    <>
      <Suspense fallback={<HeaderSkeleton />}>
        <TripShell params={params} />
      </Suspense>
      <div className="mt-6">{children}</div>
    </>
  );
}

async function TripShell({ params }: { params: Promise<{ tripId: string }> }) {
  const { trip, members, isAdmin, isLeader, leaderId } = await loadTrip(params);
  const leader = members.find((m) => m.userId === leaderId && m.status === "active");
  const { stops } = await getRoute(trip.id);
  const cities = stops.length >= 2 ? stops.map((s) => s.name) : [trip.origin, trip.destination];
  const active = members.filter((m) => m.status === "active");
  const cover = coverFor({ destination: trip.destination, name: trip.name, stops: cities, category: trip.category ?? null, seed: trip.id, chosen: trip.cover_photo ?? null });
  const group = await getTripGroupData(trip, isAdmin || isLeader);
  const b = group.budget;

  return (
    <>
      <TripHero
        name={trip.name}
        cities={cities}
        startDate={trip.start_date}
        endDate={trip.end_date}
        members={active.map((m) => toAvatarMember(m.userId, m.name, m.role))}
        cover={cover.src}
        coverLabel={cover.exact ? cover.label : null}
        closed={trip.status === "closed"}
        budget={b ? { percent: b.percentUsed, usedLabel: formatMinor(b.used, trip.base_currency), totalLabel: formatMinor(b.total, trip.base_currency) } : null}
        badges={
          <>
            {trip.visibility === "public" ? (
              <HeroBadge className="bg-ocean-500 text-white">
                <Globe2 className="size-3" /> Public
              </HeroBadge>
            ) : (
              trip.visibility === "private" && (
                <HeroBadge>
                  <Lock className="size-3" /> Private
                </HeroBadge>
              )
            )}
            {isLeader && (
              <HeroBadge>
                <Star className="size-3 text-sun-500" /> You&apos;re the Team Leader
              </HeroBadge>
            )}
            {isAdmin && (
              <HeroBadge>
                <Crown className="size-3 text-coral-500" /> Admin
              </HeroBadge>
            )}
          </>
        }
        meta={
          <>
            <span className="inline-flex items-center gap-1.5">
              <Wallet className="size-4" /> {trip.base_currency}
            </span>
            {leader && (
              <span className="inline-flex items-center gap-1.5">
                <Star className="size-4" /> Team Leader: {leader.name}
                {leader.isYou && " (you)"}
              </span>
            )}
          </>
        }
      />
      <div className="mt-6">
        <TripTabs basePath={`/trips/${trip.id}`} showSettings={isAdmin || isLeader} />
      </div>
    </>
  );
}

function HeaderSkeleton() {
  return (
    <>
      <div className="h-[300px] animate-pulse rounded-[1.75rem] bg-line/50" />
      <div className="mt-6 h-12 animate-pulse rounded-xl bg-line/30" />
    </>
  );
}
