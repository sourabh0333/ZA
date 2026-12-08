"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./showroom.module.css";

// The camera view any phone can open: the phone's own camera, live, in the
// page, with the framed work over it to drag along the wall and pinch to size.
// It is for phones that cannot run true-size AR (Android phones without
// Google's ARCore, which both Scene Viewer's and the browser's own AR need;
// browsers that cannot hand off to the phone's AR viewer): no wall tracking,
// so the size is set by eye, but the camera always opens.

// the frame, as on the AR model (2.5 cm each side, a dark walnut)
const FRAME_CM = 2.5;

/** Why the camera did not start, in words for the visitor. */
function problem(error) {
  if (error?.name === "NotAllowedError" || error?.name === "SecurityError")
    return "Camera access was refused. Allow the camera for this site (the icon beside the address, or the browser's site settings), then try again.";
  if (error?.name === "NotFoundError" || error?.name === "OverconstrainedError") return "No camera was found on this device.";
  if (error?.name === "NotReadableError") return "The camera is in use by another app. Close it and try again.";
  return "The camera could not be opened in this browser. Open this page in Chrome (Android) or Safari (iPhone) and try again.";
}

export default function CameraWall({ work, onClose }) {
  const videoRef = useRef(null);
  const [error, setError] = useState(null);
  const [live, setLive] = useState(false);
  // where the work hangs on screen (its centre, px) and how wide it is (px):
  // it starts in the middle, about half the screen's width (this view only
  // ever opens in the browser, on a tap)
  const [place, setPlace] = useState(() => ({
    x: window.innerWidth / 2,
    y: window.innerHeight * 0.44,
    w: Math.min(window.innerWidth, window.innerHeight) * 0.5,
  }));
  const pointers = useRef(new Map());
  const gesture = useRef(null);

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

  // one finger moves the work; two move and size it
  const begin = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    gesture.current = { start: [...pointers.current.values()].map((p) => ({ ...p })), place: { ...place } };
  };
  const move = (e) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = [...pointers.current.values()];
    const { start, place: from } = gesture.current;
    if (now.length === 1 && start.length === 1) {
      setPlace({ ...from, x: from.x + now[0].x - start[0].x, y: from.y + now[0].y - start[0].y });
    } else if (now.length >= 2 && start.length >= 2) {
      const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
      const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      const k = gap(now[0], now[1]) / Math.max(1, gap(start[0], start[1]));
      const m0 = mid(start[0], start[1]);
      const m1 = mid(now[0], now[1]);
      const w = Math.min(Math.max(from.w * k, 60), window.innerWidth * 1.6);
      setPlace({ x: from.x + m1.x - m0.x, y: from.y + m1.y - m0.y, w });
    }
  };
  const end = (e) => {
    pointers.current.delete(e.pointerId);
    const rest = [...pointers.current.values()];
    gesture.current = rest.length ? { start: rest.map((p) => ({ ...p })), place: { ...place } } : null;
  };

  const framedW = work.width + 2 * FRAME_CM;
  const framedH = work.height + 2 * FRAME_CM;
  const h = (place.w * framedH) / framedW;
  const frame = (place.w * FRAME_CM) / framedW;

  return (
    <div className={styles.cam} role="dialog" aria-label={`${work.title} on your wall, through your camera`}>
      <video ref={videoRef} className={styles.camVideo} playsInline muted autoPlay />
      {live && (
        <div
          className={styles.camWork}
          style={{ left: place.x - place.w / 2, top: place.y - h / 2, width: place.w, height: h, borderWidth: frame }}
          onPointerDown={begin}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={work.image} alt="" draggable={false} />
        </div>
      )}
      {!live && !error && <p className={styles.camStatus}>Opening the camera&hellip;</p>}
      {error && (
        <div className={styles.camError} role="alert">
          <p>{error}</p>
        </div>
      )}
      <div className={styles.camBar}>
        <p className={styles.camHint}>
          {live ? "Drag the work along your wall; pinch to size it." : " "}
          <span>
            {work.width} &times; {work.height} cm
          </span>
        </p>
        <button type="button" className={styles.camClose} onClick={onClose} aria-label="Close the camera">
          &times;
        </button>
      </div>
    </div>
  );
}
