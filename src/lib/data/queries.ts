import "server-only";
import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ExpenseRow, ExpenseSplitRow, MemberRole, MemberStatus, RouteLegRow, StopRow, TripRow } from "@/lib/supabase/database.types";
import type { ExpenseRecord } from "@/lib/expenses/engine";
import type { RecordedSettlement } from "@/lib/settlement/engine";
import { avatarClassFor, displayName } from "@/lib/members";
import type { Route } from "@/lib/route";

export interface TripMemberView {
  id: string;
  userId: string;
  role: MemberRole;
  status: MemberStatus;
  joinedAt: string;
  leftAt: string | null;
  name: string;
  email: string | null;
  avatarClass: string;
  isYou: boolean;
}

export interface TripListItem {
  id: string;
  name: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  currency: string;
  status: TripRow["status"];
  /** Chosen cover photo key (migration 8), or null for automatic. */
  coverPhoto: string | null;
  myRole: MemberRole;
  members: { id: string; name: string; avatarClass: string }[];
}

export interface TripDetail {
  trip: TripRow;
  members: TripMemberView[];
  me: TripMemberView;
  isAdmin: boolean;
  /** Team Leader (migration 7). Null before that migration is run. */
  leaderId: string | null;
  isLeader: boolean;
}

/** Trips the signed-in user is an active member of. RLS enforces this server-side too. */
export async function getMyTrips(userId: string): Promise<TripListItem[]> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("trips")
    .select(
      // "*" (not a column list) so the optional cover_photo column from migration 8 comes along when it exists.
      "*, trip_members(id, user_id, role, status, profiles(full_name, email))",
    )
    .order("start_date", { ascending: false });
  if (error) throw new Error(`Could not load trips: ${error.message}`);

  return (data ?? []).flatMap((t) => {
    const active = t.trip_members.filter((m) => m.status === "active");
    const mine = active.find((m) => m.user_id === userId);
    if (!mine) return [];
    return [
      {
        id: t.id,
        name: t.name,
        origin: t.origin,
        destination: t.destination,
        startDate: t.start_date,
        endDate: t.end_date,
        currency: t.base_currency,
        status: t.status,
        coverPhoto: t.cover_photo ?? null,
        myRole: mine.role,
        members: active.map((m) => ({ id: m.user_id, name: displayName(m.profiles), avatarClass: avatarClassFor(m.user_id) })),
      },
    ];
  });
}

/** A trip with its full roster, or null if it doesn't exist or the user isn't an active member. */
export const getTripDetail = cache(async (tripId: string, userId: string): Promise<TripDetail | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(tripId)) return null;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const [{ data: trip, error: tripError }, { data: rows, error: membersError }] = await Promise.all([
    supabase.from("trips").select("*").eq("id", tripId).maybeSingle(),
    supabase
      .from("trip_members")
      .select("id, user_id, role, status, joined_at, left_at, profiles(full_name, email)")
      .eq("trip_id", tripId)
      .order("joined_at", { ascending: true }),
  ]);
  if (tripError) throw new Error(`Could not load trip: ${tripError.message}`);
  if (membersError) throw new Error(`Could not load members: ${membersError.message}`);
  if (!trip) return null;

  const members: TripMemberView[] = (rows ?? []).map((m) => ({
    id: m.id,
    userId: m.user_id,
    role: m.role,
    status: m.status,
    joinedAt: m.joined_at,
    leftAt: m.left_at,
    name: displayName(m.profiles),
    email: m.profiles?.email ?? null,
    avatarClass: avatarClassFor(m.user_id),
    isYou: m.user_id === userId,
  }));
  const me = members.find((m) => m.isYou && m.status === "active");
  if (!me) return null;
  const leaderId = trip.leader_id ?? null;
  return { trip, members, me, isAdmin: me.role === "admin", leaderId, isLeader: leaderId === userId };
});

/** The trip's route (stops in order + one leg per consecutive pair). RLS: members only. */
export const getRoute = cache(async (tripId: string): Promise<Route> => {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { stops: [], legs: [] };
  const [stops, legs] = await Promise.all([
    supabase.from("stops").select("*").eq("trip_id", tripId).order("position"),
    supabase.from("route_legs").select("*").eq("trip_id", tripId),
  ]);
  if (stops.error) throw new Error(`Could not load stops: ${stops.error.message}`);
  if (legs.error) throw new Error(`Could not load route: ${legs.error.message}`);
  return toRoute(stops.data ?? [], legs.data ?? []);
});

export function toRoute(stops: StopRow[], legs: RouteLegRow[]): Route {
  return {
    stops: stops.map((s) => ({
      id: s.id,
      name: s.name,
      location: s.location,
      kind: s.kind,
      position: s.position,
      arrivalAt: s.arrival_at,
      departureAt: s.departure_at,
      notes: s.notes,
    })),
    legs: legs.map((l) => ({ id: l.id, fromStopId: l.from_stop_id, toStopId: l.to_stop_id, travelMode: l.travel_mode })),
  };
}

export type ExpensesResult = { ok: true; expenses: ExpenseRecord[] } | { ok: false; reason: "migration-missing" };

/** All expenses of a trip with their stored splits, in date order. RLS: active members only. */
export const getExpenses = cache(async (tripId: string): Promise<ExpensesResult> => {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: true, expenses: [] };
  const { data, error } = await supabase
    .from("expenses")
    .select("*, expense_splits(*)")
    .eq("trip_id", tripId)
    .order("expense_date", { ascending: true })
    .order("expense_time", { ascending: true, nullsFirst: true })
    .order("created_at", { ascending: true });
  if (error) {
    // Table not there yet → migration 0005 hasn't been applied.
    if (error.code === "42P01" || error.code === "PGRST205" || /expenses/.test(error.message) && /does not exist|schema cache/.test(error.message)) {
      return { ok: false, reason: "migration-missing" };
    }
    throw new Error(`Could not load expenses: ${error.message}`);
  }
  return { ok: true, expenses: (data ?? []).map((e) => toExpenseRecord(e, e.expense_splits)) };
});

export function toExpenseRecord(e: ExpenseRow, splits: ExpenseSplitRow[]): ExpenseRecord {
  return {
    id: e.id,
    title: e.title,
    amountMinor: Number(e.amount),
    currency: e.currency,
    category: e.category,
    expenseDate: e.expense_date,
    expenseTime: e.expense_time ? e.expense_time.slice(0, 5) : null,
    paidBy: e.paid_by,
    splitType: e.split_type,
    status: e.status,
    createdBy: e.created_by,
    notes: e.notes,
    kind: e.kind ?? "standard",
    requestId: e.request_id ?? null,
    shares: splits
      .map((s) => ({ userId: s.user_id, shareMinor: Number(s.share_amount), explicitlyIncluded: s.explicitly_included }))
      .sort((a, b) => b.shareMinor - a.shareMinor || (a.userId < b.userId ? -1 : 1)),
  };
}

export interface StatusEvent {
  id: string;
  action: "closed" | "reopened";
  actor: string;
  reason: string | null;
  createdAt: string;
}

export interface ServerBalance {
  userId: string;
  paid: number;
  consumed: number;
  net: number;
  sent: number;
  received: number;
  remaining: number;
}

export type SettlementData =
  | { ok: true; settlements: RecordedSettlement[]; events: StatusEvent[]; serverBalances: ServerBalance[] }
  | { ok: false; reason: "migration-missing" };

const missing = (e: { code?: string; message: string }) =>
  e.code === "42P01" || e.code === "PGRST205" || e.code === "PGRST202" || /does not exist|schema cache|Could not find the function/.test(e.message);

/**
 * Recorded payments, the close/reopen history, and the server's own
 * balance calculation (get_trip_balances) used to cross-check the app's.
 */
export const getSettlementData = cache(async (tripId: string): Promise<SettlementData> => {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: true, settlements: [], events: [], serverBalances: [] };
  const [s, e, b] = await Promise.all([
    supabase.from("settlements").select("*").eq("trip_id", tripId).order("settled_at", { ascending: true }),
    supabase.from("trip_status_events").select("id, action, actor, reason, created_at").eq("trip_id", tripId).order("created_at", { ascending: true }),
    supabase.rpc("get_trip_balances", { p_trip_id: tripId }),
  ]);
  for (const r of [s, e, b]) {
    if (r.error) {
      if (missing(r.error)) return { ok: false, reason: "migration-missing" };
      throw new Error(`Could not load settlement data: ${r.error.message}`);
    }
  }
  return {
    ok: true,
    settlements: (s.data ?? []).map((r) => ({
      id: r.id,
      from: r.from_user,
      to: r.to_user,
      amountMinor: Number(r.amount),
      status: r.status,
      settledAt: r.settled_at,
      recordedBy: r.recorded_by,
      voidedAt: r.voided_at,
      voidedBy: r.voided_by,
      voidReason: r.void_reason,
    })),
    events: (e.data ?? []).map((r) => ({ id: r.id, action: r.action, actor: r.actor, reason: r.reason, createdAt: r.created_at })),
    serverBalances: (b.data ?? []).map((r) => ({
      userId: r.user_id,
      paid: Number(r.paid),
      consumed: Number(r.consumed),
      net: Number(r.net),
      sent: Number(r.sent),
      received: Number(r.received),
      remaining: Number(r.remaining),
    })),
  };
});

export type DashboardMoney =
  | {
      ok: true;
      paidCount: number;
      plannedCount: number;
      /** Suggested payments (after recorded ones) that involve the signed-in user. */
      myPayments: number;
      /** Per currency, never added across currencies. */
      iOwe: Record<string, number>;
      owedToMe: Record<string, number>;
    }
  | { ok: false };

/**
 * Money summary for the dashboard across the user's trips: expense counts and the
 * payments still involving them. Same engine as the Settlement page. RLS limits
 * the rows to trips the user belongs to.
 */
export async function getDashboardMoney(userId: string, trips: TripListItem[]): Promise<DashboardMoney> {
  const supabase = await createSupabaseServerClient();
  if (!supabase || trips.length === 0) return { ok: true, paidCount: 0, plannedCount: 0, myPayments: 0, iOwe: {}, owedToMe: {} };
  const [ex, st] = await Promise.all([
    supabase.from("expenses").select("id, trip_id, title, amount, currency, status, paid_by, expense_splits(user_id, share_amount)"),
    supabase.from("settlements").select("trip_id, from_user, to_user, amount, status"),
  ]);
  if (ex.error) return { ok: false };
  const { computePositions, simplifyDebts } = await import("@/lib/settlement/engine");
  const out = { paidCount: 0, plannedCount: 0, myPayments: 0, iOwe: {} as Record<string, number>, owedToMe: {} as Record<string, number> };
  for (const trip of trips) {
    const rows = (ex.data ?? []).filter((e) => e.trip_id === trip.id);
    out.paidCount += rows.filter((e) => e.status === "paid").length;
    out.plannedCount += rows.filter((e) => e.status === "planned").length;
    const expenses = rows.map((e) => ({
      id: e.id, title: e.title, amountMinor: Number(e.amount), currency: e.currency, category: "other" as const, expenseDate: "", expenseTime: null,
      paidBy: e.paid_by, splitType: "equal" as const, status: e.status, createdBy: e.paid_by,
      shares: e.expense_splits.map((s) => ({ userId: s.user_id, shareMinor: Number(s.share_amount), explicitlyIncluded: false })),
    }));
    const settlements = (st.error ? [] : (st.data ?? []).filter((s) => s.trip_id === trip.id)).map((s, i) => ({
      id: String(i), from: s.from_user, to: s.to_user, amountMinor: Number(s.amount), status: s.status, settledAt: "", recordedBy: "",
      voidedAt: null, voidedBy: null, voidReason: null,
    }));
    const ids = new Set<string>([userId, ...trip.members.map((m) => m.id)]);
    for (const e of expenses) { ids.add(e.paidBy); e.shares.forEach((s) => ids.add(s.userId)); }
    for (const s of settlements) { ids.add(s.from); ids.add(s.to); }
    const positions = computePositions([...ids], expenses, settlements);
    const plan = simplifyDebts(positions.map((p) => ({ userId: p.userId, amountMinor: p.remainingMinor })));
    if (!plan.ok) continue; // the trip's own Balances page explains the problem
    for (const t of plan.value) {
      if (t.from === userId) { out.myPayments++; out.iOwe[trip.currency] = (out.iOwe[trip.currency] ?? 0) + t.amountMinor; }
      if (t.to === userId) { out.myPayments++; out.owedToMe[trip.currency] = (out.owedToMe[trip.currency] ?? 0) + t.amountMinor; }
    }
  }
  return { ok: true, ...out };
}
