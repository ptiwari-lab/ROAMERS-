import type { ReactNode } from "react";
import type { StaticImageData } from "next/image";
import { CalendarDays, Info, MapPin } from "lucide-react";
import type { Member } from "@/lib/types";
import { formatDateRange, tripLengthDays } from "@/lib/format";
import { AvatarStack } from "@/components/ui/avatar";
import { DemoBadge } from "@/components/ui/badge";
import { Photo } from "@/components/media/photo";
import { TripRoute } from "./trip-route";
import { TripStatusPill } from "./trip-status-pill";

export interface HeroBudget {
  /** 0–100+, floored. */
  percent: number;
  usedLabel: string;
  totalLabel: string;
}

export function TripHero({
  name,
  cities,
  startDate,
  endDate,
  members,
  cover,
  coverLabel,
  closed = false,
  badges,
  meta,
  budget,
}: {
  name: string;
  cities: string[];
  startDate: string;
  endDate: string;
  members: Member[];
  cover: StaticImageData;
  /** The place shown, when the photo is of the trip's real destination. */
  coverLabel: string | null;
  closed?: boolean;
  badges?: ReactNode;
  meta?: ReactNode;
  budget?: HeroBudget | null;
}) {
  const pct = budget ? Math.min(100, budget.percent) : 0;
  const barTone = !budget ? "" : budget.percent >= 100 ? "bg-coral-500" : budget.percent >= 75 ? "bg-sun-400" : "bg-brand-400";
  return (
    <div className="relative isolate overflow-hidden rounded-[1.75rem] text-white shadow-card">
      <Photo src={cover} alt={coverLabel ?? ""} sizes="(min-width: 1280px) 1100px, 100vw" priority overlay="bottom" className="-z-10" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-navy-900/50 to-transparent" aria-hidden />
      <div className="flex min-h-[260px] flex-col justify-between gap-6 p-5 sm:min-h-[300px] sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            <TripStatusPill startDate={startDate} endDate={endDate} closed={closed} />
            {badges}
          </div>
          {coverLabel && (
            <span className="inline-flex items-center gap-1 rounded-full bg-navy-900/50 px-2.5 py-1 text-[11px] font-semibold text-white/90 backdrop-blur-sm">
              <MapPin className="size-3" /> {coverLabel}
            </span>
          )}
        </div>
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <h1 className="break-words text-3xl font-extrabold tracking-tight [text-shadow:0_1px_12px_rgb(0_0_0/0.25)] sm:text-[40px] sm:leading-tight">{name}</h1>
            <TripRoute cities={cities} className="mt-2 text-base text-white/90 [&_*]:text-white" />
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-white/90">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="size-4" />
                {formatDateRange(startDate, endDate)} · {tripLengthDays(startDate, endDate)} days
              </span>
              {meta}
            </div>
          </div>
          <div className="flex shrink-0 flex-col gap-3 lg:items-end">
            <div className="flex items-center gap-2">
              <AvatarStack members={members} max={6} />
              <span className="text-sm font-semibold text-white/90">
                {members.length} {members.length === 1 ? "traveller" : "travellers"}
              </span>
            </div>
            {budget && (
              <div className="w-full rounded-2xl bg-navy-900/55 p-3 backdrop-blur-sm sm:w-72">
                <div className="flex items-baseline justify-between gap-2 text-xs font-semibold">
                  <span>Budget used</span>
                  <span className="tabular-nums">{budget.percent}%</span>
                </div>
                <div
                  className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/20"
                  role="progressbar"
                  aria-valuenow={Math.min(budget.percent, 100)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Budget used"
                >
                  <div className={`h-full rounded-full ${barTone}`} style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-1.5 text-xs tabular-nums text-white/80">
                  {budget.usedLabel} of {budget.totalLabel}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function DemoNotice() {
  return (
    <div className="mb-5 flex gap-3 rounded-2xl border border-violet-200 bg-violet-50/70 px-4 py-3 text-sm text-violet-900">
      <Info className="mt-0.5 size-4 shrink-0 text-violet-600" />
      <p>
        <span className="font-semibold">Sample trip.</span> This Rajasthan trip and its members are demo data bundled with
        ROAMERS. It isn&apos;t stored in a database, isn&apos;t one of your trips, and anything you change here is never saved.
      </p>
    </div>
  );
}

export function DemoHeroBadge() {
  return <DemoBadge className="bg-white/95" />;
}

/** Badge style for use on top of a photo. */
export function HeroBadge({ children, className = "bg-white/95 text-ink" }: { children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold shadow-sm ${className}`}>{children}</span>;
}
