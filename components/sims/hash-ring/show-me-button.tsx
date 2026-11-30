"use client";

import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useHashRing } from "./context";
import type { RingAction } from "./state";

/** A prose button that puts the ring sim into the state its paragraph describes. */
export function ShowMeButton({ action, children }: { action: RingAction; children: React.ReactNode }) {
  const { dispatch, simRef } = useHashRing();
  const reducedMotion = useReducedMotion();

  return (
    <Button
      variant="outline"
      size="sm"
      className="h-auto min-h-8 border-flow-primary/40 py-1 text-left whitespace-normal text-flow-primary hover:bg-flow-primary/10 hover:text-flow-primary"
      onClick={() => {
        dispatch(action);
        simRef.current?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "nearest" });
      }}
    >
      <Play aria-hidden className="size-3.5 fill-current" />
      {children}
    </Button>
  );
}
