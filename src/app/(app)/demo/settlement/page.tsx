import type { Metadata } from "next";
import { demoSettlementView } from "@/lib/demo-settlement";
import { DemoSettlementBoard } from "@/components/settlement/demo-settlement-board";

export const metadata: Metadata = { title: "Settlement" };

export default function DemoSettlementPage() {
  return <DemoSettlementBoard initial={demoSettlementView()} />;
}
