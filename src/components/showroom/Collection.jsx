"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { formatPrice, WORKS } from "./studio";
import styles from "./showroom.module.css";

const SHAPES = [
  { id: "all", name: "All" },
  { id: "landscape", name: "Landscape" },
  { id: "portrait", name: "Portrait" },
  { id: "square", name: "Square" },
];

/** A work's medium and real size, as its card and its page give them. */
export const workMeta = (w) => [w.medium, `${w.width} × ${w.height} cm`].filter(Boolean).join(" · ");

/** A work's price on its card, as zigguratss.com sells it (or that it has sold). */
export function ItemPrice({ work }) {
  if (!work.price) return null;
  return <p className={styles.itemPrice}>{work.inStock === false ? "Sold" : formatPrice(work)}</p>;
}

/** The products page: every work in the Zigguratss catalogue, each opening its own page. */
export default function Collection() {
  const [shape, setShape] = useState("all");
  const shown = WORKS.filter((w) => shape === "all" || w.shape === shape);
  return (
    <section className={styles.collection} aria-labelledby="collection-title">
      <p className={styles.eyebrow}>The collection</p>
      <h1 id="collection-title" className={styles.title}>
        Original art, ready for your walls.
      </h1>
      <p className={styles.body}>
        Choose a work to see its details, walk it through a home, or try it on a wall of your own colour in the frame you like.
      </p>
      <div className={styles.collectionBar}>
        <div className={styles.chips} role="group" aria-label="Show">
          {SHAPES.map((s) => (
            <button key={s.id} type="button" className={styles.chip} aria-pressed={shape === s.id} onClick={() => setShape(s.id)}>
              {s.name}
            </button>
          ))}
        </div>
        <p className={styles.count}>
          {shown.length} {shown.length === 1 ? "work" : "works"}
        </p>
      </div>
      <ul className={styles.grid}>
        {shown.map((w) => (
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
    </section>
  );
}
