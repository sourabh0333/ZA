"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import {
  AgXToneMapping,
  BoxGeometry,
  Color,
  EquirectangularReflectionMapping,
  Group,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  PMREMGenerator,
  PointLight,
  RectAreaLight,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import "./grade";
import People, { stagePeople } from "../gallery/People";
import { frameOnScreen, labelSpot, placeLabels } from "../gallery/labels";
import { DOORS, FOV, PRODUCTS, samplePath } from "./path";
import { RESIDENT_URLS, RESIDENTS } from "./residents";
import { coverUv } from "./studio";
// (the showroom's store is provided through the gallery's context, so the shared header finds it too)
import { useGallery as useShowroom } from "../gallery/store";
import styles from "../gallery/gallery.module.css";

// The showroom's 3D view: the home (scene/build_showroom.py), lit live in the
// browser, no baked light: daylight through each window (an area light the
// size of the glass), a few warm lights in each room, the garden view outside
// as the background and, blurred, as the reflections; graded like the
// gallery (AgX and the same contrast lift in every material's shader); the
// camera on the walk, and each work's wall label (as the home page's) shown
// beside it as the walk arrives. The
// people (residents.js) come once the walk is showing.
export const MODEL_URL = "/showroom/model/showroom.glb";
export const SKY_URL = "/showroom/sky.webp";
RectAreaLightUniformsLib.init();

export const withMeshopt = (loader) => loader.setMeshoptDecoder(MeshoptDecoder);
useLoader.preload(GLTFLoader, MODEL_URL, withMeshopt);
useLoader.preload(TextureLoader, SKY_URL);

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const UPLOAD_BUDGET = 40; // ms of texture uploads per frame while the intro covers the view
const LIVE_UPLOAD_BUDGET = 4; // ms per frame once the walk is showing (the people's textures)
const DESIGN_HALF_H = Math.tan(MathUtils.degToRad(31)); // the walk is composed for a 4:3 screen
const MAX_FOV = 72; // vertical; wider and the rooms start to bend
// scroll progress over which the first view's welcome fades out
const WELCOME_FROM = 0.002;
const WELCOME_TO = 0.02;
const BRIGHT_FROM = -1; // the home is light throughout: the header keeps its tab
const ENV_INTENSITY = 0.45; // the garden view, blurred: soft fill and reflections
const ART_GLOW = 0.15; // the works lit a little from within, as if under their own spots
const SKY_TURN = MathUtils.degToRad(90); // the mountains through the garden glass

// The rooms' lights, warm, under the ceiling (three.js axes: x east, y up, z
// south): [x, y, z, intensity, reach in metres].
const LIGHTS = [
  [6.8, 2.5, -1.6, 6, 6], [6.8, 2.5, -3.8, 4, 5], // foyer
  [2.6, 2.6, -8.5, 6, 8], [5.0, 2.6, -6.2, 3, 6], // living room
  [8.8, 2.4, -8.6, 5, 7], // dining room
  [13.2, 2.6, -8.5, 6, 8], [15.2, 2.6, -10.8, 3, 6], // kitchen
  [11.2, 2.6, -2.4, 5, 7], // bedroom
  [2.6, 2.6, -2.5, 5, 7], // study
  [15.4, 2.6, -2.4, 5, 7], [17.8, 2.6, -2.4, 4, 6], // sitting room
];
// Daylight from each window: [centre x, y, z, width, height, the point it faces, intensity]
const WINDOWS = [
  [5.5, 1.3, -11.95, 9.8, 2.6, [5.5, 1.3, 0], 2.5], // the garden glass
  [13.4, 1.72, -11.95, 3.6, 1.35, [13.4, 1.0, -6], 3], // over the kitchen sink
  [11.0, 1.5, -0.05, 2.8, 2.1, [11.0, 1.2, -5], 2.5], // the bedroom's
  [2.6, 1.575, -0.05, 2.2, 1.65, [2.6, 1.2, -5], 2.5], // the study's
  [16.2, 1.5, -0.05, 3.2, 2.1, [16.2, 1.2, -5], 2.5], // the sitting room's
];
// how strongly the garden's reflections light the people (the rooms' lights do the rest)
const PEOPLE_LIGHT = 0.8;
// The work the visitor came from, when the home does not already hang it
// (store.featured), goes in its slot (path.js FEATURE_SLOT) in place of the
// model's own, framed as that one and as large, in its own proportions.
// Frames as the build's.
const FRAME_DEPTH = 0.045;
const frameWidth = (w, h) => 0.025 + 0.01 * Math.max(w, h);
const UP = new Vector3(0, 1, 0);
const FRAME_COLORS = { black: "#121110", walnut: "#3a271b" };

// Each work's frame corners in the scene (for its label), from where it hangs
const v3 = (a) => new Vector3(...a);
function cornersOf(centre, right, normal, [w, h]) {
  return [-1, 1].flatMap((sx) =>
    [-1, 1].map((sy) =>
      centre
        .clone()
        .addScaledVector(right, (sx * w) / 2)
        .addScaledVector(UP, (sy * h) / 2)
        .addScaledVector(normal, FRAME_DEPTH),
    ),
  );
}
const FRAME_CORNERS = new Map(PRODUCTS.map((w) => [w.id, cornersOf(v3(w.centre), v3(w.right), v3(w.normal), w.frameSize)]));

// Each work's label shows from halfway to its stop until halfway on to the next
// (as the home page's): up while the walk arrives at the work and holds on it.
const LABEL_SHOWS = Object.fromEntries(PRODUCTS.map((w) => [w.id, [(w.range[0] + w.at) / 2, (w.at + w.range[1]) / 2]]));

/** Lights the rooms live: the room lights and a dim sky-and-floor fill, added
 * to the model so its shaders are compiled for them from the start. */
function light(scene, gl) {
  // (once per model: the loader caches it, and React may render twice)
  if (scene.userData.lit) return;
  scene.userData.lit = true;
  const aniso = Math.min(4, gl.capabilities.getMaxAnisotropy());
  scene.traverse((obj) => {
    if (!obj.isMesh) return;
    const web = obj.material.userData.web || {};
    const mat = obj.material.clone();
    // the works glow faintly with their own colours, so they read in any light
    if (mat.name.startsWith("art_") && mat.map) {
      mat.emissive = new Color(1, 1, 1);
      mat.emissiveMap = mat.map;
      mat.emissiveIntensity = ART_GLOW;
    }
    // (the glossy stone and metal take more of the reflections than the plaster)
    mat.envMapIntensity = Math.max(0.25, Math.min(1.2, (web.env ?? 0.3) * 1.6));
    for (const key of ["map", "normalMap", "roughnessMap", "metalnessMap"]) {
      if (mat[key]) mat[key].anisotropy = aniso;
    }
    obj.material = mat;
    obj.matrixAutoUpdate = false;
    obj.updateMatrix();
  });
  scene.add(new HemisphereLight("#fff6ea", "#5a4a3a", 0.45));
  for (const [x, y, z, intensity, reach] of LIGHTS) {
    const l = new PointLight("#ffd6aa", intensity, reach, 1.3);
    l.position.set(x, y, z);
    scene.add(l);
  }
  for (const [x, y, z, w, h, to, intensity] of WINDOWS) {
    const l = new RectAreaLight("#f4f6ff", intensity, w, h);
    l.position.set(x, y, z);
    l.lookAt(...to);
    scene.add(l);
  }
  hangDoors(scene);
}

// Each door's leaf (and its levers) hung on a pivot at its hinge, turned by syncFrame.
let hungDoors = [];

function hangDoors(scene) {
  scene.updateMatrixWorld(true);
  hungDoors = DOORS.map((d) => {
    const pivot = new Group();
    pivot.position.set(...d.hinge);
    scene.add(pivot);
    pivot.updateMatrixWorld(true);
    const parts = [];
    scene.traverse((o) => {
      if (o.userData.door === d.id) parts.push(o);
    });
    for (const o of parts) pivot.attach(o);
    return { ...d, pivot };
  });
}

/** 0 to 1 across [a, b], eased at both ends. */
function ease(a, b, p) {
  const t = Math.min(1, Math.max(0, (p - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** The garden outside as the background, and blurred as the reflections (made once, while the intro is up). */
function useGarden() {
  const sky = useLoader(TextureLoader, SKY_URL);
  const get = useThree((s) => s.get);
  useEffect(() => {
    const { gl, scene: root } = get();
    // (a copy set up as a panorama: the loader's own is shared)
    const view = sky.clone();
    view.mapping = EquirectangularReflectionMapping;
    view.colorSpace = SRGBColorSpace;
    view.needsUpdate = true;
    const pmrem = new PMREMGenerator(gl);
    const env = pmrem.fromEquirectangular(view).texture;
    pmrem.dispose();
    root.background = view;
    root.backgroundRotation.set(0, SKY_TURN, 0);
    root.environment = env;
    root.environmentIntensity = ENV_INTENSITY;
    root.environmentRotation.set(0, SKY_TURN, 0);
    return () => {
      root.background = null;
      root.environment = null;
      env.dispose();
      view.dispose();
    };
  }, [get, sky]);
}

/** Every texture the meshes under root use. */
function texturesOf(root) {
  const found = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const v of Object.values(o.material)) if (v?.isTexture && !v.isRenderTargetTexture) found.add(v);
  });
  return [...found];
}

/**
 * Hangs store.featured's work in its slot in place of the model's own (and
 * takes down one hung for an earlier visit: the model is cached), or, when
 * the home already hangs it, leaves the model as it is. Moves the slot's
 * label corners to the new frame. Resolves false if cancelled meanwhile.
 */
async function hangFeatured(scene, featured, isCancelled) {
  const map = featured?.swap ? await new TextureLoader().loadAsync(featured.work.image) : null;
  if (isCancelled()) {
    map?.dispose();
    return false;
  }
  const old = scene.userData.featured;
  if (old) {
    old.group.removeFromParent();
    old.dispose();
    for (const o of old.hidden) o.visible = true;
    scene.userData.featured = null;
  }
  for (const w of PRODUCTS) FRAME_CORNERS.set(w.id, cornersOf(v3(w.centre), v3(w.right), v3(w.normal), w.frameSize));
  if (!map) return true;

  const { slot, work } = featured;
  const place = PRODUCTS.find((p) => p.id === slot);
  const hidden = [];
  let frameMat = null;
  scene.traverse((o) => {
    if (o.name !== `Art_${slot}` && !o.name.startsWith(`${slot}_frame`)) return;
    hidden.push(o);
    if (o.isMesh && o.name !== `Art_${slot}`) frameMat ??= o.material;
  });
  for (const o of hidden) o.visible = false;

  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  // (the image cropped evenly to the work's listed proportions)
  const { repeat, offset } = coverUv(work.aspect, work.width / work.height);
  map.repeat.set(...repeat);
  map.offset.set(...offset);
  // as large as the home's own work there, in the work's own proportions:
  // every work fills the place the home's own work hung in, so each looks as at
  // home there as the next (at true size a small work was lost on a wide wall,
  // and the size jumped from one work to the next; true size is for the AR
  // and wall views, which measure the visitor's own wall)
  let w = work.width / 100;
  let h = work.height / 100;
  // (fitted within the frame of the home's own work there, no larger than the
  // wall's room for it)
  const [roomW, roomH] = place.frameSize.map((v, i) => Math.min(v, place.space[i]));
  const fit = Math.min((roomW - 2 * frameWidth(w, h)) / w, (roomH - 2 * frameWidth(w, h)) / h);
  w *= fit;
  h *= fit;
  const f = frameWidth(w, h);
  const frame = frameMat ?? new MeshStandardMaterial({ color: FRAME_COLORS[place.frame], roughness: 0.5 });
  const edge = new MeshStandardMaterial({ color: "#e9e4da", roughness: 0.9 });
  const face = new MeshStandardMaterial({
    map,
    roughness: 0.8,
    emissive: new Color(1, 1, 1),
    emissiveMap: map,
    emissiveIntensity: ART_GLOW,
    envMapIntensity: 0.25,
  });
  const geometries = [];
  const box = (sx, sy, sz, x, y, z, material) => {
    const g = new BoxGeometry(sx, sy, sz);
    geometries.push(g);
    const m = new Mesh(g, material);
    m.position.set(x, y, z);
    return m;
  };
  const centre = v3(place.centre);
  const right = v3(place.right);
  const normal = v3(place.normal);
  const group = new Group();
  // (local axes: x the wall's right, y up, z out into the room)
  group.matrixAutoUpdate = false;
  group.matrix.makeBasis(right, UP, normal).setPosition(centre);
  const D = FRAME_DEPTH;
  group.add(
    box(w + 2 * f, f, D, 0, h / 2 + f / 2, D / 2, frame),
    box(w + 2 * f, f, D, 0, -h / 2 - f / 2, D / 2, frame),
    box(f, h, D, -w / 2 - f / 2, 0, D / 2, frame),
    box(f, h, D, w / 2 + f / 2, 0, D / 2, frame),
    // the canvas, the image on its front (a box's faces: +x, -x, +y, -y, +z, -z)
    box(w, h, 0.03, 0, 0, 0.015, [edge, edge, edge, edge, face, edge]),
  );
  scene.add(group);
  scene.userData.featured = {
    group,
    hidden,
    dispose() {
      for (const g of geometries) g.dispose();
      edge.dispose();
      face.dispose();
      map.dispose();
      if (frame !== frameMat) frame.dispose();
    },
  };
  FRAME_CORNERS.set(slot, cornersOf(centre, right, normal, [w + 2 * f, h + 2 * f]));
  return true;
}

function Rooms({ onReady }) {
  const gltf = useLoader(GLTFLoader, MODEL_URL, withMeshopt);
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const root = useThree((s) => s.scene);
  const store = useShowroom();
  useMemo(() => light(gltf.scene, gl), [gltf, gl]);
  useGarden();
  const [shown, setShown] = useState(false);
  const [live, setLive] = useState(false);
  const [residents, setResidents] = useState(null);
  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  });

  // While the intro covers the view: every shader compiled in parallel, the
  // textures uploaded a few at a time (so the page never freezes), then one
  // frame drawn before the view is handed over.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      store.setPrep(0.05);
      // (the work the visitor came from, before anything is compiled or uploaded)
      if (!(await hangFeatured(gltf.scene, store.featured, () => cancelled))) return;
      const compiled = gl.compileAsync(gltf.scene, camera, root);
      const textures = texturesOf(gltf.scene);
      const total = textures.length;
      while (textures.length) {
        if (cancelled) return;
        const start = performance.now();
        do gl.initTexture(textures.pop());
        while (textures.length && performance.now() - start < UPLOAD_BUDGET);
        store.setPrep(0.05 + 0.8 * (1 - textures.length / total));
        await nextFrame();
      }
      await compiled;
      if (cancelled) return;
      setShown(true);
      await nextFrame();
      await nextFrame();
      if (cancelled) return;
      store.setPrep(1);
      setLive(true);
      onReadyRef.current?.();
    })();
    return () => {
      cancelled = true;
    };
  }, [gl, camera, root, gltf, store]);

  // Once the walk is showing, the people: fetched, their shaders compiled and
  // their textures uploaded a few milliseconds per frame, then shown (so the
  // walk never waits on them, nor stutters as they come)
  useEffect(() => {
    if (!live) return undefined;
    let cancelled = false;
    (async () => {
      const loader = withMeshopt(new GLTFLoader());
      const gltfs = await Promise.all(RESIDENT_URLS.map((url) => loader.loadAsync(url)));
      if (cancelled) return;
      const env = root.environment;
      const people = stagePeople(
        RESIDENTS.map((p) => ({ ...p, light: PEOPLE_LIGHT })),
        gltfs,
        [env, env, env],
      );
      const all = new Group();
      all.add(...people.group);
      await gl.compileAsync(all, camera, root);
      all.remove(...people.group);
      const textures = people.group.flatMap(texturesOf);
      while (textures.length && !cancelled) {
        await nextFrame();
        const start = performance.now();
        do gl.initTexture(textures.shift());
        while (textures.length && performance.now() - start < LIVE_UPLOAD_BUDGET);
      }
      if (!cancelled) setResidents(people);
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [live, gl, camera, root]);

  return shown ? (
    <>
      <primitive object={gltf.scene} />
      {residents && <People staged={residents} live />}
    </>
  ) : null;
}

const tmpPos = new Vector3();
const tmpTarget = new Vector3();

/** Moves the camera along the walk and keeps each work's wall label beside it. */
function syncFrame(store, camera, size, dt, flags) {
  const p = store.step(dt);
  samplePath(p, tmpPos, tmpTarget);
  camera.position.copy(tmpPos);
  camera.lookAt(tmpTarget);
  camera.updateMatrixWorld();

  // the doors: open as the walk comes to them, and some shut behind it
  for (const d of hungDoors) {
    const open = ease(d.open[0], d.open[1], p) * (d.close ? 1 - ease(d.close[0], d.close[1], p) : 1);
    d.pivot.rotation.y = MathUtils.degToRad(d.openDeg) * open;
  }

  // each work's wall label, while the walk arrives at the work and holds on it
  // (shown only while most of the work is on screen, or it fills the width)
  const spots = [];
  for (const w of PRODUCTS) {
    const el = store.workEls.get(w.id);
    if (!el) continue;
    const [from, to] = LABEL_SHOWS[w.id];
    const f = p >= from && p <= to ? frameOnScreen(FRAME_CORNERS.get(w.id), camera, size) : null;
    const show = Boolean(f) && (f.seen > 0.6 || f.across > 0.7);
    if (show !== flags.works[w.id]) {
      flags.works[w.id] = show;
      el.setAttribute("data-visible", String(show));
    }
    if (show) spots.push(labelSpot(el, f, size));
  }
  placeLabels(spots, size);

  const away = Math.min(1, Math.max(0, (p - WELCOME_FROM) / (WELCOME_TO - WELCOME_FROM)));
  if (store.welcomeEl && away !== flags.away) {
    flags.away = away;
    store.welcomeEl.style.setProperty("--away", away.toFixed(3));
  }
  const bright = p > BRIGHT_FROM;
  if (bright !== flags.bright && store.headerEl) {
    flags.bright = bright;
    store.headerEl.setAttribute("data-tab", String(bright));
  }
}

function CameraRig() {
  const store = useShowroom();
  const flags = useRef({ bright: false, works: {}, away: -1 });
  const size = useThree((s) => s.size);
  const get = useThree((s) => s.get);
  // On screens narrower than the 4:3 the walk is composed for, the lens
  // widens (up to a point) so each room keeps its width in view.
  useEffect(() => {
    const { camera } = get();
    const aspect = size.width / size.height;
    const half = Math.atan(DESIGN_HALF_H / aspect);
    const fov = Math.min(MAX_FOV, Math.max(FOV, MathUtils.radToDeg(2 * half)));
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }, [get, size.width, size.height]);
  useFrame((state, dt) => syncFrame(store, state.camera, state.size, dt, flags.current));
  return null;
}

const GL = {
  antialias: true,
  powerPreference: "high-performance",
  stencil: false,
  toneMapping: AgXToneMapping,
};

export default function Scene({ onReady }) {
  // As sharp as the screen from the start, up to 1.5 canvas pixels per CSS pixel
  // (2 where the screen is that dense and the frames keep up), back to 1 only
  // if the frames show the device struggling. At 1 a phone's screen (about 3
  // device pixels to a CSS pixel) showed the rooms and their works at a third
  // of its resolution, blurred.
  const [maxDpr] = useState(() => Math.min(window.devicePixelRatio || 1, 2));
  const [dpr, setDpr] = useState(() => Math.min(window.devicePixelRatio || 1, 1.5));
  const [live, setLive] = useState(false);

  return (
    <Canvas className={styles.canvas} dpr={dpr} camera={{ fov: FOV, near: 0.05, far: 80, position: [4.25, 1.55, 1.9] }} gl={GL}>
      {live && maxDpr > 1 && (
        <PerformanceMonitor
          bounds={(refresh) => (refresh > 100 ? [70, 100] : [50, 59])}
          flipflops={3}
          onIncline={() => setDpr(maxDpr)}
          onDecline={() => setDpr(1)}
          onFallback={() => setDpr(1)}
        />
      )}
      <Suspense fallback={null}>
        <Rooms
          onReady={() => {
            onReady?.();
            setLive(true);
          }}
        />
        <CameraRig />
      </Suspense>
    </Canvas>
  );
}
