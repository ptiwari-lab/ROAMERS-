// Browser test for Balances + Settlement (demo trip, in-memory, same engine as real trips).
// One-time setup: npx playwright install --with-deps chromium
// Run against a running app: npm run dev, then npm run test:ui:settlement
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
const tile = async (label) => (await page.locator(`p:text-is("${label}")`).locator("xpath=../..").locator("p").nth(1).textContent())?.trim();
const cards = () => page.locator('section[aria-label="Payments to make"] li');
const cardTexts = async () => (await cards().allTextContents()).map((t) => t.replace(/\s+/g, " "));
const actAs = (label) => page.locator("#demo-actor").selectOption({ label });
async function until(fn, expect, ms = 3000) {
  let v;
  for (let t = 0; t < ms; t += 100) { v = await fn(); if (JSON.stringify(v) === JSON.stringify(expect)) return v; await page.waitForTimeout(100); }
  return v;
}
const closed = () => page.waitForFunction(() => !document.querySelector("dialog[open]"), null, { timeout: 5000 });
const markSettled = async (fromText) => {
  await cards().filter({ hasText: fromText }).getByRole("button", { name: "Mark as settled" }).click();
  await dialog().getByRole("button", { name: "Yes, it's been paid" }).click();
  await closed();
};

console.log("Balances page");
await page.goto(`${BASE}/demo/balances`, { waitUntil: "networkidle" });
ok((await tile("Trip expenditure")) === "₹56,880", "trip expenditure ₹56,880 (paid expenses only)");
ok((await tile("Total paid")) === "₹56,880" && (await tile("Total consumed")) === "₹56,880", "total paid = total consumed = ₹56,880");
ok((await tile("Planned (not included)")) === "₹42,000", "planned ₹42,000 shown separately and excluded");
const balanceCards = (await page.locator('ul[aria-label="Member balances"] > li').allTextContents()).map((t) => t.replace(/\s+/g, " "));
ok(balanceCards.length === 4, "a balance card for each of the 4 members (incl. Karan, who left)");
ok(balanceCards[0].includes("Riya") && balanceCards[0].includes("Gets back") && balanceCards[0].includes("+₹8,445.84"), "Riya: gets back +₹8,445.84 (creditor)");
ok(balanceCards.some((t) => t.includes("Neha") && t.includes("Owes") && t.includes("−₹2,237.50")), "Neha: owes −₹2,237.50 (only her shares from Day 4)");
ok(balanceCards.some((t) => t.includes("Karan") && t.includes("left") && t.includes("−₹264.17")), "Karan (left): owes −₹264.17");
ok(balanceCards.some((t) => t.includes("Aman") && t.includes("You owe") && t.includes("−₹5,944.17")), "Aman (you): owes −₹5,944.17");
ok((await page.locator("tfoot").textContent()).includes("Sums to zero ✓"), "breakdown table totals: net sums to zero");
ok((await page.getByText(/3 payments will settle everyone/).count()) === 1, "links to 3 settlement payments");

console.log("Settlement summary");
await page.goto(`${BASE}/demo/settlement`, { waitUntil: "networkidle" });
ok((await tile("Total trip cost")) === "₹56,880", "total trip cost ₹56,880");
ok((await tile("Members")) === "4", "4 members");
ok((await tile("Outstanding")) === "₹8,445.84", "outstanding ₹8,445.84");
ok((await tile("Transfers required")) === "3", "3 transfers required");
let t = await cardTexts();
ok(t.length === 3 && t.some((x) => x.includes("You pay Riya ₹5,944.17")) && t.some((x) => x.includes("Neha pays Riya ₹2,237.50")) && t.some((x) => x.includes("Karan pays Riya ₹264.17")), "cards: You→Riya ₹5,944.17, Neha→Riya ₹2,237.50, Karan→Riya ₹264.17");
ok(t.every((x) => x.includes("UPI, cash or bank transfer")), "each card has a clear payment instruction");

console.log("Permissions");
await actAs("Neha");
ok((await cards().getByRole("button", { name: "Mark as settled" }).count()) === 0, "Neha (member, not the receiver) can't mark payments settled");
ok((await page.getByText("Waiting for Riya or an admin to confirm.").count()) === 3, "…sees 'waiting for Riya or an admin'");
ok((await page.getByRole("button", { name: "Review and close" }).count()) === 0, "…and can't close the trip");

console.log("Receiver confirms a payment");
await actAs("Riya");
await markSettled("Karan pays you");
ok((await until(() => tile("Outstanding"), "₹8,181.67")) === "₹8,181.67", "outstanding drops by exactly ₹264.17 → ₹8,181.67");
ok((await tile("Transfers required")) === "2", "2 transfers left");
ok((await page.getByText(/₹264.17 of ₹8,445.84 settled/).count()) === 1, "progress: ₹264.17 of ₹8,445.84 settled");
ok((await page.locator('[role="progressbar"]').getAttribute("aria-valuenow")) === "3", "progress bar at 3%");
ok((await page.getByText("Karan paid You ₹264.17").count()) === 1, "listed under 'Payments marked as settled'");
ok((await page.getByRole("button", { name: "Undo" }).count()) === 0, "Riya (not admin) can't undo it");

console.log("Admin undoes it");
await actAs("Aman (admin)");
await page.getByRole("button", { name: "Undo" }).click();
await dialog().getByLabel("Reason (optional)").fill("Recorded by mistake");
await dialog().getByRole("button", { name: "Undo payment" }).click();
await closed();
ok((await until(() => tile("Outstanding"), "₹8,445.84")) === "₹8,445.84", "outstanding back to ₹8,445.84");
ok((await page.getByText(/undone by Aman: “Recorded by mistake”/).count()) === 1, "kept in the list as undone, with who and why");

console.log("Close the trip (admin)");
await page.getByRole("button", { name: "Review and close" }).click();
const review = (await dialog().textContent()).replace(/\s+/g, " ");
ok(review.includes("Total expenditure₹56,880") && review.includes("Outstanding₹8,445.84"), "review shows total expenditure and outstanding");
ok(review.includes("3 planned expenses are still not marked as paid"), "warns about the 3 planned expenses");
ok(review.includes("Aman pays Riya ₹5,944.17") && review.includes("Neha pays Riya ₹2,237.50"), "shows the proposed settlement");
ok(review.includes("Riya") && review.includes("+₹8,445.84"), "shows outstanding balances");
await dialog().getByLabel(/Note for the history/).fill("Home safe!");
await dialog().getByRole("button", { name: "Close trip" }).click();
await closed();
ok((await page.getByText("This trip is closed. Below is the final settlement.").count()) === 1, "closed banner with the final settlement");
ok((await page.getByText("“Home safe!”").count()) === 1, "closing recorded in the trip history with the note");
await page.screenshot({ path: `${OUT}/settlement-closed.png`, fullPage: true });

console.log("Payments still work after closing");
await markSettled("Neha pays Riya");
ok((await until(() => tile("Outstanding"), "₹6,208.34")) === "₹6,208.34", "Neha's payment recorded on the closed trip (outstanding ₹6,208.34)");

console.log("Reopen needs a reason");
await page.getByRole("button", { name: "Reopen trip" }).click();
ok(await dialog().getByRole("button", { name: "Reopen trip" }).isDisabled(), "reopen disabled until a reason is given");
await dialog().getByLabel(/Reason/).fill("Forgot the airport taxi");
await dialog().getByRole("button", { name: "Reopen trip" }).click();
await closed();
ok((await page.getByText("This trip is closed.", { exact: false }).count()) === 0, "trip reopened");
ok((await page.locator("li", { hasText: "Reopened by Aman" }).count()) === 1 && (await page.getByText("“Forgot the airport taxi”").count()) === 1, "reopening recorded with its reason (audit trail)");

console.log("Settle everything");
await markSettled("You pay Riya");
await markSettled("Karan pays Riya");
ok((await until(() => page.getByText("Everyone is settled up").count(), 1)) === 1, "'Everyone is settled up' once all payments are recorded");
ok((await tile("Outstanding")) === "₹0" && (await tile("Transfers required")) === "0", "outstanding ₹0, 0 transfers");
ok((await page.locator('[role="progressbar"]').getAttribute("aria-valuenow")) === "100", "progress 100%");
await page.screenshot({ path: `${OUT}/settlement-done.png`, fullPage: false });

console.log("Mobile layout");
await page.setViewportSize({ width: 390, height: 844 });
for (const path of ["/demo/balances", "/demo/settlement"]) {
  await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(overflow <= 0, `${path}: no horizontal page overflow on a phone (${overflow}px)`);
}
await page.screenshot({ path: `${OUT}/settlement-mobile.png`, fullPage: false });
ok((await cards().count()) === 3, "refresh resets the demo (nothing saved)");
ok(consoleErrors.length === 0, `no browser console errors${consoleErrors.length ? ": " + consoleErrors.join(" | ") : ""}`);

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
