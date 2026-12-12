"use client";

import { useEffect, useRef, useState } from "react";
import { Euler, MathUtils, Quaternion, Vector3 } from "three";
import { formatPrice } from "./studio";
import gallery from "../gallery/gallery.module.css";
import styles from "./showroom.module.css";

// The camera view any phone can open: the phone's own camera, live, in the
// page, with the framed work over it. It is for phones that cannot run
// true-size AR (Android phones without Google's ARCore, which both Scene
// Viewer's and the browser's own AR need; browsers that cannot hand off to the
// phone's AR viewer).
//
// The work stays on the wall it was hung on: the phone's orientation sensor
// says which way the camera faces, and the work keeps its direction in the
// room, sliding out of view as the phone turns away (always square to the
// screen, never tilted), an arrow at the edge
// pointing back to it; "Hang it here" moves it onto the wall in view. The
// sensor gives turning, not moving through the room, so it does not grow as
// the visitor walks up to the wall. Without the sensor (or permission for
// it) the work stays put on the screen instead. Its size is set by eye, with
// the slider or by pinching.

// the frame, as on the AR model (2.5 cm each side, a dark walnut)
const FRAME_CM = 2.5;
// a phone's main camera sees about this much, top to bottom, held upright and
// filling the screen: how far the work slides for a turn of the phone
const CAMERA_FOV = 62;
// the work's width, as a share of the screen's shorter side: the slider's range
const SIZE_MIN = 0.12;
const SIZE_MAX = 1.6;
const SIZE_START = 0.5;
// where on the screen a newly hung work goes (its centre, as shares of the screen)
const CENTRE = [0.5, 0.44];

/** Why the camera did not start, in words for the visitor. */
function problem(error) {
  if (error?.name === "NotAllowedError" || error?.name === "SecurityError")
    return "Camera access was refused. Allow the camera for this site (the icon beside the address, or the browser's site settings), then try again.";
  if (error?.name === "NotFoundError" || error?.name === "OverconstrainedError") return "No camera was found on this device.";
  if (error?.name === "NotReadableError") return "The camera is in use by another app. Close it and try again.";
  return "The camera could not be opened in this browser. Open this page in Chrome (Android) or Safari (iPhone) and try again.";
}

// The phone's orientation as a rotation of the camera looking out of its back
// (as three.js's DeviceOrientationControls works it out from the sensor's angles)
const EULER = new Euler();
const OUT_OF_BACK = new Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
const Z = new Vector3(0, 0, 1);
function cameraRotation({ alpha, beta, gamma }, screenAngle, out) {
  EULER.set(MathUtils.degToRad(beta), MathUtils.degToRad(alpha), -MathUtils.degToRad(gamma), "YXZ");
  out.setFromEuler(EULER).multiply(OUT_OF_BACK);
  return out.multiply(new Quaternion().setFromAxisAngle(Z, -MathUtils.degToRad(screenAngle)));
}

/** Pixels per unit of tangent: how far a direction off the camera's axis falls from the screen's centre. */
function focal() {
  return window.innerHeight / 2 / Math.tan(MathUtils.degToRad(CAMERA_FOV / 2));
}

/** The direction in the room a point on the screen looks along, as the camera faces now (st.view). */
function direction(st, x, y) {
  const f = focal();
  return new Vector3((x - window.innerWidth / 2) / f, -(y - window.innerHeight / 2) / f, -1).normalize().applyQuaternion(st.view);
}

export default function CameraWall({ work, motion, onClose }) {
  const labelRef = useRef(null);
  const barRef = useRef(null);
  const videoRef = useRef(null);
  const workRef = useRef(null);
  const arrowRef = useRef(null);
  const [error, setError] = useState(null);
  const [live, setLive] = useState(false);
  // "room": the work keeps its place in the room (the orientation sensor
  // answers); "screen": it keeps its place on the screen
  const [mode, setMode] = useState("screen");
  // the work's width, as a share of the screen's shorter side
  const [size, setSize] = useState(SIZE_START);
  // the work is out of view (it hangs on a wall the camera has turned from)
  const [away, setAway] = useState(false);

  // what the frame loop reads: kept out of React, it changes every frame
  const s = useRef({
    view: new Quaternion(), // where the camera faces now (smoothed)
    target: null, // where the sensor last said it faces
    dir: null, // the work's direction in the room
    at: { x: window.innerWidth * CENTRE[0], y: window.innerHeight * CENTRE[1] }, // on screen ("screen" mode)
    away: false,
    size: SIZE_START,
  });
  useEffect(() => {
    s.current.size = size;
  }, [size]);

  // the camera
  useEffect(() => {
    let stream = null;
    let gone = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera API");
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (gone) return;
        const video = videoRef.current;
        video.srcObject = stream;
        await video.play().catch(() => {});
        setLive(true);
      } catch (e) {
        if (!gone) setError(problem(e));
      }
    })();
    return () => {
      gone = true;
      for (const t of stream?.getTracks() ?? []) t.stop();
    };
  }, []);

  // the orientation sensor (asked for on the tap that opened this view, where a
  // phone wants permission: `motion`)
  useEffect(() => {
    let gone = false;
    const st = s.current;
    const onTurn = (e) => {
      if (e.alpha == null) return;
      const angle = screen.orientation?.angle ?? window.orientation ?? 0;
      st.target = cameraRotation(e, angle, st.target ?? new Quaternion());
      if (!st.dir) {
        // the first reading: the work goes on the wall in view
        st.view.copy(st.target);
        st.dir = direction(st, st.at.x, st.at.y);
        setMode("room");
      }
    };
    Promise.resolve(motion)
      .catch(() => "denied")
      .then((answer) => {
        if (!gone && answer !== "denied") window.addEventListener("deviceorientation", onTurn);
      });
    return () => {
      gone = true;
      window.removeEventListener("deviceorientation", onTurn);
    };
  }, [motion]);

  // each frame: the work where its direction falls on the screen, level with the room
  useEffect(() => {
    let frame = 0;
    const st = s.current;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const el = workRef.current;
      if (!el) return;
      const W = window.innerWidth;
      const H = window.innerHeight;
      const w = Math.min(W, H) * st.size;
      const h = (w * (work.height + 2 * FRAME_CM)) / (work.width + 2 * FRAME_CM);
      el.style.width = `${w}px`;
      el.style.height = `${h}px`;
      el.style.borderWidth = `${(w * FRAME_CM) / (work.width + 2 * FRAME_CM)}px`;
      let x = st.at.x;
      let y = st.at.y;
      let out = false;
      let toward = 0;
      if (st.dir && st.target) {
        // (eased toward the sensor's reading: it is jittery)
        st.view.slerp(st.target, 0.35);
        const inv = st.view.clone().invert();
        const v = st.dir.clone().applyQuaternion(inv);
        const f = focal();
        if (v.z < -0.05) {
          x = W / 2 + (f * v.x) / -v.z;
          y = H / 2 - (f * v.y) / -v.z;
        }
        out = v.z >= -0.05 || x < -w / 2 || x > W + w / 2 || y < -h / 2 || y > H + h / 2;
        toward = Math.atan2(v.x, v.y);
      }
      // (always square to the screen: turned to the room's level, it tilted with
      // every wobble of the sensor even while the phone was held straight)
      el.style.transform = `translate3d(${x - w / 2}px, ${y - h / 2}px, 0)`;
      el.style.visibility = out ? "hidden" : "visible";
      // its wall label, as the Home view's: under the work, or over it where the
      // tools at the foot leave no room, kept on the screen
      const label = labelRef.current;
      if (label) {
        const lw = label.offsetWidth;
        const lh = label.offsetHeight;
        const foot = H - (barRef.current?.offsetHeight ?? 0) - 12;
        let ly = y + h / 2 + 12;
        if (ly + lh > foot) ly = y - h / 2 - 12 - lh;
        const lx = MathUtils.clamp(x - w / 2, 12, Math.max(12, W - lw - 12));
        label.style.transform = `translate3d(${lx}px, ${MathUtils.clamp(ly, 12, Math.max(12, foot - lh))}px, 0)`;
      }
      if (arrowRef.current) arrowRef.current.style.transform = `translate(-50%, -50%) rotate(${toward}rad)`;
      if (out !== st.away) {
        st.away = out;
        setAway(out);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [work]);

  /** Where the work is on screen now (its centre). */
  function where() {
    const r = workRef.current.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  /** Moves the work to a point on the screen (onto the wall in view there). */
  function moveTo(x, y) {
    const st = s.current;
    if (st.dir && st.target) st.dir = direction(st, x, y);
    else st.at = { x, y };
  }
  const hangHere = () => moveTo(window.innerWidth * CENTRE[0], window.innerHeight * CENTRE[1]);

  // one finger moves the work; two move and size it
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const restart = () => {
    const pts = [...pointers.current.values()].map((p) => ({ ...p }));
    gesture.current = pts.length ? { start: pts, at: where(), size: s.current.size } : null;
  };
  const begin = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    restart();
  };
  const move = (e) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = [...pointers.current.values()];
    const { start, at, size: from } = gesture.current;
    if (now.length === 1 && start.length === 1) {
      moveTo(at.x + now[0].x - start[0].x, at.y + now[0].y - start[0].y);
    } else if (now.length >= 2 && start.length >= 2) {
      const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
      const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      const m0 = mid(start[0], start[1]);
      const m1 = mid(now[0], now[1]);
      setSize(MathUtils.clamp((from * gap(now[0], now[1])) / Math.max(1, gap(start[0], start[1])), SIZE_MIN, SIZE_MAX));
      moveTo(at.x + m1.x - m0.x, at.y + m1.y - m0.y);
    }
  };
  const end = (e) => {
    pointers.current.delete(e.pointerId);
    restart();
  };

  // the slider runs on a log scale, so each step changes the size by the same share
  const toSlider = (v) => Math.round((100 * Math.log(v / SIZE_MIN)) / Math.log(SIZE_MAX / SIZE_MIN));
  const fromSlider = (n) => SIZE_MIN * (SIZE_MAX / SIZE_MIN) ** (n / 100);
  const nudge = (k) => setSize((v) => MathUtils.clamp(v * k, SIZE_MIN, SIZE_MAX));

  return (
    <div className={styles.cam} role="dialog" aria-label={`${work.title} on your wall, through your camera`}>
      <video ref={videoRef} className={styles.camVideo} playsInline muted autoPlay />
      <div
        ref={workRef}
        className={styles.camWork}
        hidden={!live}
        onPointerDown={begin}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={work.image} alt="" draggable={false} />
      </div>
      {/* the work's details, as on its wall label in the Home view */}
      <aside ref={labelRef} className={`${gallery.artLabel} ${styles.camLabel}`} data-visible={live && !away}>
        <p className={gallery.artLabelTitle}>{work.title}</p>
        <p className={gallery.artLabelArtist}>{work.artist}</p>
        <p className={gallery.artLabelMeta}>
          {[work.medium, `${work.width} × ${work.height} cm`].filter(Boolean).join(" · ")}
        </p>
        {work.price > 0 && <p className={styles.labelPrice}>{work.inStock === false ? "Sold" : formatPrice(work)}</p>}
      </aside>
      {live && away && (
        <span ref={arrowRef} className={styles.camArrow} aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M12 3l7 9h-4.5v9h-5v-9H5z" />
          </svg>
        </span>
      )}
      {!live && !error && <p className={styles.camStatus}>Opening the camera&hellip;</p>}
      {error && (
        <div className={styles.camError} role="alert">
          <p>{error}</p>
        </div>
      )}

      <div ref={barRef} className={styles.camBar}>
        {live && (
          <div className={styles.camTools}>
            <div className={styles.camSize}>
              <button type="button" className={styles.camStep} onClick={() => nudge(1 / 1.15)} aria-label="Smaller">
                &minus;
              </button>
              <input
                type="range"
                min="0"
                max="100"
                value={toSlider(size)}
                onChange={(e) => setSize(fromSlider(+e.target.value))}
                aria-label="Size of the work"
              />
              <button type="button" className={styles.camStep} onClick={() => nudge(1.15)} aria-label="Larger">
                +
              </button>
            </div>
            <button type="button" className={styles.camHang} data-away={away} onClick={hangHere}>
              Hang it here
            </button>
          </div>
        )}
        <div className={styles.camFoot}>
          <p className={styles.camHint}>
            {!live
              ? " "
              : away
                ? "It’s on the wall you hung it on: turn back to it, or hang it on this wall."
                : mode === "room"
                  ? "It stays on this wall as you turn. Drag to move it; pinch or use the slider to size it."
                  : "Drag to move it; pinch or use the slider to size it."}
            <span>
              {work.width} &times; {work.height} cm
            </span>
          </p>
          <button type="button" className={styles.camClose} onClick={onClose} aria-label="Close the camera">
            &times;
          </button>
        </div>
      </div>
    </div>
  );
}
