"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { pauseClock, speedSetting, tickClock, type VirtualClock } from "@/lib/sim-speed";

/**
 * Calls `onTick(nowMs)` once per animation frame while `running` is true, the tab is visible and
 * `target` is on screen. `nowMs` is the sim's own clock, not `performance.now()`: it advances by
 * real time times the site-wide simulation speed (the settings menu), and stands still while
 * frames are paused, so a pause causes no jump and every sim speeds up or slows down together.
 */
export function useSimClock(
  onTick: (nowMs: number) => void,
  opts: { running: boolean; target: RefObject<Element | null> },
): void {
  const { running, target } = opts;
  const onTickRef = useRef(onTick);
  const clock = useRef<VirtualClock>({ virtual: null, lastReal: null });

  useLayoutEffect(() => {
    onTickRef.current = onTick;
  });

  useEffect(() => {
    if (!running) return;

    let frame = 0;
    let visible = !document.hidden;
    let intersecting = true;

    const loop = (now: number) => {
      clock.current = tickClock(clock.current, now, speedSetting.get());
      onTickRef.current(clock.current.virtual ?? now);
      frame = requestAnimationFrame(loop);
    };

    const sync = () => {
      const shouldRun = visible && intersecting;
      if (shouldRun && frame === 0) {
        frame = requestAnimationFrame(loop);
      } else if (!shouldRun && frame !== 0) {
        cancelAnimationFrame(frame);
        frame = 0;
        clock.current = pauseClock(clock.current);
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
      clock.current = pauseClock(clock.current);
    };
  }, [running, target]);
}
