// Makes each work's AR model ready for iPhones: public/ar/<id>.usdz beside the
// <id>.glb that scene/tools/ar-models.mjs builds (run that first).
//   node scene/tools/ar-usdz.mjs [id ...]
// Without these, model-viewer converts the model on the phone after the tap,
// and Safari often drops the request to open Quick Look by the time the
// conversion is done (nothing happens); its own conversion also leaves out
// the wall anchoring, so Quick Look laid the work on the floor. Made here
// ahead of time (three.js USDZExporter in headless Chromium), Quick Look opens
// at once and hangs the work on the wall. Needs Playwright (npm i -g playwright).
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readdir, readFile, writeFile } from "node:fs/promises";

// (required, not imported: a global Playwright install is found through NODE_PATH)
const { chromium } = createRequire(import.meta.url)("playwright");

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const ar = path.join(root, "public", "ar");
const only = process.argv.slice(2);
const ids = (await readdir(ar))
  .filter((f) => f.endsWith(".glb"))
  .map((f) => path.basename(f, ".glb"))
  .filter((id) => !only.length || only.includes(id))
  .sort();

const ROUTES = { "/three/": path.join(root, "node_modules", "three"), "/ar/": ar, "/": here };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".glb": "model/gltf-binary" };
let written = 0;
const server = http.createServer(async (req, res) => {
  const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (req.method === "POST" && url.startsWith("/out/")) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    await writeFile(path.join(ar, path.basename(url)), Buffer.concat(chunks));
    written += 1;
    res.end("ok");
    return;
  }
  const [prefix, dir] = Object.entries(ROUTES).find(([p]) => url.startsWith(p));
  try {
    const body = await readFile(path.join(dir, url.slice(prefix.length)));
    res.writeHead(200, { "content-type": TYPES[path.extname(url)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((done) => server.listen(0, done));

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`http://localhost:${server.address().port}/ar-usdz.html?ids=${ids.join(",")}`);
await page.waitForFunction(() => window.done || window.failed, null, { timeout: 600000 });
const failed = await page.evaluate(() => window.failed);
await browser.close();
server.close();
if (failed) throw new Error(failed);
console.log(`wrote ${written} USDZ models to ${path.relative(root, ar)}`);
