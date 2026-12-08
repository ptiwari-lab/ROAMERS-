// End-to-end test of the REAL (non-demo) app: sign-up, trips, invites, itinerary,
// expenses, balances, settlement, analytics, members, closing — with several users,
// each in their own browser session.
//
// It needs a backend. Without Supabase credentials it runs against the LOCAL TEST
// STAND-IN (tests/local-supabase/server.mjs: PGlite + all migrations). That proves the
// app, its server actions and the database rules work together — but it is NOT a test
// of a real Supabase project. See PROJECT_STATUS.md.
//
//   node tests/local-supabase/server.mjs 54321
//   NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=<printed key> npx next build
//   NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_ANON_KEY=... npx next start -p 3200
//   BASE_URL=http://localhost:3200 STAND_IN=http://localhost:54321 node tests/e2e/live-journey.mjs
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3200";
const STAND_IN = process.env.STAND_IN ?? "http://localhost:54321";
const OUT = process.argv[2] ?? "test-results/e2e";
mkdirSync(OUT, { recursive: true });
const RUN = Date.now().toString(36);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? "  ✓" : "  ✗"} ${m}`); };
const browser = await chromium.launch();
const errors = [];

async function person(name, viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e}`));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource.*404/.test(m.text()) && errors.push(`${name}: ${m.text()}`));
  page.on("dialog", (d) => d.accept());
  return { name, page, email: `${name.toLowerCase()}-${RUN}@example.test` };
}
const dialog = (p) => p.locator("dialog[open]");
const closedDialog = (p) => p.waitForFunction(() => !document.querySelector("dialog[open]"), null, { timeout: 10000 });
const text = async (p) => (await p.locator("body").innerText()).replace(/\s+/g, " ");
async function until(fn, pred, ms = 8000) {
  let v;
  for (let t = 0; t < ms; t += 200) { v = await fn(); if (pred(v)) return v; await new Promise((r) => setTimeout(r, 200)); }
  return v;
}
const go = async (p, path) => { await p.page.goto(BASE + path, { waitUntil: "networkidle" }); await p.page.waitForTimeout(300); };
const tile = async (page, label) => (await page.locator(`p:text-is("${label}")`).first().locator("xpath=../..").locator("p").nth(1).textContent())?.trim();

async function signUp(u) {
  await go(u, "/signup");
  await u.page.getByLabel("Full name").fill(u.name);
  await u.page.getByLabel("Email").fill(u.email);
  await u.page.getByLabel("Password").fill("correct-horse-42");
  await u.page.getByRole("button", { name: "Create account" }).click();
  // New accounts get the optional travel-interests step first (migration 7); skip it.
  await u.page.waitForURL(/\/(dashboard|onboarding)/, { timeout: 15000 });
  if (u.page.url().includes("/onboarding")) {
    await u.page.getByRole("button", { name: "Skip for now" }).click();
    await u.page.waitForURL(/\/dashboard/, { timeout: 15000 });
  }
}
async function joinWithCode(u, code) {
  await go(u, `/join/${code}`);
  await u.page.getByRole("button", { name: /Join/ }).first().click();
  await u.page.waitForURL(/\/trips\/[0-9a-f-]{36}/, { timeout: 15000 });
}
async function addExpense(u, { title, amount, date, time, payer, people, exact, planned, category }) {
  await u.page.getByRole("button", { name: "Add expense" }).first().click();
  const d = dialog(u.page);
  await d.waitFor();
  await d.locator("#exp-title").fill(title);
  await d.locator("#exp-amount").fill(amount);
  await d.locator("#exp-date").fill(date);
  if (time) await d.locator("#exp-time").fill(time);
  if (category) await d.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name: new RegExp(category, "i") }).click();
  if (payer) await d.locator("#exp-payer").selectOption({ label: payer });
  if (planned) await d.getByRole("radio", { name: /Planned/ }).click();
  if (people) {
    for (const cb of await d.getByRole("checkbox").all()) {
      const label = (await cb.getAttribute("aria-label")) ?? (await cb.evaluate((el) => el.closest("label")?.innerText ?? ""));
      const want = people.some((p) => label.includes(p));
      if ((await cb.isEnabled()) && (await cb.isChecked()) !== want) await cb.setChecked(want);
    }
  }
  if (exact) {
    await d.getByRole("radio", { name: /^Exact amounts/ }).click();
    for (const [who, v] of Object.entries(exact)) await d.getByLabel(`${who}'s share`).fill(v);
  }
  await d.getByRole("button", { name: /^Add (planned )?expense$/ }).click();
  await closedDialog(u.page);
}

const asha = await person("Asha");
const bala = await person("Bala");
const chitra = await person("Chitra", { width: 390, height: 844 }); // Chitra uses a phone
const dev = await person("Dev");

console.log("1–2. Landing, sign-up, log-in");
await go(asha, "/");
ok((await asha.page.title()).includes("ROAMERS"), "landing page loads");
await signUp(asha);
ok(asha.page.url().endsWith("/dashboard"), "Asha signed up and landed on her dashboard");
ok(/No trips yet/.test(await until(() => text(asha.page), (t) => /No trips yet/.test(t))) && (await asha.page.getByRole("link", { name: /Create Trip/ }).count()) > 0, "new account: empty dashboard with a way to create a trip");
ok(/You owe\s*Nothing/i.test(await text(asha.page)) && /No payments for you to make/.test(await text(asha.page)) && !/coming next/.test(await text(asha.page)), "dashboard money cards show real (zero) values, no placeholders");
await signUp(bala);
await bala.page.getByRole("button", { name: "Log out" }).click();
await bala.page.waitForURL((u) => !u.pathname.startsWith("/dashboard"), { timeout: 15000 });
await go(bala, "/dashboard");
ok(bala.page.url().includes("/login"), "after logging out, the dashboard sends Bala to the login page");
await go(bala, "/login");
if (bala.page.url().includes("/login")) {
  await bala.page.getByLabel("Email").fill(bala.email);
  await bala.page.getByLabel("Password").fill("wrong-password");
  await bala.page.getByRole("button", { name: "Log in" }).click();
  ok((await until(() => text(bala.page), (t) => /Invalid|incorrect|wrong/i.test(t))).match(/Invalid|incorrect|wrong/i) !== null, "wrong password shows a clear error");
  await bala.page.getByLabel("Password").fill("correct-horse-42");
  await bala.page.getByRole("button", { name: "Log in" }).click();
  await bala.page.waitForURL(/\/dashboard/, { timeout: 15000 });
  ok(true, "Bala logged out and logged back in");
} else ok(false, "log out → log in flow");

console.log("3–5. Create trip, open workspace, invite");
await go(asha, "/trips/new");
await asha.page.getByRole("button", { name: "Create trip" }).click();
ok((await text(asha.page)).match(/required|Give|Enter/i) !== null && asha.page.url().includes("/trips/new"), "empty create-trip form is blocked with messages");
await asha.page.getByLabel("Trip name").fill(`Konkan Coast ${RUN}`);
await asha.page.getByLabel("Origin").fill("Mumbai");
await asha.page.getByLabel("Destination").fill("Goa");
await asha.page.getByLabel("Start date").fill("2026-12-05");
await asha.page.getByLabel("End date").fill("2026-12-12");
await asha.page.getByLabel("Currency").selectOption("INR");
await asha.page.getByRole("button", { name: "Create trip" }).click();
await asha.page.waitForURL(/\/trips\/[0-9a-f-]{36}$/, { timeout: 15000 });
const tripPath = new URL(asha.page.url()).pathname;
const tripId = tripPath.split("/").pop();
ok(true, `trip created → ${tripPath}`);
const overview = await until(() => text(asha.page), (t) => t.includes("Invite friends") && /join\/[A-Z2-9]{10}/.test(t));
ok(overview.includes("Mumbai → Goa") && overview.includes("INR") && /Admin/.test(overview), "overview shows route, currency and Asha as admin");
const code = overview.match(/\/join\/([A-Z2-9]{10})/)?.[1];
ok(!!code, `invite link shown (code ${code})`);

console.log("6. Join with other accounts");
await go(dev, "/join/ZZZZZZZZZZ");
await signUp(dev);
await go(dev, "/join/ZZZZZZZZZZ");
ok(/isn't valid|not valid|invalid|no longer|doesn't match|couldn't find/i.test(await text(dev.page)), "an invalid invite code is rejected with a message");
await joinWithCode(bala, code);
ok(bala.page.url().includes(tripPath), "Bala joined via the invite link and landed in the trip");
await fetch(`${STAND_IN}/__test__/backdate-members`, { method: "POST", body: JSON.stringify({ trip_id: tripId, days: 3 }) });
ok(true, "(test setup) Asha and Bala treated as having joined 3 days ago, so Chitra is a genuine late joiner");

console.log("7–9. Itinerary: add, insert, travel mode, persistence, shared view");
const route = async (p) => {
  const stops = await p.$$eval('ol[aria-label="Itinerary"] > li h3', (els) => els.map((e) => e.textContent.trim()));
  const legs = await p.$$eval('ol[aria-label="Itinerary"] button[aria-haspopup="menu"]', (els) => els.map((e) => e.getAttribute("aria-label").split(": ")[1]?.replace(/\. Change$/, "")));
  return stops.map((s, i) => s + (i < legs.length ? ` -${legs[i]}-> ` : "")).join("");
};
const addStopAfter = async (p, from, to, name) => {
  const leg = p.locator('ol[aria-label="Itinerary"] > li').filter({ has: p.locator(`button[aria-label^="Travel mode from ${from} to ${to}:"]`) });
  await leg.getByRole("button", { name: "Add stop here" }).click();
  await dialog(p).getByLabel("Stop name").fill(name);
  await dialog(p).getByRole("button", { name: /Add stop|Save/ }).last().click();
  await closedDialog(p);
};
await go(asha, `${tripPath}/itinerary`);
await addStopAfter(asha.page, "Mumbai", "Goa", "Pune");
await addStopAfter(asha.page, "Pune", "Goa", "Kolhapur");
await addStopAfter(asha.page, "Mumbai", "Pune", "Lonavala");
let r = await until(() => route(asha.page), (x) => x.includes("Lonavala"));
ok(/^Mumbai -.*-> Lonavala -.*-> Pune -.*-> Kolhapur -.*-> Goa$/.test(r), `stops added and one inserted in between: ${r}`);
await asha.page.locator('button[aria-label^="Travel mode from Pune to Kolhapur:"]').click();
await asha.page.getByRole("menuitemradio", { name: "Train" }).click();
r = await until(() => route(asha.page), (x) => x.includes("Pune -Train-> Kolhapur"));
ok(r.includes("Pune -Train-> Kolhapur"), "travel mode changed to Train");
await asha.page.reload({ waitUntil: "networkidle" });
ok((await route(asha.page)) === r, "itinerary persisted after refresh");
await go(bala, `${tripPath}/itinerary`);
ok((await route(bala.page)) === r, "Bala (another account) sees exactly the same itinerary");

console.log("10–12. Expenses: equal, exact, planned; late joiner");
await go(asha, `${tripPath}/expenses`);
await addExpense(asha, { title: "Fuel", amount: "999.99", date: "2026-12-06", people: ["Asha", "Bala"], category: "transport" });
await addExpense(asha, { title: "Homestay", amount: "1500", date: "2026-12-07", payer: "Bala", exact: { Asha: "1000", Bala: "500" }, category: "stay" });
await addExpense(asha, { title: "Goa villa", amount: "6000", date: "2026-12-10", planned: true, category: "stay" });
await asha.page.reload({ waitUntil: "networkidle" });
const ex = await text(asha.page);
ok(ex.includes("Fuel") && ex.includes("Homestay") && ex.includes("Goa villa"), "3 expenses saved and still there after refresh");
ok(ex.includes("₹500") && ex.includes("₹499.99"), "₹999.99 split equally: payer ₹500.00, Bala ₹499.99 (sums exactly)");

await signUp(chitra);
await joinWithCode(chitra, code);
await go(bala, `${tripPath}/expenses`);
await bala.page.getByRole("button", { name: "Add expense" }).first().click();
await dialog(bala.page).locator("#exp-date").fill("2026-12-07");
const chitraBox = dialog(bala.page).getByRole("checkbox", { name: /Chitra/ });
ok((await chitraBox.count()) === 1 && !(await chitraBox.isChecked()) && !(await chitraBox.isEnabled()), "late joiner: Chitra can't be added to a 7 Dec expense by a regular member");
await dialog(bala.page).getByRole("button", { name: "Cancel" }).click();
await go(chitra, `${tripPath}/expenses`);
await addExpense(chitra, { title: "Boat ride", amount: "300", date: "2026-12-09", category: "activities" });
ok((await text(chitra.page)).includes("Boat ride"), "Chitra (on a phone) added a 9 Dec expense, split three ways");
await go(bala, `${tripPath}/expenses`);
ok((await text(bala.page)).includes("Boat ride"), "Bala sees Chitra's expense (shared data)");

console.log("13. Balances");
// Fuel 999.99 (Asha; Asha 500.00 / Bala 499.99) · Homestay 1500 (Bala; Asha 1000 / Bala 500) · Boat 300 (Chitra; 100 each)
// Asha paid 999.99 consumed 1600.00 → −600.01 · Bala paid 1500 consumed 1099.99 → +400.01 · Chitra paid 300 consumed 100 → +200
await go(asha, `${tripPath}/balances`);
ok((await tile(asha.page, "Trip expenditure")) === "₹2,799.99", "trip expenditure ₹2,799.99 (planned villa excluded)");
ok((await tile(asha.page, "Planned (not included)")) === "₹6,000", "planned ₹6,000 shown separately");
const bal = (await asha.page.locator('ul[aria-label="Member balances"] > li').allInnerTexts()).map((t) => t.replace(/\s+/g, " "));
ok(bal.some((t) => t.includes("Asha") && t.includes("−₹600.01")) && bal.some((t) => t.includes("Bala") && t.includes("+₹400.01")) && bal.some((t) => t.includes("Chitra") && t.includes("+₹200")), "balances: Asha −₹600.01, Bala +₹400.01, Chitra +₹200");
ok((await asha.page.locator("tfoot").innerText()).includes("Sums to zero"), "net balances sum to zero");
ok(!/can't be settled/i.test(await text(asha.page)), "database and app calculations agree (no mismatch error)");

console.log("14–15. Settlement");
await go(bala, `${tripPath}/settlement`);
let cards = (await bala.page.locator('section[aria-label="Payments to make"] li').allInnerTexts()).map((t) => t.replace(/\s+/g, " "));
ok(cards.length === 2 && cards.some((c) => c.includes("Asha pays you ₹400.01")) && cards.some((c) => c.includes("Asha pays Chitra ₹200")), `2 transfers: ${cards.map((c) => c.slice(0, 40)).join(" | ")}`);
await bala.page.locator('section[aria-label="Payments to make"] li').filter({ hasText: "pays you" }).getByRole("button", { name: "Mark as settled" }).click();
await dialog(bala.page).getByRole("button", { name: "Yes, it's been paid" }).click();
await closedDialog(bala.page);
ok((await until(() => tile(bala.page, "Outstanding"), (v) => v === "₹200")) === "₹200", "Bala (receiver) marked ₹400.01 as received → ₹200 outstanding");
await go(asha, `${tripPath}/settlement`);
ok((await tile(asha.page, "Outstanding")) === "₹200" && (await text(asha.page)).includes("Asha paid Bala") === false && /You paid Bala ₹400\.01|Asha paid Bala ₹400\.01/.test((await text(asha.page)).replace("You paid", "Asha paid")), "Asha sees the same recorded payment after refresh");
await go(asha, `${tripPath}/expenses`);
ok((await text(asha.page)).includes("₹999.99"), "recording the payment did not change the expenses");

console.log("16. Analytics");
await go(asha, `${tripPath}/analytics`);
ok((await tile(asha.page, "Actual spend")) === "₹2,799.99" && (await tile(asha.page, "Planned")) === "₹6,000", "analytics: actual ₹2,799.99, planned ₹6,000");
ok((await tile(asha.page, "Members")) === "3" && (await tile(asha.page, "Expenses")) === "4", "analytics: 3 members, 4 expenses");
ok((await tile(asha.page, "Pending")) === "₹200", "analytics: ₹200 pending");
await asha.page.waitForSelector(".recharts-pie-sector", { timeout: 8000 });
ok((await asha.page.locator(".recharts-pie-sector").count()) === 3, "category donut: stay, transport, activities");
const days = await asha.page.locator('[aria-label^="Actual spend per day"]').getAttribute("aria-label");
ok(days.includes("6 Dec ₹999.99") && days.includes("7 Dec ₹1,500") && days.includes("9 Dec ₹300"), "day chart follows the expense dates");

console.log("17. Members (+ early leaver)");
await go(asha, `${tripPath}/members`);
let mem = await text(asha.page);
ok(mem.includes("Asha") && mem.includes("Bala") && mem.includes("Chitra") && /Admin/.test(mem) && mem.includes("Joined"), "members: names, roles, join times");
ok(mem.includes("₹999.99") && mem.includes("₹1,600") && mem.includes("+₹400.01"), "members: paid / consumed / net shown");
await asha.page.getByRole("button", { name: "Manage Chitra" }).click();
await asha.page.getByRole("menuitem", { name: /Mark as left/ }).or(asha.page.getByRole("button", { name: /Mark as left/ })).first().click();
mem = await until(() => text(asha.page), (t) => t.includes("Former members"));
ok(mem.includes("Former members") && mem.includes("Left"), "Chitra marked as left: shown under Former members with her history");
await go(chitra, tripPath);
ok(/not found|404|could not be found/i.test(await text(chitra.page).catch(() => "")) || (await chitra.page.title()).includes("404") || !chitra.page.url().includes(tripPath), "Chitra (left) can no longer open the trip");
await go(asha, `${tripPath}/expenses`);
await asha.page.getByRole("button", { name: "Add expense" }).first().click();
await dialog(asha.page).locator("#exp-date").fill("2026-12-11");
ok(!(await dialog(asha.page).getByRole("checkbox", { name: /Chitra/ }).isChecked()), "early leaver: Chitra not included by default after she left");
await dialog(asha.page).getByRole("button", { name: "Cancel" }).click();

console.log("Privacy");
await go(dev, tripPath);
ok(/not found|404/i.test((await dev.page.title()) + (await text(dev.page).catch(() => ""))), "an outsider opening the trip URL gets 404");
await go(dev, "/dashboard");
ok(!(await text(dev.page)).includes("Konkan Coast"), "the trip isn't on an outsider's dashboard");

console.log("18. Close the trip");
await go(bala, `${tripPath}/settlement`);
ok((await bala.page.getByRole("button", { name: "Review and close" }).count()) === 0, "Bala (member) has no close button");
await go(asha, `${tripPath}/settlement`);
await asha.page.getByRole("button", { name: "Review and close" }).click();
await dialog(asha.page).getByRole("button", { name: "Close trip" }).click();
await closedDialog(asha.page);
ok((await until(() => text(asha.page), (t) => t.includes("This trip is closed"))).includes("This trip is closed"), "Asha closed the trip; final settlement shown");
await go(bala, `${tripPath}/expenses`);
ok((await text(bala.page)).includes("closed") && (await bala.page.getByRole("button", { name: "Add expense" }).count()) === 0, "closed trip: Bala can't add expenses");
await go(bala, `${tripPath}/itinerary`);
ok((await bala.page.getByRole("button", { name: "Add stop here" }).count()) === 0, "closed trip: itinerary is read-only");
await go(bala, "/dashboard");
ok((await text(bala.page)).includes(`Konkan Coast ${RUN}`), "trip still on Bala's dashboard (history kept)");
await bala.page.screenshot({ path: `${OUT}/dashboard.png`, fullPage: true });

console.log("Real pages on a phone (390px)");
await asha.page.setViewportSize({ width: 390, height: 844 });
for (const sub of ["", "/itinerary", "/expenses", "/balances", "/settlement", "/analytics", "/members", "/settings"]) {
  await go(asha, tripPath + sub);
  const o = await asha.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok(o <= 0, `${sub || "/overview"}: no horizontal overflow (${o}px)`);
  await asha.page.screenshot({ path: `${OUT}/mobile${sub.replace("/", "-") || "-overview"}.png`, fullPage: true });
}
for (const path of ["/dashboard", "/trips/new", "/join"]) {
  await go(asha, path);
  const o = await asha.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok(o <= 0, `${path}: no horizontal overflow (${o}px)`);
}

ok(errors.length === 0, `no browser errors${errors.length ? ": " + errors.slice(0, 5).join(" | ") : ""}`);
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
