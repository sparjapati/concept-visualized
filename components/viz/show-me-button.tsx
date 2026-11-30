"use client";

import type { RefObject } from "react";
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

/**
 * A prose button that puts a visual into the state its paragraph describes. If the visual is
 * mostly off-screen it is scrolled into view (instantly under reduced motion); if the reader can
 * already see it, the page stays put. Pages usually get it pre-wired from `createSimStore(...).ShowMe`.
 */
/** Below this share of the visual on screen, the reader can't see the change, so scroll to it. */
const MIN_VISIBLE_FRACTION = 0.5;

function visibleFraction(element: Element): number {
  const rect = element.getBoundingClientRect();
  if (rect.height === 0) return 0;
  const visible = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0);
  return Math.max(0, visible) / rect.height;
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
      className="h-auto min-h-8 border-flow-primary/40 py-1 text-left whitespace-normal text-flow-primary hover:bg-flow-primary/10 hover:text-flow-primary"
      onClick={() => {
        onShow();
        const element = target?.current;
        if (element && visibleFraction(element) < MIN_VISIBLE_FRACTION) {
          element.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "nearest" });
        }
      }}
    >
      <Play aria-hidden className="size-3.5 fill-current" />
      {children}
    </Button>
  );
}
