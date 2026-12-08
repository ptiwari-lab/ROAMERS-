import type { Metadata } from "next";
import { demoSettlementView } from "@/lib/demo-settlement";
import { AnalyticsView } from "@/components/analytics/analytics-view";

export const metadata: Metadata = { title: "Analytics" };

export default function DemoAnalyticsPage() {
  return <AnalyticsView data={demoSettlementView()} links={{ expenses: "/demo/expenses", balances: "/demo/balances", settlement: "/demo/settlement" }} />;
}
