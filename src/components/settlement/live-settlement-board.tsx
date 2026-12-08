"use client";

import { useMemo } from "react";
import { closeTrip, recordSettlement, reopenTrip, voidSettlement } from "@/lib/actions/settlements";
import type { SettlementApi, SettlementViewData } from "@/lib/settlement/view";
import { SettlementBoard } from "./settlement-board";

/** Settlement backed by Supabase: each action is one transactional RPC, then the page reloads its data. */
export function LiveSettlementBoard({ data }: { data: SettlementViewData }) {
  const api = useMemo<SettlementApi>(
    () => ({
      record: (from, to, amount, requestId) => recordSettlement(data.tripId, from, to, amount, requestId),
      voidPayment: (id, reason) => voidSettlement(id, reason),
      close: (note) => closeTrip(data.tripId, note),
      reopen: (reason) => reopenTrip(data.tripId, reason),
    }),
    [data.tripId],
  );
  return <SettlementBoard data={data} api={api} />;
}
