import type { Metadata } from "next";
import { Suspense } from "react";
import { loadSettlementView } from "@/lib/data/settlement-view";
import { LiveSettlementBoard } from "@/components/settlement/live-settlement-board";
import { MigrationNotice } from "@/components/settlement/migration-notice";
import { PanelSkeleton } from "@/components/ui/panel-skeleton";

export const metadata: Metadata = { title: "Settlement" };

export default function SettlementPage({ params }: PageProps<"/trips/[tripId]/settlement">) {
  return (
    <Suspense fallback={<PanelSkeleton rows={3} />}>
      <Settlement params={params} />
    </Suspense>
  );
}

async function Settlement({ params }: { params: Promise<{ tripId: string }> }) {
  const r = await loadSettlementView(params, "/settlement");
  if (!r.ok) return <MigrationNotice file={r.missing === "expenses" ? "20261207000005_expenses.sql" : "20261207000006_settlements.sql"} />;
  return <LiveSettlementBoard data={r.data} />;
}
