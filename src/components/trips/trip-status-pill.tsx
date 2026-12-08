"use client";

import { tripStatus } from "@/lib/finance";
import { parseISODate } from "@/lib/format";
import { useToday } from "@/hooks/use-today";
import { STATUS_STYLE } from "./trip-card";

/** Upcoming / Ongoing / Completed, from the visitor's local date. */
export function TripStatusPill({ startDate, endDate, closed }: { startDate: string; endDate: string; closed: boolean }) {
  const today = useToday();
  if (closed) return <Pill {...STATUS_STYLE.closed} />;
  if (!today) return null;
  return <Pill {...STATUS_STYLE[tripStatus({ startDate, endDate }, parseISODate(today))]} />;
}

function Pill({ label, className }: { label: string; className: string }) {
  return <span className={`rounded-full px-2.5 py-1 text-xs font-bold shadow-sm ${className}`}>{label}</span>;
}
