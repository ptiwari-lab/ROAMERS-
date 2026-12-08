import type { Metadata } from "next";
import { demoSettlementView } from "@/lib/demo-settlement";
import { BalancesView } from "@/components/settlement/balances-view";

export const metadata: Metadata = { title: "Balances" };

export default function DemoBalancesPage() {
  return <BalancesView data={demoSettlementView()} settlementHref="/demo/settlement" />;
}
