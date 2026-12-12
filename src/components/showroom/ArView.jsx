"use client";

import { useEffect, useRef, useState } from "react";
import { formatPrice } from "./studio";
import CameraWall from "./CameraWall";
import styles from "./showroom.module.css";

// "View in your room": the work at its true size, framed, on the visitor's own
// wall through their phone's camera (augmented reality), with no app: Google's
// <model-viewer> hands the model (public/ar/<id>.glb, made by
// scene/tools/ar-models.mjs) to the phone's own viewer: Scene Viewer or WebXR
// on Android, Quick Look on an iPhone, each placing it flat on a wall. iPhones
// get their own copy, made ahead (public/ar/<id>.usdz, scene/tools/ar-usdz.mjs):
// left to convert the model on the phone after the tap, model-viewer often
// lost Safari's permission to open Quick Look (nothing happened), and its
// conversion has no wall anchoring (the work lay on the floor). On a computer the same model turns in 3D here,
// with a QR code to open this view on a phone.
//
// Why it may not open on a phone, and what this view does about each:
// - a browser that cannot (Firefox; the browsers inside Instagram, Facebook,
//   WhatsApp and the like; very old phones): it says which browser to open
//   the page in, with the link to copy, and offers a photo of the wall instead
// - Google's AR viewer (Scene Viewer, tried first on Android: it works on the
//   most phones) missing or failing: it offers the browser's own AR (WebXR)
//   where the phone has it, else says what the phone needs
// - an Android phone without Google's ARCore (both of Android's AR viewers need
//   it, and many phones are not certified for it: the camera never opened):
//   told apart by the browser's own AR being unsupported, it opens the camera
//   in the page instead (CameraWall), as it does wherever the AR viewer fails
//   or the browser cannot hand off to one; the camera view is offered beside
//   true-size AR everywhere else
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

// The work's details where the phone's own AR viewer can show them: Google's
// (Scene Viewer: a title, and a button to a page, from the model's address) and
// Apple's (Quick Look: a banner of title, subtitle and price with a button,
// from the address's fragment, percent-encoded); in the browser's own AR
// (WebXR) a label over the camera (the card inside <model-viewer>, which it
// keeps in view in AR).
function arAddresses(work) {
  const price = work.price > 0 ? (work.inStock === false ? "Sold" : formatPrice(work)) : "";
  const size = `${work.width} × ${work.height} cm`;
  const google = new URLSearchParams({ title: [work.title, work.artist, price].filter(Boolean).join(" · "), link: `/products/${work.id}` });
  const e = encodeURIComponent;
  const apple = [
    `callToAction=${e("View product")}`,
    `checkoutTitle=${e(work.title)}`,
    `checkoutSubtitle=${e([work.artist, work.medium, size].filter(Boolean).join(" · "))}`,
    ...(price ? [`price=${e(price)}`] : []),
  ].join("&");
  return { glb: `/ar/${work.id}.glb?${google}`, usdz: `/ar/${work.id}.usdz#${apple}`, price, size };
}

export default function ArView({ work, onPhoto, onProduct }) {
  const [ar] = useState(() => arAddresses(work));
  const onProductRef = useRef(onProduct);
  useEffect(() => {
    onProductRef.current = onProduct;
  });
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
  // the in-page camera view is open, and the answer to whether it may use the
  // orientation sensor (asked on the opening tap, where the phone wants that)
  const [camera, setCamera] = useState(false);
  const [motion, setMotion] = useState(null);
  // whether the browser's own AR runs here (null: not known yet); on Android its
  // absence means no ARCore, so Google's viewer cannot open the camera either
  const [xr, setXr] = useState(null);

  useEffect(() => {
    if (!dev.android) return undefined;
    let gone = false;
    Promise.resolve(navigator.xr?.isSessionSupported?.("immersive-ar"))
      .then((ok) => !gone && setXr(Boolean(ok)))
      .catch(() => !gone && setXr(false));
    return () => {
      gone = true;
    };
  }, [dev]);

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
    // (the "View product" button on the iPhone's banner: back to the work's page)
    const onBanner = () => onProductRef.current?.();
    el.addEventListener("load", settle);
    el.addEventListener("error", settle);
    el.addEventListener("ar-status", onAr);
    el.addEventListener("quick-look-button-tapped", onBanner);
    // (the script blocked, by a network or an ad blocker: still say what to do)
    loadModelViewer().catch(() => !gone && setStatus(dev.phone ? "phone" : "desktop"));
    return () => {
      gone = true;
      el.removeEventListener("load", settle);
      el.removeEventListener("error", settle);
      el.removeEventListener("ar-status", onAr);
      el.removeEventListener("quick-look-button-tapped", onBanner);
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
  const openCamera = () => {
    // (only iPhones need asking; where Chrome has the call it may answer no
    // without asking, and Android gives the sensor freely)
    const ask = dev.ios && window.DeviceOrientationEvent?.requestPermission;
    setMotion(ask ? ask.call(window.DeviceOrientationEvent).catch(() => "denied") : "granted");
    setCamera(true);
  };
  // true-size AR is not to be had on this phone: the camera view is the way
  const noAr = dev.phone && (status === "phone" || trouble === "failed" || (dev.android && xr === false));

  return (
    <div className={styles.ar}>
      {camera && <CameraWall work={work} motion={motion} onClose={() => setCamera(false)} />}
      <div className={styles.arStage}>
        <model-viewer
          ref={viewerRef}
          class={styles.arViewer}
          src={ar.glb}
          ios-src={ar.usdz}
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
          {/* the work's details over the camera in the browser's own AR, as its wall label in the Home view */}
          <aside className={styles.arXrLabel}>
            <p className={styles.arXrTitle}>{work.title}</p>
            <p className={styles.arXrArtist}>{work.artist}</p>
            <p className={styles.arXrMeta}>{[work.medium, ar.size].filter(Boolean).join(" · ")}</p>
            {ar.price && <p className={styles.labelPrice}>{ar.price}</p>}
          </aside>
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
          {noAr ? (
            <>
              Through your phone&rsquo;s camera, see the work on your own wall in a slim walnut frame, and size it by eye against the room: it is{" "}
              {work.width} &times; {work.height} cm. No app to install.
            </>
          ) : (
            <>
              Through your phone&rsquo;s camera, the work hangs on your wall at its true size, {work.width} &times; {work.height} cm, in a slim
              walnut frame. No app to install.
            </>
          )}
        </p>
        {work.price > 0 && (
          <p className={styles.detailPrice}>
            <span className={styles.detailPriceValue}>{formatPrice(work)}</span>
            <span className={styles.detailPriceNote}>{work.inStock === false ? "Sold" : "Original · in stock"}</span>
          </p>
        )}

        {status === "ar" && !noAr && (
          <button type="button" className={styles.arButton} onClick={start}>
            <PhoneIcon />
            {trouble === "retry" ? "Try the camera view again" : "View on your wall"}
          </button>
        )}
        {status === "ar" && !noAr && trouble === "retry" && (
          <p className={styles.arNote} role="status">
            Google&rsquo;s AR viewer didn&rsquo;t open on this phone. Tap again to use your browser&rsquo;s own camera view instead.
          </p>
        )}
        {noAr && (
          <>
            <button type="button" className={styles.arButton} onClick={openCamera}>
              <PhoneIcon />
              Open the camera
            </button>
            <p className={styles.arNote} role="status">
              {dev.inApp
                ? `You’re in an app’s built-in browser, which can’t place it at true size. The camera opens here: drag the work along your wall and pinch to size it. For true size, open this page in ${browser}.`
                : dev.android
                  ? "This phone can’t run true-size AR (it needs Google’s ARCore, which not every phone supports). The camera opens here instead: drag the work along your wall and pinch to size it."
                  : `The camera opens here: drag the work along your wall and pinch to size it. For true size, open this page in ${browser}.`}
            </p>
            <div className={styles.arHelpActions}>
              <button type="button" className={styles.chip} onClick={copyLink}>
                {copied ? "Link copied" : "Copy link"}
              </button>
              {status === "ar" && (
                <button type="button" className={styles.chip} onClick={start}>
                  Try true-size AR anyway
                </button>
              )}
              {onPhoto && (
                <button type="button" className={styles.chip} onClick={onPhoto}>
                  Use a photo of your wall instead
                </button>
              )}
            </div>
          </>
        )}
        {status === "ar" && !noAr && (
          <div className={styles.arHelpActions}>
            <button type="button" className={styles.chip} onClick={openCamera}>
              Or open the camera here
            </button>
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

        {noAr ? (
          <ol className={styles.arSteps}>
            <li>
              <span>1</span>Tap &ldquo;Open the camera&rdquo; and allow the camera when asked.
            </li>
            <li>
              <span>2</span>Point the phone at your wall.
            </li>
            <li>
              <span>3</span>Drag the work into place, and pinch to make it the size it would be there.
            </li>
          </ol>
        ) : (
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
        )}
        <p className={styles.arHint}>
          Works best on a well-lit wall, in Chrome on Android or Safari on iPhone. On a computer, turn it in 3D.
        </p>
      </div>
    </div>
  );
}
