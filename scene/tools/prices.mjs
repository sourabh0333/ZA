// How a work's price is read from zigguratss.com, for fetch-prices.mjs (a
// work's own page) and fetch-zigguratss.mjs (a listing card): the price shown
// to a buyer, in rupees, as a number; the site formats it (studio.js formatPrice).
//
// (A work's page also carries a price for search engines, in its JSON-LD, and
// it can differ from the one shown: ₹1,62,500 beside a shown ₹1,69,000. So the
// one shown is read, never that.)

/** The shown price (rupees) and stock of a work's own page, or null if it shows none. */
export function shownPrice(html) {
  const live = html.replace(/<!--[\s\S]*?-->/g, "");
  // (the hidden "pro_price" field beside the price the page shows, outside its commented-out markup)
  const price = Number((live.match(/id="pro_price"\s+value="(\d+(?:\.\d+)?)"/) || [])[1]);
  if (!price) return null;
  const stock = (live.match(/Available:\s*(?:<[^>]+>\s*)*([^<]+)</) || [])[1]?.trim() ?? "";
  // (JSON-LD's availability as well, should the page's own wording change)
  const ld = (html.match(/"availability":\s*"https?:\/\/schema\.org\/(\w+)"/) || [])[1] ?? "";
  const inStock = stock ? /in stock/i.test(stock) : ld ? ld === "InStock" : true;
  return { price: Math.round(price), inStock };
}

/** The price on a listing page's card ("₹&nbsp 468000"), in rupees, or undefined. */
export function cardPrice(block) {
  const m = block.match(/class="artwork-price"[^>]*>\s*<span>[^<\d]*([\d,]+)/);
  const n = m ? Number(m[1].replace(/,/g, "")) : 0;
  return n > 0 ? n : undefined;
}
