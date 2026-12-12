"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import ArView from "./ArView";
import { workMeta } from "./Collection";
import ShowroomTour, { warmShowroom } from "./ShowroomTour";
import { WORKS } from "./studio";
import WallStudio from "./WallStudio";
import styles from "./showroom.module.css";

// Which view of the work is open, in a pop-up over its page: none, "home"
// (a tour of a home), "wall" (Design your wall) or "ar" (on the visitor's own
// wall through their phone's camera). It lives in the page's address
// (?view=home), so the back button closes it and a shared link (or the AR
// view's QR code) opens it.
const VIEW_EVENT = "za:view";
const VIEWS = ["home", "wall", "ar"];
const subscribeView = (fn) => {
  window.addEventListener("popstate", fn);
  window.addEventListener(VIEW_EVENT, fn);
  return () => {
    window.removeEventListener("popstate", fn);
    window.removeEventListener(VIEW_EVENT, fn);
  };
};
const getView = () => {
  const v = new URLSearchParams(window.location.search).get("view");
  return VIEWS.includes(v) ? v : "";
};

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

const BUTTONS = [
  { id: "home", label: "View in a home", short: "In a home", tiny: "Home", note: "Walk a home hung with the collection", icon: <HomeIcon /> },
  { id: "ar", label: "View in your room", short: "In your room", tiny: "AR", note: "On your own wall, through your phone's camera", icon: <ArIcon /> },
  { id: "wall", label: "Design your wall", short: "Your wall", tiny: "Wall", note: "Your colour, your frame, true size", icon: <WallIcon /> },
];

/** An artist's initials, for the badge beside their name. */
const initials = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");

/**
 * The pop-up a view opens in: the work's name and the views as tabs along
 * its top, a close button; Escape, the dimmed page round it and the back
 * button close it too. The page behind stays where it was.
 */
function ViewModal({ work, view, onShow, onClose }) {
  const closeRef = useRef(null);
  const label = BUTTONS.find((b) => b.id === view)?.label;

  // the page behind holds still; Escape closes; focus starts on the close button
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    const opener = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = before;
      window.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [onClose]);

  return createPortal(
    <div className={styles.modal} role="dialog" aria-modal="true" aria-label={`${work.title}: ${label}`}>
      <div className={styles.modalBackdrop} onClick={onClose} aria-hidden="true" />
      <div className={styles.modalPanel}>
        <div className={styles.modalBar}>
          <div className={styles.modalWork}>
            <span className={styles.modalThumb}>
              <Image src={work.image} alt="" fill sizes="36px" />
            </span>
            <span className={styles.modalTitle}>
              <strong>{work.title}</strong>
              <span>{work.artist}</span>
              {/* the price, in all three views (where the catalogue has none yet, its page on zigguratss.com) */}
              {work.price ? (
                <em className={styles.modalPrice}>{work.price}</em>
              ) : (
                <a className={styles.modalPrice} href={work.page} target="_blank" rel="noopener noreferrer">
                  See price
                </a>
              )}
            </span>
          </div>
          <div className={styles.viewTabs}>
            {BUTTONS.map((b, i) => (
              <button key={b.id} type="button" className={styles.viewTab} aria-pressed={view === b.id} aria-label={b.label} onClick={() => onShow(b.id)}>
                <span className={styles.viewTabNumber}>0{i + 1}</span>
                <span className={styles.viewTabLong}>{b.short}</span>
                <span className={styles.viewTabShort}>{b.tiny}</span>
              </button>
            ))}
          </div>
          <button ref={closeRef} type="button" className={styles.modalClose} onClick={onClose} aria-label="Close">
            <span aria-hidden="true">&times;</span>
          </button>
        </div>
        <div className={styles.modalBody} data-view={view}>
          {view === "home" ? <ShowroomTour work={work} /> : view === "ar" ? <ArView work={work} onPhoto={() => onShow("wall")} /> : <WallStudio art={work.id} />}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** An artwork's page: the work and its details, three ways to see it, and more of the collection. */
export default function ArtworkDetail({ id }) {
  const work = WORKS.find((w) => w.id === id);
  const view = useSyncExternalStore(subscribeView, getView, () => "");

  // On a computer, the walk through a home starts downloading once the page has
  // settled, so it opens ready; on a phone (data plans) only when asked for
  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches || navigator.connection?.saveData) return undefined;
    const later = setTimeout(warmShowroom, 2500);
    return () => clearTimeout(later);
  }, []);
  // a view opened from the work's page (one history entry), rather than arrived at by a link
  const pushed = useRef(false);

  const show = (next) => {
    if (next === view) return;
    const q = new URLSearchParams(window.location.search);
    q.set("view", next);
    const url = `${window.location.pathname}?${q}`;
    if (view) {
      // switching views is one step: Back still closes the pop-up
      window.history.replaceState(null, "", url);
    } else {
      pushed.current = true;
      window.history.pushState(null, "", url);
    }
    window.dispatchEvent(new Event(VIEW_EVENT));
  };

  const closeNow = () => {
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
      return;
    }
    const q = new URLSearchParams(window.location.search);
    for (const key of ["view", "wall", "art", "frame", "mount"]) q.delete(key);
    window.history.replaceState(null, "", `${window.location.pathname}${q.size ? `?${q}` : ""}`);
    window.dispatchEvent(new Event(VIEW_EVENT));
  };
  // (a stable callback, so the pop-up sets up its keys and focus once)
  const latestClose = useRef(closeNow);
  useEffect(() => {
    latestClose.current = closeNow;
  });
  const [close] = useState(() => () => latestClose.current());

  const more = WORKS.filter((w) => w.id !== id && w.artist === work.artist)
    .concat(WORKS.filter((w) => w.id !== id && w.artist !== work.artist))
    .slice(0, 4);

  return (
    <>
      {view && <ViewModal work={work} view={view} onShow={show} onClose={close} />}
      <section className={styles.detail} aria-labelledby="artwork-title">
        <nav className={styles.crumbs} aria-label="Breadcrumb">
          <Link href="/products">The collection</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{work.title}</span>
        </nav>
        <div className={styles.detailGrid}>
          {/* the work on a warm-lit wall, its measurements drawn beside it as on a plan */}
          <div className={styles.stage}>
            <div className={styles.stageWall}>
              <div className={styles.artFit} style={{ "--aspect": work.aspect }}>
                <div className={styles.artCanvas}>
                  <Image src={work.image} alt={`${work.title}, by ${work.artist}`} fill priority sizes="(max-width: 1100px) 90vw, 55vw" />
                </div>
                <span className={styles.dimW} aria-hidden="true">
                  <span>{work.width} cm</span>
                </span>
                <span className={styles.dimH} aria-hidden="true">
                  <span>{work.height} cm</span>
                </span>
              </div>
            </div>
          </div>

          <div className={styles.detailInfo}>
            <header className={styles.infoHead}>
              <div className={styles.artistRow}>
                <span className={styles.avatar} aria-hidden="true">
                  {initials(work.artist)}
                </span>
                <span>
                  <span className={styles.artistName}>{work.artist}</span>
                  <span className={styles.artistRole}>Artist &middot; Zigguratss</span>
                </span>
              </div>
              <h1 id="artwork-title" className={styles.detailTitle}>
                {work.title}
              </h1>
            </header>

            <dl className={styles.specs}>
              <div>
                <dt>Medium</dt>
                <dd>{work.medium || "Mixed media"}</dd>
              </div>
              <div>
                <dt>Size</dt>
                <dd>
                  {work.width} &times; {work.height} cm
                </dd>
              </div>
              <div>
                <dt>Format</dt>
                <dd className={styles.cap}>{work.shape}</dd>
              </div>
              <div>
                <dt>Edition</dt>
                <dd>Original, one of a kind</dd>
              </div>
            </dl>

            <p className={styles.detailText}>
              An original work from the Zigguratss collection. See how it lives in a home, hang it on your own wall through your phone, or try it on a wall in your own colour and frame.
            </p>

            <div className={styles.expBlock}>
              <p className={styles.expHeading}>Experience this work</p>
              <div className={styles.experiences}>
                {BUTTONS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className={styles.exp}
                    onClick={() => show(b.id)}
                    // (the walk starts loading as the pointer or a finger comes to it)
                    onPointerEnter={b.id === "home" ? warmShowroom : undefined}
                    onFocus={b.id === "home" ? warmShowroom : undefined}
                    onTouchStart={b.id === "home" ? warmShowroom : undefined}
                  >
                    <span className={styles.expIcon}>{b.icon}</span>
                    <span className={styles.expText}>
                      <span className={styles.expTitle}>{b.label}</span>
                      <span className={styles.expNote}>{b.note}</span>
                    </span>
                    <span className={styles.expArrow} aria-hidden="true">
                      &rarr;
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className={styles.more} aria-labelledby="more-title">
        <p className={styles.eyebrow}>More from the collection</p>
        <h2 id="more-title" className={styles.moreTitle}>
          You may also like
        </h2>
        <ul className={styles.grid}>
          {more.map((w) => (
            <li key={w.id}>
              <Link href={`/products/${w.id}`} className={styles.item}>
                <div className={styles.itemImage}>
                  <Image src={w.image} alt={`${w.title}, by ${w.artist}`} fill sizes="(max-width: 640px) 50vw, 280px" />
                </div>
                <p className={styles.itemTitle}>{w.title}</p>
                <p className={styles.itemArtist}>{w.artist}</p>
                <p className={styles.itemMeta}>{workMeta(w)}</p>
              </Link>
            </li>
          ))}
        </ul>
        <Link href="/products" className={styles.itemLink}>
          See the whole collection
        </Link>
      </section>
    </>
  );
}
