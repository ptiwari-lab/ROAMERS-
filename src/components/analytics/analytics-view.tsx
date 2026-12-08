"use client";

import Link from "next/link";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3, CalendarClock, CalendarRange, HandCoins, PieChart as PieIcon, Receipt, Users, Wallet } from "lucide-react";
import { buildAnalytics, type CategorySlice, type DaySpend } from "@/lib/analytics/engine";
import { CATEGORY_LABELS, minorDigits, type ExpenseCategory } from "@/lib/expenses/engine";
import { formatMinor } from "@/lib/expenses/money";
import { formatDay } from "@/lib/expenses/dates";
import { personLookup, type SettlementViewData } from "@/lib/settlement/view";
import { Card, CardHeader } from "@/components/ui/card";
import { CategoryIcon } from "@/components/trips/category-icon";
import { BalanceError, MemberBreakdownTable, Tile } from "@/components/settlement/balance-parts";

/**
 * Categorical colours in a fixed order (validated for colour-blind separation),
 * tied to the category itself so a colour never moves when categories are missing.
 */
const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  stay: "#257de0",
  food: "#f47230",
  transport: "#00b894",
  activities: "#f2a600",
  shopping: "#ee7fac",
  other: "#008a17",
};
const PAID_COLOR = "#257de0";
const CONSUMED_COLOR = "#f47230";
const DAY_COLOR = "#20978b";
const GRID = "#ece8e0";
const AXIS_TEXT = { fill: "#6b7280", fontSize: 12 };

function TooltipBox({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border border-line bg-surface px-3 py-2 text-sm shadow-lift">{children}</div>;
}

function EmptyChart({ icon: Icon, text }: { icon: typeof PieIcon; text: string }) {
  return (
    <div className="flex h-56 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong bg-canvas/40 px-6 text-center">
      <Icon className="size-6 text-ink-muted" />
      <p className="max-w-xs text-sm text-ink-muted">{text}</p>
    </div>
  );
}

export function AnalyticsView({ data, links }: { data: SettlementViewData; links: { expenses: string; balances: string; settlement: string } }) {
  const r = buildAnalytics({
    userIds: data.people.map((p) => p.userId),
    activeUserIds: data.people.filter((p) => p.active).map((p) => p.userId),
    expenses: data.expenses,
    settlements: data.settlements,
    startDate: data.startDate,
    endDate: data.endDate,
  });
  if (!r.ok) return <BalanceError message={r.error} />;
  const a = r.value;
  const cur = data.currency;
  const fmt = (m: number) => formatMinor(m, cur);
  const scale = 10 ** minorDigits(cur);
  const compact = new Intl.NumberFormat(cur === "INR" ? "en-IN" : "en-US", { style: "currency", currency: cur, notation: "compact", maximumFractionDigits: 1 });
  const axisMoney = (v: number) => compact.format(v);
  const person = personLookup(data.people);
  const hasSpend = a.totals.actualMinor > 0;
  const { settlement: s, totals: t } = a;

  const dayData = a.daily.map((d) => ({
    ...d,
    label: d.dayNumber ? `Day ${d.dayNumber}` : formatDay(d.date, { day: "numeric", month: "short" }),
    value: d.actualMinor / scale,
  }));
  const memberData = [...a.members]
    .sort((x, y) => y.paidMinor - x.paidMinor || person(x.userId).name.localeCompare(person(y.userId).name))
    .map((m) => ({
      ...m,
      name: person(m.userId).isYou ? `${person(m.userId).name} (you)` : person(m.userId).name,
      paid: m.paidMinor / scale,
      consumed: m.consumedMinor / scale,
    }));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-ink">Trip analytics</h2>
        <p className="text-sm text-ink-muted">
          Worked out from saved expenses. Only <span className="font-semibold text-ink-soft">paid</span> expenses count as spending; planned ones are
          shown separately until they&apos;re marked as paid.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 [&>*]:min-w-0">
        <Tile icon={Wallet} label="Actual spend" value={fmt(t.actualMinor)} hint={`${t.paidCount} paid expense${t.paidCount === 1 ? "" : "s"}`} />
        <Tile icon={CalendarClock} label="Planned" value={fmt(t.plannedMinor)} hint={t.plannedCount ? `${t.plannedCount} not paid yet, not included` : "Nothing planned"} tone="amber" />
        <Tile icon={Users} label="Members" value={String(t.memberCount)} hint={t.memberCount === t.activeMemberCount ? "All active" : `${t.activeMemberCount} active · ${t.memberCount - t.activeMemberCount} left`} tone="ink" />
        <Tile icon={Receipt} label="Expenses" value={String(t.expenseCount)} hint={`${t.paidCount} paid · ${t.plannedCount} planned`} tone="ink" />
        <Tile icon={CalendarRange} label="Per trip day" value={fmt(t.perDayMinor)} hint={`Over ${t.tripDays} day${t.tripDays === 1 ? "" : "s"}`} />
        <Tile icon={HandCoins} label="Pending" value={fmt(s.outstandingMinor)} hint={s.outstandingMinor ? `${s.progressPercent}% settled` : "Nothing to settle"} tone="amber" />
      </div>

      <div className="grid gap-6 lg:grid-cols-5 [&>*]:min-w-0">
        {/* 1. Category donut */}
        <Card className="lg:col-span-2">
          <CardHeader title="Spending by category" description="Share of actual spend" />
          <div className="p-5 sm:p-6">
            {!hasSpend ? (
              <EmptyChart icon={PieIcon} text="No paid expenses yet. The breakdown appears once an expense is marked as paid." />
            ) : (
              <CategoryDonut slices={a.categories} total={t.actualMinor} fmt={fmt} scale={scale} />
            )}
          </div>
        </Card>

        {/* 2. Day by day */}
        <Card className="lg:col-span-3">
          <CardHeader
            title="Day by day"
            description={t.biggestDay ? `Biggest day: ${formatDay(t.biggestDay.date)} · ${fmt(t.biggestDay.actualMinor)}` : "Actual spend on each day of the trip"}
          />
          <div className="px-3 pb-4 pt-2 sm:px-4">
            {!hasSpend ? (
              <EmptyChart icon={BarChart3} text="Each trip day gets a bar once paid expenses are added." />
            ) : (
              <div
                className="h-64 w-full"
                role="img"
                aria-label={`Actual spend per day: ${a.daily.filter((d) => d.actualMinor).map((d) => `${formatDay(d.date)} ${fmt(d.actualMinor)}`).join(", ")}`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dayData} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="20%">
                    <CartesianGrid vertical={false} stroke={GRID} />
                    <XAxis dataKey="label" tick={AXIS_TEXT} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={8} />
                    <YAxis tickFormatter={axisMoney} tick={AXIS_TEXT} axisLine={false} tickLine={false} width={56} />
                    <Tooltip
                      cursor={{ fill: "rgb(15 27 45 / 0.04)" }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const d = payload[0]!.payload as DaySpend & { label: string };
                        return (
                          <TooltipBox>
                            <p className="font-semibold text-ink">
                              {d.dayNumber ? `Day ${d.dayNumber} · ` : "Outside trip dates · "}
                              {formatDay(d.date)}
                            </p>
                            <p className="tabular-nums text-ink-soft">
                              {fmt(d.actualMinor)} spent · {d.count} expense{d.count === 1 ? "" : "s"}
                            </p>
                            {d.plannedMinor > 0 && <p className="tabular-nums text-amber-700">+ {fmt(d.plannedMinor)} planned (not included)</p>}
                          </TooltipBox>
                        );
                      }}
                    />
                    <Bar dataKey="value" fill={DAY_COLOR} radius={[4, 4, 0, 0]} maxBarSize={40} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* 3. Paid vs consumed */}
      <Card>
        <CardHeader
          title="Paid vs consumed, by member"
          description="Paid = money a member put in. Consumed = their own share of paid expenses. The difference is their net balance."
          action={<Link href={links.balances} className="text-sm font-semibold text-ocean-700 hover:underline">Balances</Link>}
        />
        <div className="px-3 pb-2 pt-2 sm:px-4">
          {!hasSpend ? (
            <EmptyChart icon={Users} text="Once paid expenses exist, each member gets a pair of bars here." />
          ) : (
            <div
              className="w-full"
              style={{ height: Math.max(160, memberData.length * 64 + 56) }}
              role="img"
              aria-label={`Paid and consumed per member: ${memberData.map((m) => `${m.name} paid ${fmt(m.paidMinor)}, consumed ${fmt(m.consumedMinor)}`).join("; ")}`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={memberData} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 4 }} barCategoryGap="22%" barGap={2}>
                  <CartesianGrid horizontal={false} stroke={GRID} />
                  <XAxis type="number" tickFormatter={axisMoney} tick={AXIS_TEXT} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" width={92} tick={{ fill: "#3c4759", fontSize: 13, fontWeight: 600 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    cursor={{ fill: "rgb(15 27 45 / 0.04)" }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const m = payload[0]!.payload as (typeof memberData)[number];
                      return (
                        <TooltipBox>
                          <p className="font-semibold text-ink">{m.name}</p>
                          <p className="flex items-center gap-1.5 tabular-nums text-ink-soft">
                            <span className="size-2.5 rounded-sm" style={{ background: PAID_COLOR }} /> Paid {fmt(m.paidMinor)}
                          </p>
                          <p className="flex items-center gap-1.5 tabular-nums text-ink-soft">
                            <span className="size-2.5 rounded-sm" style={{ background: CONSUMED_COLOR }} /> Consumed {fmt(m.consumedMinor)}
                          </p>
                          <p className="mt-1 font-semibold tabular-nums text-ink">
                            Net {m.netMinor > 0 ? "+" : m.netMinor < 0 ? "−" : ""}
                            {fmt(Math.abs(m.netMinor))}
                          </p>
                        </TooltipBox>
                      );
                    }}
                  />
                  <Legend
                    verticalAlign="top"
                    align="right"
                    height={28}
                    itemSorter={null}
                    iconType="square"
                    iconSize={10}
                    formatter={(v: string) => <span className="text-xs font-semibold text-ink-soft">{v}</span>}
                  />
                  <Bar name="Paid" dataKey="paid" fill={PAID_COLOR} radius={[0, 4, 4, 0]} maxBarSize={16} />
                  <Bar name="Consumed" dataKey="consumed" fill={CONSUMED_COLOR} radius={[0, 4, 4, 0]} maxBarSize={16} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
        <div className="mt-2 pb-2">
          <MemberBreakdownTable
            positions={a.members.map((m) => ({ ...m, sentMinor: 0, receivedMinor: 0 }))}
            person={person}
            currency={cur}
          />
        </div>
      </Card>

      {/* Settlement progress */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-semibold text-ink">Settlement progress</p>
          <Link href={links.settlement} className="text-sm font-semibold text-ocean-700 hover:underline">
            Open settlement →
          </Link>
        </div>
        <div
          className="mt-3 h-3 overflow-hidden rounded-full bg-canvas ring-1 ring-inset ring-line"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={s.progressPercent}
          aria-label="Settled"
        >
          <div className="h-full rounded-full bg-brand-500" style={{ width: `${s.progressPercent}%` }} />
        </div>
        <p className="mt-2 text-sm text-ink-muted">
          {s.settledMinor + s.outstandingMinor === 0 ? (
            "Nothing to settle: nobody owes anyone."
          ) : (
            <>
              <span className="font-semibold tabular-nums text-ink">{fmt(s.settledMinor)}</span> settled ·{" "}
              <span className="font-semibold tabular-nums text-amber-700">{fmt(s.outstandingMinor)}</span> pending · {s.transfersRemaining} payment
              {s.transfersRemaining === 1 ? "" : "s"} left · {s.paymentsRecorded} recorded
            </>
          )}
        </p>
      </Card>

      {t.expenseCount === 0 && (
        <p className="text-center text-sm text-ink-muted">
          No expenses yet.{" "}
          <Link href={links.expenses} className="font-semibold text-ocean-700 hover:underline">
            Add the first one →
          </Link>
        </p>
      )}
    </div>
  );
}

function CategoryDonut({ slices, total, fmt, scale }: { slices: CategorySlice[]; total: number; fmt: (m: number) => string; scale: number }) {
  const data = slices.map((s) => ({ ...s, name: CATEGORY_LABELS[s.category], value: s.amountMinor / scale }));
  return (
    <div className="flex flex-col gap-5 sm:flex-row sm:items-center lg:flex-col lg:items-stretch">
      <div className="relative mx-auto size-48 shrink-0" role="img" aria-label={`Spending by category: ${slices.map((s) => `${CATEGORY_LABELS[s.category]} ${fmt(s.amountMinor)} (${s.percent}%)`).join(", ")}`}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="100%" stroke="#fff" strokeWidth={2} startAngle={90} endAngle={-270} isAnimationActive={false}>
              {data.map((d) => (
                <Cell key={d.category} fill={CATEGORY_COLORS[d.category]} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0]!.payload as (typeof data)[number];
                return (
                  <TooltipBox>
                    <p className="font-semibold text-ink">{d.name}</p>
                    <p className="tabular-nums text-ink-soft">
                      {fmt(d.amountMinor)} · {d.percent}% · {d.count} expense{d.count === 1 ? "" : "s"}
                    </p>
                  </TooltipBox>
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <p className="text-xs text-ink-muted">Total</p>
          <p className="text-lg font-bold tabular-nums text-ink">{fmt(total)}</p>
        </div>
      </div>
      <ul className="min-w-0 flex-1 space-y-2" aria-label="Category breakdown">
        {slices.map((s) => (
          <li key={s.category} className="flex items-center gap-2.5 text-sm">
            <span className="size-3 shrink-0 rounded-sm" style={{ background: CATEGORY_COLORS[s.category] }} aria-hidden />
            <CategoryIcon category={s.category} className="size-7 rounded-lg [&>svg]:size-3.5" />
            <span className="min-w-0 flex-1 truncate font-semibold text-ink">{CATEGORY_LABELS[s.category]}</span>
            <span className="tabular-nums text-ink-soft">{fmt(s.amountMinor)}</span>
            <span className="w-10 text-right tabular-nums text-ink-muted">{s.percent}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
