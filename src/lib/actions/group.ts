"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ExpenseCategoryDb, ExpenseStatusDb, JoinMode, SplitTypeDb, TripCategory, TripVisibility } from "@/lib/supabase/database.types";
import { TRIP_CATEGORIES, INTERESTS, SACRED_DESTINATIONS } from "@/lib/group/options";
import { friendlyDbError, type ActionResult } from "./errors";

// Every action here validates its input, then calls ONE checked database function.
// The database re-checks everything (role, membership, amounts) — the checks here
// only give faster, friendlier errors.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const CATEGORIES: ExpenseCategoryDb[] = ["stay", "food", "transport", "activities", "shopping", "other"];
const MAX_MINOR = 100_000_000_000;
const NOT_CONFIGURED = "Supabase isn't connected yet. Add your project keys to .env.local (see PROJECT_STATUS.md).";

type Sb = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;
type DbError = { code?: string; message: string };

async function client(): Promise<{ supabase: Sb } | { error: string }> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: NOT_CONFIGURED };
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { error: "Your session has expired. Please log in again." };
  return { supabase };
}

/** These functions raise plain-language messages; show them as they are. */
function message(error: DbError) {
  if (error.code === "PGRST202" || /Could not find the function/.test(error.message)) {
    return "The group-travel database migration hasn't been run yet (supabase/migrations/20261208000007_group_travel.sql).";
  }
  if (["22023", "P0001", "P0002", "23505", "23514"].includes(error.code ?? "")) return error.message;
  if (error.code === "42501") return error.message === "Not allowed" ? "You don't have permission to do that." : error.message;
  return friendlyDbError(error);
}

async function run<T = undefined>(fn: (s: Sb) => PromiseLike<{ data?: unknown; error: DbError | null }>): Promise<ActionResult<T>> {
  const c = await client();
  if ("error" in c) return { ok: false, error: c.error };
  const { data, error } = await fn(c.supabase);
  if (error) return { ok: false, error: message(error) };
  refresh();
  return { ok: true, data: data as T };
}

const bad = (error: string) => ({ ok: false as const, error });
const isMinor = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0 && n <= MAX_MINOR;
const text = (s: string | null | undefined, max: number) => {
  const t = (s ?? "").trim();
  return t.length > max ? undefined : t || null;
};

// ---------- Team Leader --------------------------------------------------------
export async function transferLeadership(tripId: string, newLeader: string, note: string): Promise<ActionResult> {
  if (!UUID.test(tripId) || !UUID.test(newLeader)) return bad("Invalid request.");
  const n = text(note, 300);
  if (n === undefined) return bad("The note is too long (300 characters max).");
  return run((s) => s.rpc("transfer_leadership", { p_trip_id: tripId, p_new_leader: newLeader, p_note: n }));
}

export async function postAnnouncement(tripId: string, body: string): Promise<ActionResult> {
  if (!UUID.test(tripId)) return bad("Invalid request.");
  const b = text(body, 1000);
  if (!b) return bad(b === undefined ? "Announcements can be up to 1,000 characters." : "Write something to announce.");
  return run((s) => s.rpc("post_announcement", { p_trip_id: tripId, p_body: b }));
}

// ---------- Sharing & joining ------------------------------------------------------
export interface SharingInput {
  visibility: TripVisibility;
  joinMode: JoinMode;
  capacity: number | null;
  registrationClosesOn: string | null;
  description: string;
  category: TripCategory | null;
  minAge: number | null;
  requirements: string;
  showBudget: boolean;
}

export async function updateTripSharing(tripId: string, v: SharingInput): Promise<ActionResult> {
  if (!UUID.test(tripId)) return bad("Invalid request.");
  if (v.visibility !== "private" && v.visibility !== "public") return bad("Choose private or public.");
  if (v.joinMode !== "open" && v.joinMode !== "approval") return bad("Choose how people join.");
  if (v.capacity !== null && (!Number.isInteger(v.capacity) || v.capacity < 1 || v.capacity > 500)) return bad("Capacity must be between 1 and 500 people.");
  if (v.minAge !== null && (!Number.isInteger(v.minAge) || v.minAge < 1 || v.minAge > 100)) return bad("Minimum age must be between 1 and 100.");
  if (v.registrationClosesOn !== null && !ISO_DATE.test(v.registrationClosesOn)) return bad("Registration closing date isn't valid.");
  if (v.category !== null && !TRIP_CATEGORIES.some((c) => c.value === v.category)) return bad("Unknown trip category.");
  const description = text(v.description, 2000);
  const requirements = text(v.requirements, 2000);
  if (description === undefined || requirements === undefined) return bad("Description and requirements can be up to 2,000 characters each.");
  if (v.visibility === "public" && !description) return bad("Public trips need a short description so people know what they're joining.");
  return run((s) =>
    s.rpc("update_trip_sharing", {
      p_trip_id: tripId,
      p_visibility: v.visibility,
      p_join_mode: v.joinMode,
      p_capacity: v.capacity,
      p_registration_closes_on: v.registrationClosesOn,
      p_description: description,
      p_category: v.category,
      p_min_age: v.minAge,
      p_requirements: requirements,
      p_show_budget: !!v.showBudget,
    }),
  );
}

export async function requestToJoin(tripId: string, msg: string, acknowledged: boolean): Promise<ActionResult<string>> {
  if (!UUID.test(tripId)) return bad("Invalid request.");
  const m = text(msg, 500);
  if (m === undefined) return bad("Your message can be up to 500 characters.");
  return run<string>((s) => s.rpc("request_to_join", { p_trip_id: tripId, p_message: m, p_acknowledged: !!acknowledged }));
}

export async function cancelJoinRequest(requestId: string): Promise<ActionResult> {
  if (!UUID.test(requestId)) return bad("Invalid request.");
  return run((s) => s.rpc("cancel_join_request", { p_request_id: requestId }));
}

export async function decideJoinRequest(requestId: string, approve: boolean, note: string): Promise<ActionResult> {
  if (!UUID.test(requestId)) return bad("Invalid request.");
  const n = text(note, 500);
  if (n === undefined) return bad("The note can be up to 500 characters.");
  return run((s) => s.rpc("decide_join_request", { p_request_id: requestId, p_approve: !!approve, p_note: n }));
}

// ---------- Budget ------------------------------------------------------------------------
export async function setTripBudget(tripId: string, total: number | null, perPerson: number | null, note: string): Promise<ActionResult> {
  if (!UUID.test(tripId)) return bad("Invalid request.");
  if ((total !== null && !isMinor(total)) || (perPerson !== null && !isMinor(perPerson))) return bad("A budget must be a positive amount (or left empty).");
  const n = text(note, 300);
  if (n === undefined) return bad("The note can be up to 300 characters.");
  return run((s) => s.rpc("set_trip_budget", { p_trip_id: tripId, p_total: total, p_per_person: perPerson, p_note: n }));
}

// ---------- Compulsory / optional expense requests --------------------------------------
export interface ExpenseRequestInput {
  kind: "compulsory" | "optional";
  title: string;
  description: string;
  amount: number;
  category: ExpenseCategoryDb;
  date: string;
  splitType: SplitTypeDb;
  recipients: { userId: string; share?: number }[];
  /** ISO timestamp; optional requests only. */
  deadline: string | null;
  prepaidBy: string | null;
}

export async function createExpenseRequest(tripId: string, v: ExpenseRequestInput): Promise<ActionResult<string>> {
  if (!UUID.test(tripId)) return bad("Invalid request.");
  if (v.kind !== "compulsory" && v.kind !== "optional") return bad("Choose compulsory or optional.");
  const title = text(v.title, 120);
  if (!title) return bad(title === undefined ? "The title is too long." : "Give it a title.");
  const description = text(v.description, 1000);
  if (description === undefined) return bad("The description can be up to 1,000 characters.");
  if (!isMinor(v.amount)) return bad("Enter an amount greater than zero.");
  if (!CATEGORIES.includes(v.category)) return bad("Choose a category.");
  if (!ISO_DATE.test(v.date)) return bad("Choose a date.");
  if (v.splitType !== "equal" && v.splitType !== "exact") return bad("Choose how to split it.");
  if (!Array.isArray(v.recipients) || v.recipients.length === 0) return bad("Choose at least one person to send this to.");
  if (v.recipients.length > 200 || v.recipients.some((r) => !UUID.test(r.userId))) return bad("Invalid people list.");
  if (new Set(v.recipients.map((r) => r.userId)).size !== v.recipients.length) return bad("Someone is listed twice.");
  if (v.splitType === "exact") {
    if (v.recipients.some((r) => !isMinor(r.share))) return bad("Every share must be more than zero.");
    const sum = v.recipients.reduce((a, r) => a + (r.share ?? 0), 0);
    if (sum !== v.amount) return bad("The shares must add up exactly to the amount.");
  } else if (v.amount < v.recipients.length) return bad("The amount is too small to split between that many people.");
  let deadline: string | null = null;
  if (v.kind === "optional" && v.deadline) {
    const d = new Date(v.deadline);
    if (Number.isNaN(d.getTime())) return bad("The deadline isn't a valid date.");
    if (d.getTime() <= Date.now()) return bad("The deadline must be in the future.");
    deadline = d.toISOString();
  }
  if (v.prepaidBy !== null && !UUID.test(v.prepaidBy)) return bad("Invalid payer.");
  return run<string>((s) =>
    s.rpc("create_expense_request", {
      p_trip_id: tripId,
      p_kind: v.kind,
      p_title: title,
      p_description: description,
      p_amount: v.amount,
      p_category: v.category,
      p_expense_date: v.date,
      p_split_type: v.splitType,
      p_recipients: v.recipients.map((r) => (v.splitType === "exact" ? { user_id: r.userId, share_amount: r.share } : { user_id: r.userId })),
      p_deadline: deadline,
      p_prepaid_by: v.prepaidBy,
    }),
  );
}

export async function respondExpenseRequest(requestId: string, accept: boolean, note: string): Promise<ActionResult> {
  if (!UUID.test(requestId)) return bad("Invalid request.");
  const n = text(note, 300);
  if (n === undefined) return bad("The note can be up to 300 characters.");
  return run((s) => s.rpc("respond_expense_request", { p_request_id: requestId, p_accept: !!accept, p_note: n }));
}

export async function confirmExpenseRequest(
  requestId: string,
  paidBy: string,
  status: ExpenseStatusDb,
  allowOverBudget: boolean,
): Promise<ActionResult<string> & { overBudget?: boolean }> {
  if (!UUID.test(requestId) || !UUID.test(paidBy)) return bad("Invalid request.");
  if (status !== "paid" && status !== "planned") return bad("Choose paid or planned.");
  const res = await run<string>((s) =>
    s.rpc("confirm_expense_request", { p_request_id: requestId, p_paid_by: paidBy, p_status: status, p_allow_over_budget: !!allowOverBudget }),
  );
  if (!res.ok && res.error.startsWith("OVER_BUDGET:")) {
    return { ok: false, overBudget: true, error: res.error.replace("OVER_BUDGET: ", "").replace(/^c/, "C") };
  }
  return res;
}

export async function cancelExpenseRequest(requestId: string, reason: string): Promise<ActionResult> {
  if (!UUID.test(requestId)) return bad("Invalid request.");
  const r = text(reason, 300);
  if (r === undefined) return bad("The reason can be up to 300 characters.");
  return run((s) => s.rpc("cancel_expense_request", { p_request_id: requestId, p_reason: r }));
}

// ---------- Travel interests ---------------------------------------------------------------
export async function saveTravelPreferences(interests: string[], sacred: string[], skip = false): Promise<ActionResult> {
  if (!Array.isArray(interests) || !Array.isArray(sacred)) return bad("Invalid request.");
  if (interests.some((i) => !INTERESTS.some((x) => x.value === i))) return bad("Unknown interest.");
  if (sacred.some((i) => !SACRED_DESTINATIONS.some((x) => x.value === i))) return bad("Unknown destination.");
  return run((s) =>
    s.rpc("save_travel_preferences", {
      p_interests: [...new Set(interests)],
      p_sacred: [...new Set(sacred)],
      // Preferences stay private; there is no public profile to share them on yet.
      p_share_publicly: false,
      p_skip: !!skip,
    }),
  );
}

// ---------- Notifications ------------------------------------------------------------------
export async function markNotificationsRead(ids: string[] | null): Promise<ActionResult> {
  if (ids !== null && (!Array.isArray(ids) || ids.length > 500 || ids.some((i) => !UUID.test(i)))) return bad("Invalid request.");
  return run((s) => s.rpc("mark_notifications_read", { p_ids: ids }));
}

/** Form action: mark one notification read, then open what it's about. */
export async function openNotification(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const link = String(formData.get("link") ?? "");
  if (UUID.test(id)) {
    const c = await client();
    if (!("error" in c)) await c.supabase.rpc("mark_notifications_read", { p_ids: [id] });
  }
  // Same-site paths only.
  redirect(link.startsWith("/") && !link.startsWith("//") ? link : "/notifications");
}
