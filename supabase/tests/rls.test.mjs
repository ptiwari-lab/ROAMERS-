// ROAMERS database tests: applies supabase/migrations to an in-process
// Postgres (PGlite) with a minimal stub of Supabase auth/roles, then checks
// RLS policies and RPCs as different users. Run: npm run test:db
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const MIG_DIR = process.argv[2] ?? new URL("../migrations", import.meta.url).pathname;
const db = new PGlite();

// ---- Supabase stub -------------------------------------------------------
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  grant usage on schema public to anon, authenticated, service_role;
  -- Supabase's default: new public tables/functions are granted to API roles.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`);

for (const f of readdirSync(MIG_DIR).filter((f) => f.endsWith(".sql")).sort()) {
  await db.exec(readFileSync(join(MIG_DIR, f), "utf8"));
  console.log(`applied ${f}`);
}

// ---- helpers ---------------------------------------------------------------
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log(`  ✓ ${msg}`); } else { fail++; console.log(`  ✗ ${msg}`); } };

async function as(uid, sql, params = []) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false);`);
  await db.exec(uid ? "set role authenticated" : "set role anon");
  try { return await db.query(sql, params); } finally { await db.exec("reset role"); }
}
async function fails(uid, sql, params, msg, pattern) {
  try { await as(uid, sql, params); ok(false, `${msg} (expected error, got success)`); }
  catch (e) { ok(!pattern || pattern.test(e.message), `${msg} → "${e.message}"`); }
}

/** Route invariant: contiguous positions, origin first, destination last,
 *  exactly one leg per consecutive pair and no other legs. */
async function routeProblems(tripId) {
  await db.exec("reset role");
  const stops = (await db.query("select id, name, kind, position from stops where trip_id = $1 order by position", [tripId])).rows;
  const legs = (await db.query("select from_stop_id, to_stop_id from route_legs where trip_id = $1", [tripId])).rows;
  const p = [];
  stops.forEach((st, i) => { if (st.position !== i) p.push(`position gap at ${st.name}`); });
  if (stops[0]?.kind !== "origin") p.push("first stop is not the origin");
  if (stops.at(-1)?.kind !== "destination") p.push("last stop is not the destination");
  if (stops.filter((x) => x.kind === "origin").length !== 1) p.push("origin count != 1");
  if (stops.filter((x) => x.kind === "destination").length !== 1) p.push("destination count != 1");
  if (legs.length !== stops.length - 1) p.push(`expected ${stops.length - 1} legs, found ${legs.length}`);
  for (let i = 0; i < stops.length - 1; i++) {
    const n = legs.filter((l) => l.from_stop_id === stops[i].id && l.to_stop_id === stops[i + 1].id).length;
    if (n !== 1) p.push(`${n} legs for ${stops[i].name} → ${stops[i + 1].name}`);
  }
  return p;
}
async function checkRoute(tripId, label) {
  const p = await routeProblems(tripId);
  ok(p.length === 0, `route valid ${label}${p.length ? ": " + p.join("; ") : ""}`);
}
async function routeString(uid, tripId) {
  const { rows } = await as(uid, `
    select s.name, l.travel_mode from stops s
    left join route_legs l on l.from_stop_id = s.id
    where s.trip_id = $1 order by s.position`, [tripId]);
  return rows.map((r) => r.name + (r.travel_mode ? ` -${r.travel_mode}-> ` : "")).join("");
}

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const C = "00000000-0000-0000-0000-00000000000c";
await db.query(`insert into auth.users (id, email, raw_user_meta_data) values
  ($1,'aman@example.test','{"full_name":"Aman"}'), ($2,'riya@example.test','{"full_name":"Riya"}'), ($3,'karan@example.test','{}')`, [A, B, C]);

console.log("\nProfiles");
const prof = await db.query("select id, full_name, email from profiles order by email");
ok(prof.rows.length === 3, "signup trigger created a profile per user");
ok(prof.rows.find((r) => r.id === A).full_name === "Aman", "full_name copied from metadata");

console.log("\nCreate trip");
const { rows: [{ create_trip: T }] } = await as(A, "select create_trip('Goa', 'Mumbai', 'Goa', '2027-01-10', '2027-01-15', 'inr')");
ok(!!T, "A created a trip via create_trip()");
const trip = (await as(A, "select * from trips where id = $1", [T])).rows[0];
ok(trip && /^[A-Z2-9]{10}$/.test(trip.invite_code), `invite code generated (${trip?.invite_code})`);
ok(trip.base_currency === "INR", "currency normalised to upper case");
const am = (await as(A, "select * from trip_members where trip_id = $1", [T])).rows;
ok(am.length === 1 && am[0].role === "admin" && am[0].user_id === A, "creator is the only member, as admin");
await fails(A, "select create_trip('Bad', 'X', 'Y', '2027-01-10', '2027-01-01', 'INR')", [], "end date before start rejected");
await fails(null, "select create_trip('x','x','x','2027-01-01','2027-01-02','INR')", [], "anon cannot create trips");
await fails(A, "insert into trips (name, origin, destination, start_date, end_date, created_by) values ('x','x','x','2027-01-01','2027-01-02',$1)", [A], "direct INSERT into trips blocked");

console.log("\nOutsiders (guessing IDs)");
ok((await as(B, "select * from trips where id = $1", [T])).rows.length === 0, "non-member B cannot read trip by ID");
ok((await as(B, "select * from trip_members where trip_id = $1", [T])).rows.length === 0, "non-member B cannot read roster");
ok((await as(B, "update trips set name = 'hacked' where id = $1 returning id", [T])).rows.length === 0, "non-member B cannot update trip");
ok((await as(B, "delete from trips where id = $1 returning id", [T])).rows.length === 0, "non-member B cannot delete trip");
await fails(B, "insert into trip_members (trip_id, user_id, role) values ($1, $2, 'admin')", [T, B], "B cannot insert own membership directly");
const tOrigin = (await as(A, "select id from stops where trip_id = $1 and kind = 'origin'", [T])).rows[0].id;
await fails(B, "select insert_stop($1, $2, 'X')", [T, tOrigin], "non-member B cannot add stops", /Not allowed/);
await fails(B, "insert into stops (trip_id, name, position) values ($1, 'X', 5)", [T], "direct INSERT into stops blocked", /permission denied/);
ok((await as(B, "select * from profiles")).rows.length === 1, "B sees only own profile");
await fails(null, "select * from trips", [], "anon cannot read trips table", /permission denied/);

console.log("\nInvite codes");
ok((await as(B, "select * from get_invite_preview('ZZZZZZZZZZ')")).rows.length === 0, "preview of wrong code returns nothing");
await fails(B, "select join_trip('ZZZZZZZZZZ')", [], "join with wrong code rejected", /Invalid or expired/);
await fails(null, "select join_trip($1)", [trip.invite_code], "anon cannot call join_trip", /permission denied/);
const pv = (await as(B, "select * from get_invite_preview($1)", [trip.invite_code.toLowerCase()])).rows[0];
ok(pv && pv.name === "Goa" && Number(pv.member_count) === 1 && pv.already_member === false, "preview works (case-insensitive)");
const before = Date.now();
ok((await as(B, "select join_trip($1) as id", [trip.invite_code])).rows[0].id === T, "B joined with valid code");
ok((await as(B, "select join_trip($1) as id", [trip.invite_code])).rows[0].id === T, "joining twice is idempotent");
const bm = (await as(B, "select * from trip_members where trip_id = $1 and user_id = $2", [T, B])).rows;
ok(bm.length === 1 && bm[0].role === "member" && bm[0].status === "active", "B is an active member");
ok(Math.abs(new Date(bm[0].joined_at).getTime() - before) < 5000, `joined_at recorded (${bm[0].joined_at.toISOString?.() ?? bm[0].joined_at})`);
ok((await as(B, "select * from trips where id = $1", [T])).rows.length === 1, "B can now read the trip");
ok((await as(B, "select * from profiles")).rows.length === 2, "B now sees A's profile (trip-mates)");
ok((await as(C, "select * from profiles")).rows.length === 1, "C still sees only own profile");

console.log("\nMember permissions");
ok((await as(B, "update trips set name = 'hacked' where id = $1 returning id", [T])).rows.length === 0, "member B cannot edit trip settings");
await fails(B, "update trips set invite_code = 'AAAAAAAAAA' where id = $1", [T], "nobody can set invite_code directly", /permission denied/);
await fails(A, "update trips set created_by = $2 where id = $1", [T, B], "nobody can change created_by", /permission denied/);
await fails(B, "update trip_members set role = 'admin' where user_id = $1", [B], "B cannot self-promote via UPDATE", /permission denied/);
await fails(B, "select set_member_role($1, 'admin')", [bm[0].id], "B cannot self-promote via RPC", /Not allowed/);
await fails(B, "select mark_member_left($1)", [am[0].id], "B cannot remove the admin", /Not allowed/);
await fails(B, "select regenerate_invite_code($1)", [T], "B cannot rotate invite code", /Not allowed/);
ok((await as(A, "update trips set name = 'Goa 2027' where id = $1 returning name", [T])).rows[0]?.name === "Goa 2027", "admin A can edit trip settings");

console.log("\nItinerary basics");
const seeded = (await as(A, "select name, kind, position from stops where trip_id = $1 order by position", [T])).rows;
ok(seeded.length === 2 && seeded[0].kind === "origin" && seeded[0].name === "Mumbai" && seeded[1].kind === "destination" && seeded[1].name === "Goa",
  "create_trip seeds origin and destination stops");
await checkRoute(T, "new trip");
const s1 = (await as(A, "select insert_stop($1, $2, 'Lonavala', 'Maharashtra') as id", [T, tOrigin])).rows[0].id;
const s2 = (await as(B, "select insert_stop($1, $2, 'Kolhapur', null, null, null, 'beach') as id", [T, s1])).rows[0].id;
ok(!!s1 && !!s2, "members A and B can add stops");
await checkRoute(T, "after member inserts");
const { rows: [{ create_trip: T2 }] } = await as(C, "select create_trip('Other', 'A', 'B', '2027-02-01', '2027-02-02', 'USD')");
const sx = (await as(C, "select id from stops where trip_id = $1 and kind = 'origin'", [T2])).rows[0].id;
await fails(A, "select insert_stop($1, $2, 'Sneaky')", [T, sx], "cannot insert after another trip's stop", /no longer exists/);
await fails(A, "select insert_stop($1, $2, 'Sneaky')", [T2, sx], "non-member cannot insert into another trip", /Not allowed/);
await fails(A, "update route_legs set from_stop_id = $1 where trip_id = $2", [sx, T], "leg endpoints cannot be changed directly", /permission denied/);
await fails(A, "select update_stop($1, 'T', null, '2027-01-12', '2027-01-11')", [s1], "departure before arrival rejected", /stops_times_valid|stops_duration_check/);
ok((await as(A, "select * from stops where trip_id = $1", [T2])).rows.length === 0, "A cannot read C's stops");

console.log("\nLeaving");
await fails(A, "select mark_member_left($1)", [am[0].id], "last admin cannot be marked as left", /at least one admin/);
await fails(A, "select set_member_role($1, 'member')", [am[0].id], "last admin cannot be demoted", /at least one admin/);
await as(A, "select mark_member_left($1)", [bm[0].id]);
const bl = (await as(A, "select * from trip_members where id = $1", [bm[0].id])).rows[0];
ok(bl.status === "left" && bl.left_at !== null, `admin marked B as left (left_at ${bl.left_at?.toISOString?.()})`);
ok((await as(B, "select * from trips where id = $1", [T])).rows.length === 0, "B (left) can no longer read the trip");
await fails(B, "select insert_stop($1, $2, 'Y')", [T, tOrigin], "B (left) cannot edit itinerary", /Not allowed/);
await as(B, "select join_trip($1)", [trip.invite_code]);
const hist = (await as(A, "select status from trip_members where trip_id = $1 and user_id = $2 order by joined_at", [T, B])).rows;
ok(hist.length === 2 && hist[0].status === "left" && hist[1].status === "active", "rejoin creates a new membership row; history kept");

console.log("\nRoles & invite rotation");
const bNew = (await as(A, "select id from trip_members where trip_id = $1 and user_id = $2 and status = 'active'", [T, B])).rows[0].id;
await as(A, "select set_member_role($1, 'admin')", [bNew]);
await as(A, "select leave_trip($1)", [T]);
ok((await as(A, "select * from trips where id = $1", [T])).rows.length === 0, "A left after promoting B");
const newCode = (await as(B, "select regenerate_invite_code($1) as c", [T])).rows[0].c;
ok(newCode !== trip.invite_code, "new admin B rotated the invite code");
await fails(C, "select join_trip($1)", [trip.invite_code], "old invite code no longer works", /Invalid or expired/);

console.log("\nClosed trips");
await as(B, "select close_trip($1)", [T]);
await fails(B, "select insert_stop($1, $2, 'Late')", [T, tOrigin], "itinerary is read-only on closed trips", /Not allowed/);
const legT = (await as(B, "select id from route_legs where trip_id = $1 limit 1", [T])).rows[0].id;
ok((await as(B, "update route_legs set travel_mode = 'bus' where id = $1 returning id", [legT])).rows.length === 0, "leg modes are read-only on closed trips");
await fails(C, "select join_trip($1)", [newCode], "cannot join a closed trip", /Invalid or expired/);
ok((await as(B, "select * from trips where id = $1", [T])).rows.length === 1, "members can still read a closed trip");


console.log("\nRoute planner: Rajasthan scenarios");
const D = "00000000-0000-0000-0000-00000000000d";
const E = "00000000-0000-0000-0000-00000000000e";
await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1,'dev@example.test','{"full_name":"Dev"}'), ($2,'esha@example.test','{"full_name":"Esha"}')`, [D, E]);
const { rows: [{ create_trip: R }] } = await as(D, "select create_trip('Rajasthan', 'Delhi', 'Udaipur', '2027-01-04', '2027-01-11', 'INR')");
const rCode = (await as(D, "select invite_code from trips where id = $1", [R])).rows[0].invite_code;
await as(E, "select join_trip($1)", [rCode]);
const stopId = async (name) => (await as(D, "select id from stops where trip_id = $1 and name = $2", [R, name])).rows[0]?.id;
const legId = async (a, b) => (await as(D, "select l.id from route_legs l where l.from_stop_id = $1 and l.to_stop_id = $2", [await stopId(a), await stopId(b)])).rows[0]?.id;
const setMode = async (uid, a, b, mode) => as(uid, "update route_legs set travel_mode = $2 where id = $1 returning id", [await legId(a, b), mode]);

const jaipur = (await as(D, "select insert_stop($1, $2, 'Jaipur', 'Rajasthan', '2027-01-04T13:00:00+05:30', '2027-01-06T09:00:00+05:30', 'Haveli stay', 'train') as id", [R, await stopId("Delhi")])).rows[0].id;
await as(D, "select insert_stop($1, $2, 'Pushkar', 'Rajasthan')", [R, jaipur]);
await setMode(D, "Jaipur", "Pushkar", "car");
await setMode(D, "Pushkar", "Udaipur", "bus");
let route = await routeString(D, R);
ok(route === "Delhi -train-> Jaipur -car-> Pushkar -bus-> Udaipur", `sample route built: ${route}`);
await checkRoute(R, "for sample route");
const dur = (await as(D, "select duration::text as d from stops where id = $1", [jaipur])).rows[0].d;
ok(dur === "1 day 20:00:00", `duration of stay derived from arrival/departure (${dur})`);

// 1. Add a new stop (before the destination)
await as(E, "select insert_stop($1, $2, 'Chittorgarh')", [R, await stopId("Pushkar")]);
route = await routeString(D, R);
ok(route === "Delhi -train-> Jaipur -car-> Pushkar -bus-> Chittorgarh -bus-> Udaipur", `1. member added Chittorgarh: ${route}`);
await checkRoute(R, "after adding a stop");

// 2. Insert Ajmer between Jaipur and Pushkar
await as(D, "select insert_stop($1, $2, 'Ajmer')", [R, jaipur]);
route = await routeString(D, R);
ok(route === "Delhi -train-> Jaipur -car-> Ajmer -car-> Pushkar -bus-> Chittorgarh -bus-> Udaipur", `2. Ajmer inserted between Jaipur and Pushkar: ${route}`);
await checkRoute(R, "after inserting Ajmer");

// 3. Change the Jaipur → Ajmer travel mode
ok((await setMode(E, "Jaipur", "Ajmer", "bus")).rows.length === 1, "3. member changed Jaipur → Ajmer mode");
route = await routeString(D, R);
ok(route === "Delhi -train-> Jaipur -bus-> Ajmer -car-> Pushkar -bus-> Chittorgarh -bus-> Udaipur", `   only that leg changed: ${route}`);
await fails(D, "update route_legs set travel_mode = 'rocket' where trip_id = $1", [R], "   invalid travel mode rejected", /check constraint/);

// 4. Delete a stop
await as(D, "select delete_stop($1)", [await stopId("Chittorgarh")]);
route = await routeString(D, R);
ok(route === "Delhi -train-> Jaipur -bus-> Ajmer -car-> Pushkar -bus-> Udaipur", `4. Chittorgarh deleted, neighbours re-joined: ${route}`);
await checkRoute(R, "after deleting a stop");
await fails(D, "select delete_stop($1)", [await stopId("Delhi")], "   origin cannot be deleted", /can't be removed/);
await fails(D, "select delete_stop($1)", [await stopId("Udaipur")], "   destination cannot be deleted", /can't be removed/);
await fails(D, "select insert_stop($1, $2, 'Beyond')", [R, await stopId("Udaipur")], "   cannot insert after the destination", /before the destination/);

// 5. Reorder (move Pushkar above Ajmer)
const ids = async () => (await as(D, "select id from stops where trip_id = $1 order by position", [R])).rows.map((r) => r.id);
const cur = await ids();
await as(E, "select reorder_stops($1, $2)", [R, [cur[0], cur[1], cur[3], cur[2], cur[4]]]);
route = await routeString(D, R);
ok(route === "Delhi -train-> Jaipur -bus-> Pushkar -car-> Ajmer -bus-> Udaipur", `5. reordered (modes stay with their slot): ${route}`);
await checkRoute(R, "after reorder");
const now = await ids();
await fails(D, "select reorder_stops($1, $2)", [R, [now[1], now[0], now[2], now[3], now[4]]], "   origin must stay first", /must stay first/);
await fails(D, "select reorder_stops($1, $2)", [R, [now[0], now[1], now[1], now[3], now[4]]], "   duplicate ids rejected", /does not match/);
await checkRoute(R, "after rejected reorders (nothing changed)");

// 6. Persistence / shared view: a fresh read as the other member matches
ok((await routeString(E, R)) === route, "6. other member sees the identical route on a fresh read");
await fails(E, "update stops set position = 9 where trip_id = $1", [R], "   direct position edits blocked", /permission denied/);
await fails(E, "delete from route_legs where trip_id = $1", [R], "   direct leg deletes blocked", /permission denied/);
await fails(E, "insert into route_legs (trip_id, from_stop_id, to_stop_id) values ($1, $2, $3)", [R, now[0], now[2]], "   direct leg inserts blocked", /permission denied/);

// Endpoints
await fails(E, "select update_stop($1, 'New Delhi')", [await stopId("Delhi")], "member cannot rename the origin", /Only trip admins/);
await as(E, "select update_stop($1, 'Delhi', 'NCR', null, '2027-01-04T06:30:00+05:30', 'Leave early')", [await stopId("Delhi")]);
ok((await as(E, "select location, notes from stops where id = $1", [await stopId("Delhi")])).rows[0].notes === "Leave early", "member can edit origin times/notes");
await as(D, "select update_stop($1, 'New Delhi', 'NCR', null, '2027-01-04T06:30:00+05:30', 'Leave early')", [await stopId("Delhi")]);
ok((await as(D, "select origin from trips where id = $1", [R])).rows[0].origin === "New Delhi", "admin renaming origin stop updates trips.origin");
await as(D, "update trips set destination = 'Udaipur City' where id = $1", [R]);
ok((await as(D, "select name from stops where trip_id = $1 and kind = 'destination'", [R])).rows[0].name === "Udaipur City", "changing trip destination in settings renames the destination stop");
await checkRoute(R, "after endpoint edits");

// 7. Final integrity check across every trip in the database
await db.exec("reset role");
const allTrips = (await db.query("select id from trips")).rows;
let bad = [];
for (const t of allTrips) { const p = await routeProblems(t.id); if (p.length) bad.push(...p); }
ok(bad.length === 0, `7. no duplicate or missing legs in any of ${allTrips.length} trips${bad.length ? ": " + bad.join("; ") : ""}`);

console.log("\nMigration back-fill (trips created before the route planner)");
await db.exec("reset role");
const legacy = (await db.query("insert into trips (name, origin, destination, start_date, end_date, created_by) values ('Legacy', 'Pune', 'Goa', '2027-05-01', '2027-05-03', $1) returning id", [D])).rows[0].id;
await db.query("insert into trip_members (trip_id, user_id, role) values ($1, $2, 'admin')", [legacy, D]);
await db.query("insert into stops (trip_id, name, position, kind) values ($1, 'Satara', 0, 'stop'), ($1, 'Kolhapur', 1, 'stop')", [legacy]);
await db.exec(readFileSync(join(MIG_DIR, "20261207000004_route_planner.sql"), "utf8"));
route = await routeString(D, legacy);
ok(route === "Pune -car-> Satara -car-> Kolhapur -car-> Goa", `legacy trip back-filled: ${route}`);
await checkRoute(legacy, "for back-filled trip");
ok((await routeString(D, R)) === "New Delhi -train-> Jaipur -bus-> Pushkar -car-> Ajmer -bus-> Udaipur City", "re-running the migration is idempotent (existing route untouched)");


// =====================================================================
// Expenses (migration 0005)
// =====================================================================
console.log("\nExpenses: setup (Aman, Riya, Karan from day 1; Neha joins day 4)");
const { splitEqual } = await import("../../src/lib/expenses/engine.ts");
const AMAN = "00000000-0000-0000-0000-0000000000f1";
const RIYA = "00000000-0000-0000-0000-0000000000f2";
const KARAN = "00000000-0000-0000-0000-0000000000f3";
const NEHA = "00000000-0000-0000-0000-0000000000f4";
const OUTSIDER = "00000000-0000-0000-0000-0000000000f5";
await db.exec("reset role");
await db.query(`insert into auth.users (id, email, raw_user_meta_data) values
  ($1,'aman2@example.test','{"full_name":"Aman"}'), ($2,'riya2@example.test','{"full_name":"Riya"}'),
  ($3,'karan2@example.test','{"full_name":"Karan"}'), ($4,'neha@example.test','{"full_name":"Neha"}'),
  ($5,'out@example.test','{"full_name":"Outsider"}')`, [AMAN, RIYA, KARAN, NEHA, OUTSIDER]);
const { rows: [{ create_trip: X }] } = await as(AMAN, "select create_trip('Royal Rajasthan', 'Delhi', 'Udaipur', '2027-01-04', '2027-01-11', 'INR')");
const xCode = (await as(AMAN, "select invite_code, time_zone from trips where id = $1", [X])).rows[0];
ok(xCode.time_zone === "Asia/Kolkata", "new trips default to the Asia/Kolkata time zone");
await as(RIYA, "select join_trip($1)", [xCode.invite_code]);
await as(KARAN, "select join_trip($1)", [xCode.invite_code]);
// Pin exact membership times (as the DB owner) so the scenario is deterministic.
await db.exec("reset role");
await db.query("update trip_members set joined_at = '2027-01-01T09:00:00+05:30' where trip_id = $1", [X]);

const exCount = async () => (await db.query("select count(*)::int as n from expenses where trip_id = $1", [X])).rows[0].n;
const P = (...ids) => JSON.stringify(ids.map((id) => (Array.isArray(id) ? { user_id: id[0], share_amount: id[1] } : { user_id: id })));
const save = (uid, o) => as(uid,
  "select save_expense($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12) as id",
  [X, o.id ?? null, o.title ?? "Expense", o.amount, o.category ?? "food", o.date, o.time ?? null, o.paidBy, o.split ?? "equal", o.status ?? "paid", o.people, o.notes ?? null],
).then((r) => r.rows[0].id);
const splits = async (id) =>
  Object.fromEntries((await db.query("select user_id, share_amount, explicitly_included from expense_splits where expense_id = $1", [id])).rows
    .map((r) => [r.user_id, { share: Number(r.share_amount), explicit: r.explicitly_included }]));

console.log("\nExpenses: direct writes are blocked");
await fails(RIYA, "insert into expenses (trip_id, title, amount, currency, category, expense_date, paid_by, split_type, created_by) values ($1,'x',100,'INR','food','2027-01-05',$2,'equal',$2)", [X, RIYA], "direct INSERT into expenses blocked", /permission denied/);
await fails(RIYA, "insert into expense_splits (expense_id, trip_id, user_id, share_amount) values (gen_random_uuid(), $1, $2, 1)", [X, RIYA], "direct INSERT into expense_splits blocked", /permission denied/);
await fails(OUTSIDER, "select save_expense($1, null, 'x', 100, 'food', '2027-01-05', null, $2, 'equal', 'paid', $3::jsonb)", [X, OUTSIDER, P(OUTSIDER)], "outsider can't add expenses", /Not allowed/);

console.log("\nExpenses: equal and exact splits");
const dinner = await save(RIYA, { title: "Dinner at Chokhi Dhani", amount: 240000, date: "2027-01-05", time: "20:30", paidBy: RIYA, people: P(AMAN, RIYA, KARAN) });
let sp = await splits(dinner);
ok(sp[AMAN].share === 80000 && sp[RIYA].share === 80000 && sp[KARAN].share === 80000, "₹2,400 dinner split ₹800 × 3");
const nine = await save(AMAN, { amount: 90000, date: "2027-01-05", paidBy: AMAN, people: P(AMAN, RIYA, KARAN) });
ok(Object.values(await splits(nine)).every((x) => x.share === 30000), "1. ₹900 / 3 = ₹300 each");
const hundred = await save(AMAN, { amount: 10000, date: "2027-01-05", paidBy: RIYA, people: P(AMAN, RIYA, KARAN) });
sp = await splits(hundred);
ok(sp[RIYA].share === 3334 && sp[AMAN].share === 3333 && sp[KARAN].share === 3333, "2. ₹100 / 3 → payer 33.34, others 33.33 (sum exact)");
const exact = await save(AMAN, { amount: 150000, date: "2027-01-05", paidBy: AMAN, split: "exact", people: P([AMAN, 100000], [RIYA, 50000]) });
sp = await splits(exact);
ok(sp[AMAN].share === 100000 && sp[RIYA].share === 50000 && !sp[KARAN], "3. exact split saved; 5. Karan (not selected) has no share");
let n0 = await exCount();
await fails(AMAN, "select save_expense($1, null, 'Bad', 150000, 'food', '2027-01-05', null, $2, 'exact', 'paid', $3::jsonb)", [X, AMAN, P([AMAN, 100000], [RIYA, 49999])], "4. exact split that doesn't add up is rejected", /must match exactly/);
ok((await exCount()) === n0, "4. …and nothing was saved (atomic)");
await fails(AMAN, "select save_expense($1, null, 'Bad', 0, 'food', '2027-01-05', null, $2, 'equal', 'paid', $3::jsonb)", [X, AMAN, P(AMAN)], "zero amount rejected", /more than zero/);
await fails(AMAN, "select save_expense($1, null, 'Bad', -500, 'food', '2027-01-05', null, $2, 'equal', 'paid', $3::jsonb)", [X, AMAN, P(AMAN)], "negative amount rejected", /more than zero/);
await fails(AMAN, "select save_expense($1, null, 'Bad', 2, 'food', '2027-01-05', null, $2, 'equal', 'paid', $3::jsonb)", [X, AMAN, P(AMAN, RIYA, KARAN)], "2 paise can't be split 3 ways", /too small/);
await fails(AMAN, "select save_expense($1, null, 'Bad', 100, 'food', '2027-01-05', null, $2, 'equal', 'paid', '[]'::jsonb)", [X, AMAN], "empty split rejected", /at least one/);
await fails(AMAN, "select save_expense($1, null, 'Bad', 100, 'food', '2027-01-05', null, $2, 'equal', 'paid', $3::jsonb)", [X, AMAN, P(AMAN, AMAN)], "duplicate participant rejected", /twice/);
await fails(AMAN, "select save_expense($1, null, 'Bad', 100, 'food', '2027-01-05', null, $2, 'exact', 'paid', $3::jsonb)", [X, AMAN, P([AMAN, 150], [RIYA, -50])], "negative exact share rejected", /more than zero/);
await fails(AMAN, "select save_expense($1, null, 'Bad', 100, 'food', '2027-01-05', null, $2, 'equal', 'paid', $3::jsonb)", [X, OUTSIDER, P(AMAN)], "payer must be a trip member", /payer must be a member/);
await fails(AMAN, "select save_expense($1, null, 'Bad', 100, 'food', '2027-01-05', null, $2, 'equal', 'paid', $3::jsonb)", [X, AMAN, P(AMAN, OUTSIDER)], "non-member can't be in the split, even for admins", /isn't a member/);
await fails(AMAN, "select save_expense($1, null, 'Bad', 100, 'lunch', '2027-01-05', null, $2, 'equal', 'paid', $3::jsonb)", [X, AMAN, P(AMAN)], "unknown category rejected", /category/);
ok((await exCount()) === n0, "no partial expenses left behind by any rejected call");

console.log("\nExpenses: equal-split parity between SQL and the TypeScript engine");
let mismatches = 0;
const pool = [AMAN, RIYA, KARAN];
for (const amount of [1003, 99999, 100, 7, 240001, 123456789]) {
  for (const payer of pool) {
    const id = await save(payer, { amount, date: "2027-01-06", paidBy: payer, people: P(...pool) });
    const db_ = await splits(id);
    const ts = splitEqual(amount, pool, payer).value;
    if (!ts.every((s) => db_[s.userId].share === s.shareMinor)) mismatches++;
    await as(payer, "select delete_expense($1)", [id]);
  }
}
ok(mismatches === 0, "18 equal splits: SQL and engine.ts give identical shares");

console.log("\nExpenses: late joiner (Neha joins day 4, 7 Jan 10:00 IST)");
const dinnerBefore = JSON.stringify(await splits(dinner));
await as(NEHA, "select join_trip($1)", [xCode.invite_code]);
await db.exec("reset role");
await db.query("update trip_members set joined_at = '2027-01-07T10:00:00+05:30' where trip_id = $1 and user_id = $2", [X, NEHA]);
ok(JSON.stringify(await splits(dinner)) === dinnerBefore, "11. day-2 dinner shares unchanged after Neha joined");
ok(!(await splits(dinner))[NEHA], "7. Neha is not charged for the day-2 dinner");
await fails(RIYA, "select save_expense($1, null, 'Lunch', 30000, 'food', '2027-01-05', null, $2, 'equal', 'paid', $3::jsonb)", [X, RIYA, P(AMAN, RIYA, KARAN, NEHA)], "7. member can't add Neha to a day-2 expense", /Neha joined after this expense/);
await fails(RIYA, "select save_expense($1, null, 'Chai', 30000, 'food', '2027-01-07', '09:30', $2, 'equal', 'paid', $3::jsonb)", [X, RIYA, P(RIYA, NEHA)], "7. …nor to a day-4 expense at 09:30, before she joined at 10:00", /joined after/);
const scooter = await save(KARAN, { title: "Scooter rental", amount: 160000, category: "transport", date: "2027-01-07", time: "11:00", paidBy: KARAN, people: P(AMAN, RIYA, KARAN, NEHA) });
sp = await splits(scooter);
ok(sp[NEHA].share === 40000 && !sp[NEHA].explicit, "8. day-4 scooter rental split among all four (Neha ₹400, not an override)");
const dateOnly = await save(NEHA, { amount: 20000, date: "2027-01-07", paidBy: NEHA, people: P(NEHA, RIYA) });
ok(!!dateOnly, "8. date-only expense on her joining day includes her");
const override = await save(AMAN, { title: "Fort tickets (Neha owes too)", amount: 120000, category: "activities", date: "2027-01-05", paidBy: AMAN, people: P(AMAN, RIYA, KARAN, NEHA) });
sp = await splits(override);
ok(sp[NEHA].share === 30000 && sp[NEHA].explicit === true && sp[AMAN].explicit === false, "10. admin can include Neha in a day-2 expense; stored with explicitly_included");
// Riya isn't creator/payer/admin of that one → can't edit
await fails(RIYA, "select save_expense($1, $2, 'x', 120000, 'activities', '2027-01-05', null, $3, 'equal', 'paid', $4::jsonb)", [X, override, AMAN, P(AMAN, RIYA, KARAN, NEHA)], "only creator, payer or admin can edit an expense", /Only the person who added/);
await fails(NEHA, "select delete_expense($1)", [dinner], "Neha can't delete Riya's dinner", /Only the person who added/);

console.log("\nExpenses: early leaver (Karan leaves 10 Jan 08:00 IST)");
const karanBefore = (await db.query("select count(*)::int as n from expense_splits where trip_id = $1 and user_id = $2", [X, KARAN])).rows[0].n;
const hotel = await save(RIYA, { title: "Udaipur lake hotel", amount: 900000, category: "stay", date: "2027-01-11", paidBy: RIYA, status: "planned", people: P(AMAN, RIYA, KARAN) });
const karanM = (await as(AMAN, "select id from trip_members where trip_id = $1 and user_id = $2 and status = 'active'", [X, KARAN])).rows[0].id;
// (mark_member_left stamps "now"; the scenario is in 2027, so pin the exact time directly)
await db.exec("reset role");
await db.query("update trip_members set status = 'left', left_at = '2027-01-10T08:00:00+05:30' where id = $1", [karanM]);
ok((await db.query("select count(*)::int as n from expense_splits where trip_id = $1 and user_id = $2", [X, KARAN])).rows[0].n === karanBefore + 1, "Karan's historical shares are kept after he leaves");
await fails(RIYA, "select save_expense($1, null, 'Lunch', 30000, 'food', '2027-01-10', '12:00', $2, 'equal', 'paid', $3::jsonb)", [X, RIYA, P(RIYA, KARAN)], "9. member can't add Karan to an expense after he left", /Karan had left before this expense/);
const before8 = await save(RIYA, { title: "Breakfast", amount: 60000, date: "2027-01-10", time: "07:30", paidBy: RIYA, people: P(RIYA, KARAN, AMAN) });
ok(!!(await splits(before8))[KARAN], "9. Karan still shares an expense from before he left (07:30)");
const leaveDay = await save(RIYA, { amount: 30000, date: "2027-01-10", paidBy: RIYA, people: P(RIYA, KARAN) });
ok(!!leaveDay, "9. date-only expense on his leaving day can include him");
const afterAdmin = await save(AMAN, { title: "Cab he booked", amount: 50000, category: "transport", date: "2027-01-11", paidBy: AMAN, people: P(AMAN, KARAN) });
ok((await splits(afterAdmin))[KARAN].explicit === true, "admin override for an early leaver is recorded");
// Grandfathering: Riya edits the planned hotel's title only, Karan stays (no override needed, flag unchanged)
await save(RIYA, { id: hotel, title: "Udaipur lake hotel (2 rooms)", amount: 900000, category: "stay", date: "2027-01-11", paidBy: RIYA, status: "planned", people: P(AMAN, RIYA, KARAN) });
ok((await splits(hotel))[KARAN].explicit === false, "editing an old expense keeps its original participants untouched");
await fails(RIYA, "select save_expense($1, $2, 'Hotel', 900000, 'stay', '2027-01-12', null, $3, 'equal', 'planned', $4::jsonb)", [X, hotel, RIYA, P(AMAN, RIYA, KARAN)], "…but moving it to a new date re-checks eligibility", /had left/);
ok((await as(KARAN, "select * from expenses where trip_id = $1", [X])).rows.length === 0, "Karan (no longer a member) can't read the trip's expenses");

console.log("\nExpenses: planned → paid is never double-counted");
const totals = async () => (await as(AMAN, "select status, count(*)::int as n, sum(amount)::bigint as total from expenses where trip_id = $1 group by status order by status", [X])).rows
  .reduce((o, r) => ({ ...o, [r.status]: { n: r.n, total: Number(r.total) } }), {});
const t1 = await totals();
const hotelSplitsBefore = JSON.stringify(await splits(hotel));
ok(t1.planned?.n === 1 && t1.planned.total === 900000, "hotel counted as planned");
await as(RIYA, "select set_expense_status($1, 'paid')", [hotel]);
const t2 = await totals();
ok(!t2.planned && t2.paid.n === t1.paid.n + 1 && t2.paid.total === t1.paid.total + 900000, "12. after marking paid: moved to paid, counted once, grand total unchanged");
const paidRow = (await db.query("select paid_at from expenses where id = $1", [hotel])).rows[0];
ok(paidRow.paid_at !== null, "paid_at recorded");
ok(JSON.stringify(await splits(hotel)) === hotelSplitsBefore, "marking paid leaves the splits untouched");
await fails(NEHA, "select set_expense_status($1, 'planned')", [hotel], "Neha (not creator/payer/admin) can't change its status", /Only the person/);

console.log("\nExpenses: database integrity");
let unbalanced = 0;
await db.exec("reset role");
try {
  await db.query("update expense_splits set share_amount = share_amount + 1 where expense_id = $1 and user_id = $2", [dinner, AMAN]);
} catch (e) { unbalanced = /do not add up/.test(e.message) ? 1 : 0; }
ok(unbalanced === 1, "even the DB owner can't leave an expense whose shares don't add up (deferred check)");
const imbalance = (await db.query(`select count(*)::int as n from expenses e
  where e.amount <> (select coalesce(sum(s.share_amount), 0) from expense_splits s where s.expense_id = e.id)`)).rows[0].n;
ok(imbalance === 0, "every expense in the database sums exactly to its amount");
await as(RIYA, "select delete_expense($1)", [dinner]);
ok((await db.query("select count(*)::int as n from expense_splits where expense_id = $1", [dinner])).rows[0].n === 0, "deleting an expense removes its splits");
await as(AMAN, "select close_trip($1)", [X]);
await fails(AMAN, "select save_expense($1, null, 'x', 100, 'food', '2027-01-05', null, $2, 'equal', 'paid', $3::jsonb)", [X, AMAN, P(AMAN)], "closed trips are read-only", /closed/);
await as(AMAN, "select reopen_trip($1, 'expense test')", [X]);
await fails(AMAN, "update trips set time_zone = 'Mars/Olympus' where id = $1", [X], "invalid time zone rejected", /time_zone/);
ok((await as(AMAN, "update trips set time_zone = 'Europe/London' where id = $1 returning time_zone", [X])).rows[0]?.time_zone === "Europe/London", "admin can change the trip's time zone");
ok((await as(RIYA, "update trips set time_zone = 'Asia/Tokyo' where id = $1 returning id", [X])).rows.length === 0, "member can't change the trip's time zone");
await db.exec(readFileSync(join(MIG_DIR, "20261207000005_expenses.sql"), "utf8"));
ok((await db.query("select count(*)::int as n from expenses where trip_id = $1", [X])).rows[0].n === (await exCount()), "re-running the expenses migration is safe");

// =====================================================================
// Balances, settlements and trip closure (migration 0006)
// =====================================================================
console.log("\nBalances: SQL matches the TypeScript engine");
const { computePositions, simplifyDebts } = await import("../../src/lib/settlement/engine.ts");
async function loadRecords(tripId) {
  await db.exec("reset role");
  const ex = (await db.query("select * from expenses where trip_id = $1 order by id", [tripId])).rows;
  const sp = (await db.query("select * from expense_splits where trip_id = $1 order by expense_id, user_id", [tripId])).rows;
  return ex.map((e) => ({
    id: e.id, title: e.title, amountMinor: Number(e.amount), currency: e.currency, category: e.category,
    expenseDate: "x", expenseTime: null, paidBy: e.paid_by, splitType: e.split_type, status: e.status, createdBy: e.created_by,
    shares: sp.filter((x) => x.expense_id === e.id).map((x) => ({ userId: x.user_id, shareMinor: Number(x.share_amount), explicitlyIncluded: x.explicitly_included })),
  }));
}
async function loadSettlements(tripId) {
  await db.exec("reset role");
  return (await db.query("select * from settlements where trip_id = $1", [tripId])).rows.map((r) => ({
    id: r.id, from: r.from_user, to: r.to_user, amountMinor: Number(r.amount), status: r.status, settledAt: "", recordedBy: r.recorded_by,
    voidedAt: null, voidedBy: null, voidReason: null,
  }));
}
const sqlBalances = async (uid = AMAN) =>
  (await as(uid, "select * from get_trip_balances($1)", [X])).rows.map((r) => ({
    userId: r.user_id, paid: Number(r.paid), consumed: Number(r.consumed), net: Number(r.net), sent: Number(r.sent), received: Number(r.received), remaining: Number(r.remaining),
  }));
async function parity(label) {
  const sql = await sqlBalances();
  const ts = computePositions(sql.map((b) => b.userId), await loadRecords(X), await loadSettlements(X));
  const same = sql.every((b) => {
    const t = ts.find((x) => x.userId === b.userId);
    return t && t.paidMinor === b.paid && t.consumedMinor === b.consumed && t.netMinor === b.net && t.sentMinor === b.sent && t.receivedMinor === b.received && t.remainingMinor === b.remaining;
  }) && ts.length === sql.length;
  ok(same, `SQL get_trip_balances = TypeScript computePositions for every person ${label}`);
  ok(sql.reduce((s, b) => s + b.net, 0) === 0 && sql.reduce((s, b) => s + b.remaining, 0) === 0, `balances sum to exactly zero ${label}`);
  return sql;
}
let bals = await parity("(before any payment)");
ok(bals.some((b) => b.userId === KARAN && b.consumed > 0), "early leaver Karan still carries his earlier shares");
await fails(OUTSIDER, "select * from get_trip_balances($1)", [X], "outsider can't read balances", /Not allowed/);

console.log("\nBalances: planned expenses are excluded (11)");
const plannedExp = await save(RIYA, { title: "Return flights", amount: 3000000, category: "transport", date: "2027-01-11", paidBy: RIYA, status: "planned", people: P(AMAN, RIYA, NEHA) });
const afterPlanned = await sqlBalances();
ok(JSON.stringify(afterPlanned) === JSON.stringify(bals), "adding a ₹30,000 planned expense changes no balance");

console.log("\nSettlements: recording payments");
const sPlan = simplifyDebts(bals.map((b) => ({ userId: b.userId, amountMinor: b.remaining })));
ok(sPlan.ok && sPlan.value.length > 0, `engine suggests ${sPlan.value?.length} transfers`);
const [st1] = sPlan.value;
const sumOf = (rows) => rows.reduce((s, r) => s + r, 0);
ok(sumOf(sPlan.value.map((t) => t.amountMinor)) === sumOf(bals.filter((b) => b.remaining > 0).map((b) => b.remaining)), "10. suggested payments total exactly what creditors are owed");
const expBefore = JSON.stringify((await db.query("select * from expenses where trip_id = $1 order by id", [X])).rows) + JSON.stringify((await db.query("select * from expense_splits where trip_id = $1 order by expense_id, user_id", [X])).rows);
await fails(RIYA, "insert into settlements (trip_id, from_user, to_user, amount, currency, recorded_by, request_id) values ($1,$2,$3,1,'INR',$2,gen_random_uuid())", [X, RIYA, AMAN], "direct INSERT into settlements blocked", /permission denied/);
const nonAdminNonReceiver = [AMAN, RIYA, NEHA].find((u) => u !== st1.to && u !== AMAN);
await fails(nonAdminNonReceiver, "select record_settlement($1, $2, $3, $4, gen_random_uuid())", [X, st1.from, st1.to, st1.amountMinor], "a member who isn't the receiver can't record a payment", /Only a trip admin or the person receiving/);
await fails(AMAN, "select record_settlement($1, $2, $2, 100, gen_random_uuid())", [X, st1.from], "9. self-payment rejected", /pay themselves/);
await fails(AMAN, "select record_settlement($1, $2, $3, $4, gen_random_uuid())", [X, st1.to, st1.from, 100], "wrong direction rejected", /doesn't owe|isn't owed/);
await fails(AMAN, "select record_settlement($1, $2, $3, $4, gen_random_uuid())", [X, st1.from, st1.to, st1.amountMinor + 1], "over-payment rejected", /more than what's outstanding/);
await fails(AMAN, "select record_settlement($1, $2, $3, 0, gen_random_uuid())", [X, st1.from, st1.to], "zero payment rejected", /more than zero/);
const sReq = "11111111-1111-4111-8111-111111111111";
const sRec1 = (await as(AMAN, "select record_settlement($1, $2, $3, $4, $5) as id", [X, st1.from, st1.to, st1.amountMinor, sReq])).rows[0].id;
ok(!!sRec1, "admin recorded the first suggested transfer");
const sRec1again = (await as(AMAN, "select record_settlement($1, $2, $3, $4, $5) as id", [X, st1.from, st1.to, st1.amountMinor, sReq])).rows[0].id;
const nSettle = async () => (await db.query("select count(*)::int as n from settlements where trip_id = $1", [X])).rows[0].n;
await db.exec("reset role");
ok(sRec1again === sRec1 && (await nSettle()) === 1, "same click retried → same record, no duplicate");
await fails(AMAN, "select record_settlement($1, $2, $3, $4, gen_random_uuid())", [X, st1.from, st1.to, st1.amountMinor], "recording the same transfer twice is refused", /doesn't owe|isn't owed|more than/);
const sRow = (await db.query("select * from settlements where id = $1", [sRec1])).rows[0];
ok(sRow.recorded_by === AMAN && sRow.status === "settled" && sRow.settled_at && sRow.currency === "INR", "stores trip, sender, receiver, amount, status, timestamp and recorder");
bals = await parity("(after one payment)");
const expAfter = JSON.stringify((await db.query("select * from expenses where trip_id = $1 order by id", [X])).rows) + JSON.stringify((await db.query("select * from expense_splits where trip_id = $1 order by expense_id, user_id", [X])).rows);
ok(expBefore === expAfter, "12. recording a payment doesn't modify any expense or split");
ok(bals.find((b) => b.userId === st1.from).net === afterPlanned.find((b) => b.userId === st1.from).net, "12. historical net balance unchanged; only 'remaining' moves");
ok(bals.find((b) => b.userId === st1.from).remaining === afterPlanned.find((b) => b.userId === st1.from).remaining + st1.amountMinor, "payer's remaining debt reduced by exactly the payment");

console.log("\nSettlements: receiver confirms; admin undoes");
const sPlan2 = simplifyDebts(bals.map((b) => ({ userId: b.userId, amountMinor: b.remaining }))).value;
const st2 = sPlan2[0];
const sReceiver = st2.to;
const sRec2 = (await as(sReceiver, "select record_settlement($1, $2, $3, $4, gen_random_uuid()) as id", [X, st2.from, st2.to, st2.amountMinor])).rows[0].id;
ok(!!sRec2, "the receiver can confirm a payment they received");
await fails(NEHA, "select void_settlement($1)", [sRec2], "non-admin can't undo a payment", /Only trip admins/);
await as(AMAN, "select void_settlement($1, 'Recorded twice by mistake')", [sRec2]);
await db.exec("reset role");
const vRow = (await db.query("select status, voided_by, void_reason from settlements where id = $1", [sRec2])).rows[0];
ok(vRow.status === "voided" && vRow.voided_by === AMAN && vRow.void_reason === "Recorded twice by mistake", "undo keeps the record as voided with who and why (audit trail)");
await parity("(after a voided payment)");

console.log("\nTrip closure");
await fails(NEHA, "select close_trip($1)", [X], "a member can't close the trip", /Only trip admins/);
await fails(AMAN, "update trips set status = 'closed' where id = $1", [X], "status can't be changed with a plain UPDATE any more", /permission denied/);
const closeEv = (await as(AMAN, "select close_trip($1, 'Home safe!') as id", [X])).rows[0].id;
ok((await as(AMAN, "select status from trips where id = $1", [X])).rows[0].status === "closed", "admin closed the trip");
const closeSnap = (await as(NEHA, "select * from trip_status_events where id = $1", [closeEv])).rows[0];
ok(closeSnap && closeSnap.action === "closed" && closeSnap.actor === AMAN && Array.isArray(closeSnap.snapshot.balances) && Number(closeSnap.snapshot.planned_count) === 1, "closure recorded with a snapshot of totals and balances, readable by members");
await fails(AMAN, "select close_trip($1)", [X], "closing twice refused", /already closed/);
await fails(RIYA, "select save_expense($1, null, 'Late snack', 5000, 'food', '2027-01-11', null, $2, 'equal', 'paid', $3::jsonb)", [X, RIYA, P(RIYA, NEHA)], "13. closed trip rejects new expenses from members", /closed/);
await fails(AMAN, "select save_expense($1, null, 'Late snack', 5000, 'food', '2027-01-11', null, $2, 'equal', 'paid', $3::jsonb)", [X, AMAN, P(AMAN)], "13. …and from admins (reopen first)", /closed/);
await fails(RIYA, "select set_expense_status($1, 'paid')", [plannedExp], "closed trip: can't mark planned expenses paid", /closed/);
const xOrigin = (await as(AMAN, "select id from stops where trip_id = $1 and kind = 'origin'", [X])).rows[0].id;
await fails(NEHA, "select insert_stop($1, $2, 'Late stop')", [X, xOrigin], "closed trip: itinerary is read-only", /Not allowed/);
ok((await as(NEHA, "select count(*)::int as n from expenses where trip_id = $1", [X])).rows[0].n > 0, "history (expenses) still readable after closing");
const sPlan3 = simplifyDebts((await sqlBalances()).map((b) => ({ userId: b.userId, amountMinor: b.remaining }))).value;
ok(!!(await as(AMAN, "select record_settlement($1, $2, $3, $4, gen_random_uuid()) as id", [X, sPlan3[0].from, sPlan3[0].to, sPlan3[0].amountMinor])).rows[0].id, "payments can still be recorded on a closed trip");

console.log("\nReopening");
await fails(NEHA, "select reopen_trip($1, 'need to add a receipt')", [X], "a member can't reopen", /Only trip admins/);
await fails(AMAN, "select reopen_trip($1, '')", [X], "reopening needs a reason", /reason/);
await as(AMAN, "select reopen_trip($1, 'Forgot the airport taxi')", [X]);
ok((await as(AMAN, "select status from trips where id = $1", [X])).rows[0].status === "active", "admin reopened the trip");
const statusEvents = (await as(AMAN, "select action, reason from trip_status_events where trip_id = $1 order by created_at", [X])).rows;
ok(statusEvents.map((e) => e.action).join(",") === "closed,reopened,closed,reopened" && statusEvents.at(-1).reason === "Forgot the airport taxi", `audit trail keeps every close/reopen (${statusEvents.map((e) => e.action).join(" → ")})`);
await fails(AMAN, "select reopen_trip($1, 'again')", [X], "reopening an open trip refused", /already open/);

console.log("\nSettle everything");
for (let i = 0; i < 10; i++) {
  const t = simplifyDebts((await sqlBalances()).map((b) => ({ userId: b.userId, amountMinor: b.remaining }))).value;
  if (!t.length) break;
  for (const x of t) await as(AMAN, "select record_settlement($1, $2, $3, $4, gen_random_uuid())", [X, x.from, x.to, x.amountMinor]);
}
const finalBals = await parity("(all settled)");
ok(finalBals.every((b) => b.remaining === 0), "after recording every suggested transfer, everyone is settled");
await fails(AMAN, "select record_settlement($1, $2, $3, 1, gen_random_uuid())", [X, AMAN, RIYA], "no further payments accepted once settled", /doesn't owe|isn't owed/);
await db.exec(readFileSync(join(MIG_DIR, "20261207000006_settlements.sql"), "utf8"));
await db.exec("reset role");
ok((await nSettle()) > 2, "re-running the settlements migration is safe (records kept)");


console.log("\nFull user journey (as the app does it): create → invite → join → route → expenses → balances → analytics → settle → close");
{
  const { buildAnalytics } = await import("../../src/lib/analytics/engine.ts");
  const JA = "00000000-0000-0000-0000-0000000000a1", JB = "00000000-0000-0000-0000-0000000000a2", JC = "00000000-0000-0000-0000-0000000000a3";
  await db.exec("reset role");
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1,'ja@example.test','{"full_name":"Asha"}'), ($2,'jb@example.test','{"full_name":"Bala"}'), ($3,'jc@example.test','{"full_name":"Chitra"}')`, [JA, JB, JC]);
  // 1. Create trip
  const J = (await as(JA, "select create_trip('Konkan Coast', 'Mumbai', 'Goa', '2027-02-01', '2027-02-05', 'INR') as id")).rows[0].id;
  // 2. Invite + join (preview first, as the join page does)
  const code = (await as(JA, "select invite_code from trips where id = $1", [J])).rows[0].invite_code;
  ok((await as(JB, "select * from get_invite_preview($1)", [code])).rows[0]?.name === "Konkan Coast", "journey: invitee previews the trip from the invite code");
  await as(JB, "select join_trip($1)", [code]);
  await db.query("update trip_members set joined_at = '2027-01-20T09:00:00+05:30' where trip_id = $1", [J]);
  // 3. Route: insert stops, every travel mode, reorder, delete
  const sid = async (name) => (await as(JA, "select id from stops where trip_id = $1 and name = $2", [J, name])).rows[0]?.id;
  const pune = (await as(JB, "select insert_stop($1, $2, 'Pune') as id", [J, await sid("Mumbai")])).rows[0].id;
  await as(JA, "select insert_stop($1, $2, 'Kolhapur') as id", [J, pune]);
  ok((await routeString(JA, J)).includes("Mumbai") && (await routeString(JA, J)).indexOf("Pune") < (await routeString(JA, J)).indexOf("Kolhapur"), `journey: stops inserted in place (${await routeString(JA, J)})`);
  const leg = (await as(JA, "select id from route_legs where trip_id = $1 and from_stop_id = $2", [J, pune])).rows[0].id;
  const saved = [];
  for (const m of ["car", "bus", "train", "flight", "ferry", "bike", "walk", "other"]) {
    await as(JB, "update route_legs set travel_mode = $2 where id = $1", [leg, m]);
    saved.push((await as(JA, "select travel_mode from route_legs where id = $1", [leg])).rows[0].travel_mode);
  }
  ok(saved.join() === "car,bus,train,flight,ferry,bike,walk,other", "journey: all 8 travel modes save and read back exactly");
  const order = (await as(JA, "select id from stops where trip_id = $1 order by position", [J])).rows.map((r) => r.id);
  await as(JA, "select reorder_stops($1, $2)", [J, [order[0], order[2], order[1], order[3]]]);
  ok((await routeString(JA, J)).indexOf("Kolhapur") < (await routeString(JA, J)).indexOf("Pune"), "journey: reorder persisted");
  await as(JA, "select delete_stop($1)", [await sid("Kolhapur")]);
  await checkRoute(J, "journey after insert/reorder/delete");
  // 4. Expenses (payer participates, rounding, exact, planned, late joiner)
  const P2 = (...ids) => JSON.stringify(ids.map((id) => (Array.isArray(id) ? { user_id: id[0], share_amount: id[1] } : { user_id: id })));
  const saveJ = (uid, o) => as(uid, "select save_expense($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, null) as id",
    [J, o.id ?? null, o.title ?? "x", o.amount, o.category ?? "food", o.date, o.time ?? null, o.paidBy, o.split ?? "equal", o.status ?? "paid", o.people]).then((r) => r.rows[0].id);
  const fuel = await saveJ(JA, { title: "Fuel", amount: 300000, category: "transport", date: "2027-02-01", paidBy: JA, people: P2(JA, JB) });
  const snacks = await saveJ(JB, { title: "Snacks", amount: 10001, date: "2027-02-02", paidBy: JB, people: P2(JA, JB) });
  await saveJ(JA, { title: "Homestay", amount: 450000, category: "stay", date: "2027-02-02", paidBy: JB, split: "exact", people: P2([JA, 250000], [JB, 200000]) });
  await saveJ(JA, { title: "Goa villa", amount: 900000, category: "stay", date: "2027-02-05", paidBy: JA, status: "planned", people: P2(JA, JB) });
  // Chitra joins on day 3 at 10:00
  await as(JC, "select join_trip($1)", [code]);
  await db.query("update trip_members set joined_at = '2027-02-03T10:00:00+05:30' where trip_id = $1 and user_id = $2", [J, JC]);
  await fails(JB, "select save_expense($1, null, 'Dinner', 30000, 'food', '2027-02-02', null, $2, 'equal', 'paid', $3::jsonb, null)", [J, JB, P2(JA, JB, JC)], "journey: late joiner can't be added to an earlier expense", /joined after/);
  const boat = await saveJ(JC, { title: "Boat ride", amount: 90000, category: "activities", date: "2027-02-03", time: "15:00", paidBy: JC, people: P2(JA, JB, JC) });
  const snackSplit = (await db.query("select user_id, share_amount from expense_splits where expense_id = $1", [snacks])).rows;
  ok(snackSplit.reduce((t, r) => t + Number(r.share_amount), 0) === 10001 && snackSplit.find((r) => r.user_id === JB).share_amount == 5001, "journey: ₹100.01 split 2 ways → payer 50.01, other 50.00 (sum exact)");
  // Bala leaves early (day 4 morning); his history stays
  const bMember = (await as(JA, "select id from trip_members where trip_id = $1 and user_id = $2 and status = 'active'", [J, JB])).rows[0].id;
  // (mark_member_left uses now(); these test dates are in 2027, so pin the leave time directly as the owner.)
  await db.query("update trip_members set status = 'left', left_at = '2027-02-04T08:00:00+05:30' where id = $1", [bMember]);
  await fails(JC, "select save_expense($1, null, 'Lunch', 20000, 'food', '2027-02-04', '13:00', $2, 'equal', 'paid', $3::jsonb, null)", [J, JC, P2(JA, JB, JC)], "journey: a member can't add the early leaver to an expense after he left (admins may override, as with late joiners)", /left|isn't a member|not a member/);
  // 5. Balances + analytics read the same saved rows the app reads
  const loadJ = async () => {
    await db.exec("reset role");
    const ex = (await db.query("select * from expenses where trip_id = $1", [J])).rows;
    const spl = (await db.query("select * from expense_splits where trip_id = $1", [J])).rows;
    return ex.map((e) => ({ id: e.id, title: e.title, amountMinor: Number(e.amount), currency: e.currency, category: e.category,
      expenseDate: typeof e.expense_date === "string" ? e.expense_date : e.expense_date.toISOString().slice(0, 10), expenseTime: null, paidBy: e.paid_by,
      splitType: e.split_type, status: e.status, createdBy: e.created_by,
      shares: spl.filter((x) => x.expense_id === e.id).map((x) => ({ userId: x.user_id, shareMinor: Number(x.share_amount), explicitlyIncluded: x.explicitly_included })) }));
  };
  const settlementsJ = async () => (await db.query("select * from settlements where trip_id = $1", [J])).rows.map((r) => ({ id: r.id, from: r.from_user, to: r.to_user,
    amountMinor: Number(r.amount), status: r.status, settledAt: "", recordedBy: r.recorded_by, voidedAt: null, voidedBy: null, voidReason: null }));
  const balJ = async () => (await as(JA, "select * from get_trip_balances($1)", [J])).rows.map((r) => ({ userId: r.user_id, paid: Number(r.paid), consumed: Number(r.consumed), net: Number(r.net), remaining: Number(r.remaining) }));
  const analytics = async () => buildAnalytics({ userIds: [JA, JB, JC], activeUserIds: [JA, JC], expenses: await loadJ(), settlements: await settlementsJ(), startDate: "2027-02-01", endDate: "2027-02-05" });
  let an = await analytics();
  let b = await balJ();
  const actual = 300000 + 10001 + 450000 + 90000;
  ok(an.ok && an.value.totals.actualMinor === actual && an.value.totals.plannedMinor === 900000, "journey: analytics actual = ₹8,500.01 (planned ₹9,000 villa kept separate)");
  ok(an.ok && an.value.members.every((m) => { const x = b.find((y) => y.userId === m.userId); return x && x.paid === m.paidMinor && x.consumed === m.consumedMinor && x.net === m.netMinor; }), "journey: analytics member figures = database balances for every member");
  ok(an.ok && an.value.daily.map((d) => d.actualMinor).join() === [300000, 460001, 90000, 0, 0].join() && an.value.daily[4].plannedMinor === 900000, "journey: day-by-day totals follow expense dates");
  ok(an.ok && an.value.categories.map((c) => `${c.category}:${c.amountMinor}`).join() === "stay:450000,food:10001,transport:300000,activities:90000", "journey: category totals");
  ok(b.reduce((t, x) => t + x.net, 0) === 0, "journey: database nets sum to zero");
  const chitraNet = b.find((x) => x.userId === JC).net;
  ok(chitraNet === 60000, `journey: late joiner Chitra only shares the boat ride (paid ₹900, consumed ₹300 → +₹600, got ${chitraNet})`);
  // 6. Edit and delete update the numbers
  await saveJ(JA, { id: fuel, title: "Fuel", amount: 360000, category: "transport", date: "2027-02-01", paidBy: JA, people: P2(JA, JB) });
  b = await balJ();
  ok(b.find((x) => x.userId === JA).paid === 360000 && (await analytics()).value.totals.actualMinor === actual + 60000, "journey: editing an expense updates balances and analytics");
  await as(JA, "select delete_expense($1)", [boat]);
  an = await analytics(); b = await balJ();
  ok(an.value.totals.actualMinor === actual + 60000 - 90000 && b.find((x) => x.userId === JC).paid === 0 && b.find((x) => x.userId === JC).net === 0, "journey: deleting an expense removes it from balances and analytics");
  // 7. Settle the first suggested payment
  const first = an.value.settlement.transfersRemaining > 0 ? simplifyDebts(b.map((x) => ({ userId: x.userId, amountMinor: x.remaining }))).value[0] : null;
  await as(JA, "select record_settlement($1, $2, $3, $4, gen_random_uuid())", [J, first.from, first.to, first.amountMinor]);
  an = await analytics();
  ok(an.value.settlement.settledMinor === first.amountMinor && an.value.settlement.outstandingMinor === 0 && an.value.settlement.progressPercent === 100, `journey: payment recorded → ${an.value.settlement.progressPercent}% settled`);
  ok(an.value.totals.actualMinor === actual - 30000, "journey: recording the payment didn't change spending");
  // 8. Close the trip
  await fails(JB, "select close_trip($1)", [J], "journey: a non-admin can't close", /Only trip admins|Not allowed/);
  await as(JA, "select close_trip($1, 'Done!')", [J]);
  await fails(JA, "select save_expense($1, null, 'Late', 100, 'food', '2027-02-05', null, $2, 'equal', 'paid', $3::jsonb, null)", [J, JA, P2(JA)], "journey: closed trip rejects new expenses", /closed/);
  await fails(JA, "select insert_stop($1, $2, 'Panaji')", [J, await sid("Mumbai")], "journey: closed trip rejects itinerary changes", /closed|Not allowed/);
  ok((await as(JC, "select count(*)::int as n from expenses where trip_id = $1", [J])).rows[0].n === 4, "journey: history still readable by members after closing");
}


console.log("\nSecurity audit");
{
  await db.exec("reset role");
  const noRls = (await db.query("select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity")).rows.map((r) => r.relname);
  ok(noRls.length === 0, `every public table has Row Level Security enabled${noRls.length ? ": missing on " + noRls.join(", ") : ""}`);
  const anonWrites = (await db.query("select table_name, privilege_type from information_schema.role_table_grants where table_schema = 'public' and grantee = 'anon' and privilege_type in ('INSERT','UPDATE','DELETE')")).rows;
  ok(anonWrites.length === 0, `logged-out users have no write grants on any table${anonWrites.length ? ": " + JSON.stringify(anonWrites) : ""}`);
  const directWrites = (await db.query("select table_name, privilege_type from information_schema.role_table_grants where table_schema = 'public' and grantee = 'authenticated' and privilege_type in ('INSERT','DELETE') and table_name in ('expenses','expense_splits','settlements','trip_status_events','trip_members') or (table_schema = 'public' and grantee = 'authenticated' and table_name = 'trips' and privilege_type = 'INSERT')")).rows;
  ok(directWrites.length === 0, `money, membership and status tables can only be written through checked functions${directWrites.length ? ": " + JSON.stringify(directWrites) : ""}`);
  ok((await as(RIYA, "delete from trips where id = $1 returning id", [X])).rows.length === 0, "a non-admin member's DELETE on a trip removes nothing (only admins may delete, via RLS policy)");
  const definerNoPath = (await db.query("select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')")).rows.map((r) => r.proname);
  ok(definerNoPath.length === 0, `every SECURITY DEFINER function pins its search_path${definerNoPath.length ? ": " + definerNoPath.join(", ") : ""}`);
  for (const fn of ["record_settlement", "close_trip", "reopen_trip", "save_expense", "delete_expense", "join_trip"]) {
    const anonExec = (await db.query("select has_function_privilege('anon', p.oid, 'execute') as x from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1", [fn])).rows;
    ok(anonExec.length > 0 && anonExec.every((r) => !r.x), `logged-out users can't call ${fn}`);
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
