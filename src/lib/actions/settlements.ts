"use server";

import { refresh } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { friendlyDbError, type ActionResult } from "./errors";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_CONFIGURED: ActionResult<never> = {
  ok: false,
  error: "Supabase isn't connected yet. Add your project keys to .env.local (see PROJECT_STATUS.md).",
};

async function client() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { supabase: null, configured: false } as const;
  const { data } = await supabase.auth.getUser();
  return { supabase: data.user ? supabase : null, configured: true } as const;
}

/** The settlement RPCs raise plain-language messages; show them as they are. */
function settleError(error: { code?: string; message: string }) {
  if (["22023", "P0001", "P0002"].includes(error.code ?? "")) return error.message;
  if (error.code === "42501") return error.message === "Not allowed" ? "Only active members of this trip can do that." : error.message;
  if (error.code === "PGRST202" || /Could not find the function/.test(error.message)) {
    return "The settlements database migration hasn't been run yet (supabase/migrations/20261207000006_settlements.sql).";
  }
  return friendlyDbError(error);
}

async function run(fn: (s: NonNullable<Awaited<ReturnType<typeof client>>["supabase"]>) => PromiseLike<{ error: { code?: string; message: string } | null }>): Promise<ActionResult> {
  const { supabase, configured } = await client();
  if (!configured) return NOT_CONFIGURED;
  if (!supabase) return { ok: false, error: "Your session has expired. Please log in again." };
  const { error } = await fn(supabase);
  if (error) return { ok: false, error: settleError(error) };
  refresh();
  return { ok: true };
}

/** Record that `from` paid `to`. requestId makes retries/double-clicks safe. */
export async function recordSettlement(tripId: string, from: string, to: string, amountMinor: number, requestId: string): Promise<ActionResult> {
  if (![tripId, from, to, requestId].every((x) => UUID.test(x))) return { ok: false, error: "Invalid request." };
  if (from === to) return { ok: false, error: "Nobody can pay themselves." };
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) return { ok: false, error: "Amount must be more than zero." };
  return run((s) => s.rpc("record_settlement", { p_trip_id: tripId, p_from: from, p_to: to, p_amount: amountMinor, p_request_id: requestId }));
}

export async function voidSettlement(settlementId: string, reason: string): Promise<ActionResult> {
  if (!UUID.test(settlementId)) return { ok: false, error: "Invalid request." };
  if (reason.length > 500) return { ok: false, error: "Reason is too long." };
  return run((s) => s.rpc("void_settlement", { p_settlement_id: settlementId, p_reason: reason.trim() || null }));
}

export async function closeTrip(tripId: string, note: string): Promise<ActionResult> {
  if (!UUID.test(tripId)) return { ok: false, error: "Invalid request." };
  if (note.length > 500) return { ok: false, error: "Note is too long." };
  return run((s) => s.rpc("close_trip", { p_trip_id: tripId, p_note: note.trim() || null }));
}

export async function reopenTrip(tripId: string, reason: string): Promise<ActionResult> {
  if (!UUID.test(tripId)) return { ok: false, error: "Invalid request." };
  if (reason.trim().length < 3) return { ok: false, error: "Give a short reason for reopening." };
  if (reason.length > 500) return { ok: false, error: "Reason is too long." };
  return run((s) => s.rpc("reopen_trip", { p_trip_id: tripId, p_reason: reason.trim() }));
}
