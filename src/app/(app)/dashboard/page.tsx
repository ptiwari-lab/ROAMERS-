import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Compass, Plus, Ticket } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getDashboardMoney, getMyTrips } from "@/lib/data/queries";
import { toAvatarMember } from "@/lib/members";
import { demoTrip, DEMO_PATH } from "@/lib/demo-data";
import { ButtonLink } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/badge";
import { TripSections } from "@/components/dashboard/trip-sections";
import { TripCardSkeleton, type TripCardData } from "@/components/trips/trip-card";
import { getDashboardGroup, getNotifications, getPreferences } from "@/lib/data/group";
import { coverFor, PHOTOS } from "@/lib/images";
import { Photo } from "@/components/media/photo";
import {
  ActivityPanel,
  CategoryChips,
  DestinationIdeas,
  ExploreHeader,
  MoneyPanel,
  PublicTripsPreview,
} from "@/components/group/dashboard-panels";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const user = await requireUser("/dashboard");
  const trips = await getMyTrips(user.id);
  const firstName = (user.fullName ?? user.email.split("@")[0]!).split(" ")[0];

  const cards: TripCardData[] = trips.map((t) => ({
    href: `/trips/${t.id}`,
    name: t.name,
    cities: [t.origin, t.destination],
    startDate: t.startDate,
    endDate: t.endDate,
    currency: t.currency,
    members: t.members.map((m) => toAvatarMember(m.id, m.name)),
    isAdmin: t.myRole === "admin",
    closed: t.status === "closed",
    coverPhoto: t.coverPhoto,
  }));
  const [money, group, prefs, notes] = await Promise.all([
    getDashboardMoney(user.id, trips),
    getDashboardGroup(user.id, trips.map((t) => ({ id: t.id, name: t.name }))),
    getPreferences(user.id),
    getNotifications(4),
  ]);
  // Banner photo: the latest-starting open trip's destination, else a scenic default.
  const feature = trips.find((t) => t.status !== "closed");
  const banner = feature ? coverFor({ destination: feature.destination, name: feature.name, stops: [feature.origin], seed: feature.id, chosen: feature.coverPhoto }) : null;
  const bannerSrc = banner?.exact ? banner.src : PHOTOS.auth;
  const bannerLabel = banner?.exact ? banner.label : "Munnar, Kerala";
  const upcoming = trips
    .filter((t) => t.status !== "closed")
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .slice(0, 3)
    .map((t) => ({ id: t.id, name: t.name, startDate: t.startDate }));
  const todo = group.pendingRequests.length + group.joinRequests.length;

  return (
    <div className="space-y-10">
      {/* A. Welcome */}
      <section className="relative isolate overflow-hidden rounded-[1.75rem] px-6 py-8 text-white shadow-card sm:px-10 sm:py-12">
        <Photo src={bannerSrc} alt="" sizes="(min-width: 1280px) 1100px, 100vw" priority overlay="left" className="-z-10" />
        <p className="text-sm font-bold text-sun-300">Welcome back, {firstName}</p>
        <h1 className="mt-2 max-w-xl text-3xl font-extrabold tracking-tight sm:text-[42px] sm:leading-[1.1]">Where are we going next?</h1>
        <p className="mt-3 max-w-lg text-white/85">
          {todo > 0
            ? `You have ${todo} thing${todo === 1 ? "" : "s"} waiting for your answer below.`
            : trips.length
              ? "Plan the route, invite your crew and keep every shared cost in one place."
              : "Start your first trip, or find a public group trip to join."}
        </p>
        <div className="mt-6 flex flex-wrap gap-2.5">
          <ButtonLink href="/trips/new" size="lg">
            <Plus className="size-5" /> Create Trip
          </ButtonLink>
          <ButtonLink href="/explore" size="lg" variant="secondary" className="border-white/30 bg-white/15 text-white backdrop-blur hover:bg-white/25 hover:text-white">
            <Compass className="size-5" /> Explore Trips
          </ButtonLink>
          <ButtonLink href="/join" size="lg" variant="ghost" className="text-white hover:bg-white/10 hover:text-white">
            <Ticket className="size-5" /> Join with a code
          </ButtonLink>
        </div>
        <p className="absolute bottom-3 right-4 text-[11px] font-medium text-white/60">{bannerLabel}</p>
      </section>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* B. My trips */}
        <section aria-labelledby="my-trips" className="min-w-0">
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <h2 id="my-trips" className="text-xl font-extrabold tracking-tight text-ink">
              My trips <span className="ml-1 text-base font-semibold text-ink-muted">{trips.length}</span>
            </h2>
          </div>
          <TripSections trips={cards} />
        </section>

        {/* D + E. Activity and money */}
        <aside className="min-w-0 space-y-5">
          <MoneyPanel
            ok={money.ok}
            iOwe={money.ok ? money.iOwe : {}}
            owedToMe={money.ok ? money.owedToMe : {}}
            payments={money.ok ? money.myPayments : 0}
            budgetAlerts={group.budgetAlerts}
          />
          {group.available && <ActivityPanel g={group} notifications={notes.items} upcoming={upcoming} />}
        </aside>
      </div>

      {/* C. Explore */}
      {group.available && (
        <section className="space-y-5" aria-label="Explore">
          <ExploreHeader />
          <CategoryChips />
          <Suspense fallback={<div className="h-40 animate-pulse rounded-[var(--radius-card)] bg-line/40" />}>
            <PublicTripsPreview exclude={trips.map((t) => t.id)} />
          </Suspense>
          {prefs.available && <DestinationIdeas interests={prefs.interests} onboarded={prefs.onboarded} />}
        </section>
      )}

      <Link
        href={DEMO_PATH}
        className="group flex flex-col gap-3 rounded-[var(--radius-card)] border border-dashed border-violet-300 bg-violet-50/50 p-5 transition hover:border-violet-400 sm:flex-row sm:items-center"
      >
        <div className="flex-1">
          <DemoBadge />
          <p className="mt-2 font-semibold text-ink">See a sample trip: {demoTrip.name}</p>
          <p className="mt-0.5 text-sm text-ink-soft">Expenses, balances and settlement with sample data. Not one of your trips.</p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-violet-700">
          Open demo <ArrowRight className="size-4 transition group-hover:translate-x-0.5" />
        </span>
      </Link>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-10">
      <div className="h-[260px] animate-pulse rounded-[1.75rem] bg-line/50" />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid gap-5 sm:grid-cols-2">
          <TripCardSkeleton />
          <TripCardSkeleton />
        </div>
        <div className="space-y-5">
          <div className="h-48 animate-pulse rounded-[var(--radius-card)] bg-line/40" />
          <div className="h-64 animate-pulse rounded-[var(--radius-card)] bg-line/40" />
        </div>
      </div>
    </div>
  );
}
