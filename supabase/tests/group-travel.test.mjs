// ROAMERS group-travel tests (migration 7): Team Leader, compulsory/optional
// expense requests, public/private trips and joining, capacity, budget, travel
// interests, notifications. Real Postgres (PGlite) + stub of Supabase auth.
// Run: npm run test:group
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const MIG_DIR = new URL("../migrations", import.meta.url).pathname;
const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`);
for (const f of readdirSync(MIG_DIR).filter((f) => f.endsWith(".sql")).sort()) await db.exec(readFileSync(join(MIG_DIR, f), "utf8"));
// Migration 7 is written to be re-runnable: apply it a second time.
await db.exec(readFileSync(join(MIG_DIR, "20261208000007_group_travel.sql"), "utf8"));

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log(`  ✓ ${m}`); } else { fail++; console.log(`  ✗ ${m}`); } };
async function as(uid, sql, params = []) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false);`);
  await db.exec(uid ? "set role authenticated" : "set role anon");
  try { return await db.query(sql, params); } finally { await db.exec("reset role"); }
}
async function fails(uid, sql, params, msg, pattern) {
  try { await as(uid, sql, params); ok(false, `${msg} (expected error, got success)`); }
  catch (e) { ok(!pattern || pattern.test(e.message), `${msg} → "${e.message}"`); }
}
const one = async (uid, sql, params) => (await as(uid, sql, params)).rows[0];
const id = (n) => `00000000-0000-0000-0000-0000000000${n.toString(16).padStart(2, "0")}`;
const [LEAD, M1, M2, M3, OUT, P1, P2, P3] = [1, 2, 3, 4, 5, 6, 7, 8].map(id);
await db.query(`insert into auth.users (id, email, raw_user_meta_data) values
  ($1,'lead@x.test','{"full_name":"Leela"}'), ($2,'m1@x.test','{"full_name":"Manu"}'), ($3,'m2@x.test','{"full_name":"Nisha"}'),
  ($4,'m3@x.test','{"full_name":"Om"}'), ($5,'out@x.test','{"full_name":"Outsider"}'),
  ($6,'p1@x.test','{"full_name":"Pia"}'), ($7,'p2@x.test','{}'), ($8,'p3@x.test','{"full_name":"Quinn"}')`, [LEAD, M1, M2, M3, OUT, P1, P2, P3]);
const R = (...pairs) => JSON.stringify(pairs.map(([u, s]) => (s == null ? { user_id: u } : { user_id: u, share_amount: s })));
const splits = async (expId) => Object.fromEntries((await as(LEAD, "select user_id, share_amount from expense_splits where expense_id = $1", [expId])).rows.map((r) => [r.user_id, Number(r.share_amount)]));
const notes = async (uid, kind) => (await as(uid, "select * from notifications where kind = $1 order by created_at", [kind])).rows;

// ---- Setup: private trip with 4 members ------------------------------------------
const T = (await one(LEAD, "select create_trip('Coorg', 'Bengaluru', 'Coorg', '2027-02-01', '2027-02-05', 'INR') as id")).id;
const code = (await one(LEAD, "select invite_code from trips where id = $1", [T])).invite_code;
for (const u of [M1, M2, M3]) await as(u, "select join_trip($1)", [code]);

console.log("\nDefaults for existing and new trips");
const t0 = await one(LEAD, "select * from trips where id = $1", [T]);
ok(t0.leader_id === LEAD, "creator is the default Team Leader");
ok(t0.visibility === "private" && t0.join_mode === "approval", "trips are private by default");

console.log("\n12. Team Leader permissions");
await fails(M1, "select create_expense_request($1,'optional','Rafting',null,300000,'activities','2027-02-03','equal',$2::jsonb)", [T, R([M1], [M2])],
  "a normal member can't propose expense requests", /Only the Team Leader/);
await fails(M1, "select set_trip_budget($1, 1000000, null)", [T], "a normal member can't set the budget", /Only the Team Leader/);
await fails(M1, "select update_trip_sharing($1,'public','open',null,null,null,null,null,null,false)", [T], "a normal member can't make the trip public", /Only the Team Leader or a trip admin/);
await fails(M1, "select transfer_leadership($1, $2)", [T, M1], "a normal member can't take over leadership", /Only the Team Leader or a trip admin/);
await fails(M1, "update trips set leader_id = $2 where id = $1", [T, M1], "direct UPDATE of leader_id is blocked", /permission denied/);
await fails(M1, "update trips set visibility = 'public' where id = $1", [T], "direct UPDATE of visibility is blocked", /permission denied/);
await fails(OUT, "select post_announcement($1, 'hi')", [T], "an outsider can't post announcements", /Only the Team Leader/);

console.log("\n1. Compulsory expense: creation and confirmation");
const CQ = (await one(LEAD, "select create_expense_request($1,'compulsory','Homestay','2 nights, breakfast',1000000,'stay','2027-02-01','equal',$2::jsonb) as id",
  [T, R([LEAD], [M1], [M2], [M3])])).id;
let resp = (await as(LEAD, "select user_id, proposed_share, status from expense_request_responses where request_id = $1", [CQ])).rows;
ok(resp.length === 4 && resp.every((r) => Number(r.proposed_share) === 250000), "equal proposed shares ₹2,500 each");
ok(resp.find((r) => r.user_id === LEAD).status === "accepted" && resp.filter((r) => r.status === "pending").length === 3, "leader auto-accepts own share; others pending (no consent assumed)");
ok((await notes(M1, "expense_request")).length === 1, "affected member is notified");
ok((await notes(OUT, "expense_request")).length === 0, "outsiders are not notified");
ok((await one(LEAD, "select count(*)::int n from expenses where trip_id = $1", [T])).n === 0, "an open request creates no expense (not in spending/settlement)");
await as(M1, "select respond_expense_request($1, true)", [CQ]);
await as(M2, "select respond_expense_request($1, true)", [CQ]);
await as(M3, "select respond_expense_request($1, false, 'staying with family')", [CQ]);
const CE = (await one(LEAD, "select confirm_expense_request($1, $2, 'paid') as id", [CQ, LEAD])).id;
const ce = await one(LEAD, "select * from expenses where id = $1", [CE]);
ok(ce.kind === "compulsory" && ce.request_id === CQ && Number(ce.amount) === 750000, "confirmed compulsory expense = accepted shares only (₹7,500), kind recorded");
const cs = await splits(CE);
ok(Object.keys(cs).length === 3 && !(M3 in cs) && cs[M1] === 250000, "member who declined is not charged; others pay exactly the share they accepted");
ok((await one(LEAD, "select status from expense_requests where id = $1", [CQ])).status === "confirmed", "request marked confirmed");

console.log("\n2–5. Optional expense: requests, accept, decline, pending exclusion");
const OQ = (await one(LEAD, "select create_expense_request($1,'optional','Rafting','Barapole river',300000,'activities','2027-02-03','equal',$2::jsonb, now() + interval '2 days') as id",
  [T, R([M1], [M2], [M3])])).id;
const oreq = await one(M1, "select * from expense_requests where id = $1", [OQ]);
ok(oreq.status === "open" && oreq.deadline && oreq.kind === "optional", "optional request open with a deadline");
ok((await as(M1, "select proposed_share from expense_request_responses where request_id = $1 and user_id = $2", [OQ, M1])).rows[0].proposed_share == 100000, "selected member sees their proposed share (₹1,000)");
await fails(LEAD, "select respond_expense_request($1, true)", [OQ], "leader can't respond to a request not sent to them", /wasn't sent to you/);
await fails(OUT, "select respond_expense_request($1, true)", [OQ], "outsider can't respond", /no longer exists/);
await as(M1, "select respond_expense_request($1, true)", [OQ]);
await as(M2, "select respond_expense_request($1, false)", [OQ]);
console.log("\n19. Duplicate responses");
await fails(M1, "select respond_expense_request($1, false)", [OQ], "a member can't respond twice (or flip after answering)", /already responded/);
await fails(M1, "update expense_request_responses set status = 'declined' where request_id = $1 and user_id = $2", [OQ, M2], "nobody can edit another member's response directly", /permission denied/);
await fails(M1, "insert into expense_request_responses (request_id, trip_id, user_id, proposed_share) values ($1,$2,$3,1)", [OQ, T, OUT], "direct INSERT of responses blocked", /permission denied/);
ok((await notes(LEAD, "expense_response")).length >= 2, "leader is notified of each response");
const OE = (await one(LEAD, "select confirm_expense_request($1, $2, 'planned') as id", [OQ, LEAD])).id;
const os = await splits(OE);
ok(Object.keys(os).length === 1 && os[M1] === 100000, "only the accepted member is charged; declined (Nisha) and pending (Om) are excluded");
ok((await one(LEAD, "select status, amount from expenses where id = $1", [OE])).status === "planned", "a confirmed but unpaid optional expense is 'planned' (not in balances)");
const bal = (await as(M3, "select * from get_trip_balances($1)", [T])).rows;
ok(bal.length > 0 && Number(bal.find((b) => b.user_id === M3)?.consumed ?? 0) === 0, "the member who never responded owes nothing in balances");
await fails(M3, "select respond_expense_request($1, true)", [OQ], "can't respond after confirmation", /already confirmed/);
await fails(LEAD, "select confirm_expense_request($1, $2, 'paid')", [OQ, LEAD], "can't confirm twice", /already confirmed/);
ok((await notes(M2, "expense_confirmed")).some((n) => n.title.includes("Rafting") && n.title.includes("without you")), "declined member is told they won't be charged");

console.log("\nConfirmed expenses are locked (no silent changes)");
await fails(LEAD, "select save_expense($1,$2,'Rafting',300000,'activities','2027-02-03',null,$3,'equal','planned',$4::jsonb)", [T, OE, LEAD, R([M1], [M2], [M3])],
  "editing a confirmed expense (amount/participants) is refused", /locked|can't be edited/);
await as(LEAD, "select set_expense_status($1, 'paid')", [OE]);
ok((await one(LEAD, "select status from expenses where id = $1", [OE])).status === "paid", "…but marking it paid is still allowed");
await fails(M1, "select delete_expense($1)", [OE], "a member can't delete a confirmed request expense", /Only/);

console.log("\n6. Exact split rounding after responses");
const XQ = (await one(LEAD, "select create_expense_request($1,'optional','Coffee estate tour',null,100000,'activities','2027-02-04','equal',$2::jsonb) as id",
  [T, R([M1], [M2], [M3])])).id;
const xs = (await as(LEAD, "select user_id, proposed_share from expense_request_responses where request_id = $1 order by user_id", [XQ])).rows.map((r) => Number(r.proposed_share));
ok(JSON.stringify(xs) === "[33334,33333,33333]" && xs.reduce((a, b) => a + b) === 100000, "₹1,000 ÷ 3 → 333.34 + 333.33 + 333.33 (sums exactly)");
await as(M1, "select respond_expense_request($1, true)", [XQ]);
await as(M3, "select respond_expense_request($1, true)", [XQ]);
await as(M2, "select respond_expense_request($1, false)", [XQ]);
const XE = (await one(LEAD, "select confirm_expense_request($1, $2, 'paid') as id", [XQ, LEAD])).id;
const xsp = await splits(XE);
ok(xsp[M1] === 33334 && xsp[M3] === 33333 && Number((await one(LEAD, "select amount from expenses where id=$1", [XE])).amount) === 66667,
  "after one decline, total = 666.67 and each keeps the exact share they accepted (no re-rounding)");
await fails(LEAD, "select create_expense_request($1,'optional','Bad',100000,'food','2027-02-04','exact',$2::jsonb)".replace("'Bad',", "'Bad',null,"), [T, R([M1, 50000], [M2, 49999])],
  "exact shares that don't add up are rejected", /add up exactly/);
await fails(LEAD, "select create_expense_request($1,'optional','Bad',null,100000,'food','2027-02-04','equal',$2::jsonb)", [T, R([M1], [M1])], "duplicate recipients rejected", /listed twice/);
await fails(LEAD, "select create_expense_request($1,'optional','Bad',null,100000,'food','2027-02-04','equal',$2::jsonb)", [T, R([OUT])], "recipients must be active members", /active members/);
await fails(LEAD, "select create_expense_request($1,'optional','Bad',null,-5,'food','2027-02-04','equal',$2::jsonb)", [T, R([M1])], "negative amount rejected", /more than zero/);

console.log("\nDeadlines and cancelled requests");
const DQ = (await one(LEAD, "select create_expense_request($1,'optional','Dinner',null,90000,'food','2027-02-04','equal',$2::jsonb, now() + interval '1 hour') as id", [T, R([M1], [M2])])).id;
await db.query("update expense_requests set deadline = now() - interval '1 minute' where id = $1", [DQ]);
await fails(M1, "select respond_expense_request($1, true)", [DQ], "responding after the deadline is refused", /deadline/);
await fails(LEAD, "select confirm_expense_request($1, $2, 'paid')", [DQ, LEAD], "confirming with nobody accepted is refused", /Nobody has accepted/);
await as(LEAD, "select cancel_expense_request($1, 'not enough interest')", [DQ]);
ok((await one(LEAD, "select status from expense_requests where id = $1", [DQ])).status === "cancelled", "leader cancelled the request");
await fails(LEAD, "select confirm_expense_request($1, $2, 'paid')", [DQ, LEAD], "a cancelled request can't be confirmed", /already cancelled/);
ok((await notes(M2, "expense_cancelled")).length === 1, "recipients are told it was cancelled");
await fails(LEAD, "select create_expense_request($1,'optional','x',null,100,'food','2027-02-04','equal',$2::jsonb, now() - interval '1 hour')", [T, R([M1])], "deadline in the past rejected", /future/);

console.log("\n14–15. Budget calculations and alerts");
// So far: Homestay 7,500 (compulsory, paid) + Rafting 1,000 (optional, paid) + Coffee 666.67 (paid) = 9,166.67
await as(LEAD, "select set_trip_budget($1, 1200000, 300000, 'initial')", [T]);
const used = async () => Number((await db.query("select public._budget_used($1) as u", [T])).rows[0].u);
ok(await used() === 916667, "budget used = paid + confirmed commitments = ₹9,166.67");
ok((await one(LEAD, "select budget_alert_level from trips where id = $1", [T])).budget_alert_level === 75, "76% used → 75% alert level");
ok((await notes(LEAD, "budget")).length === 1 && (await notes(LEAD, "budget"))[0].title.includes("75%"), "leader gets the 75% alert");
ok((await notes(M1, "budget")).length === 0, "budget alerts go to leader/admins only");
// A normal planned expense counts as 'planned', not committed.
await as(M1, "select save_expense($1,null,'Maybe jeep',100000,'transport','2027-02-04',null,$2,'equal','planned',$3::jsonb)", [T, M1, R([M1], [M2])]);
ok(await used() === 916667, "ordinary planned expenses are NOT counted as committed (shown separately)");
const PQ = (await one(LEAD, "select create_expense_request($1,'compulsory','Jeep safari',null,300000,'transport','2027-02-04','equal',$2::jsonb) as id", [T, R([LEAD], [M1], [M2])])).id;
ok(await used() === 916667, "open (unconfirmed) proposals are not counted");
await as(LEAD, "select save_expense($1,null,'Fuel',170000,'transport','2027-02-05',null,$2,'equal','paid',$3::jsonb)", [T, LEAD, R([LEAD], [M1])]);
ok((await one(LEAD, "select budget_alert_level from trips where id = $1", [T])).budget_alert_level === 90, "₹10,866.67 of ₹12,000 (90.6%) → 90% alert");
await as(M1, "select respond_expense_request($1, true)", [PQ]);
await as(M2, "select respond_expense_request($1, true)", [PQ]);
await fails(LEAD, "select confirm_expense_request($1, $2, 'planned')", [PQ, LEAD], "confirming past the budget needs explicit approval", /OVER_BUDGET/);
ok(await used() === 1086667, "…and the refused confirmation changed nothing");
await as(LEAD, "select confirm_expense_request($1, $2, 'planned', true)", [PQ, LEAD]);
ok(await used() === 1386667, "confirmed-unpaid commitment counted once (₹13,866.67)");
ok((await one(LEAD, "select budget_alert_level from trips where id = $1", [T])).budget_alert_level === 100, "over budget → 100% alert");
const pe = (await one(LEAD, "select id from expenses where request_id = $1", [PQ])).id;
await as(LEAD, "select set_expense_status($1, 'paid')", [pe]);
ok(await used() === 1386667, "paying a commitment doesn't double-count it");
ok((await notes(LEAD, "budget")).map((n) => n.title).join("|").match(/75%.*90%.*reached/), "75 → 90 → 100 alerts each sent once, in order");
await as(LEAD, "select save_expense($1,null,'Snacks',1000,'food','2027-02-05',null,$2,'equal','paid',$3::jsonb)", [T, LEAD, R([LEAD])]);
ok((await notes(LEAD, "budget")).length === 3, "no duplicate alert for further spending at the same level");
await as(LEAD, "select set_trip_budget($1, 2000000, 300000, 'raised')", [T]);
const hist = (await as(M1, "select old_total, new_total, note from budget_history where trip_id = $1 order by created_at", [T])).rows;
ok(hist.length === 2 && Number(hist[1].old_total) === 1200000 && Number(hist[1].new_total) === 2000000, "budget change kept in history (old → new)");
ok((await one(LEAD, "select budget_alert_level from trips where id = $1", [T])).budget_alert_level === 0, "raising the budget resets the alert level");
await fails(LEAD, "select set_trip_budget($1, 0, null)", [T], "zero budget rejected", /more than zero/);

console.log("\n13. Leadership transfer");
await fails(LEAD, "select transfer_leadership($1, $2)", [T, OUT], "can't hand leadership to a non-member", /active member/);
await as(LEAD, "select transfer_leadership($1, $2, 'Manu knows the area')", [T, M1]);
ok((await one(M1, "select leader_id from trips where id = $1", [T])).leader_id === M1, "Manu is now Team Leader");
const ev = (await as(M2, "select * from leadership_events where trip_id = $1", [T])).rows;
ok(ev.length === 1 && ev[0].from_user === LEAD && ev[0].to_user === M1 && ev[0].changed_by === LEAD, "leadership change recorded (from, to, by)");
ok((await notes(M2, "leadership")).length === 1, "members notified of the new leader");
await fails(LEAD, "select set_trip_budget($1, 100, null)", [T], "previous leader lost budget rights", /Only the Team Leader/);
ok((await one(LEAD, "select role from trip_members where trip_id = $1 and user_id = $2", [T, LEAD])).role === "admin", "Trip Admin role is separate: Leela is still admin");
await as(LEAD, "select transfer_leadership($1, $2)", [T, LEAD]); // admin may reassign
ok((await one(M1, "select leader_id from trips where id = $1", [T])).leader_id === LEAD, "an admin can reassign the leader");

console.log("\n7. Private trip access restrictions");
ok((await as(OUT, "select * from list_public_trips()")).rows.length === 0, "private trips never appear in public discovery");
ok((await as(OUT, "select * from list_public_trips(p_trip_id => $1)", [T])).rows.length === 0, "a private trip can't be fetched by ID through the public API");
await fails(OUT, "select request_to_join($1)", [T], "can't request to join a private trip (looks like 'not found')", /not found/);
ok((await as(OUT, "select * from expense_requests where trip_id = $1", [T])).rows.length === 0, "outsiders can't read expense requests");
ok((await as(OUT, "select * from budget_history where trip_id = $1", [T])).rows.length === 0, "outsiders can't read budget history");
ok((await as(OUT, "select * from leadership_events")).rows.length === 0, "outsiders can't read leadership history");
await fails(null, "select * from list_public_trips()", [], "logged-out visitors can't call the API", /permission denied/);

console.log("\n8–11, 18. Public trips: discovery, open joining, approval, capacity, duplicates");
const PUB = (await one(P1, "select create_trip('Hampi heritage walk', 'Bengaluru', 'Hampi', '2027-03-10', '2027-03-12', 'INR') as id")).id;
await as(P1, "select update_trip_sharing($1,'public','open',3,'2027-03-01','Temples and ruins','heritage',16,'Comfortable walking shoes',true)", [PUB]);
await as(P1, "select set_trip_budget($1, 1500000, 500000)", [PUB]);
const PUB2 = (await one(P1, "select create_trip('Kumbh Mela visit', 'Delhi', 'Prayagraj', '2027-04-01', '2027-04-03', 'INR') as id")).id;
await as(P1, "select update_trip_sharing($1,'public','approval',null,null,'Pilgrimage to the Kumbh','religious_event',null,null,false)", [PUB2]);
const list = (await as(OUT, "select * from list_public_trips()")).rows;
ok(list.length === 2 && list.every((r) => r.id !== T), "discovery lists only trips marked public");
const hampi = list.find((r) => r.id === PUB);
ok(hampi.leader_name === "Pia" && hampi.spots_left === 2 && hampi.registration_open && Number(hampi.budget_per_person) === 500000, "shows leader, places left, registration and the budget the leader chose to show");
ok(list.find((r) => r.id === PUB2).budget_total === null, "budget hidden when the leader didn't choose to show it");
ok(!Object.keys(hampi).some((k) => /email|phone|invite/.test(k)) && !JSON.stringify(list).includes("@x.test"), "no emails, phone numbers or invite codes in listings");
ok((await as(OUT, "select * from list_public_trips('hampi')")).rows.length === 1, "search by destination");
ok((await as(OUT, "select * from list_public_trips(null, null, null, 'religious_event')")).rows.length === 1, "filter by category");
ok((await as(OUT, "select * from list_public_trips(null, '2027-03-20', '2027-04-30')")).rows.length === 1, "filter by dates");
ok((await as(OUT, "select * from list_public_trips(p_budget_max => 600000)")).rows.length === 1, "filter by budget (only trips showing a budget)");
await fails(P2, "select request_to_join($1)", [PUB], "joining requires accepting the listed requirements", /requirements/);
ok((await one(P2, "select request_to_join($1, null, true) as s", [PUB])).s === "joined", "open joining: P2 joins directly");
ok((await one(P2, "select count(*)::int n from trip_members where trip_id = $1 and user_id = $2 and status = 'active'", [PUB, P2])).n === 1, "P2 is an active member");
await fails(P2, "select request_to_join($1, null, true)", [PUB], "can't join twice", /already on this trip/);
ok((await notes(P1, "member_joined")).length === 1, "leader notified that someone joined");
ok(!JSON.stringify(await notes(P1, "member_joined")).includes("p2"), "notification never uses the email address for someone without a name");
ok((await one(P3, "select request_to_join($1, null, true) as s", [PUB])).s === "joined", "P3 joins → trip now full (3/3)");
ok((await as(OUT, "select * from list_public_trips(p_has_space => true)")).rows.every((r) => r.id !== PUB), "'has space' filter hides full trips");
ok((await one(OUT, "select request_to_join($1, 'happy to wait', true) as s", [PUB])).s === "waitlisted", "full trip → waitlist instead of joining");
await fails(OUT, "select request_to_join($1, null, true)", [PUB], "duplicate waitlist request rejected", /already asked/);
const pubCode = (await one(P1, "select invite_code from trips where id = $1", [PUB])).invite_code;
await fails(M1, "select join_trip($1)", [pubCode], "capacity also enforced for invite codes", /full/);
const wl = (await as(P1, "select id from trip_join_requests where trip_id = $1 and user_id = $2 and status = 'waitlisted'", [PUB, OUT])).rows[0];
await fails(P1, "select decide_join_request($1, true)", [wl.id], "approving past capacity is refused", /full/);
await as(P3, "select leave_trip($1)", [PUB]).catch(async () => { await db.query("update trip_members set status='left', left_at=now() where trip_id=$1 and user_id=$2", [PUB, P3]); });
await as(P1, "select decide_join_request($1, true)", [wl.id]);
ok((await one(OUT, "select count(*)::int n from trip_members where trip_id = $1 and user_id = $2 and status = 'active'", [PUB, OUT])).n === 1, "after a place frees up the leader approves the waitlisted person");

ok((await one(OUT, "select request_to_join($1, 'first pilgrimage') as s", [PUB2])).s === "pending", "approval mode → request is pending");
await fails(OUT, "select request_to_join($1)", [PUB2], "18. duplicate join request rejected", /already asked/);
await fails(OUT, "insert into trip_join_requests (trip_id, user_id) values ($1, $2)", [PUB2, M2], "direct INSERT of join requests blocked", /permission denied/);
ok((await one(OUT, "select my_status from list_public_trips(p_trip_id => $1)", [PUB2])).my_status === "pending", "listing shows my request status");
ok((await as(M2, "select * from trip_join_requests where trip_id = $1", [PUB2])).rows.length === 0, "other users can't see someone's join request");
ok((await notes(P1, "join_request")).length >= 1, "leader notified of join request");
const jr = (await as(P1, "select id from trip_join_requests where trip_id = $1 and status = 'pending'", [PUB2])).rows[0].id;
ok((await as(P1, "select requester_name from trip_join_requests where id = $1", [jr])).rows[0]?.requester_name === "Outsider", "leader sees the requester's name on the request");

await fails(OUT, "select decide_join_request($1, true)", [jr], "the requester can't approve themselves", /Only the Team Leader/);
await as(P1, "select decide_join_request($1, true, 'welcome')", [jr]);
ok((await one(OUT, "select count(*)::int n from trips where id = $1", [PUB2])).n === 1, "approved: the requester can now open the trip");
ok((await notes(OUT, "join_decision"))[0]?.title.includes("approved"), "requester notified of approval");
await fails(P1, "select decide_join_request($1, false)", [jr], "a request can't be decided twice", /already been answered/);
ok((await one(M3, "select request_to_join($1) as s", [PUB2])).s === "pending", "another user asks to join");
const jr2 = (await as(P1, "select id from trip_join_requests where trip_id = $1 and user_id = $2", [PUB2, M3])).rows[0].id;
ok((await as(P1, "select requester_name from trip_join_requests where id = $1", [jr2])).rows[0]?.requester_name === "Om", "leader sees the requester's name on the request");
ok((await as(P1, "select * from profiles where id = $1", [M3])).rows.length === 0, "…but can't read a stranger requester's profile/email");
await as(P1, "select decide_join_request($1, false, 'group is full of beginners already')", [jr2]);
ok((await notes(M3, "join_decision"))[0]?.title.includes("declined"), "requester notified of rejection");
await fails(M3, "select request_to_join($1)", [PUB2], "a rejected user can't spam new requests", /declined/);
ok((await as(M3, "select * from trips where id = $1", [PUB2])).rows.length === 0, "rejected user still can't read the trip");
const PUB3 = (await one(P1, "select create_trip('Closed reg', 'A', 'B', '2027-05-01', '2027-05-02', 'INR') as id")).id;
await as(P1, "select update_trip_sharing($1,'public','open',null,'2026-01-01',null,'other',null,null,false)", [PUB3]);
await fails(OUT, "select request_to_join($1)", [PUB3], "registration closing date enforced", /closed/);
await db.query("update trips set status = 'closed' where id = $1", [PUB3]);
ok((await as(OUT, "select * from list_public_trips(p_trip_id => $1)", [PUB3])).rows.length === 0, "closed trips disappear from discovery");
await fails(P1, "select update_trip_sharing($1,'public','open',1,null,null,null,null,null,false)", [PUB], "capacity can't go below current members", /Capacity/);
await fails(P1, "select update_trip_sharing($1,'public','open',null,null,null,'religion_only',null,null,false)", [PUB], "unknown trip category rejected", /check constraint|violates/);

console.log("\n16. Travel interests are private");
await as(M1, "select save_travel_preferences(array['mountains','pilgrimage'], array['char_dham','buddhist_circuit'], false)");
await as(M2, "select save_travel_preferences(null, null, false, true)");
const mine = await one(M1, "select * from user_preferences where user_id = $1", [M1]);
ok(mine.interests.includes("mountains") && mine.sacred_destinations.length === 2, "interests and sacred-destination choices saved");
ok((await one(M2, "select * from user_preferences where user_id = $1", [M2])).onboarding_done_at && (await one(M2, "select interests from user_preferences where user_id = $1", [M2])).interests.length === 0, "skipping onboarding saves nothing but remembers it was skipped");
ok((await as(LEAD, "select * from user_preferences where user_id = $1", [M1])).rows.length === 0, "trip-mates can't read someone's interests");
ok((await as(OUT, "select * from user_preferences")).rows.length === 0, "strangers can't read anyone's interests");
await fails(M1, "select save_travel_preferences(array['religion:hindu'], null)", [], "only listed interests are accepted (no religion field)", /Unknown interest/);
await as(M1, "select save_travel_preferences(array['beaches'], array['char_dham'], false)");
ok((await one(M1, "select sacred_destinations from user_preferences where user_id = $1", [M1])).sacred_destinations.length === 0, "sacred-destination picks cleared when pilgrimage is unselected");
await fails(M1, "update user_preferences set interests = '{}' where user_id = $1", [M2], "can't edit another user's preferences", /permission denied/);
await db.exec("reset role");
ok((await db.query("select count(*)::int n from information_schema.columns where table_schema='public' and table_name in ('profiles','user_preferences') and column_name ~ 'relig|caste|faith'")).rows[0].n === 0, "no column stores religion");

console.log("\n17. Notifications: read/unread, no duplicates, private");
const mn = (await as(M1, "select * from notifications order by created_at")).rows;
ok(mn.length > 0 && mn.every((n) => n.user_id === M1), "users see only their own notifications");
ok(mn.every((n) => n.read_at === null) && mn.every((n) => n.link?.startsWith("/")), "all unread, each with an in-app link");
await as(M1, "select mark_notifications_read(array[$1]::uuid[])", [mn[0].id]);
ok((await as(M1, "select count(*)::int n from notifications where read_at is null")).rows[0].n === mn.length - 1, "mark one as read");
ok((await one(M2, "select mark_notifications_read(array[$1]::uuid[]) as n", [mn[1].id])).n === 0, "can't mark someone else's notification read");
await as(M1, "select mark_notifications_read()");
ok((await as(M1, "select count(*)::int n from notifications where read_at is null")).rows[0].n === 0, "mark all as read");
await fails(M1, "insert into notifications (user_id, kind, title) values ($1, 'announcement', 'spam')", [M2], "users can't create notifications for others", /permission denied/);
await as(LEAD, "select insert_stop($1, (select id from stops where trip_id = $1 and kind='origin'), 'Mysuru')", [T]);
await as(LEAD, "select insert_stop($1, (select id from stops where trip_id = $1 and kind='origin'), 'Kushalnagar')", [T]);
ok((await notes(M2, "itinerary")).length === 1, "two itinerary edits in a row → one notification (no duplicates)");
ok((await notes(LEAD, "itinerary")).length === 0, "the person who changed it isn't notified");
await as(LEAD, "select post_announcement($1, 'Meet at Majestic 6 AM')", [T]);
ok((await notes(M3, "announcement")).length === 1 && (await as(M3, "select * from trip_announcements where trip_id = $1", [T])).rows.length === 1, "announcement posted and members notified");

console.log("\n20. Regression: balances & settlement still zero-sum");
const bals = (await as(LEAD, "select * from get_trip_balances($1)", [T])).rows;
ok(bals.reduce((s, b) => s + Number(b.net), 0) === 0, "trip nets sum to zero with request-confirmed expenses included");
const exps = (await as(LEAD, "select e.id, e.amount, sum(s.share_amount)::bigint total from expenses e join expense_splits s on s.expense_id = e.id where e.trip_id = $1 group by e.id", [T])).rows;
ok(exps.every((e) => Number(e.amount) === Number(e.total)), "every expense's shares add up to its amount");

console.log("\nMigration 8: trip cover photo");
await db.exec(readFileSync(join(MIG_DIR, "20261208000008_trip_cover.sql"), "utf8")); // re-runnable
await as(LEAD, "update trips set cover_photo = 'kerala' where id = $1", [T]);
ok((await one(M1, "select cover_photo from trips where id = $1", [T])).cover_photo === "kerala", "an admin can set the cover; members can read it");
const before = (await one(LEAD, "select cover_photo from trips where id = $1", [T])).cover_photo;
await as(M1, "update trips set cover_photo = 'goa' where id = $1", [T]);
ok((await one(LEAD, "select cover_photo from trips where id = $1", [T])).cover_photo === before, "a normal member's UPDATE changes nothing (RLS: admins only)");
await fails(LEAD, "update trips set cover_photo = 'https://evil.example/x.png' where id = $1", [T], "only a short photo key is accepted, never a URL", /trips_cover_photo_format/);
await as(LEAD, "update trips set cover_photo = null where id = $1", [T]);
ok((await one(LEAD, "select cover_photo from trips where id = $1", [T])).cover_photo === null, "cover can be reset to automatic");
await as(P1, "update trips set cover_photo = 'hampi' where id = $1", [PUB]);
const covers = (await as(OUT, "select * from public_trip_covers($1::uuid[])", [[PUB, T]])).rows;
ok(covers.length === 1 && covers[0].trip_id === PUB && covers[0].cover_photo === "hampi", "public_trip_covers returns public trips' covers only, never private ones");
await fails(null, "select * from public_trip_covers($1::uuid[])", [[PUB]], "logged-out callers can't use public_trip_covers", /permission denied/);

console.log("\nSecurity");
await db.exec("reset role");
const noRls = (await db.query("select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity")).rows;
ok(noRls.length === 0, "every table has RLS");
const writes = (await db.query("select distinct table_name from information_schema.role_table_grants where table_schema='public' and grantee in ('authenticated','anon') and privilege_type in ('INSERT','UPDATE','DELETE') and table_name in ('notifications','leadership_events','trip_join_requests','budget_history','expense_requests','expense_request_responses','trip_announcements','user_preferences')")).rows;
ok(writes.length === 0, `new tables are written only through checked functions${writes.length ? ": " + JSON.stringify(writes) : ""}`);
const internal = (await db.query("select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like '\\_%' and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute')) and p.proname in ('_notify','_notify_members','_notify_managers','_budget_check','_budget_used')")).rows;
ok(internal.length === 0, `internal helpers (e.g. _notify) can't be called by users${internal.length ? ": " + internal.map((r) => r.proname) : ""}`);
const noPath = (await db.query("select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig,'{}')) c where c like 'search_path=%')")).rows;
ok(noPath.length === 0, "every SECURITY DEFINER function pins search_path");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
