import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, BarChart3, CalendarDays, Crown, Flag, Globe2, HandCoins, Lock, MapPin, Receipt, Scale, Star, Wallet } from "lucide-react";
import { loadTrip } from "@/lib/data/load-trip";
import { getRoute } from "@/lib/data/queries";
import { cn, formatDateRange, initials, tripLengthDays } from "@/lib/format";
import { Card, CardHeader } from "@/components/ui/card";
import { LocalTime } from "@/components/ui/local-time";
import { PanelSkeleton } from "@/components/ui/panel-skeleton";
import { InvitePanel } from "@/components/trips/invite-panel";
import { getTripGroupData } from "@/lib/data/group";
import { AnnouncementsCard, BudgetCard } from "@/components/group/trip-management";

export default function TripOverviewPage({ params }: PageProps<"/trips/[tripId]">) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Overview params={params} />
    </Suspense>
  );
}

async function Overview({ params }: { params: Promise<{ tripId: string }> }) {
  const { trip, members, isAdmin, isLeader, leaderId } = await loadTrip(params);
  const [{ stops }, group] = await Promise.all([getRoute(trip.id), getTripGroupData(trip, isAdmin || isLeader)]);
  const names = Object.fromEntries(members.map((m) => [m.userId, m.name]));
  const leader = members.find((m) => m.userId === leaderId && m.status === "active");
  const active = members.filter((m) => m.status === "active");
  const base = `/trips/${trip.id}`;

  const facts = [
    { icon: MapPin, label: "Route", value: `${trip.origin} → ${trip.destination}` },
    { icon: CalendarDays, label: "Dates", value: `${formatDateRange(trip.start_date, trip.end_date)} (${tripLengthDays(trip.start_date, trip.end_date)} days)` },
    { icon: Wallet, label: "Base currency", value: trip.base_currency },
    { icon: Flag, label: "Status", value: trip.status === "active" ? "Active" : "Closed" },
    ...(group.available
      ? [
          { icon: Star, label: "Team Leader", value: leader ? `${leader.name}${leader.isYou ? " (you)" : ""}${leader.role === "admin" ? " · also admin" : ""}` : "None (left the trip)" },
          { icon: trip.visibility === "public" ? Globe2 : Lock, label: "Visibility", value: trip.visibility === "public" ? `Public · ${trip.join_mode === "open" ? "open joining" : "approval required"}` : "Private · invite only" },
        ]
      : []),
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
      <Card>
        <CardHeader title="Trip details" description={<>Created <LocalTime iso={trip.created_at} format="date" /></>} />
        <dl className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          {facts.map((f) => (
            <div key={f.label} className="flex gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-canvas text-ink-muted">
                <f.icon className="size-4" />
              </span>
              <div>
                <dt className="text-xs font-medium text-ink-muted">{f.label}</dt>
                <dd className="text-sm font-semibold text-ink">{f.value}</dd>
              </div>
            </div>
          ))}
        </dl>
      </Card>

      <InvitePanel tripId={trip.id} code={trip.invite_code} isAdmin={isAdmin} closed={trip.status === "closed"} />

      {group.budget && (
        <div className="lg:col-span-2">
          <BudgetCard budget={group.budget} currency={trip.base_currency} perPerson={trip.budget_per_person ? Number(trip.budget_per_person) : null} activeCount={active.length} />
        </div>
      )}
      {group.available && (
        <AnnouncementsCard tripId={trip.id} canPost={(isLeader || isAdmin) && trip.status === "active"} items={group.announcements} names={names} />
      )}

      <Card>
        <CardHeader
          title="Members"
          description={`${active.length} active`}
          action={<Link href={`${base}/members`} className="text-sm font-semibold text-ocean-700 hover:underline">Manage</Link>}
        />
        <ul className="space-y-3 p-5 sm:p-6">
          {active.slice(0, 5).map((m) => (
            <li key={m.id} className="flex items-center gap-3">
              <span className={cn("inline-flex size-8 items-center justify-center rounded-full text-xs font-bold", m.avatarClass)}>
                {initials(m.name)}
              </span>
              <span className="flex-1 text-sm font-semibold text-ink">
                {m.name} {m.isYou && <span className="font-medium text-ink-muted">(you)</span>}
              </span>
              {m.userId === leaderId && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                  <Star className="size-3" /> Leader
                </span>
              )}
              {m.role === "admin" && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700">
                  <Crown className="size-3" /> Admin
                </span>
              )}
            </li>
          ))}
          {active.length > 5 && <li className="text-sm text-ink-muted">+{active.length - 5} more</li>}
        </ul>
      </Card>

      <Card>
        <CardHeader
          title="Itinerary"
          description={
            stops.length > 2
              ? `${stops.length - 2} stop${stops.length === 3 ? "" : "s"} between ${trip.origin} and ${trip.destination}`
              : "Direct route, no stops in between yet"
          }
          action={<Link href={`${base}/itinerary`} className="text-sm font-semibold text-ocean-700 hover:underline">Open</Link>}
        />
        <div className="p-5 sm:p-6">
          {stops.length > 2 ? (
            <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-ink">
              {stops.map((s, i) => (
                <span key={s.id} className="inline-flex items-center gap-1.5">
                  {i > 0 && <ArrowRight className="size-3.5 text-ink-muted" />} {s.name}
                </span>
              ))}
            </p>
          ) : (
            <Link href={`${base}/itinerary`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-ocean-700 hover:underline">
              Add stops and travel modes <ArrowRight className="size-4" />
            </Link>
          )}
        </div>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader title="Money" description="Everything below is worked out from the expenses saved on this trip." />
        <ul className="grid gap-3 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-4">
          {[
            { href: `${base}/expenses`, icon: Receipt, title: "Expenses", body: "Add, split and edit expenses" },
            { href: `${base}/balances`, icon: Scale, title: "Balances", body: "Who's up and who's down" },
            { href: `${base}/settlement`, icon: HandCoins, title: "Settlement", body: trip.status === "closed" ? "Final settlement" : "Payments to settle up" },
            { href: `${base}/analytics`, icon: BarChart3, title: "Analytics", body: "Spending by category, day and member" },
          ].map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                className="flex h-full items-center gap-3 rounded-xl border border-line px-4 py-3 transition-colors hover:border-brand-300 hover:bg-brand-50/40"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                  <l.icon className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-ink">{l.title}</span>
                  <span className="block text-xs text-ink-muted">{l.body}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
