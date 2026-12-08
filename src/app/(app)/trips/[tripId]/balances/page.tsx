import type { Metadata } from "next";
import { Suspense } from "react";
import { loadSettlementView } from "@/lib/data/settlement-view";
import { BalancesView } from "@/components/settlement/balances-view";
import { MigrationNotice } from "@/components/settlement/migration-notice";
import { PanelSkeleton } from "@/components/ui/panel-skeleton";

export const metadata: Metadata = { title: "Balances" };

export default function BalancesPage({ params }: PageProps<"/trips/[tripId]/balances">) {
  return (
    <Suspense fallback={<PanelSkeleton rows={3} />}>
      <Balances params={params} />
    </Suspense>
  );
}

async function Balances({ params }: { params: Promise<{ tripId: string }> }) {
  const r = await loadSettlementView(params, "/balances");
  if (!r.ok) return <MigrationNotice file={r.missing === "expenses" ? "20261207000005_expenses.sql" : "20261207000006_settlements.sql"} />;
  return <BalancesView data={r.data} settlementHref={`/trips/${r.tripId}/settlement`} />;
}
