"use client";

import { useEffect, useRef, useState } from "react";
import { FRAMES, MOUNTS } from "./studio";
import styles from "./showroom.module.css";

// The studio's preview on the visitor's own photo of their wall: the work, in
// its frame and mount, laid over the photo with a shadow under it, to scale.
// A photo has no scale of its own, so the visitor says how wide the wall it
// shows is (`wallCm`, from side to side of the photo) and the work is drawn at
// its true size against that; they drag it into place (`pos`, the work's
// centre as a share of the photo's width and height).
export const WALL_CM = { min: 100, max: 800, start: 350 };

// each frame's finish, drawn in CSS (as the 3D preview's mouldings)
const FINISH = {
  black: "#141312",
  walnut: "linear-gradient(135deg, #64432e, #3e281b)",
  oak: "linear-gradient(135deg, #cba57a, #a07a50)",
  white: "#eeece6",
  gold: "linear-gradient(135deg, #8a6a2f, #e6cb96 45%, #b8924a 70%, #7d5f2b)",
};

export default function PhotoWall({ photo, work, frame, mount, pos, wallCm, onMove }) {
  const boxRef = useRef(null);
  const [width, setWidth] = useState(0);

  // (sizes follow the preview's width)
  useEffect(() => {
    const box = boxRef.current;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(box);
    return () => ro.disconnect();
  }, []);

  const f = FRAMES.find((x) => x.id === frame) ?? FRAMES[0];
  const bare = f.id === "none";
  const m = bare ? 0 : (MOUNTS.find((x) => x.id === mount) ?? MOUNTS[0]).width;
  const pxPerCm = width / wallCm;
  const artW = work.width * pxPerCm;
  const artH = work.height * pxPerCm;
  const fw = f.width * 100 * pxPerCm;
  const mw = m * 100 * pxPerCm;

  // drag the work round the photo
  const drag = useRef(null);
  const onPointerDown = (e) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, from: pos };
  };
  const onPointerMove = (e) => {
    if (!drag.current) return;
    const r = boxRef.current.getBoundingClientRect();
    const { x, y, from } = drag.current;
    onMove({
      x: Math.min(1, Math.max(0, from.x + (e.clientX - x) / r.width)),
      y: Math.min(1, Math.max(0, from.y + (e.clientY - y) / r.height)),
    });
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  return (
    <div ref={boxRef} className={styles.photoWall}>
      {/* (the visitor's own photo, from their device: not one of the site's images) */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={styles.photoWallImage} src={photo} alt="Your wall" draggable={false} />
      {width > 0 && (
        <div
          className={styles.photoArt}
          data-frame={f.id}
          style={{
            left: `${pos.x * 100}%`,
            top: `${pos.y * 100}%`,
            padding: bare ? 0 : fw,
            background: bare ? "none" : FINISH[f.id],
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          role="img"
          aria-label={`${work.title}, placed on your wall: drag to move it`}
        >
          <div className={styles.photoMount} style={{ padding: mw, background: mw > 0 ? "#f3f0e8" : "transparent" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={work.image} alt="" draggable={false} style={{ width: artW, height: artH, objectFit: "cover" }} />
          </div>
        </div>
      )}
    </div>
  );
}
