"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { MemberRole, TravelMode } from "@/lib/supabase/database.types";
import type { NewTripInput } from "@/lib/types";
import type { StopDetails } from "@/lib/route";
import { CURRENCIES } from "@/lib/format";
import { friendlyDbError, type ActionResult } from "./errors";

const NOT_CONFIGURED: ActionResult<never> = {
  ok: false,
  error: "Supabase isn't connected yet. Add your project keys to .env.local (see PROJECT_STATUS.md).",
};
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const TRAVEL_MODES: TravelMode[] = ["car", "bus", "train", "flight", "ferry", "bike", "walk", "other"];

async function client() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user ? supabase : null;
}

// ---------- Trips -------------------------------------------------------

function validateTrip(input: NewTripInput): string | null {
  if (!input.name?.trim()) return "Trip name is required.";
  if (input.name.trim().length > 120) return "Trip name is too long.";
  if (!input.origin?.trim()) return "Origin is required.";
  if (!input.destination?.trim()) return "Destination is required.";
  if (!ISO_DATE.test(input.startDate) || !ISO_DATE.test(input.endDate)) return "Start and end dates are required.";
  if (input.endDate < input.startDate) return "End date can't be before the start date.";
  if (!CURRENCIES.some((c) => c.code === input.currency)) return "Unsupported currency.";
  return null;
}

const COVER_KEY = /^[a-z0-9_]{1,32}$/;

export async function createTrip(
  input: NewTripInput & { budgetMinor?: number | null; coverPhoto?: string | null },
): Promise<ActionResult<{ id: string }>> {
  const problem = validateTrip(input);
  if (problem) return { ok: false, error: problem };
  const budget = input.budgetMinor ?? null;
  if (budget !== null && (!Number.isSafeInteger(budget) || budget <= 0 || budget > 100_000_000_000)) return { ok: false, error: "The budget must be a positive amount." };
  if (!(await createSupabaseServerClient())) return NOT_CONFIGURED;
  const supabase = await client();
  if (!supabase) return { ok: false, error: "Please log in to create a trip." };

  const { data, error } = await supabase.rpc("create_trip", {
    p_name: input.name.trim(),
    p_origin: input.origin.trim(),
    p_destination: input.destination.trim(),
    p_start_date: input.startDate,
    p_end_date: input.endDate,
    p_base_currency: input.currency,
  });
  if (error || !data) return { ok: false, error: error ? friendlyDbError(error) : "Trip could not be created." };
  if (budget !== null) {
    // The creator is the Team Leader, so this is allowed. If it fails (e.g. migration 7 not run), the trip still exists.
    const { error: bErr } = await supabase.rpc("set_trip_budget", { p_trip_id: data, p_total: budget, p_per_person: null, p_note: "Set when the trip was created" });
    if (bErr) console.warn("Budget not saved:", bErr.message);
  }
  if (input.coverPhoto && COVER_KEY.test(input.coverPhoto)) {
    // The creator is an admin. If migration 8 hasn't been run the trip still exists with an automatic cover.
    const { error: cErr } = await supabase.from("trips").update({ cover_photo: input.coverPhoto }).eq("id", data);
    if (cErr) console.warn("Cover photo not saved:", cErr.message);
  }
  return { ok: true, data: { id: data } };
}

export async function updateTripSettings(
  tripId: string,
  input: NewTripInput & { timeZone?: string },
): Promise<ActionResult> {
  const problem = validateTrip(input);
  if (problem) return { ok: false, error: problem };
  if (input.timeZone !== undefined) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: input.timeZone });
    } catch {
      return { ok: false, error: "Unknown time zone." };
    }
  }
  const supabase = await client();
  if (!supabase) return NOT_CONFIGURED;
  const { data, error } = await supabase
    .from("trips")
    .update({
      name: input.name.trim(),
      origin: input.origin.trim(),
      destination: input.destination.trim(),
      start_date: input.startDate,
      end_date: input.endDate,
      base_currency: input.currency,
      ...(input.timeZone !== undefined ? { time_zone: input.timeZone } : {}),
    })
    .eq("id", tripId)
    .select("id");
  if (error) return { ok: false, error: friendlyDbError(error) };
  // RLS filters the row out (0 rows updated) for non-admins.
  if (!data?.length) return { ok: false, error: "Only trip admins can change settings." };
  refresh();
  return { ok: true };
}

export async function regenerateInviteCode(tripId: string): Promise<ActionResult<{ code: string }>> {
  const supabase = await client();
  if (!supabase) return NOT_CONFIGURED;
  const { data, error } = await supabase.rpc("regenerate_invite_code", { p_trip_id: tripId });
  if (error || !data) return { ok: false, error: error ? friendlyDbError(error) : "Could not rotate the code." };
  refresh();
  return { ok: true, data: { code: data } };
}

// ---------- Membership --------------------------------------------------

export interface JoinFormState {
  error?: string;
}

export async function joinTripAction(_prev: JoinFormState, formData: FormData): Promise<JoinFormState> {
  const code = String(formData.get("code") ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (code.length !== 10) return { error: "Invite codes are 10 characters long." };
  const supabase = await client();
  if (!supabase) return { error: "Please log in to join a trip." };
  const { data, error } = await supabase.rpc("join_trip", { p_code: code });
  if (error || !data) return { error: error ? friendlyDbError(error) : "Could not join the trip." };
  redirect(`/trips/${data}`);
}

export async function markMemberLeft(memberId: string): Promise<ActionResult> {
  const supabase = await client();
  if (!supabase) return NOT_CONFIGURED;
  const { error } = await supabase.rpc("mark_member_left", { p_member_id: memberId });
  if (error) return { ok: false, error: friendlyDbError(error) };
  refresh();
  return { ok: true };
}

export async function setMemberRole(memberId: string, role: MemberRole): Promise<ActionResult> {
  const supabase = await client();
  if (!supabase) return NOT_CONFIGURED;
  const { error } = await supabase.rpc("set_member_role", { p_member_id: memberId, p_role: role });
  if (error) return { ok: false, error: friendlyDbError(error) };
  refresh();
  return { ok: true };
}

export async function leaveTrip(tripId: string): Promise<ActionResult> {
  const supabase = await client();
  if (!supabase) return NOT_CONFIGURED;
  const { error } = await supabase.rpc("leave_trip", { p_trip_id: tripId });
  if (error) return { ok: false, error: friendlyDbError(error) };
  redirect("/dashboard");
}

// ---------- Route planner ---------------------------------------------
// Every structural change is one Postgres transaction (see the route RPCs
// in supabase/migrations/20261207000004_route_planner.sql), so the route
// can't be left with missing or duplicate legs.

function validateStop(s: StopDetails): string | null {
  if (!s.name.trim()) return "Give the stop a name.";
  if (s.name.trim().length > 120) return "Stop name is too long.";
  if (s.location.trim().length > 200) return "Location is too long.";
  if (s.notes.length > 2000) return "Notes are too long.";
  const a = s.arrivalAt ? Date.parse(s.arrivalAt) : null;
  const d = s.departureAt ? Date.parse(s.departureAt) : null;
  if ((s.arrivalAt && Number.isNaN(a)) || (s.departureAt && Number.isNaN(d))) return "Invalid date or time.";
  if (a !== null && d !== null && d < a) return "Departure can't be before arrival.";
  return null;
}

const iso = (v: string) => (v ? new Date(v).toISOString() : null);

function routeError(error: { code?: string; message: string }) {
  if (error.code === "42501") return "Only active members can edit an open trip's itinerary.";
  if (error.code === "23514") return "Some values aren't valid. Check that departure is after arrival.";
  return friendlyDbError(error);
}

export async function insertStop(
  tripId: string,
  afterStopId: string,
  input: StopDetails,
  modes?: { before?: TravelMode; after?: TravelMode },
): Promise<ActionResult<{ id: string }>> {
  const problem = validateStop(input);
  if (problem) return { ok: false, error: problem };
  if (modes?.before && !TRAVEL_MODES.includes(modes.before)) return { ok: false, error: "Unknown travel mode." };
  if (modes?.after && !TRAVEL_MODES.includes(modes.after)) return { ok: false, error: "Unknown travel mode." };
  const supabase = await client();
  if (!supabase) return NOT_CONFIGURED;
  const { data, error } = await supabase.rpc("insert_stop", {
    p_trip_id: tripId,
    p_after_stop_id: afterStopId,
    p_name: input.name.trim(),
    p_location: input.location.trim() || null,
    p_arrival_at: iso(input.arrivalAt),
    p_departure_at: iso(input.departureAt),
    p_notes: input.notes.trim() || null,
    p_mode_before: modes?.before ?? null,
    p_mode_after: modes?.after ?? null,
  });
  if (error || !data) return { ok: false, error: error ? routeError(error) : "Could not add the stop." };
  refresh();
  return { ok: true, data: { id: data } };
}

export async function updateStop(_tripId: string, stopId: string, input: StopDetails): Promise<ActionResult> {
  const problem = validateStop(input);
  if (problem) return { ok: false, error: problem };
  const supabase = await client();
  if (!supabase) return NOT_CONFIGURED;
  const { error } = await supabase.rpc("update_stop", {
    p_stop_id: stopId,
    p_name: input.name.trim(),
    p_location: input.location.trim() || null,
    p_arrival_at: iso(input.arrivalAt),
    p_departure_at: iso(input.departureAt),
    p_notes: input.notes.trim() || null,
  });
  if (error) return { ok: false, error: routeError(error) };
  refresh();
  return { ok: true };
}

export async function deleteStop(_tripId: string, stopId: string): Promise<ActionResult> {
  const supabase = await client();
  if (!supabase) return NOT_CONFIGURED;
  const { error } = await supabase.rpc("delete_stop", { p_stop_id: stopId });
  if (error) return { ok: false, error: routeError(error) };
  refresh();
  return { ok: true };
}

export async function reorderStops(tripId: string, stopIds: string[]): Promise<ActionResult> {
  if (!Array.isArray(stopIds) || stopIds.length < 2) return { ok: false, error: "Invalid stop order." };
  const supabase = await client();
  if (!supabase) return NOT_CONFIGURED;
  const { error } = await supabase.rpc("reorder_stops", { p_trip_id: tripId, p_stop_ids: stopIds });
  if (error) return { ok: false, error: routeError(error) };
  refresh();
  return { ok: true };
}

export async function setLegMode(tripId: string, legId: string, mode: TravelMode): Promise<ActionResult> {
  if (!TRAVEL_MODES.includes(mode)) return { ok: false, error: "Unknown travel mode." };
  const supabase = await client();
  if (!supabase) return NOT_CONFIGURED;
  const { data, error } = await supabase
    .from("route_legs")
    .update({ travel_mode: mode })
    .eq("id", legId)
    .eq("trip_id", tripId)
    .select("id");
  if (error) return { ok: false, error: routeError(error) };
  // RLS hides the row (0 updated) from non-members and on closed trips.
  if (!data?.length) return { ok: false, error: "Only active members can edit an open trip's itinerary." };
  refresh();
  return { ok: true };
}

/** Pick a bundled cover photo for a trip (admins only, via RLS). Null = automatic. */
export async function setTripCover(tripId: string, coverPhoto: string | null): Promise<ActionResult> {
  if (coverPhoto !== null && !COVER_KEY.test(coverPhoto)) return { ok: false, error: "Unknown photo." };
  const supabase = await client();
  if (!supabase) return NOT_CONFIGURED;
  const { data, error } = await supabase.from("trips").update({ cover_photo: coverPhoto }).eq("id", tripId).select("id");
  if (error) {
    if (/cover_photo/.test(error.message)) return { ok: false, error: "Cover photos need database migration 8 (20261208000008_trip_cover.sql)." };
    return { ok: false, error: friendlyDbError(error) };
  }
  if (!data?.length) return { ok: false, error: "Only trip admins can change the cover." };
  refresh();
  return { ok: true };
}
