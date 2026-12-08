// Captures the hero poster from the running site: its real first frame, so the
// poster and the 3D view it hands over to match exactly (a Blender render never
// quite did: different renderer, grading and lens shift).
// Run with the site up (npm run dev or npm start): node scene/tools/poster.mjs [url]
// With ZA_SCENE=showroom, the still the products page's pop-up shows while its
// walk through a home prepares (the first view of the tour, without the pop-up's bar).
//
// 2400 x 1200 (2:1) at one canvas pixel per CSS pixel (the showroom's 1440 x 800). The view's height is
// fixed by the camera, so with object-fit: cover the poster lines up with the
// 3D view on any screen from 2:1 down to 4:3.
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SHOWROOM = process.env.ZA_SCENE === "showroom";
// (imported by GalleryHero.jsx / ShowroomTour.jsx, so its URL changes with its content)
const out = path.join(root, "src", "components", SHOWROOM ? "showroom" : "gallery", "poster.webp");
// (the showroom's from the page of the work over the living room's fire, z1403
// in path.json: the walk opens there for every work the home does not hang,
// so the still matches what most visitors' walks open on; run it again with
// that slot's work id if the build hangs another there)
const url = process.argv[2] || (SHOWROOM ? "http://localhost:3001/products/z1403?view=home" : "http://localhost:3001/");
// (the showroom's view is the pop-up's, at its widest (1440 px) and a laptop's
// proportions: 24 px round it, its 60 px bar on top)
const [W, H] = SHOWROOM ? [1440 + 48, 800 + 48 + 61] : [2400, 1200];
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";

const profile = mkdtempSync(path.join(tmpdir(), "poster-"));
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=9341", `--user-data-dir=${profile}`,
  `--window-size=${W},${H}`, "--enable-gpu", "--ignore-gpu-blocklist", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 40 && !target; i++) {
  await sleep(250);
  target = await fetch("http://127.0.0.1:9341/json").then((r) => r.json()).then((l) => l.find((t) => t.type === "page")).catch(() => null);
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0;
const pending = new Map();
ws.addEventListener("message", (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
});
const send = (method, params = {}) => new Promise((r) => { id += 1; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true })).result?.value;

try {
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url });
  // wait for the 3D view to replace the old poster (by then everything in view
  // is prepared), then capture it as the gallery opens: the reception's visitors
  // walk, so a few seconds later the frame would no longer be the first one
  const shown = () =>
    evaluate(SHOWROOM ? `document.querySelector('[class*="posterWrap"][data-hidden="true"]') !== null` : `document.querySelector('[data-hidden="true"] img') !== null`);
  for (let i = 0; i < 240 && !(await shown()); i++) await sleep(250);
  // (never save an error page or the old poster as the new one)
  if (!(await shown())) throw new Error(`the 3D view never appeared at ${url}: is the site running?`);
  await sleep(100);
  // just the view: no header, overlay, vignette, intro or poster (nor, in
  // development, Next's badge)
  await evaluate(`(() => {
    const s = document.createElement('style');
    s.textContent = 'header, [class*="overlay"], [class*="vignette"], [class*="loader"], [class*="posterWrap"], [class*="intro"], [class*="welcome"], nextjs-portal { display: none !important; }';
    document.head.append(s);
  })()`);
  await sleep(500);
  // (the showroom's: just the walk inside the pop-up)
  const clip = SHOWROOM
    ? await evaluate(`(() => { const r = document.querySelector('[role="dialog"] [class*="__tour"]').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, scale: 1 }; })()`)
    : undefined;
  const shot = await send("Page.captureScreenshot", { format: "png", ...(clip ? { clip } : {}) });
  const info = await sharp(Buffer.from(shot.data, "base64")).webp({ quality: 82 }).toFile(out);
  console.log(`wrote ${path.relative(root, out)} (${info.width}x${info.height}, ${Math.round(info.size / 1024)} KB)`);
} finally {
  ws.close();
  chrome.kill();
  for (let i = 0; i < 10; i++) {
    await sleep(300);
    try {
      rmSync(profile, { recursive: true, force: true });
      break;
    } catch {
      // Chrome still holds its profile folder: try again
    }
  }
}
