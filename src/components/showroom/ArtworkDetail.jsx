"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ItemPrice, workMeta } from "./Collection";
import { formatPrice, WORKS } from "./studio";
import { markOpened, VIEW_IDS, viewHref, VIEWS, warmShowroom } from "./views";
import styles from "./showroom.module.css";

/** An artist's initials, for the badge beside their name. */
const initials = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");

/** An artwork's page: the work and its details, three ways to see it, and more of the collection. */
export default function ArtworkDetail({ id }) {
  const work = WORKS.find((w) => w.id === id);
  const router = useRouter();

  // A link from before the views had pages of their own (?view=home, as a
  // shared link or an old QR code): on to that view's page, keeping the rest
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const v = q.get("view");
    if (!VIEW_IDS.includes(v)) return;
    q.delete("view");
    router.replace(`${viewHref(id, v)}${q.size ? `?${q}` : ""}`);
  }, [id, router]);

  const more = WORKS.filter((w) => w.id !== id && w.artist === work.artist)
    .concat(WORKS.filter((w) => w.id !== id && w.artist !== work.artist))
    .slice(0, 4);

  return (
    <>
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
              {/* its price as zigguratss.com sells it */}
              {work.price > 0 && (
                <p className={styles.detailPrice}>
                  <span className={styles.detailPriceValue}>{formatPrice(work)}</span>
                  <span className={styles.detailPriceNote}>
                    {work.inStock === false ? "Sold" : "Original · in stock"}
                  </span>
                </p>
              )}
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
                {/* each view opens on a page of its own (ArtworkView.jsx), as a pop-up over the work */}
                {VIEWS.map((b) => (
                  <Link
                    key={b.id}
                    href={viewHref(id, b.id)}
                    className={styles.exp}
                    onClick={() => markOpened(id)}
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
                  </Link>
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
                <ItemPrice work={w} />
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
