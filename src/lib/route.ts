/**
 * Route model shared by the live (Supabase) and demo itineraries.
 *
 * The pure operations below mirror the SQL RPCs in
 * supabase/migrations/20261207000004_route_planner.sql. The demo trip
 * runs them in memory; real trips run the SQL versions in a transaction.
 * Keep the two in step. This file has no imports so Node can test it
 * directly (see src/lib/route.test.ts).
 */

export type TravelMode = "car" | "bus" | "train" | "flight" | "bike" | "walk" | "ferry" | "other";
export type StopKind = "origin" | "stop" | "destination";

/** Modes offered in the UI (the DB also accepts legacy "ferry"/"other"). */
export const SELECTABLE_MODES: TravelMode[] = ["car", "bus", "train", "flight", "bike", "walk"];

export interface RouteStop {
  id: string;
  name: string;
  location: string | null;
  kind: StopKind;
  position: number;
  /** ISO timestamps (with offset) or null. */
  arrivalAt: string | null;
  departureAt: string | null;
  notes: string | null;
}

export interface RouteLeg {
  id: string;
  fromStopId: string;
  toStopId: string;
  travelMode: TravelMode;
}

export interface Route {
  stops: RouteStop[];
  legs: RouteLeg[];
}

export interface StopDetails {
  name: string;
  location: string;
  arrivalAt: string;
  departureAt: string;
  notes: string;
}

export class RouteError extends Error {}

const kindOrder: Record<StopKind, number> = { origin: 0, stop: 1, destination: 2 };
const legIdFor = (from: string, to: string) => `leg:${from}:${to}`;

export function sortedStops(stops: RouteStop[]) {
  return [...stops].sort((a, b) => kindOrder[a.kind] - kindOrder[b.kind] || a.position - b.position);
}

export function legBetween(route: Route, fromId: string, toId: string) {
  return route.legs.find((l) => l.fromStopId === fromId && l.toStopId === toId);
}

/** Mode of each leg by slot (slot i leaves the stop at index i). */
export function slotModes(route: Route): TravelMode[] {
  const s = sortedStops(route.stops);
  return s.slice(0, -1).map((a, i) => legBetween(route, a.id, s[i + 1]!.id)?.travelMode ?? "car");
}

/** Mirror of _normalize_route(): contiguous positions, one leg per consecutive pair. */
export function normalize(route: Route, modes?: TravelMode[]): Route {
  const stops = sortedStops(route.stops).map((s, i) => ({ ...s, position: i }));
  const legs: RouteLeg[] = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i]!;
    const b = stops[i + 1]!;
    const existing = legBetween(route, a.id, b.id);
    legs.push(existing ?? { id: legIdFor(a.id, b.id), fromStopId: a.id, toStopId: b.id, travelMode: modes?.[i] ?? "car" });
  }
  return { stops, legs };
}

function cleanDetails(d: StopDetails) {
  const name = d.name.trim();
  if (!name) throw new RouteError("Give the stop a name.");
  if (name.length > 120) throw new RouteError("Stop name is too long.");
  if (d.location.trim().length > 200) throw new RouteError("Location is too long.");
  if (d.notes.length > 2000) throw new RouteError("Notes are too long.");
  if (d.arrivalAt && d.departureAt && Date.parse(d.departureAt) < Date.parse(d.arrivalAt))
    throw new RouteError("Departure can't be before arrival.");
  return {
    name,
    location: d.location.trim() || null,
    arrivalAt: d.arrivalAt || null,
    departureAt: d.departureAt || null,
    notes: d.notes.trim() || null,
  };
}

/** Mirror of insert_stop(): new legs inherit the replaced leg's mode. */
export function insertStopAfter(
  route: Route,
  afterId: string,
  details: StopDetails,
  newId: string,
  modeBefore?: TravelMode,
  modeAfter?: TravelMode,
): Route {
  const after = route.stops.find((s) => s.id === afterId);
  if (!after) throw new RouteError("That stop no longer exists. Refresh and try again.");
  if (after.kind === "destination") throw new RouteError("New stops must come before the destination.");
  const modes = slotModes(route);
  const k = sortedStops(route.stops).findIndex((s) => s.id === afterId);
  const replaced = modes[k];
  const nextModes = [...modes.slice(0, k), modeBefore ?? replaced ?? "car", modeAfter ?? replaced ?? "car", ...modes.slice(k + 1)];
  const shifted = sortedStops(route.stops).map((s, i) => ({ ...s, position: i > k ? i + 1 : i }));
  const stop: RouteStop = { id: newId, kind: "stop", position: k + 1, ...cleanDetails(details) };
  return normalize({ stops: [...shifted, stop], legs: route.legs }, nextModes);
}

/** Mirror of update_stop() (permission checks happen server-side). */
export function updateStopDetails(route: Route, id: string, details: StopDetails): Route {
  if (!route.stops.some((s) => s.id === id)) throw new RouteError("That stop no longer exists.");
  const clean = cleanDetails(details);
  return { ...route, stops: route.stops.map((s) => (s.id === id ? { ...s, ...clean } : s)) };
}

/** Mirror of delete_stop(): neighbours re-joined with the incoming leg's mode. */
export function deleteStop(route: Route, id: string): Route {
  const stop = route.stops.find((s) => s.id === id);
  if (!stop) throw new RouteError("That stop no longer exists.");
  if (stop.kind !== "stop") throw new RouteError("The origin and destination can't be removed. Change them in trip settings instead.");
  const k = sortedStops(route.stops).findIndex((s) => s.id === id);
  const modes = slotModes(route);
  const nextModes = [...modes.slice(0, k), ...modes.slice(k + 1)];
  return normalize({ stops: route.stops.filter((s) => s.id !== id), legs: route.legs }, nextModes);
}

/** Mirror of reorder_stops(): endpoints fixed, modes stay with their slot. */
export function reorderStops(route: Route, ids: string[]): Route {
  const byId = new Map(route.stops.map((s) => [s.id, s]));
  if (ids.length !== route.stops.length || new Set(ids).size !== ids.length || ids.some((id) => !byId.has(id)))
    throw new RouteError("Stop list does not match this trip.");
  if (byId.get(ids[0]!)!.kind !== "origin" || byId.get(ids[ids.length - 1]!)!.kind !== "destination")
    throw new RouteError("The origin must stay first and the destination last.");
  const modes = slotModes(route);
  const stops = ids.map((id, i) => ({ ...byId.get(id)!, position: i }));
  return normalize({ stops, legs: route.legs }, modes);
}

/** Move an intermediate stop one place up or down (endpoints stay put). */
export function moveStopIds(route: Route, id: string, direction: "up" | "down"): string[] | null {
  const ids = sortedStops(route.stops).map((s) => s.id);
  const i = ids.indexOf(id);
  const j = direction === "up" ? i - 1 : i + 1;
  if (i <= 0 || i >= ids.length - 1 || j <= 0 || j >= ids.length - 1) return null;
  [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  return ids;
}

/** Move an intermediate stop to the index of another intermediate stop (drag and drop). */
export function dropStopIds(route: Route, dragId: string, overId: string): string[] | null {
  const ids = sortedStops(route.stops).map((s) => s.id);
  const from = ids.indexOf(dragId);
  const to = ids.indexOf(overId);
  if (from <= 0 || to <= 0 || from >= ids.length - 1 || to >= ids.length - 1 || from === to) return null;
  ids.splice(from, 1);
  ids.splice(to, 0, dragId);
  return ids;
}

export function setLegMode(route: Route, legId: string, mode: TravelMode): Route {
  if (!route.legs.some((l) => l.id === legId)) throw new RouteError("That leg no longer exists.");
  return { ...route, legs: route.legs.map((l) => (l.id === legId ? { ...l, travelMode: mode } : l)) };
}

/** Empty array when the route satisfies every invariant. */
export function routeProblems(route: Route): string[] {
  const p: string[] = [];
  const s = [...route.stops].sort((a, b) => a.position - b.position);
  s.forEach((st, i) => st.position !== i && p.push(`position gap at ${st.name}`));
  if (s[0]?.kind !== "origin") p.push("first stop is not the origin");
  if (s[s.length - 1]?.kind !== "destination") p.push("last stop is not the destination");
  if (s.filter((x) => x.kind === "origin").length !== 1) p.push("origin count != 1");
  if (s.filter((x) => x.kind === "destination").length !== 1) p.push("destination count != 1");
  if (route.legs.length !== Math.max(0, s.length - 1)) p.push(`expected ${s.length - 1} legs, found ${route.legs.length}`);
  for (let i = 0; i < s.length - 1; i++) {
    const n = route.legs.filter((l) => l.fromStopId === s[i]!.id && l.toStopId === s[i + 1]!.id).length;
    if (n !== 1) p.push(`${n} legs for ${s[i]!.name} → ${s[i + 1]!.name}`);
  }
  return p;
}

/** Minutes between arrival and departure, or null. */
export function stayMinutes(arrivalAt: string | null, departureAt: string | null) {
  if (!arrivalAt || !departureAt) return null;
  return Math.round((Date.parse(departureAt) - Date.parse(arrivalAt)) / 60000);
}

export function formatStay(minutes: number | null) {
  if (minutes === null || minutes < 0) return null;
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days) return `${days} day${days > 1 ? "s" : ""}${hours ? ` ${hours}h` : ""}`;
  if (hours) return `${hours}h${mins ? ` ${mins}m` : ""}`;
  return `${mins}m`;
}

/** "Delhi -train-> Jaipur …" — handy for tests and debugging. */
export function routeString(route: Route) {
  const s = sortedStops(route.stops);
  return s
    .map((st, i) => st.name + (i < s.length - 1 ? ` -${legBetween(route, st.id, s[i + 1]!.id)?.travelMode ?? "?"}-> ` : ""))
    .join("");
}
