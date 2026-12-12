"use client";

import { preload } from "react-dom";
import { VIEW_IDS, VIEW_LIST } from "./viewList";

// The three ways to see a work, each a page of its own (/products/<id>/<view>,
// ArtworkView.jsx) that opens like a pop-up over the work. Kept apart from the
// views themselves, so the artwork's page loads none of their weight (three.js,
// the walk, the studio) until one is opened.

// small line icons for the ways to see a work
function HomeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M3.5 10.5 12 4l8.5 6.5" />
      <path d="M5.5 9v10.5h13V9" />
      <path d="M10 19.5v-5h4v5" />
    </svg>
  );
}

function WallIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <rect x="6" y="5" width="12" height="10" />
      <path d="m8.5 12.5 2.5-3 2 2 1.5-1.5 1.5 2.5" />
      <path d="M3 19.5h18M12 2.5V5" />
    </svg>
  );
}

function ArIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M3.5 8V4.5H7M17 4.5h3.5V8M20.5 16v3.5H17M7 19.5H3.5V16" />
      <rect x="8" y="8" width="8" height="8" />
      <path d="m9.5 14 2-2.5 1.5 1.5 1-1 1 2" />
    </svg>
  );
}

const ICONS = { home: <HomeIcon />, ar: <ArIcon />, wall: <WallIcon /> };
export const VIEWS = VIEW_LIST.map((v) => ({ ...v, icon: ICONS[v.id] }));
export { VIEW_IDS };

/** A view's page. */
export const viewHref = (id, view) => `/products/${id}/${view}`;

// Which work's page a view was opened from, so closing it goes back there
// (to where the page was scrolled) rather than loading it afresh
let openedFrom = null;
export const markOpened = (id) => {
  openedFrom = id;
};
/** Whether a view of this work was opened from its page (and forgets it). */
export const takeOpened = (id) => {
  const was = openedFrom === id;
  openedFrom = null;
  return was;
};

/**
 * Starts fetching what the walk through a home needs (its code, the model, the
 * garden view) as the pointer or a finger comes to "View in a home", so it is
 * ready, or nearly, when its page opens.
 */
export function warmShowroom() {
  preload("/showroom/model/showroom.glb", { as: "fetch", crossOrigin: "anonymous" });
  preload("/showroom/sky.webp", { as: "image" });
  import("./Scene");
}
