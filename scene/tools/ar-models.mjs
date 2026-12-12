// Builds each catalogue work as a small 3D model for "View in your room" (the
// artwork page's AR view, src/components/showroom/ArView.jsx): the work at its
// real size in a slim walnut frame, as a canvas is hung (no mount: on a wall it
// takes up barely more than the work itself, 2.5 cm each side), facing +Z with
// its back at z = 0, so a phone's AR viewer hangs it flat on a wall
// (model-viewer's ar-placement="wall").
//   node scene/tools/ar-models.mjs [id ...]
// writes public/ar/<id>.glb (only the works named, when any are; then run
// scene/tools/ar-usdz.mjs for the iPhone copies, <id>.usdz). Plain glTF
// with a JPEG texture and no compression, so every viewer opens it: Android's
// Scene Viewer, WebXR, and model-viewer's own conversion to USDZ for iPhones.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mkdir, readFile, stat } from "node:fs/promises";
import { Document, NodeIO } from "@gltf-transform/core";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = path.join(root, "public", "ar");
const only = process.argv.slice(2);
const catalogue = JSON.parse(await readFile(path.join(root, "src", "components", "gallery", "data", "catalogue.json"), "utf8"));

// the frame (metres; ArView.jsx gives the framed size from the same width)
const FRAME = { width: 0.025, depth: 0.035, color: [0.1, 0.052, 0.028] }; // (linear: a dark walnut)
const RECESS = 0.008; // how far the work sits back from the frame's face
const TEXTURE = 1024; // px, the image's long side
// Texture sides are powers of two (the image stretched to them; the work's own
// proportions come from the panel it is drawn on): some phones' AR viewers and
// GPUs handle no other sizes well
const pot = (n) => 2 ** Math.round(Math.log2(n));

/** A work's real size in centimetres, as listed: as studio.js trueSize (the image says which way round). */
function size(w) {
  const nums = (w.size.match(/\d+/g) ?? []).map(Number);
  if (nums.length < 2) {
    const long = nums[0] ?? 60;
    return w.aspect >= 1 ? [long, Math.round(long / w.aspect)] : [Math.round(long * w.aspect), long];
  }
  const [a, b] = [Math.max(...nums), Math.min(...nums)];
  return w.aspect >= 1 ? [a, b] : [b, a];
}

/** Adds an axis-aligned box [x0, x1] x [y0, y1] x [z0, z1] to the lists (only the faces asked for). */
function box(lists, [x0, x1], [y0, y1], [z0, z1], faces = "xXyYzZ") {
  const quads = {
    x: [[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0], [-1, 0, 0]],
    X: [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0]],
    y: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]],
    Y: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]],
    z: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]],
    Z: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]],
  };
  for (const f of faces) {
    const [a, b, c, d, n] = quads[f];
    const base = lists.pos.length / 3;
    for (const v of [a, b, c, d]) {
      lists.pos.push(...v);
      lists.nrm.push(...n);
    }
    lists.uv.push(0, 1, 1, 1, 1, 0, 0, 0);
    lists.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

/** A primitive from the lists (texture coordinates only where its material has a texture). */
function primitive(doc, buffer, lists, material, textured = false) {
  const acc = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const prim = doc
    .createPrimitive()
    .setAttribute("POSITION", acc("VEC3", new Float32Array(lists.pos)))
    .setAttribute("NORMAL", acc("VEC3", new Float32Array(lists.nrm)))
    .setIndices(acc("SCALAR", new Uint16Array(lists.idx)))
    .setMaterial(material);
  if (textured) prim.setAttribute("TEXCOORD_0", acc("VEC2", new Float32Array(lists.uv)));
  return prim;
}

const lists = () => ({ pos: [], nrm: [], uv: [], idx: [] });

async function build(w) {
  const [wcm, hcm] = size(w);
  const W = wcm / 100;
  const H = hcm / 100;
  const f = FRAME.width;
  const D = FRAME.depth;
  // the opening inside the frame: exactly the work
  const ox = W / 2;
  const oy = H / 2;
  const face = D - RECESS;

  const doc = new Document();
  const buffer = doc.createBuffer();
  const mat = (name, color, rough) =>
    doc.createMaterial(name).setBaseColorFactor([...color, 1]).setRoughnessFactor(rough).setMetallicFactor(0);

  // the frame: four mouldings round the opening
  const frame = lists();
  box(frame, [-ox - f, ox + f], [oy, oy + f], [0, D]);
  box(frame, [-ox - f, ox + f], [-oy - f, -oy], [0, D]);
  box(frame, [-ox - f, -ox], [-oy, oy], [0, D]);
  box(frame, [ox, ox + f], [-oy, oy], [0, D]);

  // the work: its image filling the opening, set back a little from the frame's face
  const art = lists();
  box(art, [-W / 2, W / 2], [-H / 2, H / 2], [face, face], "Z");
  const image = path.join(root, "public", w.image.replace(/^\//, ""));
  // (first cropped evenly to the listed proportions, never stretched, then to powers of two)
  const cropped = await sharp(image)
    .resize({ width: W >= H ? TEXTURE : Math.round((TEXTURE * W) / H), height: W >= H ? Math.round((TEXTURE * H) / W) : TEXTURE, fit: "cover" })
    .toBuffer();
  const jpeg = await sharp(cropped)
    .resize({ width: W >= H ? TEXTURE : pot((TEXTURE * W) / H), height: W >= H ? pot((TEXTURE * H) / W) : TEXTURE, fit: "fill" })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
  const texture = doc.createTexture(w.id).setImage(jpeg).setMimeType("image/jpeg");
  const artMat = mat("artwork", [1, 1, 1], 0.85).setBaseColorTexture(texture);

  const mesh = doc
    .createMesh(w.id)
    .addPrimitive(primitive(doc, buffer, frame, mat("walnut", FRAME.color, 0.55)))
    .addPrimitive(primitive(doc, buffer, art, artMat, true));
  const node = doc.createNode(w.title).setMesh(mesh);
  doc.createScene(w.title).addChild(node);
  doc.getRoot().setDefaultScene(doc.getRoot().listScenes()[0]);
  doc.getRoot().getAsset().generator = "Zigguratss ar-models.mjs";

  const file = path.join(out, `${w.id}.glb`);
  await new NodeIO().write(file, doc);
  return { file, kb: Math.round((await stat(file)).size / 1024), size: `${Math.round(wcm)} x ${Math.round(hcm)} cm` };
}

await mkdir(out, { recursive: true });
let total = 0;
for (const w of catalogue.filter((x) => !only.length || only.includes(x.id))) {
  const r = await build(w);
  total += r.kb;
  console.log(`${w.id}  ${r.size.padEnd(16)} ${r.kb} KB`);
}
console.log(`wrote ${path.relative(root, out)} (${Math.round(total / 1024 * 10) / 10} MB)`);
