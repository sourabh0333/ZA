"use client";

import { useEffect, useRef, useState } from "react";
import { formatPrice } from "./studio";
import styles from "./showroom.module.css";

// "View in your room": the work at its true size, framed, on the visitor's own
// wall through their phone's camera (augmented reality), with no app: Google's
// <model-viewer> hands the model (public/ar/<id>.glb, made by
// scene/tools/ar-models.mjs) to the phone's own viewer: Scene Viewer or WebXR
// on Android, Quick Look on an iPhone (which it converts the model for), each
// placing it flat on a wall. On a computer the same model turns in 3D here,
// with a QR code to open this view on a phone.
//
// Why it may not open on a phone, and what this view does about each:
// - a browser that cannot (Firefox; the browsers inside Instagram, Facebook,
//   WhatsApp and the like; very old phones): it says which browser to open
//   the page in, with the link to copy, and offers a photo of the wall instead
// - Google's AR viewer (Scene Viewer, tried first on Android: it works on the
//   most phones) missing or failing: it offers the browser's own AR (WebXR)
//   where the phone has it, else says what the phone needs
// The model itself is plain, valid glTF (checked with the Khronos validator).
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

/** What kind of device and browser this is (this view only ever renders in the browser). */
function device() {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  return {
    phone: ios || android || Boolean(navigator.userAgentData?.mobile),
    ios,
    android,
    // a browser inside another app, which cannot open the phone's AR viewer
    inApp: /FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|Snapchat|Line\/|MicroMessenger|Pinterest|; wv\)/.test(ua),
  };
}

// the ways to AR, the most dependable first: Google's AR viewer on Android,
// the browser's own (WebXR) if that will not start, Quick Look on an iPhone
const MODES = "scene-viewer webxr quick-look";

export default function ArView({ work, onPhoto }) {
  const viewerRef = useRef(null);
  const [dev] = useState(device);
  // "loading" the 3D view; then: this device can place it on a wall ("ar"), a
  // computer ("desktop"), or a phone whose browser cannot ("phone")
  const [status, setStatus] = useState("loading");
  // the AR viewer was tried and did not start: "retry" (the browser's own AR is
  // there to try instead) or "failed"
  const [trouble, setTrouble] = useState(null);
  const [modes, setModes] = useState(MODES);
  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState("");

  useEffect(() => {
    let gone = false;
    const el = viewerRef.current;
    const settle = () => !gone && setStatus(el.canActivateAR ? "ar" : dev.phone ? "phone" : "desktop");
    const onAr = async (e) => {
      if (gone || e.detail?.status !== "failed") return;
      // (Google's viewer would not start: the browser's own AR, if the phone has it)
      const xr = el.getAttribute("ar-modes")?.startsWith("scene-viewer") && (await navigator.xr?.isSessionSupported?.("immersive-ar").catch(() => false));
      if (gone) return;
      if (xr) {
        setModes("webxr quick-look");
        setTrouble("retry");
      } else setTrouble("failed");
    };
    el.addEventListener("load", settle);
    el.addEventListener("error", settle);
    el.addEventListener("ar-status", onAr);
    // (the script blocked, by a network or an ad blocker: still say what to do)
    loadModelViewer().catch(() => !gone && setStatus(dev.phone ? "phone" : "desktop"));
    return () => {
      gone = true;
      el.removeEventListener("load", settle);
      el.removeEventListener("error", settle);
      el.removeEventListener("ar-status", onAr);
    };
  }, [dev]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch {
      window.prompt("Copy this link", window.location.href);
    }
  };
  const browser = dev.ios ? "Safari" : "Chrome";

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

  const start = () => {
    setTrouble(null);
    viewerRef.current?.activateAR?.();
  };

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
          ar-modes={modes}
          ar-placement="wall"
          ar-scale="fixed"
          // straight on and level, as it will hang; on a phone it stays so (a
          // finger's drag scrolls the page), on a computer it turns a little
          camera-controls={dev.phone ? undefined : ""}
          touch-action="pan-y"
          interaction-prompt="none"
          camera-orbit="0deg 90deg auto"
          min-camera-orbit="-25deg 80deg auto"
          max-camera-orbit="25deg 100deg auto"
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
        {work.price > 0 && (
          <p className={styles.detailPrice}>
            <span className={styles.detailPriceValue}>{formatPrice(work)}</span>
            <span className={styles.detailPriceNote}>{work.inStock === false ? "Sold" : "Original · in stock"}</span>
          </p>
        )}

        {status === "ar" && (
          <button type="button" className={styles.arButton} onClick={start}>
            <PhoneIcon />
            {trouble === "retry" ? "Try the camera view again" : "View on your wall"}
          </button>
        )}
        {status === "ar" && trouble === "retry" && (
          <p className={styles.arNote} role="status">
            Google&rsquo;s AR viewer didn&rsquo;t open on this phone. Tap again to use your browser&rsquo;s own camera view instead.
          </p>
        )}
        {(status === "phone" || trouble === "failed") && (
          <div className={styles.arHelp} role="status">
            <p className={styles.arHelpTitle}>
              {status === "phone" ? "This browser can’t open the camera view" : "The camera view didn’t open on this phone"}
            </p>
            <p className={styles.arHelpText}>
              {dev.inApp
                ? `You’re in an app’s built-in browser. Open this page in ${browser} (the app’s ⋯ menu, “Open in browser”), then tap “View on your wall”.`
                : status === "phone"
                  ? `Open this page in ${browser}, then tap “View on your wall”.`
                  : dev.android
                    ? "It needs “Google Play Services for AR” from the Play Store, and permission to use the camera. Some phones can’t run AR at all."
                    : `Make sure this page is open in ${browser} and the phone is up to date.`}
            </p>
            <div className={styles.arHelpActions}>
              <button type="button" className={styles.chip} onClick={copyLink}>
                {copied ? "Link copied" : "Copy link"}
              </button>
              {onPhoto && (
                <button type="button" className={styles.chip} onClick={onPhoto}>
                  Use a photo of your wall instead
                </button>
              )}
            </div>
          </div>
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
        <p className={styles.arHint}>
          Works best on a well-lit wall, in Chrome on Android or Safari on iPhone. On a computer, turn it in 3D.
        </p>
      </div>
    </div>
  );
}
