import Link from "next/link";
import { ArrowRight, CalendarClock, CalendarRange, Receipt, Wallet } from "lucide-react";
import { demoTrip } from "@/lib/demo-data";
import { computeBalances, computeSettlements, plannedSpend, spendByCategory, totalSpend } from "@/lib/finance";
import { formatDate, tripLengthDays } from "@/lib/format";
import { formatMinor } from "@/lib/expenses/money";
import { Card, CardHeader } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { Avatar } from "@/components/ui/avatar";
import { CategorySpendChart } from "@/components/charts/category-spend-chart";
import { BalanceBars } from "@/components/trips/balance-bars";
import { CategoryIcon } from "@/components/trips/category-icon";

export default function TripOverviewPage() {
  const trip = demoTrip;
  const spend = totalSpend(trip.expenses);
  const balances = computeBalances(trip.members, trip.expenses);
  const transfers = computeSettlements(balances);
  const byCategory = spendByCategory(trip.expenses);
  const days = tripLengthDays(trip.startDate, trip.endDate);
  const planned = plannedSpend(trip.expenses);
  const recent = [...trip.expenses]
    .filter((e) => e.status === "paid")
    .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || (b.expenseTime ?? "").localeCompare(a.expenseTime ?? ""))
    .slice(0, 4);
  const memberById = new Map(trip.members.map((m) => [m.id, m]));
  const base = "/demo";

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={Wallet} label="Total spent" value={formatMinor(spend, trip.currency)} hint={`${trip.members.length} travellers`} />
        <StatCard icon={CalendarClock} label="Planned" value={formatMinor(planned, trip.currency)} hint="Booked, not paid yet" />
        <StatCard icon={CalendarRange} label="Per day" value={formatMinor(Math.round(spend / days), trip.currency)} hint={`${days} days, paid so far`} />
        <StatCard icon={Receipt} label="Expenses" value={String(trip.expenses.length)} hint={`${transfers.length} payments to settle`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-5 [&>*]:min-w-0">
        <Card className="lg:col-span-3">
          <CardHeader
            title="Spending by category"
            description="Where the group's money went"
            action={<Link href={`${base}/analytics`} className="text-sm font-semibold text-ocean-700 hover:underline">Analytics</Link>}
          />
          <div className="px-3 pb-4 pt-2 sm:px-4">
            <CategorySpendChart data={byCategory} currency={trip.currency} />
          </div>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader
            title="Balances"
            description="Paid minus fair share"
            action={<Link href={`${base}/balances`} className="text-sm font-semibold text-ocean-700 hover:underline">Details</Link>}
          />
          <div className="p-5 sm:p-6">
            <BalanceBars balances={balances} currency={trip.currency} />
          </div>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <Card>
          <CardHeader
            title="Recent expenses"
            action={<Link href={`${base}/expenses`} className="text-sm font-semibold text-ocean-700 hover:underline">View all</Link>}
          />
          <ul className="divide-y divide-line px-5 pb-2 sm:px-6">
            {recent.map((e) => (
              <li key={e.id} className="flex items-center gap-3 py-3.5">
                <CategoryIcon category={e.category} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{e.title}</p>
                  <p className="text-xs text-ink-muted">
                    {memberById.get(e.paidBy)?.name} paid · {formatDate(e.expenseDate)}
                  </p>
                </div>
                <p className="text-sm font-bold tabular-nums text-ink">{formatMinor(e.amountMinor, trip.currency)}</p>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader
            title="Suggested settlement"
            description={`${transfers.length} payments square everyone up`}
            action={<Link href={`${base}/settlement`} className="text-sm font-semibold text-ocean-700 hover:underline">Settle up</Link>}
          />
          <ul className="space-y-2 p-5 sm:p-6">
            {transfers.map((t, i) => (
              <li key={i} className="flex items-center gap-2 rounded-xl bg-canvas px-3 py-3 text-sm">
                <Avatar member={t.from} size="sm" />
                <ArrowRight className="size-4 text-ink-muted" />
                <Avatar member={t.to} size="sm" />
                <span className="ml-1 text-ink-soft">
                  <span className="font-semibold text-ink">{t.from.name}</span> pays <span className="font-semibold text-ink">{t.to.name}</span>
                </span>
                <span className="ml-auto font-bold tabular-nums">{formatMinor(t.amountMinor, trip.currency)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
