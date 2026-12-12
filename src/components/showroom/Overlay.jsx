"use client";

import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useGallery } from "../gallery/store";
import { ExpandIcon, PlanIcon } from "../gallery/icons";
import { PRODUCTS, ROOMS } from "./path";
import catalogue from "../gallery/data/catalogue.json";
import gallery from "../gallery/gallery.module.css";
import styles from "./showroom.module.css";

const noSubscribe = () => () => {};
// each work's price, as the Zigguratss catalogue lists it, by its page there
// (the home's own works and the catalogue's are matched by that page)
const PRICES = new Map(catalogue.filter((w) => w.price).map((w) => [w.page, w.price]));
// iPhone Safari (and some in-app browsers) cannot take a page fullscreen
const canFullscreen = () => Boolean(document.fullscreenEnabled);

/** What hangs in a slot: the model's own work, or the work the visitor came from, hung in its place. */
function shownWork(store, id) {
  const base = PRODUCTS.find((w) => w.id === id);
  const f = store.featured;
  if (!base || !f?.swap || f.slot !== id) return base;
  const { title, artist, medium, size, image, aspect, page, price } = f.work;
  return { ...base, title, artist, medium, size, image, aspect, page, price };
}

/**
 * Over the showroom: the frame's hairlines, each work's wall label as the home
 * page's (Scene.jsx shows it beside its work as the walk arrives there), the
 * Rooms menu and the fullscreen button.
 */
export function ShowroomOverlay() {
  const store = useGallery();
  const [roomsOpen, setRoomsOpen] = useState(false);
  const roomsRef = useRef(null);
  const fullscreen = useSyncExternalStore(noSubscribe, canFullscreen, () => false);

  useEffect(() => {
    if (!roomsOpen) return undefined;
    const close = (e) => {
      if (e.type === "keydown" ? e.key === "Escape" : !roomsRef.current?.contains(e.target)) setRoomsOpen(false);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
    };
  }, [roomsOpen]);

  const go = (p) => {
    setRoomsOpen(false);
    store.scrollTo(p);
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.();
  };

  return (
    <div className={gallery.overlay}>
      <div className={gallery.frame} aria-hidden="true">
        <span className={gallery.frameLeft} />
        <span className={gallery.frameRight} />
      </div>

      {PRODUCTS.map((p) => shownWork(store, p.id)).map((w) => (
        <aside key={w.id} className={gallery.artLabel} data-visible="false" ref={(el) => store.setWork(w.id, el)}>
          <p className={gallery.artLabelTitle}>{w.title}</p>
          <p className={gallery.artLabelArtist}>{w.artist}</p>
          <p className={gallery.artLabelMeta}>
            {[w.medium, w.size].filter(Boolean).map((m, i) => (
              <Fragment key={m}>
                {i > 0 && <span aria-hidden="true">·</span>}
                <span>{m}</span>
              </Fragment>
            ))}
          </p>
          {(w.price ?? PRICES.get(w.page)) && <p className={gallery.artLabelPrice}>{w.price ?? PRICES.get(w.page)}</p>}
        </aside>
      ))}

      <div className={gallery.bottomLeft} ref={roomsRef}>
        <button
          type="button"
          className={gallery.roomsButton}
          aria-expanded={roomsOpen}
          aria-controls="showroom-rooms"
          onClick={() => setRoomsOpen((v) => !v)}
        >
          <span>Rooms</span>
          <span className={gallery.bottomDivider} aria-hidden="true" />
          <PlanIcon />
        </button>
        <ul id="showroom-rooms" className={gallery.roomsMenu} data-open={roomsOpen} hidden={!roomsOpen}>
          {ROOMS.map((r) => (
            <li key={r.label}>
              <button type="button" onClick={() => go(r.p)}>
                {r.label}
              </button>
            </li>
          ))}
        </ul>
      </div>

      {fullscreen && (
        <button type="button" className={gallery.cornerButton} onClick={toggleFullscreen} aria-label="Toggle fullscreen">
          <ExpandIcon />
        </button>
      )}

      <span className={gallery.cursor} ref={(el) => store.setCursor(el)} aria-hidden="true" />
    </div>
  );
}
