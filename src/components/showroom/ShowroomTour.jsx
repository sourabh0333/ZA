"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { preload } from "react-dom";
import { useProgress } from "@react-three/drei";
import { GalleryContext } from "../gallery/store";
import { Welcome } from "../gallery/Overlay";
import { FEATURE_SLOT, getStops, PRODUCTS, WALK } from "./path";
import { ShowroomStore } from "./store";
import { ShowroomOverlay } from "./Overlay";
// the tour's first view, captured from the site (ZA_SCENE=showroom node scene/tools/poster.mjs);
// imported, so its URL changes with its content
import posterImage from "./poster.webp";
import gallery from "../gallery/gallery.module.css";
import styles from "./showroom.module.css";

const loadScene = () => import("./Scene");
const Scene = dynamic(loadScene, { ssr: false });

const MODEL_URL = "/showroom/model/showroom.glb";
const SKY_URL = "/showroom/sky.webp";

/**
 * Starts fetching what the walk needs (its code, the model, the garden view)
 * before it is opened, so it is ready, or nearly, when it is: the artwork's
 * page calls this as the pointer comes to "View in a home", and once the page
 * is idle on a computer.
 */
export function warmShowroom() {
  preload(MODEL_URL, { as: "fetch", crossOrigin: "anonymous" });
  preload(SKY_URL, { as: "image" });
  loadScene();
}

const noSubscribe = () => () => {};

function detectMode() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return "static";
  try {
    return document.createElement("canvas").getContext("webgl2") ? "webgl" : "static";
  } catch {
    return "static";
  }
}

let cachedMode;
const getMode = () => (cachedMode ??= detectMode());

// How much wheel (or finger) travel walks the whole home: as much as scrolling
// the products page's walk took (700vh per unit of walk, less a screen).
const spanOf = (height) => Math.max(1, (7 * WALK - 1) * height);
// each frame the walk eases this much of the way to where the wheel has sent
// it (Lenis's smoothing, as on the page), and the camera eases after it
const GLIDE = 0.09;
// a finger's drag walks a little further than the wheel (phones are short)
const TOUCH_GAIN = 1.4;

// How far ahead of the real progress the loader may creep between steps (never
// to 100 before the walk is live), so a long step never looks stuck
const CREEP_AHEAD = 0.06;
const LOGO = "url(/brand/zigguratss-logo.png)";

/**
 * Over the still while the walk prepares, in the site's own manner (as the
 * gallery's intro): the Zigguratss mark filling with gold from the foot up,
 * a bright edge riding the gold and a glint crossing it, "Preparing your walk"
 * between hairlines, then what is happening and how far. The downloads are the
 * first half, the walk's own preparation the second; it fades once live.
 */
function TourLoader({ store, ready }) {
  const { progress } = useProgress();
  const prep = useSyncExternalStore(store.subscribePrep, () => Math.round(store.getPrep() * 100) / 100, () => 0);
  const target = ready ? 1 : (progress / 100) * 0.5 + prep * 0.5;
  const targetRef = useRef(target);
  useEffect(() => {
    targetRef.current = target;
  });
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const creep = setInterval(() => {
      const to = targetRef.current;
      setShown((s) => (to >= 1 ? 1 : Math.max(s, to, Math.min(s + 0.004, to + CREEP_AHEAD, 0.98))));
    }, 100);
    return () => clearInterval(creep);
  }, []);
  const pct = Math.round(shown * 100);
  const stage = ready ? "Ready" : prep >= 0.85 ? "Hanging the art" : prep > 0 ? "Setting up the rooms" : "Downloading the home";
  return (
    <div
      className={styles.loader}
      data-done={ready}
      role="status"
      aria-label={`Preparing your walk: ${pct}%`}
      style={{ "--p": shown }}
    >
      <div className={styles.loaderCard}>
        {/* the mark, as a mask: faint gold underneath, the full gold rising through it */}
        <div className={styles.loaderMark} style={{ WebkitMaskImage: LOGO, maskImage: LOGO }} aria-hidden="true">
          <span className={styles.loaderMarkFill} />
          <span className={styles.loaderMarkEdge} />
        </div>
        <p className={styles.loaderTitle}>
          <span>Preparing your walk</span>
        </p>
        <div className={styles.loaderFoot} aria-hidden="true">
          <span className={styles.loaderStage}>{stage}&hellip;</span>
          <span className={styles.loaderPct}>
            {pct}
            <small>%</small>
          </span>
          <span className={styles.loaderBar}>
            <span />
          </span>
        </div>
        <p className={styles.loaderHint}>This takes a few seconds the first time.</p>
      </div>
    </div>
  );
}

/**
 * Where the work the visitor came from hangs in the home: its own frame if the
 * home already shows it, or else over the living room's fire, in place of the
 * work there (Scene.jsx hangs it).
 */
function featuring(work) {
  if (!work) return null;
  const own = PRODUCTS.find((p) => p.image === work.image);
  return own ? { slot: own.id, work, swap: false } : { slot: FEATURE_SLOT, work, swap: true };
}

/** The stop at or nearest to progress p. */
const nearest = (stops, p) => stops.reduce((best, s, i) => (Math.abs(s - p) < Math.abs(stops[best] - p) ? i : best), 0);
const clamp01 = (v) => Math.min(1, Math.max(0, v));

/**
 * The walk through a home, for a pop-up: the page behind does not scroll, so
 * the wheel (or a finger's drag) moves the walk itself, gliding smoothly
 * through the rooms as the page's scroll did; the arrow keys and the Rooms
 * menu travel to the next stop. Each work's eye icon opens its details.
 */
export default function ShowroomTour({ work }) {
  const [store] = useState(() => {
    const s = new ShowroomStore();
    s.featured = featuring(work);
    // (the walk opens at the work, already there)
    if (s.featured) {
      s.setTarget(PRODUCTS.find((p) => p.id === s.featured.slot).at);
      s.snap();
    }
    return s;
  });
  const mode = useSyncExternalStore(noSubscribe, getMode, () => "pending");
  const [ready, setReady] = useState(false);
  const stageRef = useRef(null);
  // where the wheel, a drag, a key or the Rooms menu has sent the walk (0..1)
  const goal = useRef(store.target);
  const stops = getStops();
  if (mode === "webgl") {
    preload(MODEL_URL, { as: "fetch", crossOrigin: "anonymous" });
    preload(SKY_URL, { as: "image" });
  }

  // the Rooms menu sends the walk to a room
  useEffect(() => {
    store.setScroller((p) => {
      goal.current = clamp01(p);
    });
    return () => store.setScroller(null);
  }, [store]);

  // the wheel and a drag move the walk; the arrow keys step to the next stop;
  // every frame the walk eases toward where it was sent
  useEffect(() => {
    const el = stageRef.current;
    let at = goal.current;
    let frame = 0;
    let lastY = null;
    const glide = () => {
      at += (goal.current - at) * GLIDE;
      if (Math.abs(goal.current - at) < 1e-5) at = goal.current;
      if (at !== store.target) {
        store.setTarget(at);
        store.setOpen(null);
      }
      frame = requestAnimationFrame(glide);
    };
    frame = requestAnimationFrame(glide);
    const onWheel = (e) => {
      e.preventDefault();
      const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      // (a wheel that counts in lines or pages, not pixels)
      const px = e.deltaMode === 1 ? d * 40 : e.deltaMode === 2 ? d * el.clientHeight : d;
      goal.current = clamp01(goal.current + px / spanOf(el.clientHeight));
    };
    const onTouchStart = (e) => {
      lastY = e.touches.length === 1 ? e.touches[0].clientY : null;
    };
    const onTouchMove = (e) => {
      if (lastY === null) return;
      if (e.cancelable) e.preventDefault();
      const y = e.touches[0].clientY;
      goal.current = clamp01(goal.current + ((lastY - y) * TOUCH_GAIN) / spanOf(el.clientHeight));
      lastY = y;
    };
    const onTouchEnd = () => {
      lastY = null;
    };
    const onKey = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.("input, textarea, select")) return;
      const dir = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1 }[e.key];
      if (!dir) return;
      e.preventDefault();
      // (from the stop the walk is nearest to, or the next one on if it is past it)
      const i = nearest(stops, goal.current);
      const past = dir > 0 ? goal.current > stops[i] + 1e-3 : goal.current < stops[i] - 1e-3;
      goal.current = stops[Math.min(stops.length - 1, Math.max(0, i + (past ? 0 : dir)))];
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("keydown", onKey);
    };
  }, [store, stops]);

  return (
    <GalleryContext.Provider value={store}>
      <div ref={stageRef} className={styles.tour} data-ready={ready}>
        {/* the first view as a still, at once, until the walk itself is ready to take over */}
        <div className={`${gallery.posterWrap} ${styles.posterBlank}`} data-hidden={ready}>
          <Image className={`${gallery.poster} ${styles.tourStill}`} src={posterImage} alt="" fill priority sizes="100vw" />
        </div>
        {mode === "webgl" && <Scene onReady={() => setReady(true)} />}
        <div className={gallery.vignette} aria-hidden="true" />
        <Welcome
          shown={ready || mode === "static"}
          rule={"Zigguratss · The Showroom"}
          title="Art for Every Room"
          invite="to walk through a home, an original work in every room"
        />
        {/* (the Rooms menu, the eye icons and fullscreen only once they work) */}
        {mode === "webgl" && ready && <ShowroomOverlay />}
        {mode === "webgl" && <TourLoader store={store} ready={ready} />}
        {mode === "static" && <p className={styles.tourStatic}>The walk through a home needs a device with 3D graphics.</p>}
      </div>
    </GalleryContext.Provider>
  );
}
