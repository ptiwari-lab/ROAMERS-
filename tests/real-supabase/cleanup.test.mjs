// Proves tests/real-supabase/cleanup.sql is safe BEFORE anyone runs it on a real project.
// Runs on a throwaway in-memory Postgres (PGlite) with all migrations — NOT real Supabase.
//   node tests/real-supabase/cleanup.test.mjs
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { randomUUID as uuid } from "node:crypto";

const MIG = new URL("../../supabase/migrations", import.meta.url).pathname;
const CLEANUP = readFileSync(new URL("./cleanup.sql", import.meta.url), "utf8");
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? "  ✓" : "  ✗"} ${m}`); };

async function freshDb() {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`);
  for (const f of readdirSync(MIG).filter((f) => f.endsWith(".sql")).sort()) await db.exec(readFileSync(join(MIG, f), "utf8"));
  const as = async (uid, sql, p = []) => {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
    try { return (await db.query(sql, p)).rows; } finally { await db.exec("reset role"); }
  };
  return { db, as };
}

/** A realistic test run (two test accounts) plus REAL users with their own trip. */
async function seed({ db, as }) {
  const [T1, T2, R1, R2] = [uuid(), uuid(), uuid(), uuid()];
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values
    ($1,'roamers-e2e-abc-asha@example.test','{"full_name":"ROAMERS Test Asha"}'),
    ($2,'roamers-e2e-abc-bala@example.test','{"full_name":"ROAMERS Test Bala"}'),
    ($3,'priya@gmail.com','{"full_name":"Priya"}'), ($4,'arjun@gmail.com','{"full_name":"Arjun"}')`, [T1, T2, R1, R2]);
  const trip = async (uid, name) => (await as(uid, "select create_trip($1,'Mumbai','Goa','2027-01-04','2027-01-11','INR') as id", [name]))[0].id;
  const join_ = async (uid, t) => { const [{ invite_code }] = await as(uid === T1 || uid === T2 ? T1 : R1, "select invite_code from trips where id=$1", [t]).catch(() => [{}]); return as(uid, "select join_trip($1)", [invite_code]); };
  const P = (...ids) => JSON.stringify(ids.map((id) => ({ user_id: id })));
  const expense = (uid, t, payer, people) => as(uid, "select save_expense($1,null,'Dinner',100000,'food','2027-01-05',null,$2,'equal','paid',$3::jsonb,null)", [t, payer, P(...people)]);

  const TT = await trip(T1, "ROAMERS TEST abc Konkan");
  await as(T2, "select join_trip((select invite_code from trips where id=$1))", [TT]).catch(async () => {
    const [{ invite_code }] = await as(T1, "select invite_code from trips where id=$1", [TT]); await as(T2, "select join_trip($1)", [invite_code]);
  });
  await db.query("update trip_members set joined_at='2026-12-01T09:00:00+05:30' where trip_id=$1", [TT]);
  const [{ id: origin }] = await as(T1, "select id from stops where trip_id=$1 and kind='origin'", [TT]);
  await as(T1, "select insert_stop($1,$2,'Pune')", [TT, origin]);
  await expense(T1, TT, T1, [T1, T2]);
  await as(T1, "select record_settlement($1,$2,$3,50000,gen_random_uuid())", [TT, T2, T1]);
  const [{ id: m2 }] = await as(T1, "select id from trip_members where trip_id=$1 and user_id=$2", [TT, T2]);
  await as(T1, "select mark_member_left($1)", [m2]);

  const RT = await trip(R1, "Family holiday");
  const [{ invite_code: rc }] = await as(R1, "select invite_code from trips where id=$1", [RT]);
  await as(R2, "select join_trip($1)", [rc]);
  await db.query("update trip_members set joined_at='2026-12-01T09:00:00+05:30' where trip_id=$1", [RT]);
  await expense(R1, RT, R1, [R1, R2]);
  return { T1, T2, R1, R2, TT, RT, rc };
}
const count = async (db, sql, p = []) => Number((await db.query(sql, p)).rows[0].n);
const snapshot = async (db) => ({
  users: await count(db, "select count(*) n from auth.users"),
  trips: await count(db, "select count(*) n from trips"),
  expenses: await count(db, "select count(*) n from expenses"),
  settlements: await count(db, "select count(*) n from settlements"),
});
async function runCleanup(db) { try { await db.exec(CLEANUP); return null; } catch (e) { await db.exec("rollback").catch(() => {}); return e.message; } }

console.log("Normal run: test data mixed alongside real users' data");
{
  const x = await freshDb(); const s = await seed(x);
  const before = await snapshot(x.db);
  const err = await runCleanup(x.db);
  ok(err === null, `cleanup ran without error${err ? ": " + err : ""}`);
  ok(await count(x.db, "select count(*) n from auth.users where email like 'roamers-e2e-%'") === 0, "both test accounts deleted");
  ok(await count(x.db, "select count(*) n from profiles where id in ($1,$2)", [s.T1, s.T2]) === 0, "their profiles deleted");
  ok(await count(x.db, "select count(*) n from trips where id=$1", [s.TT]) === 0, "test trip deleted");
  for (const t of ["trip_members", "stops", "route_legs", "expenses", "settlements"])
    ok(await count(x.db, `select count(*) n from ${t} where trip_id=$1`, [s.TT]) === 0, `test trip's ${t} deleted`);
  ok(await count(x.db, "select count(*) n from expense_splits where user_id in ($1,$2)", [s.T1, s.T2]) === 0, "test trip's expense_splits deleted");
  ok(await count(x.db, "select count(*) n from auth.users where email in ('priya@gmail.com','arjun@gmail.com')") === 2, "real accounts untouched");
  ok(await count(x.db, "select count(*) n from trips where id=$1 and name='Family holiday'", [s.RT]) === 1, "real trip untouched");
  ok(await count(x.db, "select count(*) n from trip_members where trip_id=$1", [s.RT]) === 2, "real trip's members untouched");
  ok(await count(x.db, "select count(*) n from expenses where trip_id=$1", [s.RT]) === 1 && await count(x.db, "select count(*) n from expense_splits es join expenses e on e.id=es.expense_id where e.trip_id=$1", [s.RT]) === 2, "real trip's expense and splits untouched");
  const after = await snapshot(x.db);
  ok(before.users - after.users === 2 && before.trips - after.trips === 1 && before.expenses - after.expenses === 1 && before.settlements - after.settlements === 1, `exactly the test rows removed (${JSON.stringify(before)} → ${JSON.stringify(after)})`);
  ok(await runCleanup(x.db) === null, "running it again is harmless (nothing left to delete)");
}

const refuses = async (label, mutate) => {
  const x = await freshDb(); const s = await seed(x); await mutate(x, s);
  const before = await snapshot(x.db); const err = await runCleanup(x.db); const after = await snapshot(x.db);
  ok(err !== null && /Stopped/.test(err) && JSON.stringify(before) === JSON.stringify(after), `${label} → refuses, deletes nothing ("${err?.split(".")[0]}")`);
};
console.log("Refuses when real data is mixed in");
await refuses("a real person joined a test trip", async ({ as, db }, s) => {
  const [{ invite_code }] = await as(s.T1, "select invite_code from trips where id=$1", [s.TT]); await as(s.R2, "select join_trip($1)", [invite_code]);
});
await refuses("a test account joined a real trip", async ({ as }, s) => { await as(s.T2, "select join_trip($1)", [s.rc]); });
await refuses("a test account created an unlabelled trip", async ({ as }, s) => { await as(s.T1, "select create_trip('My real trip','A','B','2027-02-01','2027-02-02','INR')"); });

console.log(`\n${pass} passed, ${fail} failed  (local PGlite — not real Supabase)`);
process.exit(fail ? 1 : 0);
