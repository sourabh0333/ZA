import catalogue from "../gallery/data/catalogue.json";

// What the "Design your wall" studio offers: paints, frames, mounts and the
// Zigguratss catalogue's works at their real sizes. A design is
// { room, wall, art, frame, mount } and lives in the page's address
// (?room=bedroom&wall=sage...), so it can be shared and reopened.

/** Paint colours (sRGB), a curated range of the usual interior shades. */
export const PAINTS = [
  { id: "linen", name: "Linen white", hex: "#eee8de" },
  { id: "greige", name: "Greige", hex: "#cfc6b8" },
  { id: "sage", name: "Sage", hex: "#a9b59b" },
  { id: "clay", name: "Clay", hex: "#c9a58a" },
  { id: "terracotta", name: "Terracotta", hex: "#b3674a" },
  { id: "olive", name: "Olive", hex: "#6e7151" },
  { id: "midnight", name: "Midnight", hex: "#2e3a4f" },
  { id: "charcoal", name: "Charcoal", hex: "#3a3836" },
];

/**
 * The rooms of a home the work can be tried in, each with its own wall and
 * furniture (WallScene.jsx); the side walls in the chosen paint. `wall` is
 * the back wall's finish, `depth` how far it stands out (metres), so the work
 * hangs clear of it.
 */
export const SETTINGS = [
  { id: "living", name: "Living room", note: "Painted plaster over a walnut sideboard", wall: "paint", depth: 0 },
  { id: "bedroom", name: "Bedroom", note: "A panelled wall over the bed", wall: "panel", depth: 0.035 },
  { id: "dining", name: "Dining room", note: "Exposed brick over the dining table", wall: "brick", depth: 0.02 },
];

/**
 * Frames: the moulding's face width and depth (metres) and its finish. "none"
 * is the canvas wrapped round its stretcher and hung bare.
 */
export const FRAMES = [
  { id: "none", name: "No frame", width: 0, depth: 0.038, swatch: "#6b6258" },
  { id: "black", name: "Thin black", width: 0.022, depth: 0.035, swatch: "#151413" },
  { id: "walnut", name: "Walnut", width: 0.045, depth: 0.045, swatch: "#5a3c2a" },
  { id: "oak", name: "Natural oak", width: 0.04, depth: 0.04, swatch: "#b48e64" },
  { id: "white", name: "White", width: 0.035, depth: 0.035, swatch: "#ecebe6" },
  { id: "gold", name: "Gold", width: 0.065, depth: 0.05, swatch: "#b8924a" },
];

/** The white card between a framed work and its frame, metres each side. */
export const MOUNTS = [
  { id: "none", name: "None", width: 0 },
  { id: "slim", name: "Slim", width: 0.05 },
  { id: "wide", name: "Wide", width: 0.1 },
];

/**
 * A work's real size in centimetres, as the catalogue lists it. Its two
 * numbers come in no fixed order, so the image says which way round: the
 * larger is the width of a landscape work, the height of a portrait one. (A
 * listing with one number: that is the long side, the image giving the other.)
 * Shared by scene/tools/ar-models.mjs and scene/build_showroom.py.
 */
export function trueSize(w) {
  const nums = (w.size.match(/\d+/g) ?? []).map(Number);
  if (nums.length < 2) {
    const long = nums[0] ?? 60;
    return w.aspect >= 1 ? [long, Math.round(long / w.aspect)] : [Math.round(long * w.aspect), long];
  }
  const [a, b] = [Math.max(...nums), Math.min(...nums)];
  return w.aspect >= 1 ? [a, b] : [b, a];
}

/**
 * How an image fills a canvas of other proportions, cropped evenly (as CSS's
 * object-fit: cover): the texture repeat and offset for three.js.
 */
export function coverUv(imageAspect, canvasAspect) {
  if (imageAspect > canvasAspect) {
    const x = canvasAspect / imageAspect;
    return { repeat: [x, 1], offset: [(1 - x) / 2, 0] };
  }
  const y = imageAspect / canvasAspect;
  return { repeat: [1, y], offset: [0, (1 - y) / 2] };
}

// A work's price as zigguratss.com shows it (rupees, Indian grouping: ₹1,69,000),
// read from its page by scene/tools/fetch-prices.mjs
const RUPEES = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
export const formatPrice = (w) => (w.price ? RUPEES.format(w.price) : "");

/** The catalogue's works with their real size in centimetres (trueSize) and their shape. */
export const WORKS = catalogue.map((w) => {
  const [width, height] = trueSize(w);
  const shape = w.aspect > 1.15 ? "landscape" : w.aspect < 0.87 ? "portrait" : "square";
  return { ...w, width, height, shape };
});

export const DEFAULT = { room: "living", wall: "greige", art: WORKS[0].id, frame: "walnut", mount: "slim" };

/** A design from the page's address (anything missing or unknown falls back to `defaults`). */
export function fromSearch(search, defaults = DEFAULT) {
  const q = new URLSearchParams(search);
  const pick = (key, list) => (list.some((x) => x.id === q.get(key)) ? q.get(key) : defaults[key]);
  const wall = /^[0-9a-f]{6}$/i.test(q.get("wall") ?? "") ? `#${q.get("wall")}` : pick("wall", PAINTS);
  return { room: pick("room", SETTINGS), wall, art: pick("art", WORKS), frame: pick("frame", FRAMES), mount: pick("mount", MOUNTS) };
}

/** The page's address for a design, keeping whatever else the address says (an artwork page's view). */
export function toSearch(design, search = "") {
  const q = new URLSearchParams(search);
  q.set("wall", design.wall.startsWith("#") ? design.wall.slice(1) : design.wall);
  q.set("room", design.room);
  q.set("art", design.art);
  q.set("frame", design.frame);
  q.set("mount", design.mount);
  return `?${q}`;
}

/** A wall's colour as hex, whether a named paint or a picked colour. */
export const wallHex = (wall) => (wall.startsWith("#") ? wall : PAINTS.find((p) => p.id === wall)?.hex ?? PAINTS[1].hex);

/** A wall's name, as the summary gives it. */
export const wallName = (wall) => (wall.startsWith("#") ? `Custom ${wall.toUpperCase()}` : PAINTS.find((p) => p.id === wall)?.name);
