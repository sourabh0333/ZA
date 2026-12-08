import { Vector3 } from "three";

// Wall labels over a 3D walk: where a work's frame is on screen, where its
// label goes and how labels showing together share the screen. Used by the
// gallery (the home page's hero) and the showroom (an artwork's "View in a
// home"), so their labels behave alike.

const tmpProj = new Vector3();
export const EDGE = 16; // px a wall label keeps from the screen's edges
const LABEL_GAP = 12; // px between a work's frame and its label
const STACK_GAP = 4; // px between labels stacked under one another
export const BOTTOM_BAR = 56; // px the Rooms bar takes at the foot of the stage
const corner = new Vector3();

/**
 * Where a work's frame is on screen, in px: { left, right, top, bottom, seen,
 * across } (seen: the share of it inside the screen; across: the share of the
 * screen's width it fills), or null when any of it is behind the camera.
 */
export function frameOnScreen(corners, camera, size) {
  const f = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const c of corners) {
    corner.copy(c);
    if (tmpProj.copy(corner).applyMatrix4(camera.matrixWorldInverse).z > -0.1) return null;
    corner.project(camera);
    const x = ((corner.x + 1) / 2) * size.width;
    const y = ((1 - corner.y) / 2) * size.height;
    f.left = Math.min(f.left, x);
    f.right = Math.max(f.right, x);
    f.top = Math.min(f.top, y);
    f.bottom = Math.max(f.bottom, y);
  }
  const inX = Math.max(0, Math.min(f.right, size.width) - Math.max(f.left, 0));
  const inY = Math.max(0, Math.min(f.bottom, size.height) - Math.max(f.top, 0));
  f.seen = (inX * inY) / ((f.right - f.left) * (f.bottom - f.top));
  f.across = inX / size.width;
  return f;
}

/** Where a work's label goes: under its frame, left-aligned with it; beside it where there is no room below. */
export function labelSpot(el, f, size) {
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const floor = size.height - BOTTOM_BAR;
  let x = Math.min(Math.max(f.left, EDGE), size.width - w - EDGE);
  let y = f.bottom + LABEL_GAP;
  if (y + h > floor) {
    // no room below: beside the frame, level with its foot, on whichever side has room
    y = Math.min(f.bottom - h, floor - h);
    if (f.right + LABEL_GAP + w <= size.width - EDGE) x = f.right + LABEL_GAP;
    else if (f.left - LABEL_GAP - w >= EDGE) x = f.left - LABEL_GAP - w;
    else y = floor - h; // (a work wider than the screen: over its foot)
  }
  return { el, x, y, w, h };
}

/**
 * Lays out the labels showing together (works hung close, like the vault's):
 * any that would overlap share one line, side by side in the order of their
 * works, the line moved left as a whole if it runs off the screen, or
 * stacked if even that will not fit.
 */
export function placeLabels(spots, size) {
  spots.sort((a, b) => a.x - b.x);
  for (let i = 1; i < spots.length; i++) {
    const prev = spots[i - 1];
    const s = spots[i];
    if (s.x < prev.x + prev.w + LABEL_GAP && s.y < prev.y + prev.h && prev.y < s.y + s.h) {
      s.x = prev.x + prev.w + LABEL_GAP;
      s.y = prev.y = Math.max(prev.y, s.y);
    }
  }
  const last = spots[spots.length - 1];
  const over = last ? last.x + last.w + EDGE - size.width : 0;
  if (over > 0 && spots[0].x - over < EDGE) {
    // too wide for the screen (a phone): stacked under one another instead,
    // lifted if the stack would run into the Rooms bar
    const wide = Math.max(...spots.map((s) => s.w));
    const x = Math.min(Math.max(spots[0].x, EDGE), size.width - wide - EDGE);
    const tall = spots.reduce((sum, s) => sum + s.h + STACK_GAP, -STACK_GAP);
    let y = Math.min(spots[0].y, size.height - BOTTOM_BAR - tall);
    for (const s of spots) {
      s.x = x;
      s.y = y;
      y += s.h + STACK_GAP;
    }
  } else if (over > 0) {
    for (const s of spots) s.x -= over;
  }
  for (const s of spots) s.el.style.transform = `translate3d(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px, 0)`;
}

