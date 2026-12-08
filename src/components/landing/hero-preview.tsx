import { ArrowRight, CheckCircle2 } from "lucide-react";
import { demoTrip } from "@/lib/demo-data";
import { computeBalances, computeSettlements, totalSpend } from "@/lib/finance";
import { formatMinor } from "@/lib/expenses/money";
import { Avatar } from "@/components/ui/avatar";
import { DemoBadge } from "@/components/ui/badge";
import { TripRoute } from "@/components/trips/trip-route";

/** A static product preview built from the demo trip. */
export function HeroPreview() {
  const balances = computeBalances(demoTrip.members, demoTrip.expenses);
  const transfers = computeSettlements(balances);
  const spend = totalSpend(demoTrip.expenses);
  const max = Math.max(...balances.map((b) => Math.abs(b.netMinor)));

  return (
    <div className="relative">
      <div className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-gradient-to-br from-brand-100/70 via-transparent to-amber-100/60 blur-2xl" />
      <div className="rounded-3xl border border-line bg-surface p-5 shadow-lift sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <DemoBadge />
            <p className="mt-2 text-lg font-bold tracking-tight text-ink">{demoTrip.name}</p>
            <TripRoute cities={demoTrip.stops.map((s) => s.city)} className="mt-1 text-[13px]" />
          </div>
          <div className="text-right">
            <p className="text-xs font-medium text-ink-muted">Group spend</p>
            <p className="text-xl font-bold tabular-nums text-ink">{formatMinor(spend, "INR")}</p>
          </div>
        </div>

        <div className="mt-5 space-y-3 rounded-2xl bg-canvas p-4">
          {balances.map((b) => (
            <div key={b.member.id} className="flex items-center gap-3">
              <Avatar member={b.member} size="sm" />
              <span className="w-14 text-sm font-semibold text-ink">{b.member.name}</span>
              <div className="relative h-2 flex-1 rounded-full bg-line/70">
                <div
                  className={`absolute top-0 h-2 rounded-full ${b.netMinor >= 0 ? "left-1/2 bg-brand-500" : "right-1/2 bg-amber-400"}`}
                  style={{ width: `${(Math.abs(b.netMinor) / max) * 50}%` }}
                />
                <div className="absolute left-1/2 top-[-3px] h-[14px] w-px bg-ink-muted/40" />
              </div>
              <span className={`w-24 text-right text-sm font-semibold tabular-nums ${b.netMinor >= 0 ? "text-brand-700" : "text-amber-700"}`}>
                {b.netMinor >= 0 ? "+" : "−"}
                {formatMinor(Math.abs(b.netMinor), "INR")}
              </span>
            </div>
          ))}
        </div>

        <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-ink-muted">Settle up in {transfers.length} payments</p>
        <ul className="mt-2 space-y-2">
          {transfers.map((t, i) => (
            <li key={i} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-sm">
              <Avatar member={t.from} size="sm" />
              <ArrowRight className="size-4 text-ink-muted" />
              <Avatar member={t.to} size="sm" />
              <span className="ml-1 text-ink-soft">
                <span className="font-semibold text-ink">{t.from.name}</span> pays {t.to.name}
              </span>
              <span className="ml-auto font-bold tabular-nums text-ink">{formatMinor(t.amountMinor, "INR")}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="absolute -bottom-5 -left-4 hidden items-center gap-2 rounded-2xl border border-line bg-surface px-4 py-3 shadow-lift sm:flex">
        <CheckCircle2 className="size-5 text-brand-600" />
        <span className="text-sm font-semibold text-ink">Fewest payments, automatically</span>
      </div>
    </div>
  );
}
