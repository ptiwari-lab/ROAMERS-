import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/format";

/** Compact "Delhi → Jaipur → Pushkar → Udaipur" route line. */
export function TripRoute({ cities, className }: { cities: string[]; className?: string }) {
  return (
    <p className={cn("flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm text-ink-soft", className)}>
      {cities.map((c, i) => (
        <span key={`${c}-${i}`} className="inline-flex items-center gap-1.5">
          {i > 0 && <ArrowRight className="size-3.5 text-ink-muted" aria-label="to" />}
          <span className={i === 0 || i === cities.length - 1 ? "font-semibold text-ink" : undefined}>{c}</span>
        </span>
      ))}
    </p>
  );
}
