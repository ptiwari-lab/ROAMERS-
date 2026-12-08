import { AlertOctagon, ArrowDownLeft, ArrowUpRight, CheckCircle2, type LucideIcon } from "lucide-react";
import type { BalanceState, MemberPosition } from "@/lib/settlement/engine";
import type { ExpensePerson } from "@/lib/expenses/types";
import { formatMinor } from "@/lib/expenses/money";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/format";
import { PersonAvatar } from "@/components/expenses/person-chip";

const STATE: Record<BalanceState, { label: string; you: string; icon: LucideIcon; pill: string; text: string; bar: string }> = {
  owed: { label: "Gets back", you: "You get back", icon: ArrowDownLeft, pill: "bg-brand-50 text-brand-800 ring-brand-200", text: "text-brand-700", bar: "bg-brand-500" },
  owes: { label: "Owes", you: "You owe", icon: ArrowUpRight, pill: "bg-amber-50 text-amber-900 ring-amber-200", text: "text-amber-700", bar: "bg-amber-400" },
  settled: { label: "Settled", you: "You're settled", icon: CheckCircle2, pill: "bg-ink/5 text-ink-soft ring-ink/10", text: "text-ink-muted", bar: "bg-line-strong" },
};

/** Status pill: icon + words, never colour alone. */
export function StatePill({ state, isYou }: { state: BalanceState; isYou?: boolean }) {
  const s = STATE[state];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset", s.pill)}>
      <s.icon className="size-3.5" aria-hidden />
      {isYou ? s.you : s.label}
    </span>
  );
}

export function SignedAmount({ minor, currency, className }: { minor: number; currency: string; className?: string }) {
  const state: BalanceState = minor > 0 ? "owed" : minor < 0 ? "owes" : "settled";
  return (
    <span className={cn("font-bold tabular-nums", STATE[state].text, className)}>
      {minor === 0 ? formatMinor(0, currency) : `${minor > 0 ? "+" : "−"}${formatMinor(Math.abs(minor), currency)}`}
    </span>
  );
}

export function Tile({ icon: Icon, label, value, hint, tone = "brand" }: { icon: LucideIcon; label: string; value: string; hint?: string; tone?: "brand" | "amber" | "ink" }) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-sm font-medium text-ink-muted">{label}</p>
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg",
            tone === "amber" ? "bg-amber-50 text-amber-600" : tone === "ink" ? "bg-ink/5 text-ink-soft" : "bg-brand-50 text-brand-600",
          )}
        >
          <Icon className="size-4" />
        </span>
      </div>
      <p className="mt-2 truncate text-xl font-bold tracking-tight text-ink tabular-nums sm:text-2xl">{value}</p>
      {hint && <p className="mt-0.5 truncate text-xs text-ink-muted">{hint}</p>}
    </Card>
  );
}

/** One card per member: paid, consumed, net, with a diverging bar around zero. */
export function MemberBalanceCards({
  positions,
  person,
  currency,
  field = "netMinor",
}: {
  positions: MemberPosition[];
  person: (id: string) => ExpensePerson;
  currency: string;
  field?: "netMinor" | "remainingMinor";
}) {
  const max = Math.max(1, ...positions.map((p) => Math.abs(p[field])));
  const sorted = [...positions].sort((a, b) => b[field] - a[field] || person(a.userId).name.localeCompare(person(b.userId).name));
  return (
    <ul className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0" aria-label="Member balances">
      {sorted.map((p) => {
        const who = person(p.userId);
        const v = p[field];
        const state: BalanceState = v > 0 ? "owed" : v < 0 ? "owes" : "settled";
        return (
          <li key={p.userId}>
            <Card className={cn("h-full p-4", state === "owed" && "border-brand-200", state === "owes" && "border-amber-200")}>
              <div className="flex items-center gap-3">
                <PersonAvatar person={who} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 font-semibold text-ink">
                    <span className="truncate">{who.name}</span>
                    {who.isYou && <span className="text-sm font-normal text-ink-muted">(you)</span>}
                    {!who.active && <span className="rounded-full bg-ink/5 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-ink-muted">left</span>}
                  </p>
                  <StatePill state={state} isYou={who.isYou} />
                </div>
                <SignedAmount minor={v} currency={currency} className="text-lg" />
              </div>
              <div className="relative mt-3 h-2 rounded-full bg-canvas" aria-hidden>
                <div className="absolute left-1/2 top-[-3px] h-[14px] w-px bg-line-strong" />
                {v !== 0 && (
                  <div
                    className={cn("absolute top-0 h-2", v > 0 ? "left-1/2 rounded-r-full" : "right-1/2 rounded-l-full", STATE[state].bar)}
                    style={{ width: `${(Math.abs(v) / max) * 50}%` }}
                  />
                )}
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-lg bg-canvas px-2.5 py-1.5">
                  <dt className="text-xs text-ink-muted">Paid</dt>
                  <dd className="font-semibold tabular-nums text-ink">{formatMinor(p.paidMinor, currency)}</dd>
                </div>
                <div className="rounded-lg bg-canvas px-2.5 py-1.5">
                  <dt className="text-xs text-ink-muted">Consumed (own shares)</dt>
                  <dd className="font-semibold tabular-nums text-ink">{formatMinor(p.consumedMinor, currency)}</dd>
                </div>
              </dl>
              {field === "remainingMinor" && (p.sentMinor > 0 || p.receivedMinor > 0) && (
                <p className="mt-2 text-xs text-ink-muted">
                  Net from expenses <SignedAmount minor={p.netMinor} currency={currency} className="text-xs" />
                  {p.sentMinor > 0 && <> · paid back {formatMinor(p.sentMinor, currency)}</>}
                  {p.receivedMinor > 0 && <> · received {formatMinor(p.receivedMinor, currency)}</>}
                </p>
              )}
            </Card>
          </li>
        );
      })}
    </ul>
  );
}

/** Table form of the same numbers (also the accessible "table view"). */
export function MemberBreakdownTable({ positions, person, currency }: { positions: MemberPosition[]; person: (id: string) => ExpensePerson; currency: string }) {
  const anyPayments = positions.some((p) => p.sentMinor || p.receivedMinor);
  const total = (k: keyof MemberPosition) => positions.reduce((s, p) => s + (p[k] as number), 0);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-y border-line bg-canvas/60 text-left text-xs font-semibold uppercase tracking-wide text-ink-muted">
            <th className="px-4 py-2.5 sm:px-6">Member</th>
            <th className="px-3 py-2.5 text-right">Paid</th>
            <th className="px-3 py-2.5 text-right">Consumed</th>
            <th className="px-3 py-2.5 text-right">Net</th>
            {anyPayments && <th className="px-3 py-2.5 text-right">Settled</th>}
            <th className="px-4 py-2.5 text-right sm:px-6">{anyPayments ? "Still to settle" : "Status"}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {positions.map((p) => {
            const who = person(p.userId);
            const settledFlow = p.sentMinor - p.receivedMinor;
            return (
              <tr key={p.userId}>
                <td className="px-4 py-3 sm:px-6">
                  <span className="flex items-center gap-2.5 font-semibold text-ink">
                    <PersonAvatar person={who} />
                    {who.name}
                    {who.isYou && <span className="font-normal text-ink-muted">(you)</span>}
                  </span>
                </td>
                <td className="px-3 py-3 text-right tabular-nums text-ink-soft">{formatMinor(p.paidMinor, currency)}</td>
                <td className="px-3 py-3 text-right tabular-nums text-ink-soft">{formatMinor(p.consumedMinor, currency)}</td>
                <td className="px-3 py-3 text-right">
                  <SignedAmount minor={p.netMinor} currency={currency} />
                </td>
                {anyPayments && (
                  <td className="px-3 py-3 text-right tabular-nums text-ink-soft">
                    {settledFlow === 0 ? "—" : `${settledFlow > 0 ? "paid " : "got "}${formatMinor(Math.abs(settledFlow), currency)}`}
                  </td>
                )}
                <td className="px-4 py-3 text-right sm:px-6">
                  <span className="inline-flex items-center justify-end gap-2">
                    {anyPayments && <SignedAmount minor={p.remainingMinor} currency={currency} />}
                    <StatePill state={p.state} />
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-line text-sm font-semibold text-ink">
            <td className="px-4 py-3 sm:px-6">Total</td>
            <td className="px-3 py-3 text-right tabular-nums">{formatMinor(total("paidMinor"), currency)}</td>
            <td className="px-3 py-3 text-right tabular-nums">{formatMinor(total("consumedMinor"), currency)}</td>
            <td className="px-3 py-3 text-right tabular-nums">{formatMinor(total("netMinor"), currency)}</td>
            {anyPayments && <td />}
            <td className="px-4 py-3 text-right tabular-nums sm:px-6">{anyPayments ? formatMinor(total("remainingMinor"), currency) : "Sums to zero ✓"}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export function BalanceError({ message }: { message: string }) {
  return (
    <div role="alert" className="flex gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-900">
      <AlertOctagon className="mt-0.5 size-5 shrink-0" />
      <div>
        <p className="font-semibold">Balances can&apos;t be settled right now</p>
        <p className="mt-1 text-sm">{message}</p>
        <p className="mt-2 text-sm">No payment instructions are shown, so nobody pays a wrong amount.</p>
      </div>
    </div>
  );
}
