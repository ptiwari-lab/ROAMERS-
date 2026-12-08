"use client";

import { useMemo } from "react";
import { deleteExpense, saveExpense, setExpenseStatus } from "@/lib/actions/expenses";
import type { ExpenseApi, ExpenseBoardData } from "@/lib/expenses/types";
import { formatMinor } from "@/lib/expenses/money";
import { ExpenseBoard } from "./expense-board";

/** Expenses backed by Supabase: each change is one transactional RPC, then the page re-renders with fresh data. */
export function LiveExpenseBoard({ data, budget }: { data: ExpenseBoardData; budget?: { total: number; used: number; committed: number } | null }) {
  const api = useMemo<ExpenseApi>(
    () => ({
      save: async (input) => {
        // Budget warning for a NEW paid expense: ask before going over (the leader can still proceed).
        if (budget && input.id === null && input.status === "paid" && budget.used + input.amountMinor > budget.total) {
          const left = budget.total - budget.used;
          const ok = window.confirm(
            `This takes the trip over its budget (${left >= 0 ? `${formatMinor(left, data.currency)} left` : `already ${formatMinor(-left, data.currency)} over`}). Add it anyway?`,
          );
          if (!ok) return { ok: false, error: "Not added: it would go over the trip budget." };
        }
        return saveExpense(data.tripId, input);
      },
      setStatus: (id, status) => setExpenseStatus(id, status),
      remove: (id) => deleteExpense(id),
    }),
    [data.tripId, data.currency, budget],
  );
  return (
    <ExpenseBoard
      data={data}
      api={api}
      budget={budget ?? null}
      readOnlyReason={data.canEdit ? undefined : "This trip is closed, so its expenses are read-only. An admin can reopen it on the Settlement page."}
    />
  );
}
