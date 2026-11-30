"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./showroom.module.css";

// "View in your room": the work at its true size, framed, on the visitor's own
// wall through their phone's camera (augmented reality), with no app: Google's
// <model-viewer> hands the model (public/ar/<id>.glb, made by
// scene/tools/ar-models.mjs) to the phone's own viewer: Scene Viewer or WebXR
// on Android, Quick Look on an iPhone (which it converts the model for), each
// placing it flat on a wall. On a computer the same model turns in 3D here,
// with a QR code to open this view on a phone.
//
// model-viewer comes as Google hosts it, a self-contained build (it brings its
// own three.js, pinned to a version this site has moved past), fetched only
// when this view first opens.
const MODEL_VIEWER = "https://ajax.googleapis.com/ajax/libs/model-viewer/4.4.0/model-viewer.min.js";
let loading = null;
// the models' slim frame, each side (cm; scene/tools/ar-models.mjs): the work
// is hung as a canvas is, with no mount, so framed it is only this much larger
const FRAME_CM = 2.5;

/** Loads model-viewer once (the custom element defines itself). */
function loadModelViewer() {
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      if (window.customElements.get("model-viewer")) return resolve();
      const s = document.createElement("script");
      s.type = "module";
      s.src = MODEL_VIEWER;
      s.onload = () => window.customElements.whenDefined("model-viewer").then(resolve);
      s.onerror = () => {
        loading = null;
        reject(new Error("model-viewer did not load"));
      };
      document.head.append(s);
    });
  }
  return loading;
}

function PhoneIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <rect x="6.5" y="2.5" width="11" height="19" rx="2" />
      <rect x="9.5" y="7" width="5" height="6" />
      <path d="M11 18.5h2" />
    </svg>
  );
}

export default function ArView({ work }) {
  const viewerRef = useRef(null);
  // "loading" the 3D view; then whether this device can place it on a wall ("ar") or not ("desktop")
  const [status, setStatus] = useState("loading");
  const [failed, setFailed] = useState(false);
  const [qr, setQr] = useState("");

  useEffect(() => {
    let gone = false;
    const el = viewerRef.current;
    const onLoad = () => !gone && setStatus(el.canActivateAR ? "ar" : "desktop");
    // (if the phone's viewer cannot start, say so and keep the 3D view)
    const onAr = (e) => !gone && e.detail?.status === "failed" && setFailed(true);
    el.addEventListener("load", onLoad);
    el.addEventListener("ar-status", onAr);
    loadModelViewer().catch(() => !gone && setStatus("desktop"));
    return () => {
      gone = true;
      el.removeEventListener("load", onLoad);
      el.removeEventListener("ar-status", onAr);
    };
  }, []);

  // on a computer: a QR code that opens this very view on a phone
  useEffect(() => {
    if (status !== "desktop") return undefined;
    let gone = false;
    import("qrcode")
      .then((QR) => QR.toString(window.location.href, { type: "svg", margin: 0, color: { dark: "#14110e", light: "#00000000" } }))
      .then((svg) => !gone && setQr(svg))
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [status]);

  const start = () => viewerRef.current?.activateAR?.();

  return (
    <div className={styles.ar}>
      <div className={styles.arStage}>
        <model-viewer
          ref={viewerRef}
          class={styles.arViewer}
          src={`/ar/${work.id}.glb`}
          poster={work.image}
          alt={`${work.title}, by ${work.artist}, framed`}
          ar=""
          ar-modes="webxr scene-viewer quick-look"
          ar-placement="wall"
          ar-scale="fixed"
          camera-controls=""
          touch-action="pan-y"
          interaction-prompt="none"
          camera-orbit="-18deg 82deg auto"
          min-camera-orbit="-60deg 55deg auto"
          max-camera-orbit="60deg 110deg auto"
          shadow-intensity="0.6"
          exposure="1.05"
          environment-image="neutral"
        >
          {/* (model-viewer has its own button; this view has a better one beside it) */}
          <span slot="ar-button" hidden />
        </model-viewer>
        {status === "loading" && <p className={styles.arLoading}>Preparing the 3D view&hellip;</p>}
        <p className={styles.arSize}>
          {work.width} &times; {work.height} cm &middot; framed {work.width + 2 * FRAME_CM} &times; {work.height + 2 * FRAME_CM} cm
        </p>
      </div>

      <div className={styles.arPanel}>
        <p className={styles.arEyebrow}>Augmented reality</p>
        <h2 className={styles.arTitle}>See it on your own wall</h2>
        <p className={styles.arText}>
          Through your phone&rsquo;s camera, the work hangs on your wall at its true size, {work.width} &times; {work.height} cm, in a slim walnut
          frame. No app to install.
        </p>

        {status === "ar" && (
          <button type="button" className={styles.arButton} onClick={start}>
            <PhoneIcon />
            View on your wall
          </button>
        )}
        {status === "desktop" && (
          <div className={styles.arQr}>
            <div className={styles.arQrCode} aria-hidden="true" dangerouslySetInnerHTML={{ __html: qr }} />
            <div>
              <p className={styles.arQrTitle}>Open it on your phone</p>
              <p className={styles.arQrText}>Scan this with your phone&rsquo;s camera: this view opens there, ready to place on your wall.</p>
            </div>
          </div>
        )}
        {failed && <p className={styles.arNote}>Your phone couldn&rsquo;t start the camera view. You can still turn the work in 3D here.</p>}

        <ol className={styles.arSteps}>
          <li>
            <span>1</span>
            {status === "desktop" ? "Open this view on your phone." : "Tap “View on your wall”."}
          </li>
          <li>
            <span>2</span>Point the camera at the wall and move it slowly side to side until the wall is found.
          </li>
          <li>
            <span>3</span>The work appears at its real size: drag it to move it along the wall.
          </li>
        </ol>
        <p className={styles.arHint}>Works best on a well-lit wall. On Android and iPhone; on a computer, turn it in 3D.</p>
      </div>
    </div>
  );
}
