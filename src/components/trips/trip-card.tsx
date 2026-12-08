import Link from "next/link";
import { CalendarDays, Crown, Users, Wallet } from "lucide-react";
import type { Member, TripStatus } from "@/lib/types";
import { formatDateRange, tripLengthDays } from "@/lib/format";
import { coverFor } from "@/lib/images";
import { AvatarStack } from "@/components/ui/avatar";
import { DemoBadge } from "@/components/ui/badge";
import { Photo } from "@/components/media/photo";
import { TripRoute } from "./trip-route";

/** Display-only data a trip card needs; built from DB rows or demo data. */
export interface TripCardData {
  href: string;
  name: string;
  cities: string[];
  startDate: string;
  endDate: string;
  members: Member[];
  /** e.g. "₹91,110" for demo; omitted until expenses are tracked. */
  spendLabel?: string;
  currency?: string;
  isDemo?: boolean;
  isAdmin?: boolean;
  closed?: boolean;
  /** Chosen cover photo key, if the admin picked one. */
  coverPhoto?: string | null;
}

export const STATUS_STYLE: Record<TripStatus | "closed", { label: string; className: string }> = {
  active: { label: "Ongoing", className: "bg-brand-500 text-white" },
  upcoming: { label: "Upcoming", className: "bg-sun-400 text-navy-900" },
  past: { label: "Completed", className: "bg-white/90 text-ink" },
  closed: { label: "Closed", className: "bg-white/90 text-ink" },
};

/** Cover photo for a trip from its destination (then name, then origin). */
export function tripCover(t: { href: string; name: string; cities: string[]; coverPhoto?: string | null }) {
  const dest = t.cities[t.cities.length - 1];
  return coverFor({ destination: dest, name: t.name, stops: t.cities, seed: t.href, chosen: t.coverPhoto });
}

export function TripCard({ trip, status }: { trip: TripCardData; status?: TripStatus }) {
  const cover = tripCover(trip);
  const pill = trip.closed ? STATUS_STYLE.closed : status ? STATUS_STYLE[status] : null;
  return (
    <Link
      href={trip.href}
      className="group block overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface shadow-card card-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ocean-500"
    >
      <div className="relative h-40">
        <Photo src={cover.src} alt={cover.exact ? `${cover.label}` : ""} sizes="(min-width: 1280px) 33vw, (min-width: 640px) 50vw, 100vw" overlay="bottom" zoom />
        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          {trip.isDemo && <DemoBadge className="bg-white/95" />}
          {pill && <span className={`rounded-full px-2.5 py-1 text-xs font-bold shadow-sm ${pill.className}`}>{pill.label}</span>}
          {trip.isAdmin && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-ink shadow-sm">
              <Crown className="size-3 text-sun-500" /> Admin
            </span>
          )}
        </div>
        <span className="absolute right-3 top-3 rounded-full bg-navy-900/60 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-sm">
          {tripLengthDays(trip.startDate, trip.endDate)} days
        </span>
        <div className="absolute inset-x-4 bottom-3 text-white">
          <h3 className="truncate text-lg font-extrabold tracking-tight">{trip.name}</h3>
          <TripRoute cities={trip.cities} className="mt-0.5 text-white/90 [&_*]:text-white/90" />
        </div>
      </div>
      <div className="p-4">
        <dl className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
          <div className="flex items-center gap-2 text-ink-soft">
            <CalendarDays className="size-4 shrink-0 text-ocean-500" />
            <dt className="sr-only">Dates</dt>
            <dd>{formatDateRange(trip.startDate, trip.endDate)}</dd>
          </div>
          <div className="flex items-center justify-end gap-2">
            <Wallet className="size-4 text-brand-600" />
            <dt className="sr-only">{trip.spendLabel ? "Total spend" : "Currency"}</dt>
            <dd className="font-bold tabular-nums text-ink">{trip.spendLabel ?? trip.currency}</dd>
          </div>
        </dl>
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
          <AvatarStack members={trip.members} />
          <span className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-ink-muted">
            <Users className="size-3.5 shrink-0" />
            <span className="truncate">
              {trip.members.length} {trip.members.length === 1 ? "traveller" : "travellers"}
            </span>
          </span>
        </div>
      </div>
    </Link>
  );
}

export function TripCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface">
      <div className="h-40 animate-pulse bg-line/50" />
      <div className="space-y-3 p-4">
        <div className="h-4 w-2/3 animate-pulse rounded bg-line/50" />
        <div className="h-8 animate-pulse rounded bg-line/40" />
      </div>
    </div>
  );
}
