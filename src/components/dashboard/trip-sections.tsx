"use client";

import { useState } from "react";
import { Compass, Plus, Ticket } from "lucide-react";
import { tripStatus } from "@/lib/finance";
import { cn, parseISODate } from "@/lib/format";
import { useToday } from "@/hooks/use-today";
import { TripCard, TripCardSkeleton, type TripCardData } from "@/components/trips/trip-card";
import { EmptyState } from "@/components/ui/empty-state";
import { ButtonLink } from "@/components/ui/button";

type Group = "ongoing" | "upcoming" | "completed";
const GROUPS: { key: Group; label: string; empty: string }[] = [
  { key: "ongoing", label: "Ongoing", empty: "No trip is happening right now." },
  { key: "upcoming", label: "Upcoming", empty: "Nothing planned yet. Start a trip or find one on Explore." },
  { key: "completed", label: "Completed", empty: "Trips that have ended or been closed will appear here." },
];

/** "My trips" split into ongoing / upcoming / completed using the visitor's local date. */
export function TripSections({ trips }: { trips: TripCardData[] }) {
  const today = useToday();
  const [picked, setPicked] = useState<Group | null>(null);

  if (!today) {
    return (
      <div className="grid gap-5 sm:grid-cols-2">
        {trips.slice(0, 3).map((t) => (
          <TripCardSkeleton key={t.href} />
        ))}
      </div>
    );
  }

  if (trips.length === 0) {
    return (
      <EmptyState
        icon={Compass}
        title="No trips yet"
        description="Create a trip and invite your crew, join one with an invite code, or find a public trip on Explore."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <ButtonLink href="/trips/new" size="sm">
              <Plus className="size-4" /> Create a trip
            </ButtonLink>
            <ButtonLink href="/join" size="sm" variant="secondary">
              <Ticket className="size-4" /> Join with a code
            </ButtonLink>
          </div>
        }
      />
    );
  }

  const now = parseISODate(today);
  const withStatus = trips.map((trip) => ({ trip, status: trip.closed ? ("past" as const) : tripStatus(trip, now) }));
  const by: Record<Group, typeof withStatus> = {
    ongoing: withStatus.filter((t) => t.status === "active"),
    upcoming: withStatus.filter((t) => t.status === "upcoming").reverse(), // soonest first
    completed: withStatus.filter((t) => t.status === "past"),
  };
  // Default to the most relevant non-empty group.
  const active: Group = picked ?? (by.ongoing.length ? "ongoing" : by.upcoming.length ? "upcoming" : "completed");
  const list = by[active];
  const info = GROUPS.find((g) => g.key === active)!;

  return (
    <div>
      <div role="tablist" aria-label="Trip status" className="inline-flex flex-wrap gap-1 rounded-2xl bg-surface p-1 shadow-card ring-1 ring-line">
        {GROUPS.map((g) => (
          <button
            key={g.key}
            type="button"
            role="tab"
            aria-selected={active === g.key}
            onClick={() => setPicked(g.key)}
            className={cn(
              "inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition",
              active === g.key ? "bg-ocean-500 text-white shadow-sm" : "text-ink-soft hover:bg-canvas hover:text-ink",
            )}
          >
            {g.label}
            <span className={cn("rounded-full px-1.5 text-xs tabular-nums", active === g.key ? "bg-white/25" : "bg-canvas text-ink-muted")}>{by[g.key].length}</span>
          </button>
        ))}
      </div>
      <div role="tabpanel" className="mt-5">
        {list.length ? (
          <div className="grid gap-5 sm:grid-cols-2">
            {list.map(({ trip, status }) => (
              <TripCard key={trip.href} trip={trip} status={status} />
            ))}
          </div>
        ) : (
          <p className="rounded-[var(--radius-card)] border border-dashed border-line-strong bg-surface/70 px-5 py-8 text-center text-sm text-ink-muted">{info.empty}</p>
        )}
      </div>
    </div>
  );
}
