"use client";

import type { RefObject } from "react";
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { offerBackToText } from "./back-to-text";

/**
 * A prose button that puts a visual into the state its paragraph describes. If the visual is
 * mostly off-screen it is scrolled into view (instantly under reduced motion); if the reader can
 * already see it, the page stays put. After such a scroll a "Back to text" chip offers the way back. Pages usually get it pre-wired from `createSimStore(...).ShowMe`.
 */
/** Below this share of the visual on screen, the reader can't see the change, so scroll to it. */
const MIN_VISIBLE_FRACTION = 0.5;

function visibleFraction(element: Element): number {
  const rect = element.getBoundingClientRect();
  if (rect.height === 0) return 0;
  const visible = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0);
  return Math.max(0, visible) / rect.height;
}

/**
 * A visual taller than its scrolling wrapper (StickySim on a short screen) can be mostly visible
 * yet scrolled down to its controls, its top out of sight. Scrolls only that wrapper back up to
 * the visual's top, leaving the page (and the paragraph being read) where it is.
 */
function revealTop(element: Element, behavior: ScrollBehavior) {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent);
    if ((overflowY === "auto" || overflowY === "scroll") && parent.scrollHeight > parent.clientHeight) {
      const offset = element.getBoundingClientRect().top - parent.getBoundingClientRect().top;
      if (offset < 0) parent.scrollBy({ top: offset, behavior });
      return;
    }
  }
}

export function ShowMeButton({
  onShow,
  target,
  children,
}: {
  onShow: () => void;
  target?: RefObject<Element | null>;
  children: React.ReactNode;
}) {
  const reducedMotion = useReducedMotion();
  return (
    <Button
      variant="outline"
      size="sm"
      className="h-auto min-h-8 max-w-full shrink border-flow-primary/40 py-1 text-left whitespace-normal text-flow-primary hover:bg-flow-primary/10 hover:text-flow-primary"
      onClick={(e) => {
        onShow();
        const button = e.currentTarget;
        const element = target?.current;
        const behavior = reducedMotion ? "auto" : "smooth";
        if (element && visibleFraction(element) < MIN_VISIBLE_FRACTION) {
          element.scrollIntoView({ behavior, block: "nearest" });
          offerBackToText(button);
        } else if (element) {
          revealTop(element, behavior);
        }
      }}
    >
      <Play aria-hidden className="size-3.5 fill-current" />
      {children}
    </Button>
  );
}
