"use server";

import { refresh } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CATEGORIES, isValidMinor, type ExpenseStatus } from "@/lib/expenses/engine";
import type { ExpenseInput } from "@/lib/expenses/types";
import { friendlyDbError, type ActionResult } from "./errors";

const NOT_CONFIGURED: ActionResult<never> = {
  ok: false,
  error: "Supabase isn't connected yet. Add your project keys to .env.local (see PROJECT_STATUS.md).",
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function client() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { supabase: null, configured: false } as const;
  const { data } = await supabase.auth.getUser();
  return { supabase: data.user ? supabase : null, configured: true } as const;
}

/** save_expense raises plain-language messages; show those as they are. */
function expenseError(error: { code?: string; message: string }) {
  if (error.code === "22023") return error.message;
  if (error.code === "42501") {
    return error.message === "Not allowed" ? "Only active members of this trip can change its expenses." : error.message;
  }
  if (error.code === "P0002") return error.message;
  if (error.code === "23514" && error.message.includes("do not add up")) return "The shares don't add up to the total.";
  if (error.code === "PGRST202" || /function .*save_expense|relation .*expenses/.test(error.message)) {
    return "The expenses database migration hasn't been run yet (supabase/migrations/20261207000005_expenses.sql).";
  }
  return friendlyDbError(error);
}

/** Cheap shape checks; the database re-validates everything (amounts, eligibility, permissions). */
function validate(tripId: string, input: ExpenseInput): string | null {
  if (!UUID.test(tripId)) return "Unknown trip.";
  if (input.id !== null && !UUID.test(input.id)) return "Unknown expense.";
  if (!input.title?.trim()) return "Give the expense a title.";
  if (input.title.trim().length > 120) return "Title is too long (120 characters max).";
  if (!isValidMinor(input.amountMinor)) return "Amount must be more than zero.";
  if (!CATEGORIES.includes(input.category)) return "Choose a category.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.expenseDate)) return "Choose a date.";
  if (input.expenseTime !== null && !/^\d{2}:\d{2}$/.test(input.expenseTime)) return "Enter a valid time.";
  if (!UUID.test(input.paidBy)) return "Choose who paid.";
  if (input.splitType !== "equal" && input.splitType !== "exact") return "Choose how to split it.";
  if (input.status !== "paid" && input.status !== "planned") return "Choose paid or planned.";
  if ((input.notes ?? "").length > 2000) return "Notes are too long.";
  if (!Array.isArray(input.participants) || input.participants.length === 0) return "Choose at least one person to split with.";
  if (input.participants.some((p) => !UUID.test(p.userId))) return "Unknown participant.";
  if (input.splitType === "exact" && input.participants.some((p) => !Number.isSafeInteger(p.shareMinor) || (p.shareMinor ?? 0) <= 0)) {
    return "Each person's share must be more than zero.";
  }
  return null;
}

export async function saveExpense(tripId: string, input: ExpenseInput): Promise<ActionResult<{ id: string }>> {
  const problem = validate(tripId, input);
  if (problem) return { ok: false, error: problem };
  const { supabase, configured } = await client();
  if (!configured) return NOT_CONFIGURED;
  if (!supabase) return { ok: false, error: "Your session has expired. Please log in again." };

  const { data, error } = await supabase.rpc("save_expense", {
    p_trip_id: tripId,
    p_expense_id: input.id,
    p_title: input.title.trim(),
    p_amount: input.amountMinor,
    p_category: input.category,
    p_expense_date: input.expenseDate,
    p_expense_time: input.expenseTime,
    p_paid_by: input.paidBy,
    p_split_type: input.splitType,
    p_status: input.status,
    p_participants: input.participants.map((p) =>
      input.splitType === "exact" ? { user_id: p.userId, share_amount: p.shareMinor } : { user_id: p.userId },
    ),
    p_notes: input.notes?.trim() || null,
  });
  if (error || !data) return { ok: false, error: error ? expenseError(error) : "The expense could not be saved." };
  refresh();
  return { ok: true, data: { id: data } };
}

export async function setExpenseStatus(expenseId: string, status: ExpenseStatus): Promise<ActionResult> {
  if (!UUID.test(expenseId) || (status !== "paid" && status !== "planned")) return { ok: false, error: "Invalid request." };
  const { supabase, configured } = await client();
  if (!configured) return NOT_CONFIGURED;
  if (!supabase) return { ok: false, error: "Your session has expired. Please log in again." };
  const { error } = await supabase.rpc("set_expense_status", { p_expense_id: expenseId, p_status: status });
  if (error) return { ok: false, error: expenseError(error) };
  refresh();
  return { ok: true };
}

export async function deleteExpense(expenseId: string): Promise<ActionResult> {
  if (!UUID.test(expenseId)) return { ok: false, error: "Invalid request." };
  const { supabase, configured } = await client();
  if (!configured) return NOT_CONFIGURED;
  if (!supabase) return { ok: false, error: "Your session has expired. Please log in again." };
  const { error } = await supabase.rpc("delete_expense", { p_expense_id: expenseId });
  if (error) return { ok: false, error: expenseError(error) };
  refresh();
  return { ok: true };
}
