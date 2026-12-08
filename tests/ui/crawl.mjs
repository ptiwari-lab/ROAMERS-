// Crawls every internal link reachable from the public + demo pages and checks:
// no 4xx/5xx, no browser errors, no horizontal overflow on a 390px phone.
// Run against a running app: npm run dev, then npm run test:ui:crawl
import { chromium } from "playwright";
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? "  ✓" : "  ✗"} ${m}`); };
const seen = new Set(), queue = ["/", "/demo", "/login", "/signup", "/setup"];
for (const width of [1280, 390]) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const todo = width === 1280 ? queue : [...seen];
  for (let i = 0; i < todo.length; i++) {
    const path = todo[i];
    errors.length = 0;
    const res = await page.goto(BASE + path, { waitUntil: "networkidle" });
    const status = res?.status() ?? 0;
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const landed = new URL(page.url()).pathname;
    ok(status < 400 && errors.length === 0 && (width > 400 || overflow <= 0),
      `${width}px ${path}${landed !== path ? ` → ${landed}` : ""} (${status}${width <= 400 ? `, overflow ${overflow}px` : ""})${errors.length ? " errors: " + errors.join(" | ").slice(0, 300) : ""}`);
    if (width === 1280) {
      seen.add(path);
      const hrefs = await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")));
      for (const h of hrefs) {
        if (!h || !h.startsWith("/") || h.startsWith("//")) continue;
        const clean = h.split("#")[0].split("?")[0];
        if (!seen.has(clean) && !todo.includes(clean)) todo.push(clean);
      }
    }
  }
  await page.close();
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
