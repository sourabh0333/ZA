"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { formatPrice, WORKS } from "./studio";
import { takeOpened, viewHref, VIEWS } from "./views";
import styles from "./showroom.module.css";

// each view's code only on its own page
const ShowroomTour = dynamic(() => import("./ShowroomTour"));
// (the AR view only in the browser: what it shows depends on the phone or computer it is on)
const ArView = dynamic(() => import("./ArView"), { ssr: false });
const WallStudio = dynamic(() => import("./WallStudio"));

/**
 * One way to see a work, on a page of its own (/products/<id>/<view>), made
 * to look as a pop-up over the work: the work blurred and dimmed behind; along
 * the top a back button to the work's page, its name and the three views as
 * tabs (each its own page; switching replaces this one, so Back still returns
 * to the work).
 * Escape, a press round it or "Back to product" closes it, back to the work's page. Only this
 * view loads: not the work's page, not the other views.
 */
export default function ArtworkView({ id, view }) {
  const work = WORKS.find((w) => w.id === id);
  const router = useRouter();
  const closeRef = useRef(null);
  const label = VIEWS.find((v) => v.id === view)?.label;

  // Back to the work's page: as it was, if this view was opened from it. The
  // view goes first (the walk's 3D work stops at once, rather than keep the
  // browser busy as the page changes), then the page.
  const [leaving, setLeaving] = useState(false);
  const closeNowRef = useRef(null);
  useEffect(() => {
    closeNowRef.current = () => setLeaving(true);
  });
  const close = () => closeNowRef.current?.();
  useEffect(() => {
    if (!leaving) return undefined;
    if (takeOpened(id)) router.back();
    else router.push(`/products/${id}`);
    // (once the page has gone: Next.js keeps it, hidden, for Forward, which
    // then finds the view as it was)
    return () => setLeaving(false);
  }, [leaving, id, router]);

  // (the work's page fetched ahead, so "Back to product" is there at once)
  useEffect(() => {
    router.prefetch(`/products/${id}`);
  }, [router, id]);

  // the page holds still round the pop-up; Escape goes back; focus starts on the back button
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") closeNowRef.current?.();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = before;
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div className={styles.modal} role="dialog" aria-modal="true" aria-label={`${work.title}: ${label}`}>
      {/* behind it, the work itself, blurred and dimmed (a small copy: the blur hides that) */}
      <div className={styles.viewBehind} aria-hidden="true">
        <Image src={work.image} alt="" fill sizes="96px" />
      </div>
      <div className={styles.modalBackdrop} onClick={close} aria-hidden="true" />
      <div className={styles.modalPanel}>
        <div className={styles.modalBar}>
          {/* the one way out, where a back button is looked for: to the work's product page
              (Escape and a press round the pop-up go back too) */}
          <button ref={closeRef} type="button" className={styles.modalBack} onClick={close} aria-label="Back to the product page">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <path d="M14.5 6 8.5 12l6 6" />
            </svg>
            <span>Back to product</span>
          </button>
          <div className={styles.modalWork}>
            <span className={styles.modalThumb}>
              <Image src={work.image} alt="" fill sizes="36px" />
            </span>
            <span className={styles.modalTitle}>
              <strong>{work.title}</strong>
              <span className={styles.modalSub}>
                <span>{work.artist}</span>
                {/* its price, as zigguratss.com sells it */}
                {work.price > 0 && <em className={styles.modalPrice}>{work.inStock === false ? "Sold" : formatPrice(work)}</em>}
              </span>
            </span>
          </div>
          <nav className={styles.viewTabs} aria-label="Ways to see this work">
            {VIEWS.map((v, i) => (
              <Link
                key={v.id}
                href={viewHref(id, v.id)}
                replace
                scroll={false}
                className={styles.viewTab}
                aria-current={view === v.id ? "page" : undefined}
                aria-label={v.label}
              >
                <span className={styles.viewTabNumber}>0{i + 1}</span>
                <span className={styles.viewTabLong}>{v.short}</span>
                <span className={styles.viewTabShort}>{v.tiny}</span>
              </Link>
            ))}
          </nav>
        </div>
        <div className={styles.modalBody} data-view={view}>
          {leaving ? null : view === "home" ? (
            <ShowroomTour work={work} />
          ) : view === "ar" ? (
            <ArView work={work} onPhoto={() => router.replace(viewHref(id, "wall"), { scroll: false })} onProduct={close} />
          ) : (
            <WallStudio art={work.id} />
          )}
        </div>
      </div>
    </div>
  );
}
