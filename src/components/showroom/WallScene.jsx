"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { Canvas, useLoader, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import {
  AgXToneMapping,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  MathUtils,
  Matrix4,
  MeshStandardMaterial,
  Object3D,
  PMREMGenerator,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import "./grade";
import { MODEL_URL, withMeshopt } from "./Scene";
import { coverUv, FRAMES, MOUNTS, SETTINGS, wallHex, WORKS } from "./studio";

// The studio's preview: a corner of a room in a home, the living room, the
// bedroom or the dining room (SETTINGS in studio.js), each its own back wall
// and furniture taken from the showroom's model (so nothing more downloads):
// the living room's painted wall over its walnut sideboard, lamp and plant;
// the bedroom's panelled wall over its bed and bedside tables; the dining
// room's exposed brick over its table and chairs. Round them, a window with sheer
// curtains and daylight on the left, an oak door on the right, white skirting
// and cornice, downlights; the walls in the chosen paint over a plaster's soft
// mottling and relief; the chosen work hung over the sideboard at its real
// size in the chosen frame, lit by a ceiling spot. Drawn only when something
// changes. Three.js axes as in the showroom: x east, y up, the back wall's
// face at z -5.06, the room toward -z.
const WALL_Z = -5.06;
const ART_X = 1.75; // over the sideboard's middle
const SIDEBOARD_TOP = 0.68;
const CEILING = 2.9;
// the room: its side walls' faces (x) and how far it runs back from the wall
const ROOM_X0 = 0;
const ROOM_X1 = 3.5;
const ROOM_D = 7;
// the window in the left wall and the door in the right (z from .. to, then sill and head; heights)
const WINDOW = { z0: WALL_Z - 1.25, z1: WALL_Z - 3.05, sill: 0.6, head: 2.45 };
const DOOR = { z0: WALL_Z - 0.95, z1: WALL_Z - 1.85, head: 2.1 };
const TRIM = "#ece9e2"; // skirting, cornice, architraves, the window's reveal
// (far enough back that the room's three walls are in view round the sideboard)
const EYE = [ART_X, 1.5, WALL_Z - 5.6];
const LOOK = [ART_X, 1.35, WALL_Z];
// Each room's furniture, brought in from the showroom's model where it
// stands there and moved to stand against this room's back wall: which pieces
// (by name), how they are moved, and where a plant goes. The floor in all.
const FLOOR = /^Floor(East)?$/;
const PLANT = /^BigPlant0_/;
// (a source point, turned by an angle about the vertical, set down at a target)
const move = ([sx, sz], turn, [tx, tz]) =>
  new Matrix4().makeTranslation(tx, 0, tz).multiply(new Matrix4().makeRotationY(turn)).multiply(new Matrix4().makeTranslation(-sx, 0, -sz));
const FURNITURE = {
  // the living room's sideboard, books, vase and lamp, as they stand; the plant in the corner by the window
  living: { pieces: /^(Sideboard0_|SideboardVase0_|SideboardBooks0_|FloorLamp)/, at: null, plant: new Matrix4().makeTranslation(-6.15, 0, 6.0) },
  // the bedroom's bed, its headboard against the wall, the bedside tables and lamps either side, rug and bench
  bedroom: {
    pieces: /^(Headboard|BedPlinth|BedFrame|Mattress|Duvet|Throw|Pillow|Bedside\d|LampFoot\d|LampShade\d|BedRug|BedBench)/,
    at: move([13.34, -2.0], -Math.PI / 2, [1.75, -5.06]),
    plant: null,
  },
  // the dining room's table for six, along the wall, its runner, bowl and vase; the plant by the window, clear of the chairs
  dining: {
    pieces: /^(DiningTop|Trestle|TableRunner|DiningChair|DiningBowl|DiningVase)/,
    at: move([8.8, -8.6], Math.PI / 2, [1.75, -6.31]),
    plant: new Matrix4().makeTranslation(-6.2, 0, 4.0),
  },
};
// how high above the floor the work's foot must clear what stands below it
const CLEAR_ABOVE = { living: 0.9, bedroom: 1.45, dining: 0.95 };
const FRAME_FINISH = {
  black: { color: "#141312", roughness: 0.45, metalness: 0 },
  walnut: { color: "#4e3424", roughness: 0.55, metalness: 0 },
  oak: { color: "#b08a5e", roughness: 0.6, metalness: 0 },
  white: { color: "#eeece6", roughness: 0.5, metalness: 0 },
  gold: { color: "#c9a45c", roughness: 0.28, metalness: 1 },
};
const MOUNT_CARD = "#f3f0e8";

// each work's image, loaded once however often it is chosen
const textures = new Map();
function loadTexture(url) {
  if (!textures.has(url)) {
    textures.set(
      url,
      new TextureLoader().loadAsync(url).then((t) => {
        t.colorSpace = SRGBColorSpace;
        t.anisotropy = 4;
        return t;
      }),
    );
  }
  return textures.get(url);
}

/** A room's furniture and the floor, cloned from the showroom's model and moved into place. */
function Furniture({ room }) {
  const gltf = useLoader(GLTFLoader, MODEL_URL, withMeshopt);
  const group = useMemo(() => {
    const plan = FURNITURE[room] ?? FURNITURE.living;
    const g = new Group();
    gltf.scene.updateMatrixWorld(true);
    const take = (o, shift) => {
      const c = o.clone();
      c.matrixAutoUpdate = false;
      c.matrix.copy(o.matrixWorld);
      if (shift) c.matrix.premultiply(shift);
      c.traverse((m) => {
        m.castShadow = !FLOOR.test(o.name);
        m.receiveShadow = true;
      });
      g.add(c);
    };
    const walk = (o) => {
      if (FLOOR.test(o.name)) take(o);
      else if (plan.pieces.test(o.name)) take(o, plan.at);
      else if (plan.plant && PLANT.test(o.name)) take(o, plan.plant);
      else o.children.forEach(walk);
    };
    walk(gltf.scene);
    return g;
  }, [gltf, room]);
  return <primitive object={group} />;
}

/**
 * Exposed brick, drawn: bricks in running bond, each its own shade of a warm
 * red-brown, in pale mortar; with a bump map so the mortar lies back. One
 * tile is five bricks by sixteen courses, 1.125 by 1.2 metres.
 */
const BRICK_TILE = [1.125, 1.2];
function brickTextures() {
  const S = 1024;
  const make = () => {
    const c = document.createElement("canvas");
    c.width = c.height = S;
    return [c, c.getContext("2d")];
  };
  const [color, cx] = make();
  const [bump, bx] = make();
  cx.fillStyle = "#b9b1a4";
  cx.fillRect(0, 0, S, S);
  bx.fillStyle = "#000";
  bx.fillRect(0, 0, S, S);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const SHADES = ["#8e4b37", "#9c5a40", "#7a3f2e", "#a3644a", "#86503b", "#93553c", "#7f4632"];
  const rows = 16;
  const per = 5;
  const ch = S / rows;
  const bl = S / per;
  const m = 6;
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? bl / 2 : 0;
    for (let i = -1; i <= per; i++) {
      const x = i * bl + off;
      const y = r * ch;
      cx.fillStyle = SHADES[Math.floor(rnd() * SHADES.length)];
      cx.fillRect(x + m / 2, y + m / 2, bl - m, ch - m);
      // (a little weathering: lighter and darker flecks)
      for (let k = 0; k < 14; k++) {
        cx.fillStyle = rnd() > 0.5 ? "rgba(255,240,220,0.08)" : "rgba(30,15,10,0.1)";
        cx.fillRect(x + m / 2 + rnd() * (bl - m - 8), y + m / 2 + rnd() * (ch - m - 6), 4 + rnd() * 10, 2 + rnd() * 5);
      }
      bx.fillStyle = `rgb(${200 + rnd() * 55},${200 + rnd() * 55},${200 + rnd() * 55})`;
      bx.fillRect(x + m / 2, y + m / 2, bl - m, ch - m);
    }
  }
  const out = [color, bump].map((c, i) => {
    const t = new CanvasTexture(c);
    if (i === 0) t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set((ROOM_X1 - ROOM_X0) / BRICK_TILE[0], CEILING / BRICK_TILE[1]);
    t.anisotropy = 4;
    return t;
  });
  return { map: out[0], bump: out[1] };
}

/**
 * A plaster's soft mottling, as a near-white map the paint colour tints: a
 * painted wall's gentle unevenness, so it reads as a wall, not a flat colour.
 */
function plasterTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const x = c.getContext("2d");
  x.fillStyle = "#f4f4f4";
  x.fillRect(0, 0, 512, 512);
  // (a fixed pattern of soft light and dark clouds, drawn wrapping at the edges so it tiles)
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 260; i++) {
    const px = rnd() * 512;
    const py = rnd() * 512;
    const r = 12 + rnd() * 50;
    const light = rnd() > 0.5;
    for (const [ox, oy] of [[0, 0], [512, 0], [-512, 0], [0, 512], [0, -512]]) {
      const g = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, r);
      g.addColorStop(0, light ? "rgba(255,255,255,0.035)" : "rgba(120,112,104,0.03)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = g;
      x.fillRect(px + ox - r, py + oy - r, 2 * r, 2 * r);
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** The view through the window: soft daylight over a garden's greens, out of focus. */
function outsideTexture() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 256;
  const x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#eef3f6");
  g.addColorStop(0.55, "#dfe8ec");
  g.addColorStop(0.68, "#b8c6a4");
  g.addColorStop(1, "#8fa27a");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 256);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** A plane of a wall between two points along it (u: z for a side wall, x for the back) and two heights. */
function Panel({ wall, u0, u1, y0, y1, material }) {
  const w = Math.abs(u1 - u0);
  const h = y1 - y0;
  if (w < 1e-3 || h < 1e-3) return null;
  const u = (u0 + u1) / 2;
  const y = (y0 + y1) / 2;
  const at = wall === "back" ? [u, y, WALL_Z] : wall === "left" ? [ROOM_X0, y, u] : [ROOM_X1, y, u];
  const turn = wall === "back" ? Math.PI : wall === "left" ? Math.PI / 2 : -Math.PI / 2;
  return (
    <mesh position={at} rotation={[0, turn, 0]} receiveShadow material={material}>
      <planeGeometry args={[w, h]} />
    </mesh>
  );
}

/** A white trim box (skirting, cornice, architrave) from its size and centre. */
const Trim = ({ size, at }) => (
  <mesh position={at} receiveShadow castShadow>
    <boxGeometry args={size} />
    <meshStandardMaterial color={TRIM} roughness={0.45} />
  </mesh>
);

/** A rectangle of moulding on the back wall, from its corners (x and y), in the wall's paint. */
function Moulding({ x0, x1, y0, y1, material }) {
  const t = 0.05; // the moulding's face
  const d = 0.03; // how far it stands out
  const z = WALL_Z - d / 2;
  return (
    <>
      <mesh position={[(x0 + x1) / 2, y1 - t / 2, z]} material={material} castShadow receiveShadow>
        <boxGeometry args={[x1 - x0, t, d]} />
      </mesh>
      <mesh position={[(x0 + x1) / 2, y0 + t / 2, z]} material={material} castShadow receiveShadow>
        <boxGeometry args={[x1 - x0, t, d]} />
      </mesh>
      <mesh position={[x0 + t / 2, (y0 + y1) / 2, z]} material={material} castShadow receiveShadow>
        <boxGeometry args={[t, y1 - y0 - 2 * t, d]} />
      </mesh>
      <mesh position={[x1 - t / 2, (y0 + y1) / 2, z]} material={material} castShadow receiveShadow>
        <boxGeometry args={[t, y1 - y0 - 2 * t, d]} />
      </mesh>
    </>
  );
}

// Panelled: a dado rail, and above and below it rectangles of moulding in
// three columns across the wall (the middle one behind the work)
const PANEL_COLS = 3;
const PANEL_MARGIN = 0.18; // from the room's corners
const PANEL_GAP = 0.16; // between the columns
const DADO = 0.9; // the rail's height

function Panelled({ material }) {
  const w = (ROOM_X1 - ROOM_X0 - 2 * PANEL_MARGIN - (PANEL_COLS - 1) * PANEL_GAP) / PANEL_COLS;
  const cols = Array.from({ length: PANEL_COLS }, (_, i) => ROOM_X0 + PANEL_MARGIN + i * (w + PANEL_GAP));
  return (
    <>
      <mesh position={[(ROOM_X0 + ROOM_X1) / 2, DADO, WALL_Z - 0.015]} material={material} castShadow receiveShadow>
        <boxGeometry args={[ROOM_X1 - ROOM_X0, 0.07, 0.035]} />
      </mesh>
      {cols.map((x) => (
        <group key={x}>
          <Moulding x0={x} x1={x + w} y0={DADO + 0.18} y1={CEILING - 0.26} material={material} />
          <Moulding x0={x} x1={x + w} y0={0.24} y1={DADO - 0.14} material={material} />
        </group>
      ))}
    </>
  );
}

/**
 * The room's three walls in the chosen paint (over the plaster's mottling and
 * relief), the back one as the room has it (painted, panelled or brick); its
 * window and door, skirting, cornice and ceiling with downlights.
 */
function Room({ hex, room }) {
  const finish = (SETTINGS.find((x) => x.id === room) ?? SETTINGS[0]).wall;
  const gltf = useLoader(GLTFLoader, MODEL_URL, withMeshopt);
  // (the plaster's own relief, tiled at about a metre and a half)
  const relief = useMemo(() => {
    let found = null;
    gltf.scene.traverse((o) => {
      if (!found && o.isMesh && o.material.name === "sr_wall" && o.material.normalMap) found = o.material.normalMap;
    });
    if (!found) return null;
    const t = found.clone();
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(4, 2);
    t.needsUpdate = true;
    return t;
  }, [gltf]);
  const [mottle] = useState(plasterTexture);
  const [outside] = useState(outsideTexture);
  const paint = useMemo(() => {
    const m = mottle.clone();
    m.repeat.set(2.4, 1.6);
    m.needsUpdate = true;
    return m;
  }, [mottle]);
  // (one material for every piece of wall, in the chosen paint)
  const wallMat = useMemo(
    () => new MeshStandardMaterial({ color: hex, map: paint, roughness: 0.93, normalMap: relief, normalScale: new Vector2(0.3, 0.3) }),
    [hex, paint, relief],
  );
  useEffect(() => () => wallMat.dispose(), [wallMat]);
  // (the panelling's mouldings in the same paint, a shade lighter, as they catch the light)
  const mouldMat = useMemo(
    () => new MeshStandardMaterial({ color: new Color(hex).lerp(new Color("#ffffff"), 0.22), map: paint, roughness: 0.8 }),
    [hex, paint],
  );
  useEffect(() => () => mouldMat.dispose(), [mouldMat]);
  // the dining room's brick (made once, kept while the studio is open)
  const [brick] = useState(() => (typeof document === "undefined" ? null : brickTextures()));
  const brickMat = useMemo(
    () => (brick ? new MeshStandardMaterial({ map: brick.map, bumpMap: brick.bump, bumpScale: 1.4, roughness: 0.92 }) : null),
    [brick],
  );
  useEffect(() => () => brickMat?.dispose(), [brickMat]);

  const zBack = WALL_Z;
  const zFront = WALL_Z - ROOM_D;
  const W = WINDOW;
  const D = DOOR;
  const mid = (a, b) => (a + b) / 2;
  return (
    <>
      {/* the back wall, as the room has it */}
      <Panel wall="back" u0={ROOM_X0} u1={ROOM_X1} y0={0} y1={CEILING} material={finish === "brick" && brickMat ? brickMat : wallMat} />
      {finish === "panel" && <Panelled material={mouldMat} />}
      {/* the left wall round its window */}
      <Panel wall="left" u0={zBack} u1={W.z0} y0={0} y1={CEILING} material={wallMat} />
      <Panel wall="left" u0={W.z1} u1={zFront} y0={0} y1={CEILING} material={wallMat} />
      <Panel wall="left" u0={W.z0} u1={W.z1} y0={0} y1={W.sill} material={wallMat} />
      <Panel wall="left" u0={W.z0} u1={W.z1} y0={W.head} y1={CEILING} material={wallMat} />
      {/* the right wall round its door */}
      <Panel wall="right" u0={zBack} u1={D.z0} y0={0} y1={CEILING} material={wallMat} />
      <Panel wall="right" u0={D.z1} u1={zFront} y0={0} y1={CEILING} material={wallMat} />
      <Panel wall="right" u0={D.z0} u1={D.z1} y0={D.head} y1={CEILING} material={wallMat} />

      {/* the window: its white reveal, black steel frame and glass, the daylight beyond, sheer curtains */}
      <Trim size={[0.22, 0.03, W.z0 - W.z1]} at={[ROOM_X0 - 0.11, W.sill - 0.015, mid(W.z0, W.z1)]} />
      <Trim size={[0.22, 0.03, W.z0 - W.z1]} at={[ROOM_X0 - 0.11, W.head + 0.015, mid(W.z0, W.z1)]} />
      <Trim size={[0.22, W.head - W.sill, 0.03]} at={[ROOM_X0 - 0.11, mid(W.sill, W.head), W.z0 + 0.015]} />
      <Trim size={[0.22, W.head - W.sill, 0.03]} at={[ROOM_X0 - 0.11, mid(W.sill, W.head), W.z1 - 0.015]} />
      {[W.z0 - 0.02, mid(W.z0, W.z1), W.z1 + 0.02].map((z) => (
        <mesh key={z} position={[ROOM_X0 - 0.12, mid(W.sill, W.head), z]}>
          <boxGeometry args={[0.04, W.head - W.sill, 0.04]} />
          <meshStandardMaterial color="#1a1a1a" roughness={0.4} metalness={0.6} />
        </mesh>
      ))}
      {[W.sill + 0.02, W.head - 0.02].map((y) => (
        <mesh key={y} position={[ROOM_X0 - 0.12, y, mid(W.z0, W.z1)]}>
          <boxGeometry args={[0.04, 0.04, W.z0 - W.z1]} />
          <meshStandardMaterial color="#1a1a1a" roughness={0.4} metalness={0.6} />
        </mesh>
      ))}
      {/* (close behind the glass and wide, so the view fills the window from any angle the camera takes) */}
      <mesh position={[ROOM_X0 - 0.35, mid(W.sill, W.head), mid(W.z0, W.z1)]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[8, 3.6]} />
        {/* (lit from within: the daylight, whatever the room's lights) */}
        <meshStandardMaterial color="#000000" emissive="#ffffff" emissiveMap={outside} emissiveIntensity={1} toneMapped={false} />
      </mesh>
      <rectAreaLight
        position={[ROOM_X0 + 0.02, mid(W.sill, W.head), mid(W.z0, W.z1)]}
        // (its light falls along its +z: turned to face into the room, +x)
        rotation={[0, Math.PI / 2, 0]}
        width={W.z0 - W.z1}
        height={W.head - W.sill}
        intensity={2.2}
        color="#f2f5ff"
      />
      {[W.z0 + 0.32, W.z1 - 0.32].map((z) => (
        <mesh key={z} position={[ROOM_X0 + 0.1, (CEILING - 0.1) / 2, z]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[0.62, CEILING - 0.14]} />
          <meshStandardMaterial color="#f7f4ee" roughness={1} transparent opacity={0.82} side={DoubleSide} />
        </mesh>
      ))}
      <mesh position={[ROOM_X0 + 0.1, CEILING - 0.07, mid(W.z0, W.z1)]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.012, 0.012, W.z0 - W.z1 + 1.2, 8]} />
        <meshStandardMaterial color="#1a1a1a" roughness={0.4} metalness={0.6} />
      </mesh>

      {/* the door: an oak leaf in a white architrave, a brass handle; a light switch beside it */}
      <mesh position={[ROOM_X1 + 0.02, D.head / 2, mid(D.z0, D.z1)]} castShadow receiveShadow>
        <boxGeometry args={[0.04, D.head - 0.01, D.z0 - D.z1 - 0.01]} />
        <meshStandardMaterial color="#a8805a" roughness={0.6} />
      </mesh>
      <Trim size={[0.02, D.head + 0.07, 0.07]} at={[ROOM_X1 - 0.01, (D.head + 0.07) / 2, D.z0 + 0.035]} />
      <Trim size={[0.02, D.head + 0.07, 0.07]} at={[ROOM_X1 - 0.01, (D.head + 0.07) / 2, D.z1 - 0.035]} />
      <Trim size={[0.02, 0.07, D.z0 - D.z1 + 0.14]} at={[ROOM_X1 - 0.01, D.head + 0.035, mid(D.z0, D.z1)]} />
      <mesh position={[ROOM_X1 - 0.03, 1.02, D.z1 + 0.1]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.01, 0.01, 0.13, 10]} />
        <meshStandardMaterial color="#b8924a" roughness={0.3} metalness={1} />
      </mesh>
      <Trim size={[0.012, 0.085, 0.085]} at={[ROOM_X1 - 0.006, 1.2, D.z1 - 0.25]} />

      {/* skirting and cornice along the three walls (the skirting stops at the door) */}
      <Trim size={[ROOM_X1 - ROOM_X0, 0.1, 0.022]} at={[mid(ROOM_X0, ROOM_X1), 0.05, zBack - 0.011]} />
      <Trim size={[0.022, 0.1, ROOM_D]} at={[ROOM_X0 + 0.011, 0.05, mid(zBack, zFront)]} />
      <Trim size={[0.022, 0.1, zBack - D.z0]} at={[ROOM_X1 - 0.011, 0.05, mid(zBack, D.z0)]} />
      <Trim size={[0.022, 0.1, D.z1 - zFront]} at={[ROOM_X1 - 0.011, 0.05, mid(D.z1, zFront)]} />
      <Trim size={[ROOM_X1 - ROOM_X0, 0.05, 0.05]} at={[mid(ROOM_X0, ROOM_X1), CEILING - 0.025, zBack - 0.025]} />
      <Trim size={[0.05, 0.05, ROOM_D]} at={[ROOM_X0 + 0.025, CEILING - 0.025, mid(zBack, zFront)]} />
      <Trim size={[0.05, 0.05, ROOM_D]} at={[ROOM_X1 - 0.025, CEILING - 0.025, mid(zBack, zFront)]} />

      {/* the ceiling, two downlights in it */}
      <mesh position={[mid(ROOM_X0, ROOM_X1), CEILING, mid(zBack, zFront)]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[ROOM_X1 - ROOM_X0, ROOM_D]} />
        <meshStandardMaterial color="#efece6" roughness={0.95} />
      </mesh>
      {[[0.9, WALL_Z - 2.4], [2.6, WALL_Z - 2.4]].map(([x, z]) => (
        <mesh key={x} position={[x, CEILING - 0.002, z]} rotation={[Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.045, 20]} />
          <meshBasicMaterial color="#fff6e6" side={DoubleSide} />
        </mesh>
      ))}
    </>
  );
}

/**
 * A work's sizes in metres in its frame and mount, and where it hangs: its
 * foot a hand's width over the sideboard (centred at 1.55 m at least), never
 * into the ceiling.
 */
function hang(work, frame, mount, room) {
  const f = FRAMES.find((x) => x.id === frame) ?? FRAMES[0];
  const m = f.id === "none" ? 0 : (MOUNTS.find((x) => x.id === mount) ?? MOUNTS[0]).width;
  const w = work.width / 100;
  const h = work.height / 100;
  const outerW = w + 2 * (m + f.width);
  const outerH = h + 2 * (m + f.width);
  const y = Math.min(Math.max(1.55, (CLEAR_ABOVE[room] ?? SIDEBOARD_TOP + 0.22) + outerH / 2), CEILING - 0.14 - outerH / 2);
  // (hung clear of a panelled or brick wall's relief)
  const z = WALL_Z - (SETTINGS.find((x) => x.id === room)?.depth ?? 0);
  return { f, m, w, h, outerW, outerH, y, z };
}

/** The work at its real size, in its frame (or bare, wrapped round its stretcher), with its mount. */
function Artwork({ work, size }) {
  const [texture, setTexture] = useState(null);
  useEffect(() => {
    let cancelled = false;
    let own = null;
    loadTexture(work.image).then((t) => {
      if (cancelled) return;
      // (the image cropped evenly to the work's listed proportions, never stretched)
      own = t.clone();
      const { repeat, offset } = coverUv(work.aspect, work.width / work.height);
      own.repeat.set(...repeat);
      own.offset.set(...offset);
      own.needsUpdate = true;
      setTexture(own);
    });
    return () => {
      cancelled = true;
      own?.dispose();
    };
  }, [work.image, work.aspect, work.width, work.height]);

  const { f, m, w, h, outerW, outerH, y, z } = size;
  const bare = f.id === "none";
  const d = f.depth;
  const finish = FRAME_FINISH[f.id];

  return (
    <group position={[ART_X, y, z]}>
      {bare ? (
        // the canvas: its wrapped edges a shade darker, the image on its face
        <>
          <mesh position={[0, 0, -d / 2]} castShadow>
            <boxGeometry args={[w, h, d]} />
            <meshStandardMaterial color="#3d3832" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0, -d - 0.001]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[w, h]} />
            {/* (a new material once the image is in: a map added later needs its shader rebuilt) */}
            <meshStandardMaterial key={texture?.uuid ?? "none"} map={texture} color={texture ? "#ffffff" : "#8a8278"} roughness={0.85} />
          </mesh>
        </>
      ) : (
        <>
          {/* the frame's four sides, wall to face */}
          {[
            [[outerW, f.width, d], [0, outerH / 2 - f.width / 2, -d / 2]],
            [[outerW, f.width, d], [0, -outerH / 2 + f.width / 2, -d / 2]],
            [[f.width, outerH - 2 * f.width, d], [outerW / 2 - f.width / 2, 0, -d / 2]],
            [[f.width, outerH - 2 * f.width, d], [-outerW / 2 + f.width / 2, 0, -d / 2]],
          ].map(([size, at], i) => (
            <mesh key={i} position={at} castShadow>
              <boxGeometry args={size} />
              <meshStandardMaterial {...finish} />
            </mesh>
          ))}
          {/* the mount (or a dark backing where there is none), then the work set into it */}
          <mesh position={[0, 0, -d * 0.35]} rotation={[0, Math.PI, 0]} receiveShadow>
            <planeGeometry args={[w + 2 * m, h + 2 * m]} />
            <meshStandardMaterial color={m > 0 ? MOUNT_CARD : "#1c1a18"} roughness={0.95} />
          </mesh>
          <mesh position={[0, 0, -d * 0.35 - 0.002]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[w, h]} />
            <meshStandardMaterial key={texture?.uuid ?? "none"} map={texture} color={texture ? "#ffffff" : "#8a8278"} roughness={0.85} />
          </mesh>
        </>
      )}
    </group>
  );
}

/** A ceiling spot on the work (it follows the work's height), a soft fill, and reflections for the gold. */
function Lights({ artY }) {
  const [target] = useState(() => new Object3D());
  const get = useThree((s) => s.get);
  useEffect(() => {
    const { gl, scene } = get();
    const pmrem = new PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    scene.environment = env;
    scene.environmentIntensity = 0.35;
    return () => {
      scene.environment = null;
      env.dispose();
    };
  }, [get]);
  return (
    <>
      <hemisphereLight args={["#fff6ea", "#5a4a3a", 0.7]} />
      <pointLight position={[ROOM_X0 + 0.6, 2.6, WALL_Z - 2.6]} intensity={4} distance={9} decay={1.3} color="#ffe2c2" />
      <pointLight position={[ROOM_X1 - 0.6, 2.6, WALL_Z - 3.2]} intensity={3} distance={9} decay={1.3} color="#ffe2c2" />
      <primitive object={target} position={[ART_X, artY, WALL_Z]} />
      <spotLight
        position={[ART_X, CEILING - 0.05, WALL_Z - 1.1]}
        target={target}
        angle={0.62}
        penumbra={0.7}
        intensity={18}
        decay={1.6}
        distance={8}
        color="#fff0dc"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />
    </>
  );
}

/** Aims the camera at the wall, widening the lens on narrow previews so the whole sideboard stays in view. */
function Aim() {
  const get = useThree((s) => s.get);
  const size = useThree((s) => s.size);
  useEffect(() => {
    const { camera, invalidate } = get();
    const aspect = size.width / size.height;
    const half = Math.atan(2.9 / 5.6); // 2.9 m either side of the work, from 5.6 m back: the back wall and some of each side wall
    camera.fov = MathUtils.clamp(MathUtils.radToDeg(2 * Math.atan(Math.tan(half) / aspect)), 36, 64);
    camera.position.set(...EYE);
    camera.lookAt(...LOOK);
    camera.updateProjectionMatrix();
    invalidate();
  }, [get, size.width, size.height]);
  return null;
}

const GL = { antialias: true, toneMapping: AgXToneMapping, powerPreference: "high-performance" };

export default function WallScene({ design, rotate }) {
  const work = WORKS.find((w) => w.id === design.art) ?? WORKS[0];
  const size = hang(work, design.frame, design.mount, design.room);
  return (
    // (a finger on the preview still scrolls the page)
    <Canvas
      frameloop="demand"
      shadows
      dpr={[1, 1.75]}
      gl={GL}
      camera={{ fov: 40, near: 0.05, far: 40, position: EYE }}
      style={{ touchAction: rotate ? "none" : "pan-y" }}
    >
      <color attach="background" args={["#1b1815"]} />
      <Aim />
      <Lights artY={size.y} />
      <Suspense fallback={null}>
        <Room hex={wallHex(design.wall)} room={design.room} />
        <Furniture room={design.room} />
      </Suspense>
      <Artwork work={work} size={size} />
      {rotate && (
        // a gentle look round from either side; the page's own scroll is left to the wheel
        <OrbitControls
          target={LOOK}
          enableZoom={false}
          enablePan={false}
          minAzimuthAngle={Math.PI - 0.38}
          maxAzimuthAngle={Math.PI + 0.38}
          minPolarAngle={Math.PI / 2 - 0.12}
          maxPolarAngle={Math.PI / 2 + 0.08}
          rotateSpeed={0.5}
        />
      )}
    </Canvas>
  );
}
