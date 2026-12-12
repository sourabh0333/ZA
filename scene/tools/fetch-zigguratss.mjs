// Fetches artworks from zigguratss.com for the gallery's walls: each listed
// painting's title, artist, medium, size, price and page, and its image,
// resized for the web. The website hangs them in rotation
// (src/components/gallery/hanging.js); the artwork pages show the price.
// Run: node scene/tools/fetch-zigguratss.mjs [how many, default 80]
//  or: node scene/tools/fetch-zigguratss.mjs --prices
//      (only the prices of the works already in the catalogue, from their pages)
//
// The listing pages carry every card's details as data attributes (the title,
// image and size in cm) beside the artist's link; paging is done in the
// browser, so the works come from the category pages, 20 to a page, deduplicated.
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT_DIR = path.join(root, "public", "gallery", "art");
const CATALOGUE = path.join(root, "src", "components", "gallery", "data", "catalogue.json");
const SITE = "https://zigguratss.com";
const UA = { "User-Agent": "Mozilla/5.0 (zigguratss gallery build)" };
const WANT = Number(process.argv[2] || 80);
const CATEGORIES = [
  "painting", "painting/abstract", "painting/abstraction", "painting/landscape", "painting/figurative", "painting/geometric",
  "painting/expressionism", "painting/cubism", "painting/fine-art", "painting/marine", "painting/everyday-life",
  "painting/animal", "painting/conceptual", "painting/oil", "painting/water", "painting/acrylic-on-canvas", "painting/mixmedia",
  "painting/soft-pastel", "painting/charcoal",
];
// (the gallery's frames run from about 1:2.4 to 2.4:1)
const MIN_ASPECT = 0.42;
const MAX_ASPECT = 2.4;
const MAX_PX = 1024;

const attr = (html, name) => (html.match(new RegExp(`${name}="([^"]*)"`)) || [])[1];
const decode = (s) =>
  (s || "")
    .replace(/&amp;/g, "&")
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;?/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const titleCase = (s) => (s && s === s.toLowerCase() ? s.replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase()) : s);
// (artists' names as on a wall label: each word capitalised)
const name = (s) => s.replace(/(^|[\s.-])(\p{Ll})/gu, (_, sep, c) => sep + c.toUpperCase());
const cm = (v) => Math.round(Number(v));

const SYMBOLS = { INR: "₹", USD: "$", EUR: "€", GBP: "£" };
const CODES = { "₹": "INR", RS: "INR", "RS.": "INR", INR: "INR", $: "USD", US$: "USD", USD: "USD", "€": "EUR", EUR: "EUR", "£": "GBP", GBP: "GBP" };
/** A price as the artwork pages show it: "₹ 45,000" (Indian digit grouping for rupees). */
function formatPrice(amount, code = "INR") {
  const n = Number(String(amount).replace(/,/g, ""));
  if (!Number.isFinite(n) || n <= 0) return undefined;
  const digits = n.toLocaleString(code === "INR" ? "en-IN" : "en-US", { maximumFractionDigits: 0 });
  return `${SYMBOLS[code] ?? `${code} `}${SYMBOLS[code] ? " " : ""}${digits}`;
}
/**
 * The price in a piece of the site's HTML (a listing card or an artwork page),
 * from the most dependable place it is stated: the product data search engines
 * read (JSON-LD), the price meta tags, a price data attribute, then a price in
 * the text. undefined if there is none (or the work is sold).
 */
function priceOf(html) {
  const json = html.match(/"price"\s*:\s*"?([\d.,]+)"?/);
  if (json) return formatPrice(json[1], (html.match(/"priceCurrency"\s*:\s*"([A-Z]{3})"/) || [])[1]);
  const meta = html.match(/(?:product|og):price:amount"\s+content="([\d.,]+)"/);
  if (meta) return formatPrice(meta[1], (html.match(/(?:product|og):price:currency"\s+content="([A-Z]{3})"/) || [])[1]);
  for (const name of ["data-price", "data-pro_price", "data-sale_price", "data-amount"]) {
    const v = attr(html, name);
    if (v && /\d/.test(v)) return formatPrice(v.replace(/[^\d.,]/g, ""), CODES[(v.match(/₹|US\$|\$|€|£|INR|USD|EUR|GBP/) || [])[0]] ?? "INR");
  }
  const text = html.replace(/<[^>]*>/g, " ").match(/(₹|Rs\.?|INR|US\$|USD|\$|€|£)\s*([\d][\d,]*(?:\.\d+)?)/i);
  if (text) return formatPrice(text[2], CODES[text[1].toUpperCase()] ?? "INR");
  return undefined;
}

/** The cards on one listing page. */
function cards(html) {
  return html
    .split('class="artwork-list-item"')
    .slice(1)
    .map((block) => {
      const id = attr(block, "data-id");
      const page = attr(block, "data-user_url") || "";
      const image = (attr(block, "data-image") || "").replace("/./", "/");
      const title = decode(attr(block, "data-pro_name"));
      const width = attr(block, "data-cmwidth");
      const height = attr(block, "data-length");
      const artist = decode((block.match(/class="artwork-artist artwork_name">([^<]*)</) || [])[1]);
      // the page's path names the medium: .../<medium>/<slug>-<id>
      const parts = page.replace(SITE, "").split("/").filter(Boolean);
      const medium = parts.length > 2 ? decode(parts[parts.length - 2].replace(/-+/g, " ")) : "";
      return { id, page, image, title, artist, width, height, medium, price: priceOf(block) };
    })
    .filter((c) => c.id && c.image && c.title && !c.image.includes("{") && !c.title.includes("+"));
}

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

// --prices: the catalogue's works as they are, each with the price its own page shows
if (process.argv.includes("--prices")) {
  const works = JSON.parse(await readFile(CATALOGUE, "utf8"));
  let found = 0;
  for (const w of works) {
    try {
      const res = await fetch(w.page, { headers: UA });
      if (!res.ok) throw new Error(`${res.status}`);
      const price = priceOf(await res.text());
      if (price) {
        w.price = price;
        found += 1;
      } else delete w.price;
      console.log(`  ${w.title}: ${price ?? "no price"}`);
    } catch (e) {
      console.log(`  ${w.title}: ${e.message}`);
    }
  }
  await writeFile(CATALOGUE, JSON.stringify(works, null, 1) + "\n");
  console.log(`prices for ${found} of ${works.length} works in ${path.relative(root, CATALOGUE)}`);
  process.exit(0);
}

await mkdir(OUT_DIR, { recursive: true });
const seen = new Map();
for (const cat of CATEGORIES) {
  const res = await fetch(`${SITE}/artworks/${cat}`, { headers: UA });
  if (!res.ok) {
    console.log("  skip", cat, res.status);
    continue;
  }
  const found = cards(await res.text());
  for (const c of found) if (!seen.has(c.id)) seen.set(c.id, c);
  console.log(`${cat}: ${found.length} cards, ${seen.size} works so far`);
}

const works = [];
for (const c of seen.values()) {
  if (works.length >= WANT) break;
  const file = path.join(OUT_DIR, `z${c.id}.webp`);
  try {
    let meta;
    if (!(await exists(file))) {
      const res = await fetch(c.image, { headers: UA });
      if (!res.ok) throw new Error(`${res.status}`);
      const img = sharp(Buffer.from(await res.arrayBuffer())).rotate();
      meta = await img.metadata();
      if (Math.max(meta.width, meta.height) < 500) throw new Error(`only ${meta.width} x ${meta.height}`);
      await img.resize(MAX_PX, MAX_PX, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toFile(file);
    }
    meta = await sharp(file).metadata();
    const aspect = meta.width / meta.height;
    if (aspect < MIN_ASPECT || aspect > MAX_ASPECT) throw new Error(`aspect ${aspect.toFixed(2)}`);
    works.push({
      id: `z${c.id}`,
      title: titleCase(c.title),
      artist: name(c.artist),
      medium: c.medium ? c.medium[0].toUpperCase() + c.medium.slice(1) : "",
      size: c.width && c.height ? `${cm(c.width)} × ${cm(c.height)} cm` : "",
      page: c.page,
      ...(c.price ? { price: c.price } : {}),
      image: `/gallery/art/z${c.id}.webp`,
      aspect: +aspect.toFixed(3),
    });
    console.log(`  + ${c.title} (${c.artist}) ${meta.width}x${meta.height}`);
  } catch (e) {
    console.log(`  - ${c.title}: ${e.message}`);
  }
}
await writeFile(CATALOGUE, JSON.stringify(works, null, 1) + "\n");
console.log(`wrote ${works.length} works to ${path.relative(root, CATALOGUE)}`);
