// Reads each catalogue work's price from its page on zigguratss.com: the price
// the page shows a buyer (beside "Add to cart", in rupees) and whether it is
// still in stock, into src/components/gallery/data/catalogue.json ("price",
// "inStock", "priceChecked"). Run it again whenever prices may have changed:
//   node scene/tools/fetch-prices.mjs
//
// (The page also carries a price for search engines, in its JSON-LD; it can
// differ from the one shown, so the one shown is read: the hidden "pro_price"
// field beside it, outside the page's commented-out markup.)
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const CATALOGUE = path.join(root, "src", "components", "gallery", "data", "catalogue.json");
const UA = { "User-Agent": "Mozilla/5.0 (zigguratss gallery build)" };
const PAUSE = 300; // ms between pages, to go easy on the site
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The shown price (rupees) and stock of one work's page, or null if the page has none. */
function priceOf(html) {
  const live = html.replace(/<!--[\s\S]*?-->/g, "");
  const price = Number((live.match(/id="pro_price"\s+value="(\d+(?:\.\d+)?)"/) || [])[1]);
  if (!price) return null;
  const stock = (live.match(/Available:\s*(?:<[^>]+>\s*)*([^<]+)</) || [])[1]?.trim() ?? "";
  // (JSON-LD's availability as well, should the page's own wording change)
  const ld = (html.match(/"availability":\s*"https?:\/\/schema\.org\/(\w+)"/) || [])[1] ?? "";
  const inStock = stock ? /in stock/i.test(stock) : ld ? ld === "InStock" : true;
  return { price: Math.round(price), inStock };
}

const catalogue = JSON.parse(await readFile(CATALOGUE, "utf8"));
const today = new Date().toISOString().slice(0, 10);
let found = 0;
for (const w of catalogue) {
  try {
    const res = await fetch(w.page, { headers: UA });
    const p = res.ok ? priceOf(await res.text()) : null;
    if (p) {
      Object.assign(w, p, { priceChecked: today });
      found += 1;
      console.log(`${w.id}  ₹${p.price.toLocaleString("en-IN")}${p.inStock ? "" : "  (sold)"}  ${w.title}`);
    } else console.log(`${w.id}  no price (${res.status})  ${w.title}`);
  } catch (e) {
    console.log(`${w.id}  failed: ${e.message}`);
  }
  await sleep(PAUSE);
}
await writeFile(CATALOGUE, JSON.stringify(catalogue, null, 1) + "\n");
console.log(`prices for ${found} of ${catalogue.length} works`);
