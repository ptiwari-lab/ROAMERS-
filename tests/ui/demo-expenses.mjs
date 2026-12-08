// Browser test for the expense screen (demo trip, in-memory, same engine as real trips).
// One-time setup: npx playwright install --with-deps chromium
// Run against a running app: npm run dev, then npm run test:ui:expenses
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.argv[2] ?? "test-results";
mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? "  ✓" : "  ✗"} ${m}`); };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const consoleErrors = [];
page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
page.on("pageerror", (e) => consoleErrors.push(String(e)));

const dialog = () => page.locator("dialog[open]");
const card = (title) => page.locator("section ul.space-y-3 > li").filter({ has: page.locator("h4", { hasText: title }) });
const tile = async (label) => (await page.locator(`p:text-is("${label}")`).locator("xpath=../..").locator("p").nth(1).textContent())?.trim();
const shares = async (title) => {
  const items = await card(title).locator('ul[aria-label="Shares"] > li').allTextContents();
  // "AAman₹33.34" → "Aman ₹33.34" (first char is the avatar initial)
  return items.map((t) => t.replace(/^[A-Z]{1,2}(?=[A-Z][a-z]|You)/, "").replace(/(\D)(₹)/, "$1 $2").trim()).sort();
};
const cardCount = () => page.locator("section ul.space-y-3 > li").count();
async function until(fn, expect, ms = 3000) {
  let v;
  for (let t = 0; t < ms; t += 100) { v = await fn(); if (JSON.stringify(v) === JSON.stringify(expect)) return v; await page.waitForTimeout(100); }
  return v;
}
async function openAdd() {
  await page.getByRole("button", { name: "Add expense" }).first().click();
  await dialog().waitFor();
}
async function fillBasics({ title, amount, date, time = "" }) {
  await dialog().locator("#exp-title").fill(title);
  await dialog().locator("#exp-amount").fill(amount);
  await dialog().locator("#exp-date").fill(date);
  if (time) await dialog().locator("#exp-time").fill(time);
}
const submit = (name = "Add expense") => dialog().getByRole("button", { name, exact: true }).click();
const closed = () => page.waitForFunction(() => !document.querySelector("dialog[open]"), null, { timeout: 5000 });
const checked = async (name) => dialog().getByRole("checkbox", { name: new RegExp(name) }).isChecked();
const enabled = async (name) => dialog().getByRole("checkbox", { name: new RegExp(name) }).isEnabled();
const actAs = (name) => page.locator("#demo-actor").selectOption({ label: name });

await page.goto(`${BASE}/demo/expenses`, { waitUntil: "networkidle" });

console.log("Summary");
ok((await cardCount()) === 17, "17 demo expenses listed");
ok((await tile("Actual spent")) === "₹56,880", `total of paid expenses = ₹56,880 (${await tile("Actual spent")})`);
ok((await tile("Planned")) === "₹42,000", `planned (pre-booked) = ₹42,000 (${await tile("Planned")})`);
ok((await page.locator("section h3").count()) === 7, "expenses grouped into 7 dates");
ok(JSON.stringify(await shares("Dinner at Peacock Rooftop")) === JSON.stringify(["Karan ₹800", "Riya ₹800", "You ₹800"]), "Riya's ₹2,400 day-2 dinner: Aman (you)/Riya/Karan ₹800 each, Neha not charged");
ok(JSON.stringify(await shares("Scooter rental")) === JSON.stringify(["Karan ₹400", "Neha ₹400", "Riya ₹400", "You ₹400"]), "day-4 scooter rental split among all four");
ok((await shares("Bus tickets Pushkar")).includes("Neha ₹712.50"), "₹2,850 / 4 shown to the paisa (₹712.50)");
ok(!(await shares("Flights Udaipur")).some((s) => s.startsWith("Karan")), "Karan (left on day 7) not in the day-8 flights");
ok((await card("Dinner at Peacock Rooftop").textContent()).includes("gets back ₹1,600 from the others"), "payer's own share isn't owed to herself (gets back ₹1,600, not ₹2,400)");

console.log("1–2. Equal split with paise rounding (acting as Aman, admin)");
await openAdd();
await fillBasics({ title: "Chai and snacks", amount: "100", date: "2026-12-05", time: "17:00" });
ok((await checked("Aman")) && (await checked("Riya")) && (await checked("Karan")) && !(await checked("Neha")), "7. defaults to people on the trip that day (Neha excluded)");
ok((await dialog().getByText(/Joined .* after this date/).count()) === 1, "Neha's row explains she joined later");
ok(await enabled("Neha"), "…but an admin may still tick her");
await dialog().locator("#exp-payer").selectOption({ label: "Riya" });
await submit();
await closed();
ok(JSON.stringify(await until(() => shares("Chai and snacks"), ["Karan ₹33.33", "Riya ₹33.34", "You ₹33.33"])) === JSON.stringify(["Karan ₹33.33", "Riya ₹33.34", "You ₹33.33"]), "2. ₹100 / 3 → Riya (payer) ₹33.34, Aman and Karan ₹33.33");
ok((await tile("Actual spent")) === "₹56,980", "total updated to ₹56,980");

console.log("10. Admin override: include Neha in a day-2 expense");
await openAdd();
await fillBasics({ title: "Museum audio guides", amount: "900", date: "2026-12-05" });
await dialog().getByRole("checkbox", { name: /Neha/ }).check();
ok((await dialog().getByText("Admin override").count()) === 1, "form flags it as an admin override");
await submit();
await closed();
ok(JSON.stringify(await until(() => shares("Museum audio guides"), ["Aman ₹225", "Karan ₹225", "Neha ₹225", "Riya ₹225"])).includes("Neha ₹225"), "saved with Neha's share");
ok((await card("Museum audio guides").locator('[aria-label="admin override"]').count()) === 1, "card shows the override marker");

console.log("7. Member (Riya) can't add a late joiner to an earlier expense");
await actAs("Riya");
await openAdd();
await fillBasics({ title: "Lassi", amount: "300", date: "2026-12-05" });
ok(!(await enabled("Neha")), "Neha's checkbox is disabled for a member on day 2");
ok((await dialog().getByText(/only an admin can add them/).count()) >= 1, "explains only an admin can add her");

console.log("8. Late joiner included later; 9. early leaver excluded");
await dialog().locator("#exp-date").fill("2026-12-07");
await dialog().locator("#exp-time").fill("12:00");
ok((await checked("Neha")) && (await checked("Karan")), "8. day 4 at noon: Neha and Karan both included by default");
await dialog().locator("#exp-date").fill("2026-12-10");
ok(!(await checked("Karan")) && !(await enabled("Karan")) && (await checked("Neha")), "9. day 7 at noon: Karan (left 08:00) excluded and locked");
await dialog().locator("#exp-date").fill("2026-12-07");
await dialog().locator("#exp-time").fill("10:30");

console.log("3–4. Exact split validation");
await dialog().getByRole("radio", { name: /^Exact amounts/ }).click();
await dialog().getByLabel("Riya's share").fill("100");
await dialog().getByLabel("Aman's share").fill("100");
await dialog().getByLabel("Karan's share").fill("50");
await dialog().getByLabel("Neha's share").fill("40");
ok((await dialog().getByText("₹10 left to assign").count()) === 1, "live total shows ₹10 left to assign");
const before = await cardCount();
await submit();
ok((await dialog().getByRole("alert").textContent()).includes("₹10 short of the total"), "4. mismatched exact split blocked with a clear message");
ok((await cardCount()) === before, "4. nothing was added");
await dialog().getByLabel("Neha's share").fill("50");
ok((await dialog().getByText("Adds up ✓").count()) === 1, "live total confirms it adds up");
await submit();
await closed();
ok(JSON.stringify(await until(() => shares("Lassi"), ["Aman ₹100", "Karan ₹50", "Neha ₹50", "You ₹100"])) === JSON.stringify(["Aman ₹100", "Karan ₹50", "Neha ₹50", "You ₹100"]), "3. exact split saved as entered");

console.log("5. Only selected participants");
await openAdd();
await fillBasics({ title: "Henna for two", amount: "500", date: "2026-12-07", time: "15:00" });
await dialog().getByRole("checkbox", { name: /Aman/ }).uncheck();
await dialog().getByRole("checkbox", { name: /Karan/ }).uncheck();
await submit();
await closed();
ok(JSON.stringify(await until(() => shares("Henna for two"), ["Neha ₹250", "You ₹250"])) === JSON.stringify(["Neha ₹250", "You ₹250"]), "only Riya (you) and Neha share it");

console.log("Permissions in the demo (Riya)");
ok((await card("Shatabdi tickets").getByRole("button", { name: /Edit/ }).count()) === 0, "Riya can't edit Aman's expense (no edit button)");
ok((await card("Lassi").getByRole("button", { name: /Edit/ }).count()) === 1, "Riya can edit her own");

console.log("12. Planned → paid is counted once");
await actAs("Aman (admin)");
const plannedBefore = await tile("Planned");
const totalBefore = await tile("Actual spent");
await card("Lake-view hotel").getByRole("button", { name: "Mark as paid" }).click();
await until(() => tile("Planned"), "₹19,500");
ok((await tile("Planned")) === "₹19,500" && plannedBefore === "₹42,000", "planned drops by ₹22,500");
ok((await tile("Actual spent")) === "₹81,180" && totalBefore === "₹58,680", `total spent rises by exactly ₹22,500 (${totalBefore} → ${await tile("Actual spent")})`);
ok((await cardCount()) === 21, "still one entry for the hotel (no duplicate)");

console.log("Edit");
await card("Chai and snacks").getByRole("button", { name: /Edit/ }).click();
await dialog().waitFor();
await dialog().locator("#exp-amount").fill("120");
await submit("Save changes");
await closed();
ok(JSON.stringify(await until(() => shares("Chai and snacks"), ["Karan ₹40", "Riya ₹40", "You ₹40"])) === JSON.stringify(["Karan ₹40", "Riya ₹40", "You ₹40"]), "edited amount re-split (₹40 each)");

console.log("Filters");
await page.getByLabel("Category").selectOption("food");
ok((await until(cardCount, 8)) === 8, `category filter: 8 food expenses (4 demo + 4 added) (${await cardCount()})`);
await page.getByLabel("Paid by").selectOption({ label: "Paid by Riya" });
ok((await until(cardCount, 5)) === 5, `+ payer filter: Riya's 5 food expenses (${await cardCount()})`);
await page.getByRole("button", { name: "Clear" }).click();
await page.getByLabel("Date").selectOption("2026-12-05");
ok((await until(cardCount, 6)) === 6, `date filter: 6 expenses on 5 Dec (${await cardCount()})`);
await page.getByRole("button", { name: "Clear" }).click();
await page.getByRole("radio", { name: "planned" }).click();
ok((await until(cardCount, 2)) === 2, "status filter: 2 planned left");
await page.getByRole("button", { name: "Clear" }).click();

console.log("Delete with confirmation");
await card("Henna for two").getByRole("button", { name: /Delete/ }).click();
ok((await dialog().getByText("Delete this expense?").count()) === 1, "confirmation dialog shown");
await dialog().getByRole("button", { name: "Keep it" }).click();
ok((await card("Henna for two").count()) === 1, "'Keep it' keeps the expense");
await card("Henna for two").getByRole("button", { name: /Delete/ }).click();
await dialog().getByRole("button", { name: "Delete expense" }).click();
ok((await until(() => card("Henna for two").count(), 0)) === 0, "expense deleted after confirming");

await page.screenshot({ path: `${OUT}/expenses-desktop.png`, fullPage: false });

console.log("Validation");
await openAdd();
await submit();
ok((await dialog().getByRole("alert").textContent()).includes("title"), "empty form → asks for a title");
await dialog().locator("#exp-title").fill("x");
await dialog().locator("#exp-amount").fill("-5");
await submit();
ok((await dialog().getByRole("alert").textContent()).includes("negative"), "negative amount rejected");
await dialog().locator("#exp-amount").fill("0");
await submit();
ok((await dialog().getByRole("alert").textContent()).includes("more than zero"), "zero amount rejected");
await dialog().getByRole("button", { name: "Cancel" }).click();

console.log("Mobile layout");
await page.setViewportSize({ width: 390, height: 844 });
await page.reload({ waitUntil: "networkidle" });
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
ok(overflow <= 0, `no horizontal overflow on mobile (${overflow}px)`);
await openAdd();
const dlgOverflow = await page.evaluate(() => { const d = document.querySelector("dialog[open]"); return d.scrollWidth - d.clientWidth; });
ok(dlgOverflow <= 0, `add-expense dialog fits a phone (${dlgOverflow}px)`);
await page.screenshot({ path: `${OUT}/expenses-mobile-form.png` });
await dialog().getByRole("button", { name: "Cancel" }).click();
await page.screenshot({ path: `${OUT}/expenses-mobile.png`, fullPage: false });

console.log("Refresh resets the demo");
ok((await cardCount()) === 17, "back to the 17 original expenses (demo is never saved)");
ok(consoleErrors.length === 0, `no browser console errors${consoleErrors.length ? ": " + consoleErrors.join(" | ") : ""}`);

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
