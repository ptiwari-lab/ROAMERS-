// Focused end-to-end test of ROAMERS against a REAL Supabase project (through the app).
//
//   1. Make sure `npm run dev` is serving the app with your real .env.local (port 3000).
//   2. node --env-file=.env.local tests/real-supabase/journey.mjs
//   3. Afterwards, remove the test data: run tests/real-supabase/cleanup.sql in Supabase → SQL Editor.
//
// Test data it creates (and nothing else):
//   accounts  roamers-e2e-<run>-{asha,bala,chitra,dev}@example.test  (names "Asha Test" …)
//   one trip  "ROAMERS TEST <run> Konkan" (private), with its stops and expenses.
// No real personal or financial data. Only the PUBLIC key is involved (the app's own).
// It never edits existing data and never touches auth settings. If email confirmation is
// on, it stops BEFORE creating any account (bounced confirmation emails can get a
// project's email sending restricted).
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const SUPABASE = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const TARGET = process.env.TARGET ?? "real"; // "stand-in" only when validating this script locally
const RUN = Date.now().toString(36);
const TRIP = `ROAMERS TEST ${RUN} Konkan`;
const TZ = "Asia/Kolkata"; // new trips default to this time zone
const results = []; // { step, status, detail }
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? "  ✓" : "  ✗"} ${m}`); return c; };
const record = (step, status, detail = "") => { results.push({ step, status, detail }); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- Pre-flight (no writes) -------------------------------------------------
if (TARGET === "real") {
  if (!SUPABASE || !KEY) { console.log("BLOCKED: run with --env-file=.env.local"); process.exit(2); }
  const s = await fetch(`${SUPABASE}/auth/v1/settings`, { headers: { apikey: KEY } }).then((r) => r.json()).catch(() => null);
  if (!s) { console.log("BLOCKED: could not reach the Supabase project's auth service"); process.exit(2); }
  if (s.disable_signup) { console.log("BLOCKED: sign-ups are disabled in this Supabase project"); process.exit(2); }
  if (s.mailer_autoconfirm === false) {
    console.log("BLOCKED: 'Confirm email' is ON in Supabase (Authentication → Sign In / Providers → Email).\n" +
      "Automated test accounts can't confirm an email, and confirmation emails to test addresses would bounce.\nNo account or data was created.");
    process.exit(2);
  }
  const home = await fetch(BASE).catch(() => null);
  if (!home?.ok) { console.log(`BLOCKED: the app isn't running at ${BASE} (start it with npm run dev)`); process.exit(2); }
}
console.log(`Target: ${TARGET === "real" ? "REAL Supabase project (via the app at " + BASE + ")" : "LOCAL STAND-IN (script validation only)"}  · run ${RUN}\n`);

// ---- Helpers ------------------------------------------------------------------
const ist = (d = new Date()) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
};
const plusDays = (date, n) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/** Waits until the first whole minute strictly after `afterMs` has begun, and returns it (trip time zone, HH:MM). */
const minuteAfter = async (afterMs) => {
  const boundary = Math.floor(afterMs / 60000) * 60000 + 60000; // next HH:MM:00 after the event
  await sleep(Math.max(0, boundary + 1500 - Date.now()));
  return { ...ist(new Date(boundary)), ms: boundary };
};
const clock = (ms) => new Date(ms).toLocaleTimeString("en-GB", { timeZone: TZ });

const browser = await chromium.launch();
const errors = [];
async function person(first, viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${first}: ${e}`));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource.*404/.test(m.text()) && errors.push(`${first}: ${m.text().slice(0, 200)}`));
  page.on("dialog", (d) => d.accept());
  return { first, name: `${first} Test`, page, email: `roamers-e2e-${RUN}-${first.toLowerCase()}@example.test`, password: `Roamers-${RUN}-pw!` };
}
const dialog = (p) => p.locator("dialog[open]");
const closedDialog = (p) => p.waitForFunction(() => !document.querySelector("dialog[open]"), null, { timeout: 15000 });
const text = async (p) => (await p.locator("body").innerText()).replace(/\s+/g, " ");
async function until(fn, pred, ms = 10000) { let v; for (let t = 0; t < ms; t += 250) { v = await fn(); if (pred(v)) return v; await sleep(250); } return v; }
const go = async (u, path) => { await u.page.goto(BASE + path, { waitUntil: "networkidle" }); await u.page.waitForTimeout(300); };
const tile = async (page, label) => (await page.locator(`p:text-is("${label}")`).first().locator("xpath=../..").locator("p").nth(1).textContent().catch(() => null))?.trim();

async function signUp(u) {
  await go(u, "/signup");
  await u.page.getByLabel("Full name").fill(u.name);
  await u.page.getByLabel("Email").fill(u.email);
  await u.page.getByLabel("Password").fill(u.password);
  await u.page.getByRole("button", { name: "Create account" }).click();
  try { await u.page.waitForURL(/\/(dashboard|onboarding)/, { timeout: 20000 }); }
  catch { throw new Error(`sign-up did not sign ${u.first} in. Page says: "${(await text(u.page)).slice(0, 300)}"`); }
  if (u.page.url().includes("/onboarding")) {
    await u.page.getByRole("button", { name: "Skip for now" }).click();
    await u.page.waitForURL(/\/dashboard/, { timeout: 20000 });
  }
}
async function logIn(u) {
  await go(u, "/login");
  await u.page.getByLabel("Email").fill(u.email);
  await u.page.getByLabel("Password").fill(u.password);
  await u.page.getByRole("button", { name: "Log in" }).click();
  await u.page.waitForURL(/\/dashboard/, { timeout: 20000 });
}
async function logOut(u) {
  await go(u, "/dashboard");
  await u.page.getByRole("button", { name: "Log out" }).first().click();
  await u.page.waitForURL((x) => !x.pathname.startsWith("/dashboard"), { timeout: 20000 });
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
  if (payer) {
    const v = await d.locator("#exp-payer option").filter({ hasText: payer }).first().getAttribute("value");
    await d.locator("#exp-payer").selectOption(v);
  }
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
    for (const [who, v] of Object.entries(exact)) await d.getByLabel(new RegExp(`${who}.*'s share`)).fill(v);
  }
  await d.getByRole("button", { name: /^Add (planned )?expense$/ }).click();
  await closedDialog(u.page);
  // Let the page finish refreshing with the saved expense before doing anything else.
  await until(() => text(u.page), (t) => t.includes(title), 20000);
  await u.page.waitForLoadState("networkidle");
}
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

/** Runs one workflow; any exception marks it Failed with the actual error, then continues if possible. */
async function step(n, title, fn, { critical = false } = {}) {
  console.log(`\n${n}. ${title}`);
  const before = fail;
  try { await fn(); record(n, fail === before ? "Passed" : "Failed", fail === before ? "" : "see ✗ lines"); }
  catch (e) {
    fail++;
    const at = (String(e?.stack ?? "").match(/journey\.mjs:(\d+)/) ?? [])[1];
    const msg = String(e?.message ?? e).split("\n")[0].slice(0, 300) + (at ? ` (journey.mjs line ${at})` : "");
    console.log(`  ✗ ERROR: ${msg}`); record(n, "Failed", msg);
    if (critical) { finish(true); }
  }
}
async function finish(aborted = false) {
  console.log(`\n==== ${TARGET === "real" ? "REAL SUPABASE" : "LOCAL STAND-IN"} results (run ${RUN}) ====`);
  for (const r of results) console.log(`${String(r.step).padStart(2)}  ${r.status.padEnd(7)} ${r.detail}`);
  if (aborted) console.log("Stopped early: a later step depends on the one that failed.");
  console.log(`${pass} checks passed, ${fail} failed. Console/page errors: ${errors.length ? "\n  " + errors.slice(0, 10).join("\n  ") : "none"}`);
  console.log(`Test data to remove: accounts roamers-e2e-${RUN}-*@example.test, trip "${TRIP}" → run tests/real-supabase/cleanup.sql`);
  await browser.close();
  process.exit(fail || aborted ? 1 : 0);
}

const asha = await person("Asha"), bala = await person("Bala"), chitra = await person("Chitra", { width: 390, height: 844 }), dev = await person("Dev");
const today = ist().date;
let tripPath = "", tripId = "", code = "", t1 = "", t1ms = 0, balaJoinedMs = 0, r = "";

await step(1, "Sign-up, log-in and profile creation", async () => {
  await signUp(asha);
  ok(asha.page.url().endsWith("/dashboard"), "Asha signed up and landed on her dashboard");
  ok(/Asha/.test(await text(asha.page)), "dashboard greets her by name (profile created from sign-up)");
  await signUp(bala);
  await logOut(bala);
  await go(bala, "/dashboard");
  ok(bala.page.url().includes("/login"), "logged out: dashboard redirects to login");
  await go(bala, "/login");
  await bala.page.getByLabel("Email").fill(bala.email);
  await bala.page.getByLabel("Password").fill("wrong-password-123");
  await bala.page.getByRole("button", { name: "Log in" }).click();
  ok(/Incorrect|Invalid/i.test(await until(() => text(bala.page), (t) => /Incorrect|Invalid/i.test(t))), "wrong password rejected with a clear message");
  await logIn(bala);
  ok(true, "Bala logged back in with the right password");
  await go(bala, "/profile");
  ok((await text(bala.page)).includes("Bala Test"), "profile page shows the name saved at sign-up");
}, { critical: true });

await step(2, "Create a trip; it persists", async () => {
  await go(asha, "/trips/new");
  await asha.page.getByLabel("Trip name").fill(TRIP);
  await asha.page.getByLabel("Origin").fill("Mumbai");
  await asha.page.getByLabel("Destination").fill("Goa");
  await asha.page.getByLabel("Start date").fill(today);
  await asha.page.getByLabel("End date").fill(plusDays(today, 7));
  await asha.page.getByLabel("Currency").selectOption("INR");
  await asha.page.getByRole("button", { name: /Create trip/ }).click();
  await asha.page.waitForURL(/\/trips\/[0-9a-f-]{36}$/, { timeout: 20000 });
  tripPath = new URL(asha.page.url()).pathname; tripId = tripPath.split("/").pop();
  ok(!!tripId, `trip created → ${tripPath}`);
  await asha.page.reload({ waitUntil: "networkidle" });
  ok((await text(asha.page)).includes(TRIP), "trip page still loads after a refresh (read back from the database)");
  await go(asha, "/dashboard");
  ok((await until(() => text(asha.page), (t) => t.includes(TRIP))).includes(TRIP), "trip listed on Asha's dashboard");
}, { critical: true });

await step(3, "Invite link / join code", async () => {
  await go(asha, tripPath);
  const t = await until(() => text(asha.page), (x) => /join\/[A-Z2-9]{10}/.test(x));
  code = t.match(/\/join\/([A-Z2-9]{10})/)?.[1] ?? "";
  ok(!!code, `invite link shown (code ${code})`);
}, { critical: true });

await step(4, "Second account joins", async () => {
  await go(bala, `/join/${code}`);
  await bala.page.getByRole("button", { name: /Join/ }).first().click();
  await bala.page.waitForURL(/\/trips\/[0-9a-f-]{36}/, { timeout: 20000 });
  balaJoinedMs = Date.now();
  ok(bala.page.url().includes(tripPath), "Bala joined via the invite link");
}, { critical: true });

await step(5, "Both members see the shared trip", async () => {
  await go(bala, "/dashboard");
  ok((await until(() => text(bala.page), (t) => t.includes(TRIP))).includes(TRIP), "trip on Bala's dashboard");
  await go(asha, `${tripPath}/members`);
  const m = await text(asha.page);
  ok(m.includes("Asha Test") && m.includes("Bala Test"), "Asha's Members page lists both");
  await go(bala, `${tripPath}/members`);
  ok((await text(bala.page)).includes("Asha Test"), "Bala sees the same members");
});

await step(6, "Itinerary: add, insert, reorder, remove stops", async () => {
  await go(asha, `${tripPath}/itinerary`);
  await addStopAfter(asha.page, "Mumbai", "Goa", "Pune");
  await addStopAfter(asha.page, "Pune", "Goa", "Kolhapur");
  await addStopAfter(asha.page, "Mumbai", "Pune", "Lonavala");
  r = await until(() => route(asha.page), (x) => x.includes("Lonavala"));
  ok(/^Mumbai -.*-> Lonavala -.*-> Pune -.*-> Kolhapur -.*-> Goa$/.test(r), `added + inserted in between: ${r}`);
  await asha.page.getByRole("button", { name: "Move Kolhapur up" }).click();
  r = await until(() => route(asha.page), (x) => /Lonavala -.*-> Kolhapur -.*-> Pune/.test(x));
  ok(/^Mumbai -.*-> Lonavala -.*-> Kolhapur -.*-> Pune -.*-> Goa$/.test(r), `reordered (Kolhapur up): ${r}`);
  await asha.page.getByRole("button", { name: "Delete Lonavala" }).click();
  await dialog(asha.page).getByRole("button", { name: "Remove stop" }).click();
  await closedDialog(asha.page);
  r = await until(() => route(asha.page), (x) => !x.includes("Lonavala"));
  ok(/^Mumbai -.*-> Kolhapur -.*-> Pune -.*-> Goa$/.test(r), `removed Lonavala: ${r}`);
  const legs = (r.match(/->/g) ?? []).length, stops = r.split(/ -.*?-> /).length;
  ok(legs === stops - 1, `exactly one travel leg between each pair of stops (${stops} stops, ${legs} legs)`);
});

await step(7, "Travel mode change persists", async () => {
  await asha.page.locator('button[aria-label^="Travel mode from Kolhapur to Pune:"]').click();
  await asha.page.getByRole("menuitemradio", { name: "Train" }).click();
  r = await until(() => route(asha.page), (x) => x.includes("Kolhapur -Train-> Pune"));
  ok(r.includes("Kolhapur -Train-> Pune"), "Kolhapur → Pune set to Train");
  await asha.page.reload({ waitUntil: "networkidle" });
  ok((await route(asha.page)) === r, "same route and mode after refresh");
  await go(bala, `${tripPath}/itinerary`);
  ok((await route(bala.page)) === r, "Bala sees exactly the same itinerary");
});

await step(8, "Expenses: equal and exact splits (+ planned)", async () => {
  ({ time: t1, ms: t1ms } = await minuteAfter(balaJoinedMs)); // strictly after Asha and Bala joined
  console.log(`  · Bala joined ${clock(balaJoinedMs)} → expenses timed ${t1}`);
  await go(asha, `${tripPath}/expenses`);
  await addExpense(asha, { title: "TEST Fuel", amount: "999.99", date: today, time: t1, people: ["Asha", "Bala"], category: "transport" });
  await addExpense(asha, { title: "TEST Homestay", amount: "1500", date: today, time: t1, payer: "Bala", exact: { Asha: "1000", Bala: "500" }, category: "stay" });
  await addExpense(asha, { title: "TEST Villa", amount: "6000", date: plusDays(today, 3), planned: true, category: "stay" });
  await asha.page.reload({ waitUntil: "networkidle" });
  const ex = await text(asha.page);
  ok(ex.includes("TEST Fuel") && ex.includes("TEST Homestay") && ex.includes("TEST Villa"), "3 expenses saved and still there after refresh");
  ok(ex.includes("₹500") && ex.includes("₹499.99"), "₹999.99 split equally: ₹500.00 + ₹499.99 (adds up exactly)");
  ok(ex.includes("₹1,000"), "exact split ₹1,000 / ₹500 saved");
  await go(bala, `${tripPath}/expenses`);
  ok((await text(bala.page)).includes("TEST Homestay"), "Bala sees the expenses");
});

await step(9, "Late joiner and early leaver rules", async () => {
  await signUp(chitra);
  ok(Date.now() > t1ms, `Chitra joins after the ${t1} expenses (now ${clock(Date.now())})`);
  await go(chitra, `/join/${code}`);
  await chitra.page.getByRole("button", { name: /Join/ }).first().click();
  await chitra.page.waitForURL(/\/trips\/[0-9a-f-]{36}/, { timeout: 20000 });
  const chitraJoinedMs = Date.now();
  ok(true, `Chitra (on a phone) joined at ${clock(chitraJoinedMs)}`);
  await go(bala, `${tripPath}/expenses`);
  await bala.page.getByRole("button", { name: "Add expense" }).first().click();
  await dialog(bala.page).locator("#exp-date").fill(today);
  await dialog(bala.page).locator("#exp-time").fill(t1);
  const cb = dialog(bala.page).getByRole("checkbox", { name: /Chitra/ });
  ok((await cb.count()) === 1 && !(await cb.isChecked()) && !(await cb.isEnabled()), `late joiner: Chitra can't be put on a ${t1} expense by a regular member`);
  await dialog(bala.page).getByRole("button", { name: "Cancel" }).click();
  const { time: t2 } = await minuteAfter(chitraJoinedMs);
  console.log(`  · Chitra joined ${clock(chitraJoinedMs)} → her expense timed ${t2}`);
  await go(chitra, `${tripPath}/expenses`);
  await addExpense(chitra, { title: "TEST Boat ride", amount: "300", date: today, time: t2, category: "activities" });
  await go(asha, `${tripPath}/expenses`);
  const ex = await text(asha.page);
  ok(ex.includes("TEST Boat ride") && ex.includes("₹100"), `expense after she joined (${t2}) split three ways, ₹100 each`);
  // Early leaver: Asha (admin) marks Bala as left.
  await go(asha, `${tripPath}/members`);
  await asha.page.getByRole("button", { name: /Manage Bala/ }).click();
  await asha.page.getByRole("menuitem", { name: /Mark as left/ }).or(asha.page.getByRole("button", { name: /Mark as left/ })).first().click();
  ok((await until(() => text(asha.page), (t) => t.includes("Former members"))).includes("Former members"), "Bala marked as left (kept under Former members)");
  await go(asha, `${tripPath}/expenses`);
  await asha.page.getByRole("button", { name: "Add expense" }).first().click();
  await dialog(asha.page).locator("#exp-date").fill(plusDays(today, 1));
  ok(!(await dialog(asha.page).getByRole("checkbox", { name: /Bala/ }).isChecked()), "early leaver: Bala not included by default in a later expense");
  await dialog(asha.page).getByRole("button", { name: "Cancel" }).click();
  await addExpense(asha, { title: "TEST Ferry", amount: "600", date: plusDays(today, 1), category: "transport" });
  const ex2 = await text(asha.page);
  ok(ex2.includes("TEST Ferry") && ex2.includes("₹300"), "₹600 ferry split between the two remaining members (₹300 each)");
  ok(ex2.includes("₹499.99"), "Bala's earlier shares are unchanged after he left");
  await go(bala, tripPath);
  ok(/not found|could not be found/i.test(await text(bala.page)) || !bala.page.url().includes(tripPath), "Bala (left) can no longer open the trip");
});

await step(10, "Balances and settlement", async () => {
  // Expected (paise-exact): paid A 1,599.99 B 1,500 C 300 · consumed A 1,900 B 1,099.99 C 400
  // net A −300.01, B +400.01, C −100 → transfers: Asha→Bala ₹300.01, Chitra→Bala ₹100.
  await go(asha, `${tripPath}/balances`);
  ok((await tile(asha.page, "Trip expenditure")) === "₹3,399.99", `trip expenditure ₹3,399.99, planned villa excluded (got ${await tile(asha.page, "Trip expenditure")})`);
  const bal = (await asha.page.locator('ul[aria-label="Member balances"] > li').allInnerTexts()).map((t) => t.replace(/\s+/g, " "));
  ok(bal.some((t) => t.includes("Asha") && t.includes("−₹300.01")) && bal.some((t) => t.includes("Bala") && t.includes("+₹400.01")) && bal.some((t) => t.includes("Chitra") && t.includes("−₹100")), `balances Asha −₹300.01, Bala +₹400.01, Chitra −₹100 (${bal.map((b) => b.slice(0, 50)).join(" | ")})`);
  ok((await asha.page.locator("tfoot").innerText()).includes("Sums to zero"), "net balances sum to zero");
  ok(!/can't be settled/i.test(await text(asha.page)), "app and database calculations agree");
  await go(asha, `${tripPath}/settlement`);
  const cards = (await asha.page.locator('section[aria-label="Payments to make"] li').allInnerTexts()).map((t) => t.replace(/\s+/g, " "));
  ok(cards.length === 2 && cards.some((c) => c.includes("₹300.01") && c.includes("Bala")) && cards.some((c) => c.includes("Chitra") && c.includes("₹100") && c.includes("Bala")), `2 transfers: ${cards.map((c) => c.slice(0, 45)).join(" | ")}`);
  await asha.page.locator('section[aria-label="Payments to make"] li').filter({ hasText: "Chitra" }).getByRole("button", { name: "Mark as settled" }).click();
  await dialog(asha.page).getByRole("button", { name: "Yes, it's been paid" }).click();
  await closedDialog(asha.page);
  ok((await until(() => tile(asha.page, "Outstanding"), (v) => v === "₹300.01")) === "₹300.01", "Chitra's ₹100 recorded as paid → ₹300.01 outstanding");
  await go(chitra, `${tripPath}/settlement`);
  ok((await tile(chitra.page, "Outstanding")) === "₹300.01", "Chitra sees the same recorded payment");
  await go(asha, `${tripPath}/expenses`);
  ok((await text(asha.page)).includes("₹999.99"), "recording the payment did not change any expense");
});

await step(11, "Private trip hidden from an unrelated account", async () => {
  await signUp(dev);
  ok(!(await text(dev.page)).includes(TRIP), "not on Dev's dashboard");
  await go(dev, tripPath);
  ok(/not found|could not be found/i.test(await text(dev.page)), "opening the trip URL directly → not found");
  await go(dev, `${tripPath}/expenses`);
  ok(!(await text(dev.page)).includes("TEST Fuel"), "expenses page shows nothing of the trip");
  await go(dev, `/explore?q=${encodeURIComponent(TRIP)}`);
  ok(!(await text(dev.page)).includes(TRIP), "private trip not listed on Explore");
  await go(dev, "/join/ZZZZZZZZZZ");
  ok(/isn't valid|not valid|invalid|no longer|doesn't match|couldn't find/i.test(await text(dev.page)), "a made-up invite code is rejected");
});

await step(12, "Refresh, log out and back in: everything persists", async () => {
  await logOut(asha);
  await logIn(asha);
  ok((await until(() => text(asha.page), (t) => t.includes(TRIP))).includes(TRIP), "trip back on Asha's dashboard after logging in again");
  await go(asha, `${tripPath}/itinerary`);
  ok((await route(asha.page)) === r, "itinerary unchanged");
  await go(asha, `${tripPath}/expenses`);
  const ex = await text(asha.page);
  ok(["TEST Fuel", "TEST Homestay", "TEST Villa", "TEST Boat ride", "TEST Ferry"].every((x) => ex.includes(x)), "all 5 expenses still there");
  await go(asha, `${tripPath}/settlement`);
  ok((await tile(asha.page, "Outstanding")) === "₹300.01", "recorded payment still there");
});

await finish();
