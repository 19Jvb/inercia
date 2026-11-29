"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { rideAt, scrollProgress } from "@/lib/velodrome";

// three.js and React Three Fiber come in their own chunk, fetched only here and only when the 3D will be shown.
const VelodromeScene = dynamic(() => import("@/app/velodrome-scene"), { ssr: false });

const REDUCE = "(prefers-reduced-motion: reduce)";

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
const canMove = () => !matchMedia(REDUCE).matches && hasWebGL();
const onServer = () => false;

// three.js is heavy to start, and the drawing already shows its first frame: the 3D waits for the page to settle and
// then for an idle moment (half a second at most), or for the visitor to start scrolling.
const SETTLE_MS = 2500;
const IDLE_MS = 500;
const NUDGES = ["scroll", "wheel", "touchstart", "keydown"];

// The stage behind the first four scenes: it stays on screen while they scroll over it. The drawing is there from
// the first paint; the 3D scene loads once the page has settled and fades in over it when it has drawn its first
// frame. With reduced motion or without WebGL the drawing stays and there is no canvas.
export function VelodromeStage({ art }: { art: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  const moving = useSyncExternalStore(onMotionChange, canMove, onServer);
  const [started, setStarted] = useState(false);
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);

  useEffect(() => {
    if (!moving) return;
    const start = () => setStarted(true);
    let idle = 0;
    const timer = setTimeout(() => {
      if ("requestIdleCallback" in window) idle = requestIdleCallback(start, { timeout: IDLE_MS });
      else start();
    }, SETTLE_MS);
    for (const nudge of NUDGES) addEventListener(nudge, start, { once: true, passive: true });
    return () => {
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
    <div className="pointer-events-none absolute inset-0">
      <div ref={stage} className="sticky top-0 h-svh overflow-hidden">
        <div
          aria-hidden="true"
          data-ready={ready || undefined}
          className="absolute inset-0 [&_canvas]:opacity-0 [&_canvas]:transition-opacity [&_canvas]:duration-300 [&_canvas]:ease-out data-ready:[&_canvas]:opacity-100"
        >
          {art}
          {moving && started && (
            <div className="absolute inset-0">
              <VelodromeScene progress={progress} onReady={onReady} />
            </div>
          )}
        </div>
        <Scoreboard progress={progress} />
      </div>
    </div>
  );
}

// The lap board: the days the ball has lit, counted from the scroll (still with reduced motion).
function Scoreboard({ progress }: { progress: () => number }) {
  const [days, setDays] = useState(0);

  useEffect(() => {
    if (matchMedia(REDUCE).matches) return;
    let frame = 0;
    const count = () => {
      frame = 0;
      setDays(rideAt(progress()).days);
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
      className="absolute top-5 right-5 flex flex-col items-end bg-tinta px-3 pt-1.5 pb-2 text-white sm:top-8 sm:right-10 sm:px-4"
    >
      <span data-marcador className="min-w-[3ch] text-right font-display text-5xl leading-none font-bold tabular-nums sm:text-7xl">
        {days}
      </span>
      <span className="text-xs font-semibold tracking-wide">días</span>
    </div>
  );
}
