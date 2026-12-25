"use client";

import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { cn } from "@/lib/utils";

/** Shown once the reader is this many viewport heights down the page. */
const SHOW_AFTER_VIEWPORTS = 1.5;

/** A round button at the bottom right that scrolls back to the top; it rises above the offline bar when that shows. */
export function BackToTop() {
  const [visible, setVisible] = useState(false);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const update = () => setVisible(window.scrollY > window.innerHeight * SHOW_AFTER_VIEWPORTS);
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <Button
      variant="outline"
      size="icon"
      aria-label="Back to top"
      tabIndex={visible ? 0 : -1}
      aria-hidden={!visible}
      onClick={() => {
        window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
        // Keyboard users land on the page's start, not on a button that just disappeared.
        document.querySelector<HTMLElement>("header a")?.focus({ preventScroll: true });
      }}
      className={cn(
        "fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 size-10 rounded-full bg-background shadow-md transition-opacity motion-reduce:transition-none",
        "[body:has([data-offline-bar])_&]:bottom-24 sm:[body:has([data-offline-bar])_&]:bottom-20",
        visible ? "opacity-100" : "pointer-events-none opacity-0",
      )}
    >
      <ArrowUp aria-hidden />
    </Button>
  );
}
