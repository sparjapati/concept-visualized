"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

/**
 * Calls `onTick(performance.now())` once per animation frame while `running` is true,
 * the tab is visible and `target` is on screen. Frames are skipped (not queued) while
 * paused, so time-based callers must handle a jump in `nowMs` after a pause.
 */
export function useSimClock(
  onTick: (nowMs: number) => void,
  opts: { running: boolean; target: RefObject<Element | null> },
): void {
  const { running, target } = opts;
  const onTickRef = useRef(onTick);

  useLayoutEffect(() => {
    onTickRef.current = onTick;
  });

  useEffect(() => {
    if (!running) return;

    let frame = 0;
    let visible = !document.hidden;
    let intersecting = true;

    const loop = (now: number) => {
      onTickRef.current(now);
      frame = requestAnimationFrame(loop);
    };

    const sync = () => {
      const shouldRun = visible && intersecting;
      if (shouldRun && frame === 0) {
        frame = requestAnimationFrame(loop);
      } else if (!shouldRun && frame !== 0) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };

    const onVisibilityChange = () => {
      visible = !document.hidden;
      sync();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    let observer: IntersectionObserver | undefined;
    const element = target.current;
    if (element && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver((entries) => {
        intersecting = entries[entries.length - 1]?.isIntersecting ?? true;
        sync();
      });
      observer.observe(element);
    }

    sync();

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      observer?.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [running, target]);
}
