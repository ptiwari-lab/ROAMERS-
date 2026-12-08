// Browser test for the demo route planner (Ajmer insert, mode change, delete, reorder, drag, mobile).
// One-time setup: npx playwright install --with-deps chromium
// Run against a running app: npm run dev, then npm run test:ui
import { chromium } from "playwright";
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.argv[2] ?? "test-results";
await import("node:fs").then((fs) => fs.mkdirSync(OUT, { recursive: true }));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? "  ✓" : "  ✗"} ${m}`); };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

// Read the route from the timeline: stop names in order + each leg's "from to: mode".
async function readRoute() {
  const stops = await page.$$eval('ol[aria-label="Itinerary"] > li h3', (els) => els.map((e) => e.textContent.trim()));
  const legs = await page.$$eval('ol[aria-label="Itinerary"] button[aria-haspopup="menu"]', (els) =>
    els.map((e) => e.getAttribute("aria-label").replace(/^Travel mode from /, "").replace(/\. Change$/, "")));
  return { stops, legs };
}
/** Poll until the route matches (operations commit asynchronously), max 3s. */
async function settled(expect, key = (r) => routeStr(r)) {
  let r;
  for (let i = 0; i < 30; i++) {
    r = await readRoute();
    if (key(r) === expect) return r;
    await page.waitForTimeout(100);
  }
  return r;
}
function routeStr({ stops, legs }) {
  return stops.map((s, i) => s + (i < legs.length ? ` -${legs[i].split(": ")[1]}-> ` : "")).join("");
}
function checkLegs({ stops, legs }, label) {
  const expected = stops.slice(0, -1).map((s, i) => `${s} to ${stops[i + 1]}`);
  const actual = legs.map((l) => l.split(": ")[0]);
  ok(JSON.stringify(expected) === JSON.stringify(actual) && new Set(actual).size === actual.length,
    `${label}: exactly one leg per consecutive pair (${legs.length} legs, ${stops.length} stops)`);
}
async function addStopAfter(fromName, toName, fields) {
  const leg = page.locator('ol[aria-label="Itinerary"] > li').filter({ has: page.locator(`button[aria-label^="Travel mode from ${fromName} to ${toName}:"]`) });
  await leg.getByRole("button", { name: "Add stop here" }).click();
  await fillDialog(fields);
}
async function fillDialog({ name, location, arrival, departure, notes }) {
  const dlg = page.locator("dialog[open]");
  await dlg.waitFor();
  if (name !== undefined) await dlg.getByLabel("Stop name").fill(name);
  if (location) await dlg.getByLabel("Location").fill(location);
  if (arrival) await dlg.getByLabel("Planned arrival").fill(arrival);
  if (departure) await dlg.getByLabel("Planned departure").fill(departure);
  if (notes !== undefined) await dlg.getByLabel("Notes").fill(notes);
  await dlg.locator('button[type="submit"]').click();
  await page.locator("dialog[open]").waitFor({ state: "detached" }).catch(() => {});
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
}

await page.goto(`${BASE}/demo/itinerary`, { waitUntil: "networkidle" });
let r = await readRoute();
ok(routeStr(r) === "Delhi -Train-> Jaipur -Car / Cab-> Pushkar -Bus-> Udaipur", `initial demo route: ${routeStr(r)}`);
ok(await page.getByText("not saved").first().isVisible(), "demo is labelled as not saved");
ok((await page.getByText("Origin", { exact: true }).count()) >= 1 && (await page.getByText("Destination", { exact: true }).count()) >= 1, "origin and destination labelled");
checkLegs(r, "initial");
await page.screenshot({ path: `${OUT}/01-demo-initial.png`, fullPage: true });

console.log("2. Insert Ajmer between Jaipur and Pushkar");
await addStopAfter("Jaipur", "Pushkar", { name: "Ajmer", location: "Ajmer Junction", arrival: "2026-12-06T11:00", departure: "2026-12-06T16:00", notes: "Ajmer Sharif Dargah" });
r = await readRoute();
ok(routeStr(r) === "Delhi -Train-> Jaipur -Car / Cab-> Ajmer -Car / Cab-> Pushkar -Bus-> Udaipur", routeStr(r));
checkLegs(r, "after Ajmer");
ok(await page.getByText("Ajmer Sharif Dargah").isVisible(), "Ajmer notes shown");
ok(await page.getByText("5h", { exact: false }).first().isVisible(), "Ajmer stay duration shown");

console.log("3. Change Jaipur → Ajmer to Bus");
await page.locator('button[aria-label^="Travel mode from Jaipur to Ajmer:"]').click();
await page.getByRole("menuitemradio", { name: "Bus" }).click();
r = await settled("Delhi -Train-> Jaipur -Bus-> Ajmer -Car / Cab-> Pushkar -Bus-> Udaipur");
ok(routeStr(r) === "Delhi -Train-> Jaipur -Bus-> Ajmer -Car / Cab-> Pushkar -Bus-> Udaipur", routeStr(r));
await page.screenshot({ path: `${OUT}/02-demo-ajmer-bus.png`, fullPage: true });

console.log("1. Add a new stop before the destination");
await page.getByRole("button", { name: "Add a stop before Udaipur" }).click();
await fillDialog({ name: "Chittorgarh", location: "Chittorgarh Fort" });
r = await readRoute();
ok(routeStr(r) === "Delhi -Train-> Jaipur -Bus-> Ajmer -Car / Cab-> Pushkar -Bus-> Chittorgarh -Bus-> Udaipur", routeStr(r));
checkLegs(r, "after Chittorgarh");

console.log("Validation inside the dialog");
await page.getByRole("button", { name: "Add a stop before Udaipur" }).click();
await page.locator("dialog[open]").getByLabel("Planned arrival").fill("2026-12-09T10:00");
await page.locator("dialog[open]").getByLabel("Planned departure").fill("2026-12-08T10:00");
await page.locator("dialog[open]").getByLabel("Stop name").fill("Bad times");
await page.locator('dialog[open] button[type="submit"]').click();
ok(await page.locator("dialog[open]").getByRole("alert").filter({ hasText: "before arrival" }).isVisible(), "departure-before-arrival error shown in dialog");
await page.keyboard.press("Escape");
await page.waitForFunction(() => !document.querySelector("dialog[open]"));
ok((await readRoute()).stops.length === 6, "invalid stop not added");

console.log("4. Delete Chittorgarh (with confirmation)");
await page.getByRole("button", { name: "Delete Chittorgarh" }).click();
ok(await page.locator("dialog[open]").getByText("Remove Chittorgarh?").isVisible(), "confirmation dialog shown");
await page.locator("dialog[open]").getByRole("button", { name: "Remove stop" }).click();
await page.waitForFunction(() => !document.querySelector("dialog[open]"));
r = await settled("Delhi -Train-> Jaipur -Bus-> Ajmer -Car / Cab-> Pushkar -Bus-> Udaipur");
ok(routeStr(r) === "Delhi -Train-> Jaipur -Bus-> Ajmer -Car / Cab-> Pushkar -Bus-> Udaipur", routeStr(r));
checkLegs(r, "after delete");
ok((await page.getByRole("button", { name: "Delete Delhi" }).count()) === 0 && (await page.getByRole("button", { name: "Delete Udaipur" }).count()) === 0,
  "origin/destination have no delete control");

console.log("5. Reorder: move Ajmer down");
ok(await page.getByRole("button", { name: "Move Jaipur up" }).isDisabled(), "first intermediate can't move above origin");
await page.getByRole("button", { name: "Move Ajmer down" }).click();
r = await settled("Delhi,Jaipur,Pushkar,Ajmer,Udaipur", (x) => x.stops.join(","));
ok(r.stops.join(",") === "Delhi,Jaipur,Pushkar,Ajmer,Udaipur", `order now ${r.stops.join(" → ")}`);
checkLegs(r, "after reorder");
console.log("   drag-and-drop: Ajmer onto Jaipur");
const cardOf = (n) => page.locator('ol[aria-label="Itinerary"] > li').filter({ has: page.locator(`h3:text-is("${n}")`) }).locator('[draggable="true"]');
await cardOf("Ajmer").dragTo(cardOf("Jaipur"));
r = await settled("Delhi,Ajmer,Jaipur,Pushkar,Udaipur", (x) => x.stops.join(","));
ok(r.stops.join(",") === "Delhi,Ajmer,Jaipur,Pushkar,Udaipur", `after drag: ${r.stops.join(" → ")}`);
checkLegs(r, "after drag");

console.log("Edit a stop");
await page.getByRole("button", { name: "Edit Jaipur" }).click();
await fillDialog({ notes: "Pink City walking tour" });
ok(await page.getByText("Pink City walking tour").isVisible(), "edited notes shown");

console.log("Mobile layout");
await page.setViewportSize({ width: 390, height: 844 });
await page.screenshot({ path: `${OUT}/03-demo-mobile.png`, fullPage: true });
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
ok(overflow <= 0, `no horizontal page overflow on mobile (${overflow}px)`);
const nameWidths = await page.$$eval('ol[aria-label="Itinerary"] > li h3', (els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
ok(Math.min(...nameWidths) > 150, `stop names get the full card width on mobile (min ${Math.min(...nameWidths)}px)`);

console.log("6. Refresh resets the demo (it is never persisted)");
await page.setViewportSize({ width: 1360, height: 900 });
await page.reload({ waitUntil: "networkidle" });
r = await readRoute();
ok(routeStr(r) === "Delhi -Train-> Jaipur -Car / Cab-> Pushkar -Bus-> Udaipur", "demo back to the original route after refresh");

ok(errors.length === 0, `no browser console errors${errors.length ? ": " + errors.join(" | ") : ""}`);
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
