// Browser test for Analytics + Members (demo trip). Run against a running app:
// npm run dev, then npm run test:ui:analytics
import { chromium } from "playwright";
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? "  ✓" : "  ✗"} ${m}`); };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const tile = async (label) => (await page.locator(`p:text-is("${label}")`).locator("xpath=../..").locator("p").nth(1).textContent())?.trim();

console.log("Analytics: figures");
await page.goto(`${BASE}/demo/analytics`, { waitUntil: "networkidle" });
ok((await tile("Actual spend")) === "₹56,880", "actual spend ₹56,880 (paid only)");
ok((await tile("Planned")) === "₹42,000", "planned ₹42,000 shown separately");
ok((await tile("Members")) === "4", "4 members (incl. one who left)");
ok((await tile("Expenses")) === "17", "17 expenses (14 paid + 3 planned)");
ok((await tile("Per trip day")) === "₹7,110", "₹56,880 over 8 days = ₹7,110 per day");
ok((await tile("Pending")) === "₹8,445.84", "pending ₹8,445.84 = Settlement outstanding");

console.log("Analytics: charts");
const legend = (await page.locator('ul[aria-label="Category breakdown"] li').allTextContents()).map((t) => t.replace(/\s+/g, " ").trim());
ok(legend.length === 5 && legend[0].includes("Stay") && legend[0].includes("₹23,400") && legend[0].includes("41%"), `category legend: ${legend[0]}`);
const pct = (await page.locator('ul[aria-label="Category breakdown"] li > span:last-child').allTextContents()).reduce((s, t) => s + Number(t.replace("%", "")), 0);
ok(pct === 100, `category percentages add up to 100 (${pct})`);
ok(!legend.some((t) => t.includes("₹42,000")), "planned bookings are not in the category chart");
await page.waitForSelector(".recharts-pie-sector", { timeout: 5000 });
ok((await page.locator(".recharts-pie-sector").count()) === 5, "donut has one slice per category");
ok((await page.locator(".recharts-bar-rectangle").count()) > 0, "bar charts rendered");
const dayLabel = await page.locator('[aria-label^="Actual spend per day"]').getAttribute("aria-label");
ok(dayLabel.includes("Fri, 4 Dec ₹23,020"), "day-by-day chart follows expense dates (Day 1 = ₹23,020)");
const memberLabel = await page.locator('[aria-label^="Paid and consumed per member"]').getAttribute("aria-label");
ok(memberLabel.includes("Riya paid ₹27,360, consumed ₹18,914.16") && memberLabel.includes("Neha paid ₹0, consumed ₹2,237.50"), "paid vs consumed chart uses the same numbers as Balances");
{ // "Stay" (41%) starts at 12 o'clock and runs clockwise, so 3 o'clock on the ring is inside it.
  await page.locator('[aria-label^="Spending by category"]').scrollIntoViewIfNeeded();
  const box = await page.locator('[aria-label^="Spending by category"]').boundingBox();
  await page.mouse.move(box.x + box.width / 2 + box.width * 0.4, box.y + box.height / 2, { steps: 5 });
  await page.waitForTimeout(300);
}
ok((await page.getByText(/41% · \d+ expenses?/).count()) >= 1, "donut tooltip on hover");
ok((await page.locator("tfoot").textContent()).includes("Sums to zero ✓"), "member table: nets sum to zero");

console.log("Members");
await page.goto(`${BASE}/demo/members`, { waitUntil: "networkidle" });
const rows = (await page.locator("main li").allTextContents()).map((t) => t.replace(/\s+/g, " "));
const row = (name) => rows.find((t) => t.includes(name) && t.includes("Joined")) ?? "";
ok(row("Aman").includes("Admin") && row("Aman").includes("₹10,870") && row("Aman").includes("₹16,814.17") && row("Aman").includes("−₹5,944.17"), "Aman: admin, paid, consumed, net");
ok(/gets back/i.test(row("Riya")) && row("Riya").includes("+₹8,445.84"), "Riya: gets back +₹8,445.84");
ok(row("Neha").includes("Member") && row("Neha").includes("₹2,237.50"), "Neha (late joiner): consumed only her later shares");
ok(row("Karan").includes("Left") && row("Karan").includes("−₹264.17"), "Karan: shown as left, history and balance kept");
ok((await page.getByText("Former members").count()) === 1, "former members listed separately");
ok((await page.getByRole("button", { name: /Invite member/ }).count()) === 0, "no dead 'Invite member' button");

console.log("Mobile");
await page.setViewportSize({ width: 390, height: 844 });
for (const p of ["/demo/analytics", "/demo/members"]) {
  await page.goto(`${BASE}${p}`, { waitUntil: "networkidle" });
  const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok(o <= 0, `${p}: no horizontal overflow at 390px (${o}px)`);
}
ok(errors.length === 0, `no browser errors${errors.length ? ": " + errors.join(" | ") : ""}`);
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
