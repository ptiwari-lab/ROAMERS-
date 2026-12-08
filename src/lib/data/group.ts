import "server-only";
import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  ExpenseRequestResponseRow,
  ExpenseRequestRow,
  JoinRequestStatus,
  NotificationRow,
  PublicTripRow,
  TripRow,
} from "@/lib/supabase/database.types";
import { budgetSummary, type BudgetSummary } from "@/lib/group/budget";

/** Undefined-table / missing-function errors mean migration 7 hasn't been run. */
const missing = (e: { code?: string; message: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || e.code === "PGRST202" || /does not exist|Could not find/.test(e.message));

export interface ExpenseRequestView extends ExpenseRequestRow {
  responses: ExpenseRequestResponseRow[];
}

export interface JoinRequestView {
  id: string;
  userId: string;
  name: string;
  status: JoinRequestStatus;
  message: string | null;
  acknowledged: boolean;
  createdAt: string;
}

export interface TripGroupData {
  available: boolean;
  requests: ExpenseRequestView[];
  joinRequests: JoinRequestView[];
  leadership: { id: string; fromUser: string | null; toUser: string; changedBy: string; note: string | null; createdAt: string }[];
  budgetHistory: { id: string; oldTotal: number | null; newTotal: number | null; oldPerPerson: number | null; newPerPerson: number | null; changedBy: string; note: string | null; createdAt: string }[];
  announcements: { id: string; author: string; body: string; createdAt: string }[];
  budget: BudgetSummary | null;
  /** The budget numbers as the expense form needs them (null when no budget is set). */
  budgetUse: { total: number; used: number; committed: number } | null;
}

const EMPTY: TripGroupData = { available: false, requests: [], joinRequests: [], leadership: [], budgetHistory: [], announcements: [], budget: null, budgetUse: null };

/** Everything migration 7 adds for one trip. RLS limits each query to what the caller may see. */
export const getTripGroupData = cache(async (trip: TripRow, manager: boolean): Promise<TripGroupData> => {
  const supabase = await createSupabaseServerClient();
  if (!supabase || trip.leader_id === undefined) return EMPTY;
  const [reqs, resps, joins, lead, hist, ann, exps] = await Promise.all([
    supabase.from("expense_requests").select("*").eq("trip_id", trip.id).order("created_at", { ascending: false }),
    supabase.from("expense_request_responses").select("*").eq("trip_id", trip.id),
    manager
      ? supabase.from("trip_join_requests").select("*").eq("trip_id", trip.id).order("created_at", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    supabase.from("leadership_events").select("*").eq("trip_id", trip.id).order("created_at", { ascending: false }),
    supabase.from("budget_history").select("*").eq("trip_id", trip.id).order("created_at", { ascending: false }),
    supabase.from("trip_announcements").select("*").eq("trip_id", trip.id).order("created_at", { ascending: false }),
    supabase.from("expenses").select("amount, status, kind").eq("trip_id", trip.id),
  ]);
  if (missing(reqs.error) || missing(exps.error)) return EMPTY;
  for (const r of [reqs, resps, joins, lead, hist, ann, exps]) if (r.error) throw new Error(`Could not load trip data: ${r.error.message}`);

  const byReq = new Map<string, ExpenseRequestResponseRow[]>();
  for (const r of resps.data ?? []) byReq.set(r.request_id, [...(byReq.get(r.request_id) ?? []), r]);
  const budget = trip.budget_total ? budgetSummary(Number(trip.budget_total), (exps.data ?? []).map((e) => ({ amount: Number(e.amount), status: e.status, kind: e.kind }))) : null;

  return {
    available: true,
    requests: (reqs.data ?? []).map((r) => ({ ...r, amount: Number(r.amount), responses: (byReq.get(r.id) ?? []).map((x) => ({ ...x, proposed_share: Number(x.proposed_share) })) })),
    joinRequests: (joins.data ?? []).map((j) => ({
      id: j.id,
      userId: j.user_id,
      name: j.requester_name,
      status: j.status,
      message: j.message,
      acknowledged: j.acknowledged,
      createdAt: j.created_at,
    })),
    leadership: (lead.data ?? []).map((e) => ({ id: e.id, fromUser: e.from_user, toUser: e.to_user, changedBy: e.changed_by, note: e.note, createdAt: e.created_at })),
    budgetHistory: (hist.data ?? []).map((h) => ({
      id: h.id,
      oldTotal: h.old_total === null ? null : Number(h.old_total),
      newTotal: h.new_total === null ? null : Number(h.new_total),
      oldPerPerson: h.old_per_person === null ? null : Number(h.old_per_person),
      newPerPerson: h.new_per_person === null ? null : Number(h.new_per_person),
      changedBy: h.changed_by,
      note: h.note,
      createdAt: h.created_at,
    })),
    announcements: (ann.data ?? []).map((a) => ({ id: a.id, author: a.author, body: a.body, createdAt: a.created_at })),
    budget,
    budgetUse: budget ? { total: budget.total, used: budget.used, committed: budget.committed } : null,
  };
});

// ---------- Notifications ----------------------------------------------------------
export async function getNotifications(limit = 100): Promise<{ available: boolean; items: NotificationRow[] }> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { available: false, items: [] };
  const { data, error } = await supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(limit);
  if (missing(error)) return { available: false, items: [] };
  if (error) throw new Error(`Could not load notifications: ${error.message}`);
  return { available: true, items: data ?? [] };
}

export async function getUnreadCount(): Promise<number> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return 0;
  const { data, error } = await supabase.from("notifications").select("id").is("read_at", null).limit(100);
  return error ? 0 : (data ?? []).length;
}

// ---------- Travel interests -----------------------------------------------------------
export async function getPreferences(userId: string) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { available: false, interests: [] as string[], sacred: [] as string[], onboarded: false };
  const { data, error } = await supabase.from("user_preferences").select("*").eq("user_id", userId).maybeSingle();
  if (missing(error)) return { available: false, interests: [], sacred: [], onboarded: true };
  if (error) throw new Error(`Could not load preferences: ${error.message}`);
  return { available: true, interests: data?.interests ?? [], sacred: data?.sacred_destinations ?? [], onboarded: !!data?.onboarding_done_at };
}

// ---------- Explore ------------------------------------------------------------------------
export interface ExploreFilters {
  q?: string;
  from?: string;
  to?: string;
  category?: string;
  space?: boolean;
  budgetMax?: number;
}

export async function listPublicTrips(f: ExploreFilters): Promise<{ available: boolean; trips: PublicTripRow[] }> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { available: false, trips: [] };
  const { data, error } = await supabase.rpc("list_public_trips", {
    p_query: f.q || null,
    p_from: f.from || null,
    p_to: f.to || null,
    p_category: f.category || null,
    p_has_space: !!f.space,
    p_budget_max: f.budgetMax ?? null,
  });
  if (missing(error)) return { available: false, trips: [] };
  if (error) throw new Error(`Could not load public trips: ${error.message}`);
  return { available: true, trips: await withCovers((data ?? []).map(normalisePublic)) };
}

export async function getPublicTrip(tripId: string): Promise<PublicTripRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(tripId)) return null;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("list_public_trips", { p_trip_id: tripId });
  if (error) return null;
  return data?.[0] ? (await withCovers([normalisePublic(data[0])]))[0]! : null;
}

/** My most recent join request for a trip (to allow cancelling it). */
export async function getMyJoinRequest(tripId: string, userId: string) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const { data } = await supabase
    .from("trip_join_requests")
    .select("id, status, decision_note")
    .eq("trip_id", tripId)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1);
  return data?.[0] ?? null;
}

/** Attach chosen cover photos (migration 8). If that migration isn't run, covers stay automatic. */
async function withCovers(trips: PublicTripRow[]): Promise<PublicTripRow[]> {
  if (trips.length === 0) return trips;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return trips;
  const { data, error } = await supabase.rpc("public_trip_covers", { p_trip_ids: trips.map((t) => t.id) });
  if (error || !data) return trips;
  const byId = new Map(data.map((c) => [c.trip_id, c.cover_photo]));
  return trips.map((t) => ({ ...t, cover_photo: byId.get(t.id) ?? null }));
}

function normalisePublic(r: PublicTripRow): PublicTripRow {
  const n = (x: number | null) => (x === null ? null : Number(x));
  return { ...r, capacity: n(r.capacity), member_count: Number(r.member_count), spots_left: n(r.spots_left), budget_total: n(r.budget_total), budget_per_person: n(r.budget_per_person), min_age: n(r.min_age) };
}

// ---------- Dashboard ---------------------------------------------------------------------
export interface DashboardGroup {
  available: boolean;
  pendingRequests: { requestId: string; tripId: string; tripName: string; title: string; kind: "compulsory" | "optional"; share: number; currency: string; deadline: string | null }[];
  joinRequests: { id: string; tripId: string; tripName: string; name: string; status: JoinRequestStatus }[];
  budgetAlerts: { tripId: string; tripName: string; level: number }[];
  unread: number;
}

export async function getDashboardGroup(userId: string, trips: { id: string; name: string }[]): Promise<DashboardGroup> {
  const none: DashboardGroup = { available: false, pendingRequests: [], joinRequests: [], budgetAlerts: [], unread: 0 };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return none;
  const names = new Map(trips.map((t) => [t.id, t.name]));
  const [mine, joins, led, unread] = await Promise.all([
    supabase.from("expense_request_responses").select("request_id, trip_id, proposed_share, status").eq("user_id", userId).eq("status", "pending"),
    supabase.from("trip_join_requests").select("id, trip_id, user_id, status, requester_name").neq("user_id", userId),
    supabase.from("trips").select("id, name, budget_alert_level, leader_id, status").eq("leader_id", userId),
    getUnreadCount(),
  ]);
  if (missing(mine.error) || missing(led.error)) return none;

  const reqIds = (mine.data ?? []).map((r) => r.request_id);
  const reqs = reqIds.length
    ? (await supabase.from("expense_requests").select("id, title, kind, currency, deadline, status").eq("status", "open")).data ?? []
    : [];
  const open = new Map(reqs.filter((r) => reqIds.includes(r.id)).map((r) => [r.id, r]));
  return {
    available: true,
    pendingRequests: (mine.data ?? []).flatMap((r) => {
      const q = open.get(r.request_id);
      if (!q || (q.deadline && new Date(q.deadline).getTime() < Date.now())) return [];
      return [{ requestId: q.id, tripId: r.trip_id, tripName: names.get(r.trip_id) ?? "Trip", title: q.title, kind: q.kind, share: Number(r.proposed_share), currency: q.currency, deadline: q.deadline }];
    }),
    joinRequests: (joins.data ?? [])
      .filter((j) => j.status === "pending" || j.status === "waitlisted")
      .map((j) => ({ id: j.id, tripId: j.trip_id, tripName: names.get(j.trip_id) ?? "Trip", name: j.requester_name, status: j.status })),
    budgetAlerts: (led.data ?? [])
      .filter((t) => t.status === "active" && t.budget_alert_level > 0)
      .map((t) => ({ tripId: t.id, tripName: t.name, level: t.budget_alert_level })),
    unread,
  };
}
