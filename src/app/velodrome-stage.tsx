"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { VelodromeArt } from "@/app/velodrome-art";
import { lapsAt, scrollProgress } from "@/lib/velodrome";

// three.js and React Three Fiber come in their own chunk, fetched only here and only without reduced motion: in the
// background once the page has settled, and run only when the scene mounts (and only with WebGL).
const fetchScene = () => import("@/app/velodrome-scene-code");
const VelodromeScene = dynamic(() => fetchScene().then((code) => code.loadScene()), { ssr: false });

const REDUCE = "(prefers-reduced-motion: reduce)";

// Creating a WebGL context is a long task on a slow device (and with a software renderer): it is only checked when the
// scene is about to mount, never while the page hydrates.
let webgl: boolean | undefined;
function hasWebGL() {
  if (webgl === undefined) {
    const context = document.createElement("canvas").getContext("webgl2") ?? document.createElement("canvas").getContext("webgl");
    webgl = context !== null;
    context?.getExtension("WEBGL_lose_context")?.loseContext();
  }
  return webgl;
}

const onMotionChange = (change: () => void) => {
  const query = matchMedia(REDUCE);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
};
const canMove = () => !matchMedia(REDUCE).matches;
const onServer = () => false;

// three.js is heavy to start, and the drawing already shows its first frame: the 3D waits for the page to settle, then
// 2.5 s more (so it does not compete with the end of the load: late requests, fonts, the browser's own work) and then
// for an idle moment (half a second at most), or for the visitor to start scrolling. Its code is already on its way
// by then (afterSettling), so a scroll does not wait for the network.
const SETTLE_MS = 2500;
const IDLE_MS = 500;
const NUDGES = ["scroll", "wheel", "touchstart", "keydown"];
const LCP = "largest-contentful-paint";

// Runs once the page has settled: loaded, its largest content painted (the LCP, which the download must not delay)
// and the main thread idle (half a second at most). Returns the cancel.
function afterSettling(run: () => void) {
  let cancelled = false;
  let idle = 0;
  let observer: PerformanceObserver | undefined;
  const painted = new Promise<void>((resolve) => {
    if (!PerformanceObserver.supportedEntryTypes.includes(LCP)) return resolve();
    observer = new PerformanceObserver(() => resolve());
    observer.observe({ type: LCP, buffered: true });
  });
  const loaded = new Promise<void>((resolve) => {
    if (document.readyState === "complete") resolve();
    else addEventListener("load", () => resolve(), { once: true });
  });
  void Promise.all([painted, loaded]).then(() => {
    observer?.disconnect();
    if (cancelled) return;
    if ("requestIdleCallback" in window) idle = requestIdleCallback(run, { timeout: IDLE_MS });
    else run();
  });
  return () => {
    cancelled = true;
    observer?.disconnect();
    if (idle) cancelIdleCallback(idle);
  };
}

// The stage behind the first four scenes: it stays on screen while they scroll over it. The drawing is there from
// the first paint (rendered here, so it travels once: in the HTML, and as its code, not again in the page's data); the
// 3D scene loads once the page has settled and fades in over it when it has drawn its first frame. With reduced motion
// or without WebGL the drawing stays and there is no canvas.
export function VelodromeStage() {
  const stage = useRef<HTMLDivElement>(null);
  const moving = useSyncExternalStore(onMotionChange, canMove, onServer);
  const [started, setStarted] = useState(false);
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);

  useEffect(() => {
    if (!moving) return;
    const start = () => setStarted(hasWebGL());
    let timer = 0;
    let idle = 0;
    const cancelSettling = afterSettling(() => {
      // A failed download is retried when the scene mounts, which shows the error if it fails again.
      void fetchScene().catch(() => {});
      timer = window.setTimeout(() => {
        if ("requestIdleCallback" in window) idle = requestIdleCallback(start, { timeout: IDLE_MS });
        else start();
      }, SETTLE_MS);
    });
    for (const nudge of NUDGES) addEventListener(nudge, start, { once: true, passive: true });
    return () => {
      cancelSettling();
      clearTimeout(timer);
      if (idle) cancelIdleCallback(idle);
      for (const nudge of NUDGES) removeEventListener(nudge, start);
    };
  }, [moving]);
  // How far the scroll has gone through the four scenes (the stage's track, as tall as they are).
  const progress = useCallback(() => {
    const ride = stage.current?.parentElement;
    if (!ride) return 0;
    const { top, height } = ride.getBoundingClientRect();
    return scrollProgress(top, height, innerHeight);
  }, []);

  return (
    <>
      <div className="pointer-events-none absolute inset-0">
        <div ref={stage} className="sticky top-0 h-svh overflow-hidden">
          <div
            aria-hidden="true"
            data-ready={ready || undefined}
            className="absolute inset-0 [&_canvas]:opacity-0 [&_canvas]:transition-opacity [&_canvas]:duration-300 [&_canvas]:ease-out data-ready:[&_canvas]:opacity-100"
          >
            <VelodromeArt />
            {moving && started && (
              <div className="absolute inset-0">
                <VelodromeScene progress={progress} onReady={onReady} />
              </div>
            )}
          </div>
        </div>
      </div>
      {/* The lap board rides over the text of the scenes, which scrolls under it. */}
      <div className="pointer-events-none absolute inset-0 z-10">
        <Scoreboard progress={progress} />
      </div>
    </>
  );
}

// The lap board: one lap per scene, counted from the scroll (also with reduced motion: the number changes, nothing moves).
function Scoreboard({ progress }: { progress: () => number }) {
  const [laps, setLaps] = useState(0);

  useEffect(() => {
    let frame = 0;
    const count = () => {
      frame = 0;
      setLaps(lapsAt(progress()));
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(count);
    };
    onScroll();
    addEventListener("scroll", onScroll, { passive: true });
    return () => {
      removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [progress]);

  return (
    <div
      aria-hidden="true"
      className="sticky top-3 mt-3 mr-3 ml-auto flex w-fit flex-col items-end bg-tinta px-2.5 pt-1 pb-1.5 text-tiza sm:top-8 sm:mt-8 sm:mr-10 sm:px-4 sm:pt-1.5 sm:pb-2"
    >
      <span data-marcador className="min-w-[2ch] text-right font-display text-4xl leading-none font-bold tabular-nums sm:text-7xl">
        {laps}
      </span>{" "}
      <span className="text-[11px] font-semibold tracking-wide sm:text-xs">{laps === 1 ? "vuelta" : "vueltas"}</span>
    </div>
  );
}
