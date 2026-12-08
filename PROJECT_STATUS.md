# ROAMERS — Project Status

_Last updated: 8 Dec 2026 · Phases 1–8, visual redesign, ROAMERS rebrand (in progress), final compliance audit; live Supabase still to be connected; NOT deployed_

## Real Supabase verification (8 Dec 2026)

- **Connected:** `.env.local` has the real project URL + publishable key (format checks pass, no secret key, ignored by Git). All 17 tables and the migration-8 function exist; anonymous reads are refused; sign-in answers (`invalid_credentials` for a made-up account); no Supabase errors in browser or server logs.
- **Signed-in workflows: BLOCKED** because Supabase's **Confirm email** is ON. The real-project test refuses to create accounts while it's on (confirmation emails to test addresses would bounce, which can get a project's email sending restricted). Nothing has been written to the real database.
- **Ready to run:** `node --env-file=.env.local tests/real-supabase/journey.mjs` (with `npm run dev` running). It covers 12 workflows with labelled test accounts (`roamers-e2e-<run>-…@example.test`, names "… Test") and one private trip "ROAMERS TEST <run> Konkan". Validated on the local stand-in: 51/51 checks, 3 runs after fixes.
- **Cleanup:** `tests/real-supabase/cleanup.sql` (run in Supabase → SQL Editor). One transaction; refuses and deletes nothing if real data is mixed in. Proven on local Postgres by `node tests/real-supabase/cleanup.test.mjs` (19/19).
- **Fixed:** `npm run preview:local` now overrides `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` too, so the stand-in build can never pick up the real key from `.env.local` (verified: the build contains neither the real host nor the key).

## Final compliance audit (8 Dec 2026)

Audited against the requirements as quoted in the build prompts (the original PS document itself is not in this folder, so section numbers couldn't be checked line by line).

**Results, local stand-in (real Postgres in memory with the same migrations, RLS and API; NOT real Supabase):**
unit 54/54 (route 5, money 20, settlement 13, analytics 9, budget 7) · database 224/224 + group 148/148 · E2E journeys 61/61 + 58/58 (4 real accounts) · demo UI suites 27 + 47 + 44 + 24 + crawl 34 · `tsc`, `eslint`, `next build` clean · no secret key or stand-in URL in the production build.

**Gaps found (not fixed: they'd need new features):**
- **Simultaneous edits:** every write is one database transaction that locks the trip row, so concurrent writes are applied one at a time and shares/route legs can't be corrupted. But two people editing *the same* expense or stop: the last save wins, with no "someone else changed this" warning. True concurrency is not tested (the test database has a single connection).
- **No realtime:** other members' changes appear on refresh/navigation.
- **Real Supabase:** never connected or tested (no `.env.local`).

**Fixed in the audit:** added an app-wide error page (`src/app/(app)/error.tsx`) with a Try again button instead of a raw crash, and a branded 404 page (`src/app/not-found.tsx`).

## TL;DR

> **New in Phase 8 (group travel):** Team Leader, compulsory/optional expense requests with consent, private/public trips with Explore and join requests, trip budgets with alerts, private travel interests, and in-app notifications. See **"Phase 8: group travel"** just below. All of it is connected end to end (database → permissions → server actions → pages) and tested on the local stand-in. Like everything else, it is **not yet tested on a real Supabase project**.


- **Every feature in the problem statement is implemented** (checklist below).
- **No real Supabase project is connected yet** (there's no `.env.local`). That is the only blocker, and only you can create the project and keys.
- To test the whole product anyway, there's a **local test stand-in for Supabase**: real Postgres in memory (PGlite) with all 8 migrations and their security rules, behind the same HTTP API the app uses.
  - The real app (sign-up, real trips, 4 different accounts, one on a phone) passed **61/61** end-to-end checks against it, twice.
  - This proves the app, its server actions and the database rules work together. It does **not** prove your Supabase project is configured correctly; that's the smoke test in section 1.
- You can use it yourself: **`npm run preview:local`** → <http://localhost:3200>. A purple banner on every page says it's a temporary local database, and everything is erased when you stop it.

### Phase 8: group travel (8 Dec)

New migration: **`supabase/migrations/20261208000007_group_travel.sql`** (run it after the other six; it's safe to run twice). It reuses `trips`, `trip_members` and `expenses` (new columns) and adds only what didn't exist: `expense_requests` + `expense_request_responses`, `trip_join_requests`, `leadership_events`, `budget_history`, `trip_announcements`, `notifications` and `user_preferences`. Clients can only *read* these (through RLS). Every write goes through a checked database function that verifies the role, membership, amounts and participant list server-side.

| # | Feature | Status | What exists / what's missing |
| --- | --- | --- | --- |
| 1A | Compulsory expenses | ✅ Complete, verified | Leader proposes, selects people, equal or exact split; members are notified and must **accept** before they're charged (nothing is imposed on existing members). Confirming creates a normal expense (same split, balance and settlement logic) with *only* the accepted shares, labelled "Compulsory". It's shown in its own section and locked against edits. |
| 1B | Optional expenses | ✅ Complete, verified | Title, description, amount, category, recipients, deadline, equal or exact split. Each person sees their share with Accept / Decline / pending. The leader sees every response and confirms. Pending and declined people are never charged, and the confirmed shares are frozen (a database trigger refuses edits). Deadlines and cancellation are enforced in the database. Open proposals never touch spending, balances or settlement. A "paid by" booking record is shown separately from contributions. |
| 2 | Private / public trips | ✅ Complete, verified | Existing and new trips are **private** by default. Public trips: open joining or approval, capacity (enforced for *every* way of joining, including invite codes), registration closing date, full / closed status, waitlist when full, no duplicate requests, rejected users can't re-request. Discovery returns only public, active trips, with no emails, phones, member list or invite code. A private trip ID gives 404 / "not found". |
| 3 | Team Leader | ✅ Complete, verified · ⚠️ one gap | Creator becomes the leader. Shown in the header, Overview and Members; "Team Leader" and "Admin" are separate badges. Transfer to any active member (by the leader, or by an admin if the leader has left), with history and notifications. Leader-only rights are checked in the database. **Gap:** you can't pick another leader *while creating* a trip, because nobody else is a member yet. The create form explains the safe flow instead: invite them, then transfer leadership on the Members page. |
| 4 | Budget | ✅ Complete, verified | Total plus optional per-person budget (in the trip currency), at creation or in Settings. Budget card: total, paid, committed-but-unpaid, remaining, % used, and planned shown separately. No double counting: paying a commitment moves it from committed to paid. Alerts at 75 / 90 / 100 % go to leader and admins, once per level. Budget history is kept. Warnings appear before adding a paid expense or confirming a request that would go over; the leader can proceed explicitly. |
| 5 | Travel interests | ✅ Complete, verified | Optional step after sign-up (Skip works), editable at **Travel interests** in the account menu. Pilgrimage shows *destinations* from many traditions; religion is never asked or stored. Preferences are readable only by their owner and are never shown publicly (there's no "share" switch yet, so they stay private). No recommendations yet, by design. |
| 6 | Eligibility rules | ✅ Complete, verified | Minimum age, requirements text (fitness, equipment, documents), capacity and deadline. All are visible before joining, and the person must tick "I've read the requirements" (enforced in the database). Categories include Pilgrimage, Religious event, Heritage and Cultural as *labels*; there is no religion-based filtering or verification. **Note:** minimum age is self-declared through that checkbox; there's no ID or age verification. |
| 7 | Notifications | ✅ Complete, verified | Notification centre (`/notifications`), unread count in the account menu, read/unread, timestamps, and click-to-open (marks it read, then opens the trip / request / members page). Covers expense requests, responses, confirmations and cancellations; join requests and decisions; itinerary changes (at most 1 per member per trip per hour); leadership changes; budget alerts; announcements. Duplicates are prevented by a unique key. Updates appear on refresh (no realtime). |
| 8 | Dashboard & Explore | ✅ Complete, verified | Dashboard: "Needs your attention" (expense requests waiting on you, join requests for trips you lead, budget alerts), My trips with upcoming/past, an Explore card and your interests. `/explore`: search (destination / origin / name), dates, category, "has space", max budget (only for trips that show a budget). |
| 9 | Database, security, migrations | ✅ Complete, verified | See the migration above. 142 database tests include RLS on every new table, no direct writes, internal helpers not callable, pinned `search_path`, private-trip isolation, one-person-one-response, and leaders never seeing a requester's email. |
| 10 | Testing | ✅ | `npm run test:group` 142/142 · `npm run test:budget` 7/7 · `npm run test:e2e:group` 58/58 (4 accounts, one on a phone) · all earlier suites still pass (see section 4). |

**Known limitations of Phase 8 (honest list):**
- **Not tested on real Supabase**, only on the local stand-in (as with everything else).
- When a request is confirmed, the expense goes through the normal late-joiner rule. If someone who accepted joined the trip *after* the expense date, confirmation fails unless the leader is also an admin (by default, the creator is both).
- Explore's budget filter compares one number (per-person if set, otherwise the total), and the search is simple text matching. Trips aren't recommended from your interests yet (as requested).
- Notifications appear on refresh. The unread badge shows in the account menu (sidebar / phone menu) and the phone tab bar has an "Alerts" tab, but the tab doesn't show a count.
- Approving someone from the waitlist is manual (nobody is promoted automatically when a place frees up).
- There's no visual demo of the Phase-8 features in `/demo` (the demo is the original Rajasthan trip). To see them, use `npm run preview:local`.

### Requirement checklist (final audit, 8 Dec)

"Verified" = checked by automated tests: database tests on real Postgres, and browser tests of the real app against the local stand-in and of the demo. "Live Supabase" = still to be confirmed on your own project.

| # | Requirement | Status | How it was verified |
| --- | --- | --- | --- |
| 1 | Trip creation: name, origin, destination, dates, base currency | ✅ Complete and verified | E2E: create-trip form (empty form blocked), DB tests |
| 2 | Shareable invite link / join code | ✅ Complete and verified | E2E: link shown on Overview and Members; invalid code rejected |
| 3 | Join an existing trip at any time | ✅ Complete and verified | E2E: Bala and Chitra join via the link (Chitra days later). Closed trips can't be joined (by design). |
| 4 | Join timestamps recorded | ✅ Complete and verified | E2E Members page; DB tests |
| 5 | Mark members as left | ✅ Complete and verified | E2E: admin marks Chitra as left → "Former members", history kept, she loses access |
| 6 | Admin and member roles | ✅ Complete and verified | E2E: member has no close button; DB: admin-only functions refuse members |
| 7 | Multiple intermediate stops | ✅ Complete and verified | E2E: 3 stops between Mumbai and Goa |
| 8 | Insert, edit, delete, reorder stops | ✅ Complete and verified | E2E: insert in between, refresh, second account sees the same; DB + demo UI tests: edit, delete, reorder |
| 9 | Travel mode per leg | ✅ Complete and verified | E2E: change to Train, persists; DB: all 8 modes |
| 10 | Arrival/departure dates and times, duration, notes | ✅ Complete and verified | Demo UI tests (stay length, travel time, notes, "arrives before it departs" warning); DB tests |
| 11 | Add and edit expenses | ✅ Complete and verified | E2E: add; demo UI + DB: edit and delete with confirmation |
| 12 | Equal and exact splits | ✅ Complete and verified | E2E: ₹999.99 → ₹500.00 + ₹499.99; exact ₹1,000 + ₹500 |
| 13 | Planned / fixed expenses | ✅ Complete and verified | E2E: ₹6,000 villa listed but excluded from balances and actual spend |
| 14 | Late-joiner and early-leaver rules | ✅ Complete and verified | E2E: member can't add Chitra to an expense before she joined; she's excluded after leaving. Admin override tested in DB. |
| 15 | Live balances | ✅ Complete and verified | E2E: −₹600.01 / +₹400.01 / +₹200, sums to zero, database and app agree |
| 16 | Settlement plan and payment status | ✅ Complete and verified | E2E: 2 transfers; receiver marks one settled; the other account sees it; expenses unchanged |
| 17 | Total trip expenditure | ✅ Complete and verified | E2E: ₹2,799.99 on Balances and Analytics |
| 18 | Per-person spending analysis | ✅ Complete and verified | E2E: Members page and Analytics (paid / consumed / net, chart) |
| 19 | Category-wise charts | ✅ Complete and verified | E2E + demo: donut with one slice per category, percentages total 100 |
| 20 | Day-wise spending chart | ✅ Complete and verified | E2E: bars on 6, 7 and 9 Dec match the expense dates |
| 21 | Responsive UI; loading / empty / error states | ✅ Complete and verified | Every real and demo page checked at 390px (no horizontal overflow); skeletons, empty states, error messages |
| 22 | Data persistence and multi-user access | ✅ Verified against the local stand-in · ⏳ **Blocked by configuration** for live Supabase | E2E: refresh keeps data; 4 accounts see shared data; an outsider gets 404 |

**Partially implemented:** none of the 22. **Missing:** none. **Blocked by configuration:** live Supabase confirmation (items 2–22 on your own project) and deployment.

### Before deployment: what remains

| Status | Item |
| --- | --- |
| ✅ Complete | All product features, README, automated tests. |
| ⛔ Blocked on you | **Connect Supabase:** create the project, run the **8** migrations, add `.env.local` (section 1). |
| ⏳ After that | Run the 17-step smoke test (section 1, step 6) with two or three accounts, ideally once on a phone. |
| ⏳ Deploy (when you're happy with the review) | Push to GitHub, import into Vercel, add the 3 environment variables, add the Vercel URL to Supabase's Site URL and Redirect URLs, then repeat steps 1–4 of the smoke test on the live URL. |
| ➖ Not planned for submission | Multi-currency expenses, realtime sync, password reset, map view (see section 5). |

### How to start the app

```bash
cd ~/tripsplit
npm install                # once
npm run dev                # http://localhost:3000. Without .env.local: landing, demo trip, setup page
npm run preview:local      # http://localhost:3200. The REAL app on a temporary local test database:
                           # sign up with any made-up email, use several browsers/incognito windows for
                           # several people. Not Supabase; erased on Ctrl+C. Takes ~1 minute to build.
```

Once Supabase is connected (section 1), `npm run dev` gives the real app with your real database.

---

## 1. Connect Supabase (≈10 minutes, no coding)

### Step 1: Create the project
1. Go to <https://supabase.com> and sign up (free).
2. Click **New project**. Pick any name (e.g. `tripsplit`), set a database password (save it somewhere), choose the region closest to you, and click **Create new project**. Wait about 2 minutes.

### Step 2: Create the tables
1. In your project, open **SQL Editor** (left sidebar) → **New query**.
2. Open `supabase/migrations/20261207000001_core_schema.sql` from this folder, copy **all** of it, paste it into the editor, and click **Run**. You should see "Success. No rows returned".
3. Repeat with `20261207000002_security.sql`.
4. Repeat with `20261207000003_itinerary_rpcs.sql`.
5. Repeat with `20261207000004_route_planner.sql`.
6. Repeat with `20261207000005_expenses.sql`.
7. Repeat with `20261207000006_settlements.sql`.
8. Repeat with `20261208000007_group_travel.sql` (group travel: Team Leader, public trips, expense requests, budget, notifications, interests).
9. Repeat with `20261208000008_trip_cover.sql` (chosen trip cover photos).

Run them **in that order**. Files 1–3 should be run once each; running them twice gives "already exists" errors, which are harmless but mean the file was already applied. Files 4–8 are safe to run again. If you already ran the earlier files, just run the ones you haven't (e.g. only file 6).

### Step 3: Copy your keys into the app
1. In Supabase, open **Project Settings → API** (or **Connect** at the top).
2. In this project folder, make a copy of `.env.example` named `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
3. Open `.env.local` and replace the two placeholder values:
   - `NEXT_PUBLIC_SUPABASE_URL` → the **Project URL** (looks like `https://abcdefgh.supabase.co`)
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` → the **publishable** key (`sb_publishable_…`, under Project Settings → API Keys). Older projects: use `NEXT_PUBLIC_SUPABASE_ANON_KEY` with the legacy **anon** key (`eyJ…`) instead. Either works.
4. **Never** paste the `service_role` / secret key anywhere in this app. It isn't needed.

### Step 4: Auth settings
In Supabase open **Authentication → URL Configuration**:
- **Site URL:** `http://localhost:3000`
- **Redirect URLs:** add `http://localhost:3000/auth/callback`

**Email confirmation.** By default Supabase emails a confirmation link to every new account, and its built-in mailer only sends a few emails per hour. For a hackathon demo you can turn it off: **Authentication → Sign In / Providers → Email → disable "Confirm email"**. New accounts can then log in immediately.

### Step 5: Restart the app
Stop the dev server (Ctrl+C in its terminal) and start it again so it picks up `.env.local`:
```bash
npm run dev
```
The sidebar should now show **Log in / Sign up** instead of "Database not connected".

### Step 6: Smoke test (please do this, then tell me the result)
1. Sign up as person A → you land on an empty dashboard.
2. **Create new trip** → you're taken to the trip, shown as **Admin**.
3. In **Overview**, click **Copy link**.
4. Open a private/incognito window, paste the link, sign up as person B, and click **Join this trip**.
5. As A, open **Members**: B is listed with an exact join time. Use **⋯ → Mark as left**: B moves to "Former members" with a leave time.
6. As B, refresh: the trip is gone from B's dashboard and its URL shows 404.
7. As A, open **Itinerary**. The route shows the trip's origin → destination. Use **Add stop here** to insert stops, change a travel mode, reorder and delete a stop. Refresh the page: everything should still be there.
8. As B (re-join with the link first), open **Itinerary**: B sees exactly the same route.
9. As A, open **Expenses** → **Add expense**: ₹100, split equally between A and B. Expect ₹50 each. Add another for ₹100 between A, B and a third person if you have one: expect ₹33.34 / ₹33.33 / ₹33.33.
10. Add a **Planned** expense (e.g. a hotel), then click **Mark as paid**. "Planned" goes down and "Total spent" goes up by the same amount; there's still one entry.
11. Late joiner: with a third account C, join the trip *now*. As A, add an expense dated *yesterday*: C is unticked and shown as "Joined … after this date". As B (not an admin), C can't be ticked at all; as A (admin), C can be ticked and is marked "Admin override".
12. Refresh the page and log in as B: B sees the same expenses and shares.
13. Open **Balances**: everyone's paid, consumed and net balance; the "Total" row of the breakdown shows net = ₹0 ("Sums to zero ✓"). Planned expenses are listed separately.
14. Open **Settlement**: payment cards like "B pays A ₹X". As A (admin), click **Mark as settled** → Outstanding drops by exactly that amount and the payment appears under "Payments marked as settled". The Expenses tab is unchanged.
15. As A, **Review and close** → check the totals and proposed settlement → **Close trip**. As B, try to add an expense: it's refused. As A, **Reopen trip** with a reason; both events appear in "Trip history".
16. Open **Analytics**: "Actual spend" equals the Balances page's trip expenditure; "Planned" shows only planned expenses; the donut, day-by-day and paid-vs-consumed charts show your expenses on the right dates. Add or edit a paid expense, refresh: the numbers move by exactly that amount.
17. Open **Members**: each person shows role, joined time (and left time for former members) and the same paid / consumed / net as Balances. **Copy link** and **Copy code** work.

### Deploying to Vercel (later)
Add the same two variables in **Vercel → Project → Settings → Environment Variables**, plus
`NEXT_PUBLIC_SITE_URL=https://<your-app>.vercel.app`. In Supabase, add
`https://<your-app>.vercel.app/auth/callback` to Redirect URLs and set it as the Site URL.

---

## 2. Environment variables

| Name | Required | Where it's used | Notes |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Browser + server | Project URL. Public by design. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Browser + server | Public anon key. Safe to expose: RLS protects the data. |
| `NEXT_PUBLIC_SITE_URL` | Production only | Sign-up email links | Defaults to the request's host. |

Without the first two, the app runs in **demo mode**: protected pages redirect to `/setup`, and nothing is saved anywhere.
Placeholder values copied straight from `.env.example` count as "not configured".

---

## 3. What was built in Phase 2

### Database (`supabase/migrations/`)
- **profiles**: one per user, created automatically on sign-up (trigger on `auth.users`).
- **trips**: name, origin, destination, dates, `base_currency`, unique `invite_code`, `created_by`, `status` (`active`/`closed`), timestamps. Checks: end ≥ start, ISO currency code.
- **trip_members**: `role` (`admin`/`member`), `joined_at`, `left_at`, `status` (`active`/`left`). Each membership period is its own row, so leaving and re-joining keeps full history. A partial unique index allows only one *active* membership per person per trip.
- **stops**: ordered by `position` (unique per trip, deferrable so reordering is atomic), arrival/departure, `duration`, notes.
- **route_legs**: `travel_mode` between two stops. Composite foreign keys guarantee both stops belong to the same trip.
- Indexes on all foreign keys and lookup columns; `updated_at` triggers.

### Security (`20261207000002_security.sql`)
- RLS is enabled on every table. Anonymous users have no access at all.
- **Only active members can read a trip**, its roster, stops and route. A guessed trip ID returns nothing; the app shows a 404.
- **Itinerary:** active members can edit it while the trip is open; closed trips are read-only.
- **Trip settings:** admins only. Column-level grants stop anyone, admins included, from changing `invite_code` or `created_by` directly.
- **Membership:** clients cannot insert or update `trip_members` at all. Joining, leaving, role changes and "mark as left" go through `SECURITY DEFINER` functions that check permissions:
  - `create_trip`: creates the trip and makes the caller its admin, atomically.
  - `get_invite_preview`, `join_trip`: require a valid code for an active trip. Codes are 10 characters from a 31-letter alphabet (~8×10¹⁴ combinations, cryptographically random). `join_trip` records `joined_at`.
  - `mark_member_left`, `set_member_role`, `regenerate_invite_code`: admin only.
  - `leave_trip`: a member leaves on their own.
  - A trip can never lose its last admin. A row lock prevents two admins removing each other at the same moment.
- **No recursive policies:** policies call `is_trip_member()` / `is_trip_admin()` helpers, which read `trip_members` with definer rights instead of through RLS.

### App
- `src/proxy.ts` + `src/lib/supabase/proxy.ts`: refresh the session cookie on every request; redirect logged-out users away from `/dashboard`, `/trips/*` and `/join/*`; redirect logged-in users away from `/login` and `/signup`.
- `src/lib/supabase/{client,server,config,database.types}.ts`: typed Supabase clients (anon key only).
- `src/lib/auth.ts`: `getCurrentUser()` (verified with Supabase Auth, not just the cookie) and `requireUser()`. Every protected page checks again on the server.
- `src/lib/actions/`: server actions for auth, trips, membership and itinerary, with friendly error messages.
- `src/lib/data/queries.ts`: dashboard and trip queries. They all run as the user, so RLS applies.
- Pages:
  - `/login`, `/signup`, `/auth/callback` (email confirmation)
  - `/dashboard`: your real trips only. The demo is shown separately and clearly labelled.
  - `/trips/new`
  - `/trips/[id]`: Overview with invite panel and links to every money screen; Itinerary; Expenses; Balances; Settlement (incl. closing/reopening); Analytics; Members; Settings (admins only).
  - `/join` (enter a code) and `/join/[code]` (shareable link with a trip preview)
  - `/demo/*`: the sample Rajasthan trip (public, read-only, never stored)
  - `/setup`: instructions shown when the database isn't connected

---

### Route planner (`/trips/[id]/itinerary`, plus the demo at `/demo/itinerary`)
- **Model:** reuses the existing `stops` and `route_legs` tables; no new tables. Migration `20261207000004_route_planner.sql` adds:
  - `stops.kind` (`origin` / `stop` / `destination`) and `stops.location`. The trip's origin is always the first stop and its destination the last; the database allows exactly one of each per trip.
  - `stops.duration`, now calculated by the database from arrival → departure.
  - Unique constraints so each stop has at most one outgoing and one incoming leg.
- **Every structural change is a single transaction** (`insert_stop`, `update_stop`, `delete_stop`, `reorder_stops`). Each one locks the trip, makes the change, renumbers positions and rebuilds the legs, so every consecutive pair of stops has exactly one leg and there are no orphans. Clients can no longer insert or delete stops or legs directly; the only direct write allowed is changing a leg's `travel_mode`.
- **Travel modes when the route changes:**
  - Inserting a stop: both new legs take the mode of the leg it split (e.g. Jaipur → Pushkar by cab becomes Jaipur → Ajmer → Pushkar, both by cab).
  - Deleting a stop: its neighbours are joined using the mode of the leg arriving at it.
  - Reordering: modes stay with their position in the route.
- **Endpoints:**
  - The origin and destination can't be deleted or moved.
  - Any member can edit their times, location and notes.
  - Only admins can rename them, and renaming updates the trip's origin/destination (changing them in trip Settings renames the stops too).
  - New trips start with an origin → destination route. Trips created before this migration are upgraded automatically.
- **UI:**
  - Journey summary strip.
  - Vertical timeline with distinct origin, numbered stop and destination nodes.
  - Each stop shows its name, location, arrival, departure, length of stay and notes.
  - A travel-mode picker with icons on every leg: Car/Cab, Bus, Train, Flight, Bike/Two-wheeler, Walking.
  - An **Add stop here** button on every leg.
  - Add/edit dialogs and a confirmation before deleting.
  - Move up/down buttons plus drag-and-drop (desktop).
  - Saving indicators and plain-language errors.
  - A warning when a leg arrives before it departs.
  - Mobile layout.
- **Permissions:** active members can edit an open trip's route; closed trips are read-only.
- **If migration 4 hasn't been run,** the itinerary page says so and names the file to run, instead of failing.
- **Demo:** Delhi → Jaipur (Train) → Pushkar (Cab) → Udaipur (Bus).
  - It uses the same planner and the same route rules (`src/lib/route.ts`, which mirrors the SQL) in memory.
  - It's clearly labelled "not saved" and has a Reset button.
  - Refreshing restores the original route. Nothing is ever sent to Supabase.

### Expenses & smart splitting (`/trips/[id]/expenses`, plus the demo at `/demo/expenses`)

**Database: migration `20261207000005_expenses.sql`** (no expense tables existed before; nothing duplicated)
- `trips.time_zone` (default `Asia/Kolkata`; admins can change it in Settings). Expense dates and times are in this zone, so they can be compared with members' exact join and leave times.
- `expenses`: id, trip_id, title, `amount` (**bigint, integer paise**), currency (copied from the trip), category (stay / food / transport / activities / shopping / other), `expense_date`, optional `expense_time`, `paid_by`, `split_type` (equal / exact), `status` (planned / paid), `paid_at`, notes, `created_by`, `created_at`, `updated_at`.
- `expense_splits`: one row per participant: expense_id, user_id, `share_amount` (**bigint, paise**, must be > 0), `explicitly_included`, created_at. The primary key (expense_id, user_id) means nobody can appear twice. Splits are tied to their expense *and its trip* by a composite foreign key.
- Constraints and indexes: checks on every field, positive amounts with a ₹100 crore ceiling, and indexes on trip + date, payer, creator and participant. People with expense history can't be hard-deleted (`on delete restrict`), so history is never lost.
- **Shares always add up exactly:** a deferred check runs at commit time and rejects any expense whose shares don't sum to its amount, whoever wrote the rows.
- **All writes go through three transactional functions:** `save_expense` (create or edit, including all splits), `set_expense_status` (planned ↔ paid) and `delete_expense`. Clients can only *read* the tables. Either the whole expense with all its splits is saved, or nothing is.
- **Permissions, enforced in the database:**
  - Only active members of an open trip can read or add expenses.
  - Only the person who added an expense, its payer or a trip admin can edit, mark paid or delete it.
  - **Only admins can include someone outside their membership dates.** This is checked in SQL, not just hidden in the UI.
  - Closed trips are read-only.

**Late joiners and early leavers**
- Join and leave times are the exact `joined_at` / `left_at` timestamps already recorded on `trip_members` (one row per membership period, so leaving and rejoining works).
- An expense *with a time* includes someone only if `joined_at ≤ that moment < left_at`. An expense *with only a date* counts the joining day and the leaving day.
- By default the form only ticks people who were on the trip at that date and time. Others are shown with the reason, e.g. "Joined 7 Dec, 10:00 am, after this date".
- A regular member can't tick them, and the database refuses it too. An admin can; that share is stored with `explicitly_included = true` and shown with a shield marker.
- **Saved splits never change on their own.** Joining, leaving or rejoining doesn't touch existing expense rows. An early leaver stays responsible for what they shared before leaving.
  - If someone later leaves before the date of an expense they're still on (for example a pre-booked hotel), the expense shows a warning instead of being silently changed.
  - Editing an expense without changing its date keeps its existing participants. Moving it to a new date re-checks everyone.

**Planned vs paid**
- Planned expenses (hotel bookings, cab bookings, rentals, tickets) can be dated in the future, with exactly the people responsible.
- They have a dashed amber card and their own total, and they're left out of balances.
- **Mark as paid** changes the status on the *same row*: the amount moves from "Planned" to "Total spent" and can't be counted twice. **Unmark paid** reverses it.

**Calculation engine: `src/lib/expenses/engine.ts`** (pure TypeScript, deterministic, no floating-point money, no AI)
- Amounts are parsed from text straight into integer paise (`"0.29"` → 29, never 28.999…). Zero, negative, too many decimals, junk and over-large amounts are rejected.
- **Equal split:**
  - Everyone gets `floor(total ÷ n)`, and the leftover paise (fewer than n) go one each to the payer first, then to the others in id order.
  - The shares always add up exactly, and nobody gets a zero share.
  - The SQL function uses the identical rule; a test compares 18 splits from the database and the engine.
- **Exact split:** every share must be more than zero and the shares must add up *exactly* to the total, otherwise nothing is saved. The form shows "₹10 left to assign" or "Adds up ✓" as you type.
- **Balances:** paid − own share, from the *stored* shares of paid expenses only. A payer's own share is never treated as owed to themselves.
- **Settlement:** fewest payments, with ties broken deterministically. Balances always sum to exactly ₹0.00.
- The demo trip's Overview, Balances, Settlement and Members tabs now use this engine too, replacing the old floating-point calculations.

**UI**
- Summary tiles: total spent, planned, number of expenses, your share.
- Filters: status, category, date and payer, with the filtered total shown.
- Expenses grouped by date with "Day N" and per-day totals.
- Each card shows the category icon, title, time, split type, who paid ("Riya paid · gets back ₹1,600 from the others"), and every person's share to the paisa.
- Quick **Add expense** and **Planned** buttons.
- Add/edit dialog:
  - Paid/planned switch, category picker, date and optional time, and payer.
  - Equal/exact switch with "Fill equally".
  - A participant list with live shares and the reason anyone is excluded.
- Delete confirmation, saving spinners, plain-language errors, empty and "no matches" states, and a phone layout.
- **Demo:** Aman, Riya and Karan from Day 1; Neha joins on Day 4 (7 Dec, 10:00); Karan leaves on Day 7 (10 Dec, 08:00).
  - Riya's ₹2,400 Day-2 dinner is split between the original three.
  - The Day-4 scooter rental is split between all four.
  - The pre-booked hotel and flights are planned.
  - An **Acting as** switch lets you try the member and admin rules. Nothing is saved, and Reset or refresh restores it.
- **If migration 5 hasn't been run,** the Expenses page says exactly which file to run instead of failing.

### Balances, settlement and trip closure (`/trips/[id]/balances`, `/trips/[id]/settlement`, plus the demo)

**Balance calculation** (`src/lib/settlement/engine.ts`, built on the expense engine)
- For each member: **paid** = total of the PAID expenses they paid for; **consumed** = total of their own saved shares of PAID expenses; **net = paid − consumed**. Positive gets money back, negative owes, zero is settled.
- Only `status = 'paid'` expenses count. Planned ones are shown separately ("Planned (not included)").
- Only the **saved** `expense_splits` rows are used, never recomputed. So late joiners aren't charged for earlier expenses, early leavers aren't charged for later ones, admin overrides are respected, and history never changes. Members who have left still appear with what they owe or are owed.
- A payer's own share is part of what they "consumed", so it's never counted as money owed to themselves (Riya pays ₹2,400 and consumes ₹800 → +₹1,600).
- **Integer paise only.** Amounts are integers end to end; formatting to ₹ happens only for display.
- **Zero-sum invariant:** net balances must add up to exactly 0.
  - If an expense's shares don't add up, or the total isn't 0, the page shows a clear error naming the problem and **no payment instructions**.
  - The database computes the same balances independently (`get_trip_balances`). The page compares every person's numbers with the app's and refuses to show a settlement if they differ.

**Debt simplification algorithm** (deterministic greedy heuristic)
1. Validate: whole paise only, nobody listed twice, and balances sum to exactly 0. Otherwise refuse with an error.
2. Split people into creditors (positive) and debtors (negative), ordered by amount (largest first), with ties broken by user id.
3. **Exact pairs first:** a debtor who owes exactly what a creditor is owed pays them in one transfer.
4. **Greedy:** the largest remaining debtor pays the largest remaining creditor `min(debt, credit)`. Whoever reaches zero drops out. Repeat.
5. Independent check of the result (`verifyTransfers`):
   - Every transfer is a positive whole number of paise and nobody pays themselves.
   - Only debtors pay and only creditors receive, so there are no circular payments.
   - Total paid out = total creditors are owed = total debtors owe, and everyone ends at exactly 0.
   - There are at most n − 1 transfers.

   This is a practical heuristic. It usually gives the fewest payments, but it is **not guaranteed to be the global minimum** for every distribution (that problem is NP-hard in general).

**Recording payments** (doesn't touch expenses)
- **Mark as settled** on a payment card records a row in `settlements`: trip, sender, receiver, amount (paise), currency, status, `settled_at`, `recorded_by`.
- **What's still outstanding** for each person is net + payments they sent − payments they received. The net balance from expenses never changes, and the remaining suggested payments are recalculated from what's outstanding.
- Who can record: a trip admin, or the person *receiving* the money (confirming receipt).
- **No invalid or duplicate records**, enforced in the database with the trip locked:
  - The payer must still owe at least the amount and the receiver must still be owed at least the amount. This blocks over-payment, wrong direction, paying twice and paying yourself.
  - Each click carries a unique request id (`unique (trip_id, request_id)`), so a retried request can't create a second row.
- **Undo** (admins): the payment is marked `voided` with who, when and why. It isn't deleted, so the audit trail stays.
- The Settlement page shows the summary (total trip cost, members, outstanding, transfers required) and a progress bar (₹X of ₹Y settled, ₹Z remaining). It lists the payments still to make, the payments marked as settled (with undone ones struck through), and the member breakdown.

**Trip closure**
- **Only admins** can close or reopen, through `close_trip` / `reopen_trip`. A plain `UPDATE trips SET status` is no longer allowed, and the Settings page now points to the Settlement page for this.
- Before closing, a review dialog shows:
  - total expenditure and the outstanding balances;
  - the proposed settlement;
  - a warning if planned expenses are still unpaid;
  - an optional note.
- After closing:
  - The trip is `closed`, and every expense, member and payment is kept.
  - The page shows "This trip is closed. Below is the final settlement."
  - Nobody can add or edit expenses or change the itinerary, enforced in the database. Payments can still be marked as settled.
- **Reopening** requires a reason.
- Every close and reopen is stored in `trip_status_events` (who, when, note or reason). Each close also stores a JSON snapshot of the totals and balances at that moment. This is shown as "Trip history".

**Database: migration `20261207000006_settlements.sql`**
- `settlements`:
  - Foreign keys to trips and profiles.
  - Checks: `amount > 0`, `from_user <> to_user`, and a voided record must have both a voided time and a voided-by.
  - `unique (trip_id, request_id)`, plus indexes on trip+status, sender, receiver and recorder.
- `trip_status_events`: foreign keys, a check on the action, and an index on (trip, time).
- RLS: only active members of the trip can read either table. Clients can't write them directly; all writes go through `SECURITY DEFINER` functions that lock the trip row (one transaction each): `record_settlement`, `void_settlement`, `close_trip`, `reopen_trip`.
- `_trip_balances` (internal) and `get_trip_balances` (members only) compute the balances in SQL.
- No service-role key is used anywhere in the app.

### Analytics (`/trips/[id]/analytics`, plus the demo at `/demo/analytics`)
- **Source:** the same saved expenses, shares and recorded payments as Balances and Settlement. Nothing is hardcoded: real trips load from Supabase; the demo uses the bundled sample trip.
- **Figures:** actual spend (paid expenses only), planned spend (shown separately), number of members (active and left), number of expenses (paid and planned), average per trip day, and the pending (still outstanding) amount with % settled.
- **Charts (Recharts):**
  1. **Spending by category:** donut plus a legend with each category's amount and share. Percentages are rounded so they always add up to exactly 100%.
  2. **Day by day:** one bar per trip day (quiet days show as zero) using each expense's own date. Expenses dated outside the trip are still included (labelled by date). The tooltip also notes any planned spend on that day.
  3. **Paid vs consumed by member:** two bars per person, with the member table (paid, consumed, net, status) underneath.
- **No double counting:** each paid expense is counted once in the category breakdown and once in the day breakdown. The engine checks that every breakdown adds up to the actual total and refuses to show analytics if one doesn't. Member figures come from the settlement engine, so they always match Balances.
- **Colours:** a fixed colour per category (checked for colour-blind separation), and every chart has a text legend or table, so colour is never the only cue.
- **States:** a loading skeleton while data loads, friendly empty states before any paid expense exists, a clear error if the saved data doesn't add up, and a "run migration X" notice if the database isn't set up yet.
- Code: `src/lib/analytics/engine.ts` (pure, tested) and `src/components/analytics/analytics-view.tsx`.

### Submission polish (8 Dec)
- **New Analytics tab** for real trips and the demo.
- **Members:** each member row now shows paid, consumed and net, the same numbers as Balances. The demo Members page uses the real component (with join/leave times) instead of a separate mock.
- **Removed:** a disabled "Invite member" button on the demo Members page that did nothing; a stale "Expenses, balances and settlement are coming next" card on the real Overview (now links to Expenses, Balances, Settlement and Analytics); the unused "coming soon" component.
- **Crawler test** (`npm run test:ui:crawl`): visits every page reachable from the landing page and demo at desktop and phone widths. Checks: no broken links, no browser errors, no horizontal overflow.
- **Security audit** (now part of `npm run test:db`):
  - Every table has RLS enabled.
  - Logged-out users have no write access and can't call any money or membership function.
  - Expenses, splits, settlements, memberships and status history can only be written through checked functions.
  - Every `SECURITY DEFINER` function pins its `search_path`.
  - Only admins can delete a trip.
  - No service-role key exists anywhere in the app, and `.env.local` is git-ignored.
- **README.md** rewritten for submission.

### Final audit (8 Dec): what changed
- **Fixed: the real Dashboard still showed placeholders**: "Total expenses: Expense tracking is coming next" and "Pending settlements: Available once expenses are logged". It now shows real numbers from your trips:
  - number of paid and planned expenses;
  - payments still involving you, and how much you owe or are owed (per currency, never added across currencies).

  The "Total trips" hint no longer says "Create or join one to get started" when you already have trips.
- **Fixed: Members page on phones.** The paid / consumed / net boxes squeezed labels and amounts. They're now small pills that wrap, so amounts are never cut off.
- **Local test stand-in** (`tests/local-supabase/server.mjs`, test tooling only):
  - Implements the parts of Supabase's API that ROAMERS uses: email/password auth, table reads with filters, sorting and joins, updates, and database functions.
  - Runs on real Postgres (PGlite) with all the migrations. Every request runs as the signed-in user, so Row Level Security and the database functions decide access exactly as on Supabase.
  - It has one test-only extra, `/__test__/backdate-members`, which the E2E test uses to simulate "joined 3 days ago".
- **`npm run preview:local`** (`scripts/preview-local.mjs`): builds into `.next-local/` (git-ignored), never touches `.env.local`, and shows a purple "Local preview" banner on every page.
- **`npm run test:e2e`** (`tests/e2e/live-journey.mjs`): the 61-check, multi-account journey above.
- **Financial logic re-audited:** no floating-point money arithmetic anywhere (all `Math.round` and percentages are display-only); integer paise end to end. The checks are covered by tests:
  - shares sum exactly;
  - nets sum to zero;
  - no self-payments, and no duplicate or circular transfers;
  - planned expenses are excluded;
  - recording a payment leaves expenses unchanged.

  No financial bugs found.
- **Security re-checked:**
  - Admin-only actions are enforced in the database (members can't close trips, edit settings or undo payments), and an outsider gets 404 on a trip URL.
  - Invite codes are validated, and only the public anon key exists in the app.
  - `.env.example` lists all 3 variables with placeholders.

### Visual redesign (8 Dec): "vibrant travel community"

Look and feel only. No database, server action, financial calculation or auth logic was changed. The only logic fixes were small redirect bugs (below).

- **Palette and type:** coral `#FF6B5E` is used for primary buttons (the button fill is a darker coral `#D93D30` so white text passes contrast). Ocean `#3478F6` is for navigation and active tabs, turquoise `#20BFA9` for positive and financial progress, sunshine `#FFC857` for highlights, navy `#202B46` for text, and `#F6F8FC` for the background. The font is Plus Jakarta Sans, the icons are Lucide, and there is a hover lift on cards. Animations are switched off when the device asks for reduced motion.
- **Photos:** 29 openly licensed photos from Wikimedia Commons (CC BY / CC BY-SA). They are stored **locally** in `public/images/` (WebP, 1600×1000), so nothing depends on an outside image host. Authors and licences are in `public/images/credits.json` and on the **`/credits`** page, which is linked from the footer.
  - A trip's cover is the real place's photo only when we recognise the destination (Goa, Ladakh, Jaipur, …; see `src/lib/images.ts`). Otherwise it shows a generic scene with no landmark and no place label, so a photo never pretends to be somewhere it isn't.
  - Each photo sits on a coloured gradient, so a failed image still leaves a tidy card.
  - `scripts/curate-images.mjs` is the tool used to find, check and download the photos.
- **Redesigned pages:**
  - Landing: photo hero, search, popular destinations, community trips, how it works, plan and split, experiences, benefits, crews, CTA and footer.
  - Login and sign-up: photo panel.
  - Onboarding: photo interest cards.
  - Dashboard:
    - Welcome banner.
    - My trips with Ongoing / Upcoming / Completed tabs and photo cards.
    - Money overview and Activity panels.
    - Explore preview with category chips, real public trips and destination ideas from your interests.
  - Explore: marketplace with category photo tiles, grouped filters, photo trip cards with places left and Join / Request to join.
  - Public trip detail: photo header.
  - Trip workspace: photo header with status, visibility, leader, travellers and a budget bar; pill tabs.
  - Itinerary: coloured stop markers, a dashed route line, travel-mode icons, and a photo for stops we recognise.
  - Expenses:
    - Actual spent, Planned and Budget left (with the committed amount) tiles.
    - Coloured category icons.
    - Compact request cards.
    - Filters in one row.
  - Create Trip: live photo preview.
  - Members: Team Leader card layout.
  - Notifications: colours updated.
- **No invented content:**
  - The landing page shows real public trips only when you're signed in, because logged-out visitors can't read the database. There are no fake testimonials; a "Made for every kind of crew" section is used instead.
  - Logged-out visitors get an honest prompt to sign in.
- **Redirect fixes:**
  - Searching from the landing page while logged out now returns you to the same search after login.
  - The login page's `?next=` link keeps its query string.
- `node tests/e2e/screens.mjs <dir>` seeds a small scenario on the local stand-in and screenshots 21 pages at 1280px and 390px. It also reports horizontal overflow, broken images and console errors. Latest run: none of any of these.

## 4. What has been verified

| Check | Result |
| --- | --- |
| `npm run typecheck` (TypeScript) | ✅ no errors |
| `npm run lint` | ✅ no warnings |
| `npm run build` | ✅ succeeds |
| `npm run test:db`: migrations (now all 7) + RLS + RPCs on real Postgres (PGlite) with a stub of Supabase's `auth` schema and roles | ✅ 224/224 (51 for expenses, 48 for balances/settlement/closure, 22 for the full user journey, 11 security-audit checks) |
| `npm run test:group`: migration 7 on real Postgres (PGlite): leader permissions, compulsory/optional requests (accept, decline, pending exclusion, rounding, deadlines, cancel, locking), private isolation, discovery, open/approval joining, capacity + waitlist, duplicates, leadership transfer, budget + alerts, interest privacy, notifications, regression (zero-sum balances) | ✅ 142/142 |
| `npm run test:budget`: budget calculation (no double counting, exact 75/90/100 thresholds) | ✅ 7/7 |
| `npm run test:e2e:group`: **real app**, 4 accounts (one on a phone) against the local stand-in. Interests onboarding; leader + budget at creation; optional request → notification → accept / decline → confirm; compulsory request → decline → over-budget confirm; budget card and alerts; make the trip public; Explore + filters; private trip hidden and 404; requirements before joining; approval; leadership transfer; announcement; 390px overflow on 8 pages | ✅ 58/58 |
| `npm run test:analytics`: analytics breakdowns | ✅ 9/9 |
| `npm run test:money`: the financial calculation engine | ✅ 20/20 |
| `npm run test:settlement`: balances, debt simplification, payments | ✅ 13/13 (one test runs 500 random balance sets) |
| `npm run test:route`: in-memory route logic used by the demo | ✅ 5/5 |
| `npm run test:ui`: headless Chromium clicking through the demo route planner (desktop and 390px mobile) | ✅ 27/27 (stable over 4 runs) |
| `npm run test:ui:expenses`: headless Chromium clicking through the demo expenses (desktop and 390px mobile) | ✅ 47/47 (3 runs, production and dev server) |
| `npm run test:ui:settlement`: headless Chromium clicking through demo Balances + Settlement (desktop and 390px mobile) | ✅ 44/44 (3 runs, production and dev server) |
| `npm run test:ui:analytics`: demo Analytics (figures, charts, tooltip) + Members (desktop and 390px mobile) | ✅ 24/24 |
| `npm run test:ui:crawl`: every reachable page at 1280px and 390px: no 4xx/5xx, no browser errors, no horizontal overflow | ✅ 32/32 (now includes the new pages) |
| Route protection: logged-out visits to `/dashboard`, `/trips/…`, `/join/…` redirect to `/login?next=…` | ✅ tested over HTTP |
| Open-redirect protection (`?next=//evil.com` is ignored) | ✅ |
| Login/sign-up forms: validation messages, and the server action reaching Supabase Auth (tested against an unreachable URL) | ✅ |
| No database configured: protected pages redirect to `/setup`; demo works | ✅ |
| `npm run test:e2e`: **the real app** (not the demo) in Chromium with 4 separate accounts (one on a 390px phone) against the local Supabase stand-in. Covers sign-up, logout/login, wrong password, create trip, invite, join, invalid code, itinerary, all expense types, late joiner, early leaver, balances, settlement, analytics, members, outsider 404, closing, and every page at 390px. | ✅ 61/61 (re-run after Phase 8: still 61/61; sign-up now passes through the optional interests step) |
| Real sign-up, login, session cookies, email confirmation and every feature **against your own Supabase project** | ⚠️ **Not tested yet.** Needs your Supabase project (section 1). The stand-in reproduces the database and the API the app uses, but not Supabase's hosting, email or project settings. |

**Full user journey (database, `npm run test:db`).** This runs the same database functions the app calls, on real Postgres:
1. Create a trip, preview the invite code, and join.
2. Insert two stops, save all 8 travel modes, reorder, delete a stop; the route stays valid.
3. Add expenses: payer participating, ₹100.01 split 2 ways (50.01 / 50.00), an exact split, and a planned villa.
4. Late joiner: Chitra can't be added to an earlier expense. Early leaver: Bala can't be added after he left by a regular member.
5. Balances: nets sum to zero, and Chitra is only charged for the boat ride.
6. Analytics: totals, every member's figures, day totals and category totals match the database balances.
7. Edit an expense, then delete one; balances and analytics change by exactly that amount.
8. Record a payment: 100% settled, and spending is unchanged.
9. Close the trip: a non-admin can't close; once closed, new expenses and itinerary changes are refused and history stays readable.

**The 13 required settlement scenarios:**

| # | Scenario | Where tested | Result |
| --- | --- | --- | --- |
| 1 | One member pays an expense shared by three | engine | ₹900 by Aman → Aman +₹600, Riya −₹300, Karan −₹300; 2 transfers ✅ |
| 2 | Payer participates in the split | engine | Riya pays ₹2,400 → +₹1,600, not +₹2,400; all transfers go to her ✅ |
| 3 | Two members, equal and opposite | engine | exactly one transfer ✅ |
| 4 | Circular debts | engine | equal cycle → 0 transfers; uneven cycle → 2, not 3; nobody both pays and receives ✅ |
| 5 | Multiple creditors and debtors | engine | valid, ≤ n − 1 transfers, same result whatever the input order ✅ |
| 6 | Paise-level amounts | engine | e.g. Neha −₹712.50; everything whole paise, sums to 0 ✅ |
| 7 | Zero balances | engine | everyone "settled", no transfers ✅ |
| 8 | Balances that don't sum to zero | engine | refused with "sum to 1 paise instead of 0"; a corrupt expense is named; no settlement produced ✅ |
| 9 | No one pays themselves | engine (500 random cases) + SQL | ✅ |
| 10 | Total out = total in | engine (500 random cases) + SQL | ✅ |
| 11 | Planned expenses excluded | engine + SQL | a ₹30,000 planned expense changes no balance ✅ |
| 12 | Recording a payment doesn't modify expenses | engine + SQL | expense and split rows byte-identical before/after; net unchanged, only "remaining" moves ✅ |
| 13 | Closed trips reject expense creation | SQL | members *and* admins refused until reopened; itinerary locked too ✅ |

Also tested in the database:
- **Parity:** `get_trip_balances` (SQL) equals `computePositions` (TypeScript) for every person, checked 4 times (before any payment, after one, after an undo, and after everything was settled).
- **Recording payments:** direct inserts into `settlements` are blocked, and only admins or the receiver can record. Rejected: self-payment, wrong direction, over-payment, zero amounts and recording the same transfer twice. A retried request id returns the same record.
- **Undo:** only admins can undo a payment, and the record is kept as voided.
- **Closing and reopening:**
  - Only admins can close or reopen, and a plain status update is blocked.
  - Each close stores a snapshot. Closing twice is refused, and reopening needs a reason.
  - Every close/reopen is kept in the audit trail.
  - Payments can still be recorded on a closed trip.
- **Fully settled:** after recording every suggested transfer, everyone is at exactly 0 and no further payment is accepted.
- The migration is safe to run twice.

**The 12 required expense scenarios.** Each is tested in the engine (`engine.test.ts`) *and*, where it involves the database, in SQL (`rls.test.mjs`):

| # | Scenario | Result |
| --- | --- | --- |
| 1 | ₹900 split equally among three | ₹300 each ✅ |
| 2 | ₹100 split equally among three | ₹33.34 (payer) + ₹33.33 + ₹33.33 = ₹100.00 exactly ✅ |
| 3 | Exact split that matches the total | saved as entered ✅ |
| 4 | Exact split that doesn't match | rejected with "short by"/"more than" message; nothing saved (row count unchanged) ✅ |
| 5 | Only selected participants | unselected member has no share and owes nothing ✅ |
| 6 | Payer is also a participant | payer's own share isn't a debt (Riya is owed ₹1,600 of her ₹2,400 dinner) ✅ |
| 7 | Late joiner excluded from earlier expenses | Neha not in the Day-2 dinner; a member adding her is refused, even same-day before her join time ✅ |
| 8 | Late joiner included in later expenses | Day-4 scooter split four ways (Neha ₹400) ✅ |
| 9 | Early leaver excluded from later expenses | Karan refused after 08:00 on his leaving day; still in expenses before it; rejoining reopens eligibility ✅ |
| 10 | Admin explicitly includes a late joiner | allowed for admins only, stored with `explicitly_included = true`; a non-admin editing later keeps the override but can't add new ones ✅ |
| 11 | Historical shares unchanged after someone joins | split rows byte-for-byte identical before and after Neha joined ✅ |
| 12 | Planned expense not double-counted when paid | same row moves from planned to paid; grand total unchanged ✅ |

Also tested in the database:
- Direct inserts into `expenses` and `expense_splits` are blocked, and outsiders and former members can't read or add.
- Only the creator, payer or an admin can edit, delete or change status.
- Bad input is rejected: zero or negative amounts, too-small amounts, empty or duplicate participants, non-member payers or participants, unknown categories.
- Even the database owner can't save shares that don't add up.
- Deleting an expense removes its splits, and closed trips are read-only.
- Time zones: invalid zones are rejected and only admins can change the zone.
- The migration is safe to run twice.

**Route planner scenarios (database):**
1. A member adds a stop.
2. Ajmer is inserted between Jaipur and Pushkar.
3. The Jaipur → Ajmer mode is changed, and only that leg changes.
4. A stop is deleted and its neighbours are re-joined.
5. Stops are reordered; moving the origin or passing duplicate ids is rejected and changes nothing.
6. Another member reads exactly the same route; direct edits to positions or legs are blocked.
7. No trip in the database has a duplicate or missing leg.

Also covered: the route invariant is checked after every change, and the migration upgrades old trips and can be run twice safely.

**Route planner scenarios (browser, demo):** the same seven steps through the real UI, plus the edit dialog, the validation message, the delete confirmation, drag-and-drop and the mobile layout. Two layout bugs found this way were fixed: page overflow on phones, and stop names being squeezed by the action buttons.

**Earlier checks.** The database tests cover: profile creation on sign-up; outsiders unable to read, update, delete or join trips by guessing IDs; direct inserts into trips or memberships blocked; wrong, rotated and closed-trip invite codes rejected; join timestamps recorded; members unable to self-promote, remove admins or rotate codes; last-admin protection; mark-as-left recording `left_at` and revoking access; re-joining keeping history; cross-trip route legs rejected; stop reordering; closed trips being read-only.

---

## 5. Remaining work / next steps

1. **You:** connect Supabase (section 1), run **all eight** migrations, and run the smoke test (steps 1–17). Report anything that doesn't work.
2. Expenses in other currencies than the trip's (needs exchange rates); today every expense uses the trip's currency.
3. Settlement nice-to-haves: UPI payment links / QR codes on transfer cards, reminders to debtors, partial payments from the card (the database already accepts any amount up to what's owed), and exporting the final settlement as PDF/CSV.
4. Password reset ("Forgot password?") and profile editing (name and avatar).
5. Optional: rate-limit `join_trip` (e.g. via a Supabase Edge Function) for extra protection against code guessing.
6. Optional: regenerate `database.types.ts` from the live project once it's linked:
   `npx supabase gen types typescript --project-id <ref> > src/lib/supabase/database.types.ts`
7. Deploy to Vercel (see section 1).
8. Route planner nice-to-haves: real-time updates when another member edits (Supabase Realtime; today others see changes on refresh), map view and travel-time estimates, drag-and-drop on touch screens (phones use the move buttons today), and a warning when stop times fall outside the trip dates.

## Commands

```bash
npm run dev        # start the dev server at http://localhost:3000
npm run build      # production build
npm run typecheck  # TypeScript only
npm run lint       # ESLint
npm run test:db    # database/RLS/route tests (no Supabase account needed)
npm run test:route # route logic unit tests
npm run test:money # financial engine unit tests (splits, eligibility, balances)
npm run test:ui:expenses # browser test of the demo expenses (needs `npm run dev` running)
npm run test:settlement  # balances, debt simplification and payment validation
npm run test:ui:settlement # browser test of demo Balances + Settlement (needs `npm run dev` running)
npm run test:analytics     # analytics engine unit tests
npm run test:ui:analytics  # browser test of demo Analytics + Members (needs `npm run dev` running)
npm run test:ui:crawl      # every reachable page: links, errors, mobile overflow (needs `npm run dev` running)
npm run preview:local      # the real app on a temporary local test database → http://localhost:3200
npm run test:e2e           # real-app journey with 4 accounts (needs `npm run preview:local` running;
                           # set BASE_URL=http://localhost:3200)
npm run test:e2e:group     # group-travel journey with 4 accounts (same requirements as test:e2e)
npm run test:group         # group-travel database tests (PGlite)
npm run test:budget        # budget calculation unit tests
npm run test:ui    # browser test of the demo route planner (needs `npm run dev` running;
                   # one-time setup: npx playwright install --with-deps chromium)
```
