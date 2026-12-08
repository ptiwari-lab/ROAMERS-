import Link from "next/link";
import { CalendarClock, HandCoins, Receipt, Scale, Wallet } from "lucide-react";
import { computeView, personLookup, type SettlementViewData } from "@/lib/settlement/view";
import { formatMinor } from "@/lib/expenses/money";
import { Card, CardHeader } from "@/components/ui/card";
import { BalanceError, MemberBalanceCards, MemberBreakdownTable, Tile } from "./balance-parts";

/** Live balances from saved, PAID expenses. Shared by real trips and the demo. */
export function BalancesView({ data, settlementHref }: { data: SettlementViewData; settlementHref: string }) {
  const plan = computeView(data);
  const person = personLookup(data.people);
  const planned = data.expenses.filter((e) => e.status === "planned");
  const plannedMinor = planned.reduce((s, e) => s + e.amountMinor, 0);

  if (!plan.ok) return <BalanceError message={plan.error} />;
  const { positions, totals, transfers } = plan.value;
  const paidCount = data.expenses.length - planned.length;
  const anyPayments = totals.settledMinor > 0;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-ink">Balances</h2>
        <p className="text-sm text-ink-muted">
          Net balance = total paid − total consumed. Positive means the person gets money back, negative means they owe. Worked out from each paid
          expense&apos;s saved shares, so people are only charged for expenses they were part of.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0">
        <Tile icon={Wallet} label="Trip expenditure" value={formatMinor(totals.expenditureMinor, data.currency)} hint={`${paidCount} paid expense${paidCount === 1 ? "" : "s"}`} />
        <Tile icon={HandCoins} label="Total paid" value={formatMinor(totals.totalPaidMinor, data.currency)} hint="Money put in by members" />
        <Tile icon={Receipt} label="Total consumed" value={formatMinor(totals.totalConsumedMinor, data.currency)} hint="Sum of everyone's shares" />
        <Tile
          icon={CalendarClock}
          label="Planned (not included)"
          value={formatMinor(plannedMinor, data.currency)}
          hint={planned.length ? `${planned.length} not paid yet` : "Nothing planned"}
          tone="amber"
        />
      </div>

      {data.expenses.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-line-strong bg-surface/60 px-6 py-12 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
            <Scale className="size-6" />
          </span>
          <p className="mt-4 text-lg font-semibold text-ink">Everyone is even</p>
          <p className="mt-1.5 max-w-md text-sm text-ink-muted">Balances appear as soon as the first paid expense is added.</p>
        </div>
      ) : (
        <>
          <section aria-label="Member balances">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-semibold text-ink">{anyPayments ? "Still to settle" : "Who's up, who's down"}</h3>
              <p className="text-sm text-ink-muted">
                {transfers.length === 0 ? (
                  "Everyone is settled."
                ) : (
                  <>
                    {transfers.length} payment{transfers.length === 1 ? "" : "s"} will settle everyone ·{" "}
                    <Link href={settlementHref} className="font-semibold text-ocean-700 hover:underline">
                      See the settlement →
                    </Link>
                  </>
                )}
              </p>
            </div>
            <MemberBalanceCards positions={positions} person={person} currency={data.currency} field={anyPayments ? "remainingMinor" : "netMinor"} />
          </section>

          <Card>
            <CardHeader title="Breakdown" description="Every paid expense counts once for its payer and once, split, for its participants. Net balances always add up to zero." />
            <div className="mt-4 pb-2">
              <MemberBreakdownTable positions={positions} person={person} currency={data.currency} />
            </div>
          </Card>

          {planned.length > 0 && (
            <p className="rounded-xl border border-dashed border-amber-300 bg-amber-50/50 px-4 py-3 text-sm text-amber-900">
              {planned.length} planned expense{planned.length === 1 ? "" : "s"} ({formatMinor(plannedMinor, data.currency)}) {planned.length === 1 ? "isn't" : "aren't"}{" "}
              included above. {planned.length === 1 ? "It counts" : "They count"} once marked as paid on the Expenses tab.
            </p>
          )}
        </>
      )}
    </div>
  );
}
