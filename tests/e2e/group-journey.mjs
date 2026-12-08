// End-to-end test of the GROUP-TRAVEL features in the real app (not the demo), with
// four separate accounts: Team Leader, compulsory/optional expense requests (accept,
// decline, confirm, over-budget), budget, public/private trips, Explore, join requests,
// notifications, leadership transfer, announcements, travel interests.
//
// Runs against the LOCAL TEST STAND-IN (npm run preview:local), NOT a real Supabase project.
//   BASE_URL=http://localhost:3200 npm run test:e2e:group
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3200";
const OUT = process.argv[2] ?? "test-results/e2e-group";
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
  page.on("dialog", (d) => (d.type() === "prompt" ? d.accept("") : d.accept()));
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
const go = async (u, path) => { await u.page.goto(BASE + path, { waitUntil: "networkidle" }); await u.page.waitForTimeout(300); };
const sees = (u, re) => until(() => text(u.page), (t) => re.test(t));
const overflow = (u) => u.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);

async function signUp(u, { interests } = {}) {
  await go(u, "/signup");
  await u.page.getByLabel("Full name").fill(u.name);
  await u.page.getByLabel("Email").fill(u.email);
  await u.page.getByLabel("Password").fill("correct-horse-42");
  await u.page.getByRole("button", { name: "Create account" }).click();
  await u.page.waitForURL(/\/onboarding/, { timeout: 15000 });
  if (interests) {
    for (const i of interests) await u.page.getByRole("checkbox", { name: new RegExp(i) }).check();
    await u.page.getByRole("button", { name: "Save and continue" }).click();
  } else {
    await u.page.getByRole("button", { name: "Skip for now" }).click();
  }
  await u.page.waitForURL(/\/dashboard/, { timeout: 15000 });
}
async function propose(u, { kind, title, amount, people, exact }) {
  await u.page.getByRole("button", { name: "Propose an expense" }).click();
  const d = dialog(u.page);
  await d.waitFor();
  await d.getByRole("radio", { name: new RegExp(`^${kind}`, "i") }).check({ force: true });
  await d.locator("#r-title").fill(title);
  await d.locator("#r-amount").fill(amount);
  if (people) {
    for (const cb of await d.getByRole("checkbox").all()) {
      const label = await cb.evaluate((el) => el.closest("label")?.innerText ?? "");
      await cb.setChecked(people.some((p) => label.includes(p)));
    }
  }
  if (exact) {
    await d.getByRole("radio", { name: "Exact amounts" }).check({ force: true });
    for (const [who, v] of Object.entries(exact)) await d.getByLabel(`${who}'s share`).fill(v);
  }
  await d.getByRole("button", { name: /^Send request/ }).click();
  await closedDialog(u.page);
}
const card = (u, title) => u.page.locator("li[id^=request-]").filter({ hasText: title });

const leela = await person("Leela");
const manu = await person("Manu", { width: 390, height: 844 }); // phone
const nisha = await person("Nisha");
const om = await person("Om");

console.log("Sign-up and travel interests (Feature 5)");
await signUp(leela, { interests: ["Mountains", "Pilgrimages"] });
ok(true, "Leela signed up, saw the optional interests step and saved 2 interests");
await go(leela, "/profile");
ok(await leela.page.getByRole("checkbox", { name: /Mountains/ }).isChecked(), "interests are saved and editable on /profile");
ok(/Char Dham/.test(await text(leela.page)) && /never ask about, store or assume your religion/.test(await text(leela.page)), "pilgrimage shows destinations, not a religion question");
await signUp(manu);
ok(true, "Manu skipped onboarding");
await signUp(nisha);
await signUp(om);

console.log("Trip creation: Team Leader + budget (Features 3, 4)");
await go(leela, "/trips/new");
await leela.page.getByLabel("Trip name").fill(`Coorg ${RUN}`);
await leela.page.getByLabel("Origin").fill("Bengaluru");
await leela.page.getByLabel("Destination").fill("Coorg");
await leela.page.getByLabel("Start date").fill("2027-02-01");
await leela.page.getByLabel("End date").fill("2027-02-04");
await leela.page.getByLabel(/Total budget/).fill("6000");
await leela.page.getByRole("button", { name: /Create trip/ }).click();
await leela.page.waitForURL(/\/trips\/[0-9a-f-]{36}$/, { timeout: 15000 });
const tripUrl = leela.page.url();
const tripPath = new URL(tripUrl).pathname;
let t = await sees(leela, /0% used/);
ok(/You're the Team Leader/.test(t) && /Team Leader: Leela \(you\)/.test(t), "creator is shown as Team Leader in the trip header");
ok(/Budget/.test(t) && /₹6,000 total/.test(t) && /0% used/.test(t), "budget card shows ₹6,000, 0% used");
const code = (await leela.page.locator("code, [data-invite-code]").filter({ hasText: /^[A-Z0-9]{10}$/ }).first().textContent())?.trim()
  ?? (t.match(/\b[A-Z0-9]{10}\b/) ?? [])[0];
ok(/^[A-Z0-9]{10}$/.test(code ?? ""), `invite code read (${code})`);
for (const u of [manu, om]) {
  await go(u, `/join/${code}`);
  await u.page.getByRole("button", { name: /Join/ }).first().click();
  await u.page.waitForURL(/\/trips\/[0-9a-f-]{36}/, { timeout: 15000 });
}
ok(true, "Manu and Om joined with the invite code");

console.log("Optional expense request (Feature 1B)");
await go(manu, `${tripPath}/expenses`);
ok(!(await manu.page.getByRole("button", { name: "Propose an expense" }).count()), "a normal member has no 'Propose an expense' button");
await go(leela, `${tripPath}/expenses`);
await propose(leela, { kind: "Optional", title: "Rafting", amount: "3000", people: ["Manu", "Om", "Leela"] });
ok(/Rafting/.test(await sees(leela, /Rafting/)), "Leela proposed an optional ₹3,000 rafting trip to everyone");
await go(manu, "/dashboard");
t = await sees(manu, /Needs your answer/i);
ok(/Needs your answer/i.test(t) && /Rafting/.test(t) && /₹1,000/.test(t), "Manu's dashboard shows the pending request with his ₹1,000 share");
await go(manu, "/notifications");
t = await text(manu.page);
ok(/Optional expense: Rafting/.test(t) && /Unread/.test(t), "Manu has an unread notification for it");
await manu.page.getByRole("button", { name: /Optional expense: Rafting/ }).click();
await manu.page.waitForURL(/\/expenses#request-/, { timeout: 15000 });
ok(true, "clicking the notification opens the request on the Expenses page");
await card(manu, "Rafting").getByRole("button", { name: "Accept" }).click();
ok(/You accepted this request/.test(await sees(manu, /You accepted/)), "Manu accepted");
await go(om, `${tripPath}/expenses`);
await card(om, "Rafting").getByRole("button", { name: "Decline" }).click();
ok(/You declined this request/.test(await sees(om, /You declined/)), "Om declined");
await go(manu, "/notifications");
ok(!/Optional expense: Rafting.*● Unread/.test(await text(manu.page)), "the opened notification is now marked read");

console.log("Leader confirms: only accepted members are charged");
await go(leela, `${tripPath}/expenses`);
t = await text(leela.page);
ok(/2 accepted \(₹2,000\) · 1 declined · 0 pending/.test(t), "leader sees every response (2 accepted incl. self, 1 declined)");
await card(leela, "Rafting").getByRole("button", { name: /^Confirm 2 accepted/ }).click();
await dialog(leela.page).getByRole("button", { name: "Confirm expense" }).click();
await closedDialog(leela.page);
t = await sees(leela, /Confirmed/);
ok(/Confirmed/.test(t), "request confirmed");
const raftRow = leela.page.locator("li").filter({ has: leela.page.locator("h4", { hasText: "Rafting" }) }).first();
ok((await raftRow.innerText()).includes("Optional"), "the expense list labels it 'Optional'");
ok((await raftRow.getByRole("button", { name: /Edit Rafting/ }).count()) === 0, "confirmed request expenses can't be edited");

console.log("Compulsory request, decline, over-budget confirmation (Features 1A, 4)");
await propose(leela, { kind: "Compulsory", title: "Homestay", amount: "9000", exact: undefined, people: ["Manu", "Leela"] });
await go(manu, `${tripPath}/expenses`);
await card(manu, "Homestay").getByRole("button", { name: "Decline" }).click();
await sees(manu, /You declined/);
await go(leela, `${tripPath}/expenses`);
await card(leela, "Homestay").getByRole("button", { name: /^Confirm 1 accepted/ }).click();
await dialog(leela.page).getByRole("radio", { name: "Already paid" }).check({ force: true });
await dialog(leela.page).getByRole("button", { name: "Confirm expense" }).click();
t = await until(() => dialog(leela.page).innerText(), (x) => /Over budget/.test(x));
ok(/Over budget/.test(t), "confirming past the ₹6,000 budget shows an over-budget warning first");
await dialog(leela.page).getByRole("button", { name: /Confirm anyway/ }).click();
await closedDialog(leela.page);
ok(true, "leader explicitly confirmed anyway");
await go(leela, tripPath);
t = await sees(leela, /108% used/);
ok(/Over budget/.test(t) && /108% used/.test(t) && /₹500 over/.test(t), "budget card: 108% used, ₹500 over (₹4,500 paid + ₹2,000 committed vs ₹6,000)");
ok(/Paid so far ₹4,500/.test(t) && /Committed, unpaid ₹2,000/.test(t) && /Planned \(separate\) ₹0/.test(t), "paid, committed-unpaid and planned are shown separately (declined share not counted)");
await go(leela, "/dashboard");
ok(/has reached or gone over its budget/.test(await sees(leela, /budget/)), "dashboard shows the budget alert to the leader");
await go(leela, "/notifications");
t = await text(leela.page);
ok(/75%/.test(t) || /reached its budget/.test(t), "budget threshold notifications were sent");
ok(/Manu accepted "Rafting"/.test(t) && /Om declined "Rafting"/.test(t), "leader was notified of each response");
await leela.page.getByRole("button", { name: "Mark all as read" }).click();
ok(/all caught up/.test(await sees(leela, /all caught up/)), "mark all as read");

console.log("Public trip, Explore, approval joining (Features 2, 6, 8)");
await go(leela, `${tripPath}/settings`);
await leela.page.getByRole("radio", { name: /^Public/ }).check({ force: true });
await leela.page.getByRole("radio", { name: /^Approval required/ }).check({ force: true });
await leela.page.getByLabel("Description").fill("Coffee estates, waterfalls and a river day.");
await leela.page.getByLabel("Trip category").selectOption("mountains");
await leela.page.getByLabel(/Maximum participants/).fill("4");
await leela.page.getByLabel("Participation requirements").fill("Comfortable with 8 km walks.");
await leela.page.getByRole("button", { name: "Save visibility" }).click();
ok(/Saved/.test(await sees(leela, /Saved\./)), "Leela made the trip public (approval required, 4 places, requirements)");
// A private trip must never show up.
await go(manu, "/trips/new");
await manu.page.getByLabel("Trip name").fill(`Secret ${RUN}`);
await manu.page.getByLabel("Origin").fill("A");
await manu.page.getByLabel("Destination").fill("B");
await manu.page.getByLabel("Start date").fill("2027-03-01");
await manu.page.getByLabel("End date").fill("2027-03-02");
await manu.page.getByRole("button", { name: /Create trip/ }).click();
await manu.page.waitForURL(/\/trips\/[0-9a-f-]{36}$/, { timeout: 15000 });
const secretPath = new URL(manu.page.url()).pathname;
await go(nisha, "/explore");
t = await text(nisha.page);
ok(t.includes(`Coorg ${RUN}`), "Explore lists the public trip");
ok(!t.includes(`Secret ${RUN}`), "Explore never lists a private trip");
ok(!(await nisha.page.locator("main").innerText()).includes("@example.test"), "no email addresses in the Explore listings");
await go(nisha, `/explore${secretPath.replace("/trips", "")}`);
ok((await nisha.page.title()).match(/not found|404/i) || /could not be found|not found/i.test(await text(nisha.page)), "a private trip's Explore URL is a 404");
await go(nisha, `/explore?q=coorg&category=mountains&space=1`);
ok((await text(nisha.page)).includes(`Coorg ${RUN}`), "search + category + has-space filters match it");
await go(nisha, `/explore?category=beach`);
ok(!(await text(nisha.page)).includes(`Coorg ${RUN}`), "a non-matching category filter hides it");
await go(nisha, `/explore`);
await nisha.page.getByRole("link", { name: new RegExp(`Coorg ${RUN}`) }).click();
await nisha.page.waitForURL(/\/explore\/[0-9a-f-]{36}/);
t = await sees(nisha, /Before you join/);
ok(/Comfortable with 8 km walks/.test(t) && /Team Leader/.test(t) && /Leela/.test(t) && /3 of 4 taken · 1 left/.test(t), "detail page shows requirements, leader and places before joining");
if (!/3 of 4 taken/.test(t)) console.log("    DETAIL:", t.slice(0, 900));
ok(await nisha.page.getByRole("button", { name: "Ask to join" }).isDisabled(), "can't ask until the requirements are confirmed");
await nisha.page.getByLabel(/read the requirements/).check();
await nisha.page.getByLabel(/Message to the leader/).fill("Love waterfalls!");
await nisha.page.getByRole("button", { name: "Ask to join" }).click();
ok(/Request sent/.test(await sees(nisha, /Request sent/)), "request is pending");
await go(nisha, tripPath);
ok(/not found|could not be found/i.test(await text(nisha.page)), "a pending requester still can't open the trip");
await go(leela, "/dashboard");
ok(/Nisha asked to join/.test(await sees(leela, /asked to join/)), "leader's dashboard lists the join request");
await go(leela, `${tripPath}/members`);
t = await text(leela.page);
ok(/Join requests \(1\)/.test(t) && /Love waterfalls!/.test(t) && /accepted the requirements/.test(t) && !t.includes(nisha.email), "leader sees name, message and acknowledgement, not the email");
await leela.page.getByRole("button", { name: "Approve" }).click();
await sees(leela, /Join requests \(0\)/);
await go(nisha, "/notifications");
ok(/You're in!/.test(await text(nisha.page)), "Nisha is notified of the approval");
await nisha.page.getByRole("button", { name: /You're in!/ }).click();
await nisha.page.waitForURL(new RegExp(`${tripPath}$`), { timeout: 15000 });
t = await sees(nisha, /Coorg|not found/i);
ok(/Coorg/.test(t) && !/not found/i.test(t), "…and can now open the trip");
if (!/Coorg/.test(t) || /not found/i.test(t)) console.log("    AFTER APPROVAL:", nisha.page.url(), t.slice(0, 400));

console.log("Leadership transfer and announcements (Features 3, 7)");
await go(leela, `${tripPath}/members`);
await leela.page.getByLabel("Hand leadership to").selectOption({ label: "Manu" });
await leela.page.getByRole("button", { name: "Transfer" }).click();
ok(/Leadership transferred/.test(await sees(leela, /Leadership transferred/)), "Leela handed leadership to Manu");
t = await text(leela.page);
ok(/Leadership history/.test(t) && /Leela → Manu/.test(t), "change recorded in leadership history");
await go(manu, tripPath);
t = await sees(manu, /Team Leader/);
ok(/You're the Team Leader/.test(t), "Manu now sees he's the Team Leader");
await go(leela, `${tripPath}/expenses`);
ok(!(await leela.page.getByRole("button", { name: "Propose an expense" }).count()), "Leela (still admin) no longer has leader-only expense tools");
await manu.page.getByLabel("Announcement").fill("Meet at Majestic, 6 AM sharp");
await manu.page.getByRole("button", { name: "Post announcement" }).click();
await sees(manu, /Posted/);
await go(om, "/notifications");
t = await text(om.page);
ok(/New announcement/.test(t) && /Manu is now the Team Leader/.test(t), "members are notified of the announcement and the leadership change");
await go(om, tripPath);
await sees(om, /Announcements/);
ok(/Meet at Majestic, 6 AM sharp/.test(await text(om.page)), "announcement shown on the trip overview");

console.log("Phone layout (390px)");
for (const path of ["/explore", "/notifications", "/profile", `${tripPath}/expenses`, `${tripPath}/members`, `${tripPath}/settings`, tripPath, "/dashboard"]) {
  await go(manu, path);
  const of = await overflow(manu);
  ok(!of, `no horizontal overflow on ${path.replace(tripPath, "/trips/…")}`);
  if (of) console.log("    WIDE:", await manu.page.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).slice(-6).map((e) => `${e.tagName}.${(e.className?.toString?.() ?? "").slice(0, 80)} right=${Math.round(e.getBoundingClientRect().right)} "${(e.textContent ?? "").slice(0, 40)}"`).join("\n      ")));
}
await manu.page.screenshot({ path: `${OUT}/phone-dashboard.png`, fullPage: true });
await go(leela, `${tripPath}/expenses`);
await leela.page.screenshot({ path: `${OUT}/expenses-requests.png`, fullPage: true });
await go(nisha, "/explore");
await nisha.page.screenshot({ path: `${OUT}/explore.png`, fullPage: true });

ok(errors.length === 0, `no page errors${errors.length ? ": " + errors.slice(0, 5).join(" | ") : ""}`);
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
