// Dev tool: find openly licensed photos on Wikimedia Commons for each slot, save
// candidate contact sheets, and (with --pick) download the chosen ones into
// public/images/ with attribution in public/images/credits.json.
//   node scripts/curate-images.mjs candidates <outDir>
//   node scripts/curate-images.mjs pick <outDir> slug=N slug=N ...
import sharp from "sharp";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const UA = "ROAMERSImageCuration/1.0 (open-source travel app; image curation script)";
export const SLOTS = {
  goa: "Palolem beach Goa", manali: "Solang valley Manali snow", ladakh: "Pangong Tso lake Ladakh",
  jaipur: "Hawa Mahal Jaipur", udaipur: "Lake Pichola Udaipur City Palace", varanasi: "Varanasi ghats Ganges boats",
  rishikesh: "Rishikesh Ganges Laxman Jhula", kerala: "Kerala backwaters houseboat", coorg: "Coorg Kodagu coffee hills",
  hampi: "Hampi Virupaksha temple", munnar: "Munnar tea plantation", andaman: "Havelock island Radhanagar beach",
  amritsar: "Golden Temple Amritsar", darjeeling: "Darjeeling tea garden Kanchenjunga", mumbai: "Gateway of India Mumbai",
  delhi: "India Gate New Delhi", agra: "Taj Mahal Agra", bodhgaya: "Mahabodhi Temple Bodh Gaya",
  kedarnath: "Kedarnath temple mountains", spiti: "Key Monastery Spiti valley", jaisalmer: "Jaisalmer sand dunes camels",
  camping: "camping tents Himalaya", trekking: "trekking Himalaya trail hikers", wildlife: "Bengal tiger Ranthambore",
  roadtrip: "Manali Leh highway road", food: "Indian thali food", ajmer: "Ajmer Sharif Dargah", oldgoa: "Basilica of Bom Jesus Goa",
  shravanabelagola: "Shravanabelagola Gommateshwara", group: "group of hikers Himalaya trek",
  kashmir: "Dal Lake Srinagar shikara", meghalaya: "Living root bridge Meghalaya", pondicherry: "Pondicherry French Quarter street",
  mysore: "Mysore Palace", ooty: "Ooty Nilgiri hills tea", sikkim: "Gangtok Sikkim mountains", pushkar: "Pushkar lake ghats",
  gokarna: "Gokarna beach Karnataka", auli: "Auli Uttarakhand snow", khajuraho: "Khajuraho temples", tawang: "Tawang monastery",
  friends: "friends road trip India", backpackers: "backpackers Himalaya", jodhpur: "Mehrangarh Fort Jodhpur", kutch: "Rann of Kutch white desert",
};
const OK_LICENSE = /^(cc0|cc[- ]by(-sa)?[- ]?[1-4]|public domain|pd)/i;
const strip = (h = "") => h.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

async function search(q, width, quality) {
  const p = new URLSearchParams({
    action: "query", format: "json", generator: "search", gsrnamespace: "6", gsrlimit: "20",
    gsrsearch: `${q} filetype:bitmap${quality ? " incategory:Quality_images" : ""}`,
    prop: "imageinfo", iiprop: "url|extmetadata|size", iiurlwidth: String(width),
  });
  let j;
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(`https://commons.wikimedia.org/w/api.php?${p}`, { headers: { "User-Agent": UA } });
    if (r.ok) { j = await r.json(); break; }
    if (attempt >= 6) throw new Error(`HTTP ${r.status} for ${q}`);
    await sleep(10000 * (attempt + 1));
  }
  return Object.values(j.query?.pages ?? {}).sort((a, b) => a.index - b.index).flatMap((pg) => {
    const ii = pg.imageinfo?.[0]; const m = ii?.extmetadata ?? {};
    const lic = strip(m.LicenseShortName?.value);
    if (!ii || ii.width < 1600 || ii.width / ii.height < 1.25 || ii.width / ii.height > 2.2 || !OK_LICENSE.test(lic)) return [];
    return [{ title: pg.title, thumb: ii.thumburl, page: ii.descriptionurl, license: lic, licenseUrl: m.LicenseUrl?.value ?? null, author: strip(m.Artist?.value) || "Unknown" }];
  });
}
async function candidates(slug, q) {
  let c = await search(q, 1600, true);
  if (c.length < 4) c = [...c, ...(await search(q, 1600, false)).filter((x) => !c.some((y) => y.title === x.title))];
  return c.slice(0, 4);
}
async function get(url) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(url, { headers: { "User-Agent": UA } });
    if (r.ok) return Buffer.from(await r.arrayBuffer());
    if (attempt >= 5) throw new Error(`HTTP ${r.status}`);
    await sleep(2000 * (attempt + 1));
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const [mode, out, ...rest] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
if (mode === "candidates") {
  const cf = join(out, "candidates.json");
  const all = existsSync(cf) ? JSON.parse(readFileSync(cf, "utf8")) : {};
  const only = rest.length ? rest : Object.keys(SLOTS);
  for (const slug of only) {
    if (all[slug]?.length && !rest.length) continue; // resumable
    all[slug] = await candidates(slug, SLOTS[slug]);
    writeFileSync(cf, JSON.stringify(all, null, 1));
    await sleep(3000);
  }
  // Contact sheets: one row per slot, 4 thumbs of 300×200, label strip on the left.
  const slugs = rest.length ? rest : Object.keys(all);
  for (let s = 0; s < slugs.length; s += 8) {
    const rows = slugs.slice(s, s + 8);
    const comps = [];
    for (const [ri, slug] of rows.entries()) {
      comps.push({ input: Buffer.from(`<svg width="150" height="200"><text x="5" y="100" font-size="20" font-family="sans-serif">${slug}</text></svg>`), left: 0, top: ri * 205 });
      for (const [ci, c] of all[slug].entries()) {
        try {
          const small = c.thumb.replace(/\/\d+px-/, "/330px-");
          const buf = await sharp(await get(small)).resize(300, 200, { fit: "cover" }).jpeg().toBuffer();
          comps.push({ input: buf, left: 150 + ci * 305, top: ri * 205 });
          comps.push({ input: Buffer.from(`<svg width="30" height="30"><rect width="30" height="30" fill="black"/><text x="8" y="22" fill="white" font-size="20">${ci}</text></svg>`), left: 150 + ci * 305, top: ri * 205 });
        } catch (e) { console.error(slug, ci, e.message); }
        await sleep(400);
      }
    }
    await sharp({ create: { width: 150 + 4 * 305, height: rows.length * 205, channels: 3, background: "#fff" } }).composite(comps).jpeg({ quality: 70 }).toFile(join(out, `sheet-${s / 8}.jpg`));
  }
  console.log("ok", Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v.length])));
} else if (mode === "pick") {
  const all = JSON.parse(readFileSync(join(out, "candidates.json"), "utf8"));
  const dest = new URL("../public/images/", import.meta.url).pathname;
  mkdirSync(dest, { recursive: true });
  const creditsFile = join(dest, "credits.json");
  const credits = existsSync(creditsFile) ? JSON.parse(readFileSync(creditsFile, "utf8")) : {};
  for (const arg of rest) {
    // slug=N saves as slug; slug=N@name saves the same candidate under another name.
    const [slugPart, rhs] = arg.split("=");
    const [n, alias] = rhs.split("@");
    const c = all[slugPart][Number(n)];
    const slug = alias ?? slugPart;
    const buf = await get(c.thumb);
    await sharp(buf).resize(1600, 1000, { fit: "cover", position: "attention" }).webp({ quality: 72 }).toFile(join(dest, `${slug}.webp`));
    credits[slug] = { file: `/images/${slug}.webp`, title: c.title.replace(/^File:/, ""), author: c.author, license: c.license, licenseUrl: c.licenseUrl, source: c.page };
    console.log("saved", slug, c.license, c.author.slice(0, 40));
    await sleep(300);
  }
  writeFileSync(creditsFile, JSON.stringify(credits, null, 2));
}
