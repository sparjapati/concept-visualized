"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { ArrowDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import {
  backToTextReducer,
  IDLE,
  SHOWN_MILLIS,
  WAIT_MILLIS,
  type BackToTextEvent,
  type BackToTextState,
} from "@/lib/back-to-text";
import { cn } from "@/lib/utils";

let state: BackToTextState<HTMLElement> = IDLE;
const listeners = new Set<() => void>();

function dispatch(event: BackToTextEvent<HTMLElement>) {
  const next = backToTextReducer(state, event);
  if (next === state) return;
  state = next;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Called by a show-me button that has just scrolled the page away from itself. */
export function offerBackToText(button: HTMLElement) {
  dispatch({ type: "offer", target: button });
}

/** Below the sticky header (h-14) the button is hidden even though it is inside the viewport. */
const HEADER_MARGIN = "-56px 0px 0px 0px";

/**
 * A small chip at the bottom left that returns to the show-me button the reader pressed. Bottom left keeps it clear
 * of the back-to-top button (bottom right); while the offline bar shows, it sits just above it, using the height the
 * bar publishes.
 */
export function BackToText() {
  const current = useSyncExternalStore(subscribe, () => state, () => IDLE);
  const reducedMotion = useReducedMotion();
  const pathname = usePathname();
  const hovered = useRef(false);

  useEffect(() => () => dispatch({ type: "navigated" }), [pathname]);

  const target = current.phase === "idle" ? null : current.target;
  useEffect(() => {
    if (!target) return;
    const observer = new IntersectionObserver(
      ([entry]) => dispatch({ type: entry.isIntersecting ? "in-view" : "left-view", target }),
      { rootMargin: HEADER_MARGIN },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [target]);

  useEffect(() => {
    if (current.phase === "idle") return;
    const millis = current.phase === "waiting" ? WAIT_MILLIS : SHOWN_MILLIS;
    // UI timing, not sim time, so a plain timer. Paused (restarted on leave) while the pointer or focus is on the chip.
    let timer: number | undefined;
    const start = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => (hovered.current ? start() : dispatch({ type: "expire" })), millis);
    };
    start();
    return () => window.clearTimeout(timer);
  }, [current]);

  if (current.phase !== "shown") return null;
  const button = current.target;
  return (
    <Button
      variant="outline"
      size="sm"
      onPointerEnter={() => (hovered.current = true)}
      onPointerLeave={() => (hovered.current = false)}
      onFocus={() => (hovered.current = true)}
      onBlur={() => (hovered.current = false)}
      onClick={() => {
        hovered.current = false;
        dispatch({ type: "used" });
        button.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "center" });
        button.focus({ preventScroll: true });
      }}
      className={cn(
        "fixed left-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 h-10 rounded-full bg-background px-4 shadow-md",
        "[body:has([data-offline-bar])_&]:bottom-[calc(var(--offline-bar-height,6rem)+0.25rem)]",
        "animate-in fade-in-0 duration-150 motion-reduce:animate-none",
      )}
    >
      <ArrowDown aria-hidden />
      Back to text
    </Button>
  );
}
