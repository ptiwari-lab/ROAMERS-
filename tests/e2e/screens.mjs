// Visual review helper (not a test): seeds a small realistic scenario on the LOCAL
// TEST STAND-IN through the real UI, then screenshots every page at desktop and phone
// widths and reports horizontal overflow and console errors.
//   BASE_URL=http://localhost:3200 node tests/e2e/screens.mjs <outDir>
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3200";
const OUT = process.argv[2] ?? "test-results/screens";
mkdirSync(OUT, { recursive: true });
const RUN = Date.now().toString(36).slice(-4);
const browser = await chromium.launch();
const errors = [];
const dialog = (p) => p.locator("dialog[open]");
const closedDialog = (p) => p.waitForFunction(() => !document.querySelector("dialog[open]"), null, { timeout: 10000 });
const go = async (p, path) => { await p.goto(BASE + path, { waitUntil: "networkidle" }); await p.waitForTimeout(400); };

async function person(name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e}`));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource.*404/.test(m.text()) && errors.push(`${name}: ${m.text()}`));
  page.on("dialog", (d) => d.accept());
  return { name, ctx, page, email: `${name.toLowerCase()}-${RUN}@example.test` };
}
async function signUp(u, interests) {
  await go(u.page, "/signup");
  await u.page.getByLabel("Full name").fill(u.name);
  await u.page.getByLabel("Email").fill(u.email);
  await u.page.getByLabel("Password").fill("correct-horse-42");
  await u.page.getByRole("button", { name: "Create account" }).click();
  await u.page.waitForURL(/\/onboarding/, { timeout: 15000 });
  if (interests) {
    for (const i of interests) await u.page.getByRole("checkbox", { name: new RegExp(i) }).check();
    await u.page.getByRole("button", { name: "Save and continue" }).click();
  } else await u.page.getByRole("button", { name: "Skip for now" }).click();
  await u.page.waitForURL(/\/dashboard/, { timeout: 15000 });
}
async function createTrip(u, { name, origin, dest, start, end, budget }) {
  await go(u.page, "/trips/new");
  await u.page.getByLabel("Trip name").fill(name);
  await u.page.getByLabel("Origin").fill(origin);
  await u.page.getByLabel("Destination").fill(dest);
  await u.page.getByLabel("Start date").fill(start);
  await u.page.getByLabel("End date").fill(end);
  if (budget) await u.page.getByLabel(/Total budget/).fill(budget);
  await u.page.getByRole("button", { name: /Create trip/ }).click();
  await u.page.waitForURL(/\/trips\/[0-9a-f-]{36}$/, { timeout: 15000 });
  return new URL(u.page.url()).pathname;
}
async function addExpense(u, { title, amount, date, category, planned }) {
  await u.page.getByRole("button", { name: "Add expense" }).first().click();
  const d = dialog(u.page);
  await d.waitFor();
  await d.locator("#exp-title").fill(title);
  await d.locator("#exp-amount").fill(amount);
  await d.locator("#exp-date").fill(date);
  if (category) await d.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name: new RegExp(category, "i") }).click();
  if (planned) await d.getByRole("radio", { name: /Planned/ }).click();
  await d.getByRole("button", { name: /^Add (planned )?expense$/ }).click();
  await closedDialog(u.page);
}
async function inviteCode(u, tripPath) {
  await go(u.page, `${tripPath}/members`);
  const t = (await u.page.locator("body").innerText());
  return (t.match(/\b[A-Z0-9]{10}\b/) ?? [])[0];
}

const priya = await person("Priya");
const arjun = await person("Arjun");
const kavya = await person("Kavya");
// Shoot the public pages before signing in.
const anon = await person("Anon");
const shots = [];
async function shoot(u, path, name) {
  for (const [w, h, tag] of [[1280, 900, "d"], [390, 844, "m"]]) {
    await u.page.setViewportSize({ width: w, height: h });
    await go(u.page, path);
    // Scroll through so lazy images load before the full-page shot.
    await u.page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } window.scrollTo(0, 0); });
    await u.page.waitForLoadState("networkidle");
    await u.page.waitForTimeout(500);
    const over = await u.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    const broken = await u.page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.src));
    await u.page.screenshot({ path: `${OUT}/${name}-${tag}.png`, fullPage: true });
    shots.push({ name: `${name}-${tag}`, over, broken: broken.length });
  }
  await u.page.setViewportSize({ width: 1280, height: 900 });
}
await shoot(anon, "/", "landing");
await shoot(anon, "/login", "login");
await shoot(anon, "/signup", "signup");
await shoot(anon, "/credits", "credits");

await signUp(priya, ["Mountains", "Beaches", "Pilgrimages"]);
await signUp(arjun);
await signUp(kavya);
// Kavya's onboarding page (before she picks anything) for a screenshot
const goa = await createTrip(priya, { name: "Goa Beach Break", origin: "Mumbai", dest: "Goa", start: "2026-12-20", end: "2026-12-27", budget: "60000" });
const code = await inviteCode(priya, goa);
for (const u of [arjun, kavya]) {
  await go(u.page, `/join/${code}`);
  await u.page.getByRole("button", { name: /Join/ }).first().click();
  await u.page.waitForURL(/\/trips\/[0-9a-f-]{36}/, { timeout: 15000 });
}
await go(priya.page, `${goa}/expenses`);
await addExpense(priya, { title: "Beach villa (3 nights)", amount: "24000", date: "2026-12-20", category: "Stay" });
await addExpense(priya, { title: "Seafood dinner at Palolem", amount: "4800", date: "2026-12-21", category: "Food" });
await addExpense(arjun, { title: "Scooter rentals", amount: "3600", date: "2026-12-21", category: "Transport" }).catch(async () => {
  await go(arjun.page, `${goa}/expenses`);
  await addExpense(arjun, { title: "Scooter rentals", amount: "3600", date: "2026-12-21", category: "Transport" });
});
await go(priya.page, `${goa}/expenses`);
await addExpense(priya, { title: "Dudhsagar falls jeep safari", amount: "9000", date: "2026-12-24", category: "Activit", planned: true });
// An optional request so the request cards show
await priya.page.getByRole("button", { name: "Propose an expense" }).click();
await dialog(priya.page).getByRole("radio", { name: /^Optional/i }).check({ force: true });
await dialog(priya.page).locator("#r-title").fill("Parasailing");
await dialog(priya.page).locator("#r-amount").fill("4500");
await dialog(priya.page).getByRole("button", { name: /^Send request/ }).click();
await closedDialog(priya.page);
// A second, ongoing trip with a few stops, made public
const ladakh = await createTrip(arjun, { name: "Ladakh Road Trip", origin: "Manali", dest: "Leh", start: "2026-12-01", end: "2026-12-14" });
await go(arjun.page, `${ladakh}/settings`);
await arjun.page.getByRole("radio", { name: /^Public/ }).check({ force: true });
await arjun.page.getByRole("radio", { name: /^Open/ }).check({ force: true }).catch(() => {});
await arjun.page.getByLabel("Description").fill("Twelve days over the high passes to Pangong and Nubra.");
await arjun.page.getByLabel("Trip category").selectOption("road_trip");
await arjun.page.getByLabel(/Maximum participants/).fill("8");
await arjun.page.getByRole("button", { name: "Save visibility" }).click();
await arjun.page.waitForTimeout(800);
const varanasi = await createTrip(kavya, { name: "Varanasi Dev Deepawali", origin: "Delhi", dest: "Varanasi", start: "2027-01-10", end: "2027-01-14" });
await go(kavya.page, `${varanasi}/settings`);
await kavya.page.getByRole("radio", { name: /^Public/ }).check({ force: true });
await kavya.page.getByLabel("Trip category").selectOption("pilgrimage");
await kavya.page.getByRole("button", { name: "Save visibility" }).click();
await kavya.page.waitForTimeout(800);

const pages = [
  ["/dashboard", "dashboard"], ["/explore", "explore"], [goa, "trip-overview"], [`${goa}/itinerary`, "trip-itinerary"],
  [`${goa}/expenses`, "trip-expenses"], [`${goa}/balances`, "trip-balances"], [`${goa}/settlement`, "trip-settlement"],
  [`${goa}/analytics`, "trip-analytics"], [`${goa}/members`, "trip-members"], [`${goa}/settings`, "trip-settings"],
  ["/notifications", "notifications"], ["/profile", "profile"], ["/trips/new", "create-trip"], ["/join", "join"],
  ["/demo", "demo"], ["/onboarding", "onboarding"],
];
for (const [p, n] of pages) await shoot(priya, p, n);
await shoot(priya, ladakh.replace("/trips", "/explore"), "explore-detail");

for (const s of shots) console.log(`${s.over ? "OVERFLOW " : "ok       "} ${s.broken ? `BROKEN-IMG(${s.broken}) ` : ""}${s.name}`);
console.log(errors.length ? `console errors:\n  ${[...new Set(errors)].slice(0, 15).join("\n  ")}` : "no console errors");
await browser.close();
