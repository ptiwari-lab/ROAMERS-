import type { Metadata } from "next";
import { Suspense } from "react";
import { loadSettlementView } from "@/lib/data/settlement-view";
import { AnalyticsView } from "@/components/analytics/analytics-view";
import { MigrationNotice } from "@/components/settlement/migration-notice";
import { PanelSkeleton } from "@/components/ui/panel-skeleton";

export const metadata: Metadata = { title: "Analytics" };

export default function AnalyticsPage({ params }: PageProps<"/trips/[tripId]/analytics">) {
  return (
    <Suspense fallback={<PanelSkeleton rows={4} />}>
      <Analytics params={params} />
    </Suspense>
  );
}

async function Analytics({ params }: { params: Promise<{ tripId: string }> }) {
  const r = await loadSettlementView(params, "/analytics");
  if (!r.ok) return <MigrationNotice file={r.missing === "expenses" ? "20261207000005_expenses.sql" : "20261207000006_settlements.sql"} />;
  const base = `/trips/${r.tripId}`;
  return <AnalyticsView data={r.data} links={{ expenses: `${base}/expenses`, balances: `${base}/balances`, settlement: `${base}/settlement` }} />;
}
