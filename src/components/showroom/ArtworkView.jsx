"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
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
 * the top its name, the three views as tabs (each its own page; switching
 * replaces this one, so Back still returns to the work) and a close button.
 * Escape or a press round it closes it, back to the work's page. Only this
 * view loads: not the work's page, not the other views.
 */
export default function ArtworkView({ id, view }) {
  const work = WORKS.find((w) => w.id === id);
  const router = useRouter();
  const closeRef = useRef(null);
  const label = VIEWS.find((v) => v.id === view)?.label;

  // back to the work's page: as it was, if this view was opened from it
  const closeNowRef = useRef(null);
  useEffect(() => {
    closeNowRef.current = () => {
      if (takeOpened(id)) router.back();
      else router.push(`/products/${id}`);
    };
  });
  const close = () => closeNowRef.current?.();

  // the page holds still round the pop-up; Escape closes; focus starts on the close button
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
          <button ref={closeRef} type="button" className={styles.modalClose} onClick={close} aria-label="Close">
            <span aria-hidden="true">&times;</span>
          </button>
        </div>
        <div className={styles.modalBody} data-view={view}>
          {view === "home" ? (
            <ShowroomTour work={work} />
          ) : view === "ar" ? (
            <ArView work={work} onPhoto={() => router.replace(viewHref(id, "wall"), { scroll: false })} />
          ) : (
            <WallStudio art={work.id} />
          )}
        </div>
      </div>
    </div>
  );
}
