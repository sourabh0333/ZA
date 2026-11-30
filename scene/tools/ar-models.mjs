// Builds each catalogue work as a small 3D model for "View in your room" (the
// artwork page's AR view, src/components/showroom/ArView.jsx): the work at its
// real size in a walnut frame with a slim white mount, as Design your wall's
// default, facing +Z with its back at z = 0, so a phone's AR viewer hangs it
// flat on a wall (model-viewer's ar-placement="wall").
//   node scene/tools/ar-models.mjs [id ...]
// writes public/ar/<id>.glb (only the works named, when any are). Plain glTF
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

// as src/components/showroom/studio.js: the walnut frame and the slim mount (metres)
const FRAME = { width: 0.045, depth: 0.045, color: [0.1, 0.052, 0.028] }; // (linear: a dark walnut)
const MOUNT = { width: 0.05, color: [0.92, 0.9, 0.85] };
const RECESS = 0.012; // how far the mount and the work sit back from the frame's face
const TEXTURE = 1024; // px, the image's long side

/** A work's real size in centimetres, as studio.js reckons it (the catalogue's larger number is the long side). */
function size(w) {
  const long = Math.max(...(w.size.match(/\d+/g) ?? ["60"]).map(Number));
  return w.aspect >= 1 ? [long, long / w.aspect] : [long * w.aspect, long];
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

function primitive(doc, buffer, lists, material) {
  const acc = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  return doc
    .createPrimitive()
    .setAttribute("POSITION", acc("VEC3", new Float32Array(lists.pos)))
    .setAttribute("NORMAL", acc("VEC3", new Float32Array(lists.nrm)))
    .setAttribute("TEXCOORD_0", acc("VEC2", new Float32Array(lists.uv)))
    .setIndices(acc("SCALAR", new Uint16Array(lists.idx)))
    .setMaterial(material);
}

const lists = () => ({ pos: [], nrm: [], uv: [], idx: [] });

async function build(w) {
  const [wcm, hcm] = size(w);
  const W = wcm / 100;
  const H = hcm / 100;
  const m = MOUNT.width;
  const f = FRAME.width;
  const D = FRAME.depth;
  // the opening inside the frame: the work and its mount round it
  const ox = W / 2 + m;
  const oy = H / 2 + m;
  const face = D - RECESS;

  const doc = new Document();
  const buffer = doc.createBuffer();
  const mat = (name, color, rough) =>
    doc.createMaterial(name).setBaseColorFactor([...color, 1]).setRoughnessFactor(rough).setMetallicFactor(0);

  // the frame: four mouldings round the opening, and a backing board behind it all
  const frame = lists();
  box(frame, [-ox - f, ox + f], [oy, oy + f], [0, D]);
  box(frame, [-ox - f, ox + f], [-oy - f, -oy], [0, D]);
  box(frame, [-ox - f, -ox], [-oy, oy], [0, D]);
  box(frame, [ox, ox + f], [-oy, oy], [0, D]);
  // the mount: a white board in the opening, set back from the frame's face
  const mount = lists();
  box(mount, [-ox, ox], [-oy, oy], [0, face], "Z");

  // the work: its image on a panel a hair proud of the mount, cropped to fill (cover)
  const art = lists();
  box(art, [-W / 2, W / 2], [-H / 2, H / 2], [face, face + 0.002], "Z");
  const image = path.join(root, "public", w.image.replace(/^\//, ""));
  const jpeg = await sharp(image)
    .resize({ width: Math.round(TEXTURE * Math.min(1, W / H)), height: Math.round(TEXTURE * Math.min(1, H / W)), fit: "cover" })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
  const texture = doc.createTexture(w.id).setImage(jpeg).setMimeType("image/jpeg");
  const artMat = mat("artwork", [1, 1, 1], 0.85).setBaseColorTexture(texture);

  const mesh = doc
    .createMesh(w.id)
    .addPrimitive(primitive(doc, buffer, frame, mat("walnut", FRAME.color, 0.55)))
    .addPrimitive(primitive(doc, buffer, mount, mat("mount", MOUNT.color, 0.95)))
    .addPrimitive(primitive(doc, buffer, art, artMat));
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
