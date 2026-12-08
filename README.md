# ROAMERS

**Every trip. Every expense. Sorted.** ROAMERS is a collaborative trip planner and expense splitter for groups: plan a multi-stop route together, log who paid for what, split it fairly (even when people join late or leave early), see live balances and analytics, and settle up with as few payments as possible.

> **Try it without any setup:** run the app and open `/demo`. It shows a sample 8-day Rajasthan road trip using the same screens and the same calculation code as real trips. Nothing in the demo is saved.

---

## Features

| Area | What you can do |
| --- | --- |
| **Accounts & trips** | Sign up and log in (Supabase Auth), create trips with dates, currency and time zone, see all your trips on a dashboard. |
| **Members** | Invite people by link or 10-character code (with copy buttons), join, make admins, mark people as left. The Members page shows each person's role, active/left status, join (and leave) time, and how much they **paid**, **consumed** and their **net balance**. |
| **Itinerary** | A route from origin to destination with any number of stops in between: insert, edit, delete and reorder stops, arrival and departure times, notes, and a travel mode for each leg (car, bus, train, flight, ferry, bike, walk, other). |
| **Expenses** | Add, edit and delete expenses with category, date and time, payer and notes. Split **equally** or by **exact amounts**. Mark expenses as **planned** (booked, not yet paid) or **paid**. Filters by payer, category, day and status. |
| **Late joiners / early leavers** | People are only included in expenses that happened while they were on the trip. Admins can override this when needed, and the override is recorded. |
| **Balances** | For every member: total paid, total consumed, net balance (gets back / owes / settled), with trip totals. Planned expenses are shown separately and never counted. |
| **Settlement** | A short list of payments ("Karan pays Aman ₹X") that settles everyone. Admins or the receiver mark payments as settled; admins can undo them (kept in history). A progress bar shows settled vs remaining. |
| **Analytics** | Actual vs planned spend, member and expense counts, spend per trip day, pending amount, plus three charts: **spending by category** (donut), **day-by-day spending** (bars), and **paid vs consumed per member**. |
| **Team Leader** | Every trip has a Team Leader (the creator by default), separate from the admin role. The leader manages group expense requests, the budget and joining, and can hand leadership to another active member (history is kept). |
| **Compulsory & optional expenses** | The leader proposes a group cost to selected members (equal or exact split, optional deadline). Each person accepts or declines; only accepted shares are charged when the leader confirms, and they're then locked. Pending and declined people are never charged. |
| **Public trips & Explore** | Trips are private by default. Leaders can make a trip public with open or approval-based joining, capacity, waitlist, registration deadline, category, minimum age and requirements. `/explore` lists public trips with search and filters, and never shows emails or member lists. |
| **Budget** | Optional total and per-person budget: paid vs committed vs remaining, planned shown separately, alerts at 75/90/100 %, change history, over-budget warnings. |
| **Notifications & interests** | In-app notification centre (read/unread, click to open), trip announcements, and optional, private travel interests at sign-up. |
| **Trip closure** | Admins review the totals and proposed payments, then close the trip. Closed trips keep all history and show the final settlement; nobody can add expenses or change the itinerary. Admins can reopen with a reason; every close/reopen is kept in a trip history. |

Works on desktop and phones (no horizontal scrolling at 390px wide), with loading, empty and error states throughout.

## Tech stack

- **Next.js 16** (App Router, Server Components, Server Actions) + **React 19** + **TypeScript**
- **Tailwind CSS v4** for styling, **lucide-react** icons, **Recharts** for charts
- **Supabase**: Postgres, Auth and Row Level Security, used through `@supabase/ssr` with the public anon key only
- Tests: Node's built-in test runner (calculation engines), **PGlite** (real Postgres compiled to WebAssembly) for database and security tests, and **Playwright** for browser tests

## Getting started

### 1. Install and run

```bash
npm install
npm run dev          # http://localhost:3000
```

Without Supabase configured, the app runs in **demo mode**: `/demo` works fully (in memory), and pages that need an account redirect to `/setup`, which explains what to do.

**Try the real app without Supabase:** `npm run preview:local` starts the full app at <http://localhost:3200> on a *temporary local test database* (real Postgres in memory with all migrations and security rules, behind a stand-in for Supabase's API). Sign up with any made-up email; use extra browser windows for extra people. A purple banner marks it on every page. It is not Supabase, and everything is erased when you stop it.

### 2. Environment variables

Copy the example file and fill in the two values from your Supabase project (**Project Settings → API**):

```bash
cp .env.example .env.local
```

| Variable | Required | What it is |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Your project URL, e.g. `https://abcdefgh.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY`) | Yes | The **publishable** (`sb_publishable_…`) or legacy **anon** key. It is safe in the browser because Row Level Security protects the data. |
| `NEXT_PUBLIC_SITE_URL` | Production only | Your deployed URL, used in sign-up confirmation emails. Defaults to the request's host. |

**Never** add the `service_role` / secret key. The app doesn't use it anywhere. `.env.local` is git-ignored.

### 3. Supabase configuration and migrations

1. Create a free project at <https://supabase.com>.
2. In **SQL Editor**, run each file in `supabase/migrations/` **in order**, pasting the whole file and clicking **Run**:

   | File | Adds |
   | --- | --- |
   | `20261207000001_core_schema.sql` | profiles, trips, members, stops, route legs |
   | `20261207000002_security.sql` | Row Level Security, roles, invite/join/leave functions |
   | `20261207000003_itinerary_rpcs.sql` | itinerary helpers |
   | `20261207000004_route_planner.sql` | insert/edit/delete/reorder stops with travel modes |
   | `20261207000005_expenses.sql` | expenses, splits, trip time zones |
   | `20261207000006_settlements.sql` | balances, recorded payments, trip close/reopen history |
   | `20261208000007_group_travel.sql` | Team Leader, public trips & join requests, expense requests, budget, notifications, travel interests |
   | `20261208000008_trip_cover.sql` | Chosen trip cover photos (safe to run twice) |

3. **Authentication → URL Configuration:** set Site URL to `http://localhost:3000` and add `http://localhost:3000/auth/callback` to Redirect URLs. (For a quick demo you can turn off **Confirm email** under Sign In / Providers → Email.)
4. Restart `npm run dev`. The sidebar now shows **Log in / Sign up**.

`PROJECT_STATUS.md` has the same steps in more detail, plus a 17-step smoke test.

### 4. Build, lint and tests

```bash
npm run build              # production build
npm run lint               # ESLint
npm run typecheck          # TypeScript

npm run test:money         # expense splitting engine
npm run test:settlement    # balances + debt simplification
npm run test:analytics     # analytics breakdowns
npm run test:route         # itinerary logic used by the demo
npm run test:db            # all migrations + RLS + functions on real Postgres (PGlite), incl. a full user journey
npm run test:group         # group-travel features (leader, requests, public trips, budget, notifications)
npm run test:budget        # budget calculation

# Browser tests (need `npm run dev` running; one-time: npx playwright install --with-deps chromium)
npm run test:ui            # demo itinerary
npm run test:ui:expenses   # demo expenses
npm run test:ui:settlement # demo balances + settlement
npm run test:ui:crawl      # every reachable page: no broken links, no errors, no mobile overflow

# Real-app journey with 4 accounts (start `npm run preview:local` first)
BASE_URL=http://localhost:3200 npm run test:e2e
BASE_URL=http://localhost:3200 npm run test:e2e:group
```

None of the tests need a Supabase account.

## How expense splitting works

- **All money is stored and calculated as whole paise** (integer minor units), never floating-point rupees, so nothing is lost to rounding.
- **Equal split:** the amount is divided by the number of people. Any leftover paise go one each to participants, starting with the **payer**. Example: ₹100 between 3 → payer ₹33.34, others ₹33.33 each. The shares always add up exactly.
- **Exact split:** you type each person's share; it must add up to the total to the paisa, or the expense isn't saved.
- **The payer usually takes part too.** If Riya pays ₹2,400 for three people, she paid ₹2,400 and *consumed* ₹800, so she gets back ₹1,600, not ₹2,400.
- **Planned vs paid:** planned expenses (e.g. a hotel booked but not yet paid) are listed but don't affect balances, settlement or "actual" analytics. Marking one as paid moves it over; it is never counted twice.
- **Shares are saved with the expense.** Later changes to the member list never silently rewrite old expenses.

### Late joiners and early leavers

Each member has a **join time** and, if they left, a **leave time**. An expense with a date (and optional time) only includes people who were on the trip at that moment:

- Someone who joins on Day 4 at 10:00 isn't part of Day 2's dinner, or a Day 4 breakfast at 09:30.
- Someone who left on Day 7 isn't charged for Day 8's hotel.
- A regular member can't add them; a **trip admin can** (for example, if someone agreed to share a booking made before they joined). That share is saved as an explicit override.
- People who left stay in balances and settlement with their history intact.

These rules are enforced by the database (`save_expense`), not only by the form.

## How settlement is calculated

1. **Balances.** For each member, **paid** = total of paid expenses they paid for; **consumed** = total of their saved shares of paid expenses; **net = paid − consumed**. Positive means they get money back; negative means they owe.
2. **Zero-sum check.** All nets must add up to exactly ₹0. The database calculates the balances independently (`get_trip_balances`), and the page compares both results. If anything disagrees, no payment instructions are shown.
3. **Debt simplification** (deterministic greedy heuristic):
   1. First, anyone who owes **exactly** what someone else is owed pays them directly.
   2. Then the person who owes the most pays the person owed the most, as much as possible; repeat until everyone is at zero. Ties always break the same way.
   3. The result is checked: positive whole-paise amounts, nobody pays themselves, only debtors pay and only creditors receive (no circular payments), total paid out equals total received, at most *n − 1* payments.

   This usually produces the fewest payments, but it is **not guaranteed to be the absolute minimum** for every case (finding that is computationally hard in general).
4. **Recording payments.** "Mark as settled" stores a payment (sender, receiver, amount, who recorded it, when). It never edits expenses. What's still outstanding is recalculated as *net + sent − received*. The database rejects over-payment, wrong-direction payments, self-payment and duplicates.

## Project structure

```
src/app/(app)/trips/[tripId]/   Overview, Itinerary, Expenses, Balances, Settlement, Analytics, Members, Settings
src/app/(app)/demo/             The same screens for the bundled sample trip (in memory)
src/lib/expenses/engine.ts      Splitting, eligibility (late/early), validation — integer paise
src/lib/settlement/engine.ts    Balances, debt simplification, payment validation
src/lib/analytics/engine.ts     Category / day / member breakdowns
src/lib/actions/                Server Actions (each calls one checked database function)
src/lib/data/                   Server-side data loading
src/lib/group/                  Budget calculation, trip categories, travel-interest options
supabase/migrations/            The eight SQL migrations
supabase/tests/rls.test.mjs     Database + security tests (PGlite)
tests/ui/                       Playwright browser tests
```

## Photo credits

All photos are from Wikimedia Commons under open licences (CC BY / CC BY-SA). They are stored in `public/images/`, and the author, licence and source of each are in `public/images/credits.json` and on the `/credits` page.

## Known limitations

- **Not yet verified against a live Supabase project.** The whole app has been tested end to end with several accounts against a local stand-in (real Postgres + the same API calls), but your own Supabase project (auth settings, emails, hosting) still needs the smoke test in `PROJECT_STATUS.md`.
- **One currency per trip.** Expenses use the trip's currency; there's no currency conversion.
- **Changes from other members appear on refresh**, not live (no realtime sync).
- **The settlement is a heuristic:** it usually finds the fewest payments, but this isn't guaranteed.
- **Payments are all-or-nothing** from the transfer cards (the database accepts partial amounts, but the UI records the full suggested payment).
- No password reset or profile editing yet; no map view of the route.
- Drag-and-drop reordering of stops isn't available on touch screens (phones use move up/down buttons).
