"use client";

import { Check, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useVisitedConcepts } from "@/hooks/use-visited-concepts";
import { countVisited, visitedConcepts } from "@/lib/visited-concepts";
import { cn } from "@/lib/utils";

/** A roadmap step's number, or a tick once the reader has opened that concept page. */
export function StepBadge({ slug, number }: { slug: string; number: number }) {
  const visited = useVisitedConcepts().has(slug);
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full font-mono text-xs tabular-nums",
        visited ? "bg-flow-success/15 text-flow-success" : "bg-flow-primary/15 text-flow-primary",
      )}
    >
      {visited ? <Check className="size-4" /> : number}
    </span>
  );
}

/** Tells screen readers a step's page was visited, since the tick itself is decorative. */
export function VisitedNote({ slug }: { slug: string }) {
  return useVisitedConcepts().has(slug) ? <span className="sr-only"> (visited)</span> : null;
}

/** "N of M visited" for one track's published steps. */
export function TrackVisited({ slugs }: { slugs: string[] }) {
  const n = countVisited(slugs, useVisitedConcepts());
  return (
    <p className="text-sm text-muted-foreground">
      <span className="font-mono tabular-nums text-foreground">{n}</span> of{" "}
      <span className="font-mono tabular-nums">{slugs.length}</span> visited
    </p>
  );
}

/** Forgets every visit on this device, after asking. Disabled while there is nothing to forget. */
export function ResetProgress() {
  const none = useVisitedConcepts().size === 0;
  return (
    <Button
      variant="outline"
      className="max-sm:h-10"
      disabled={none}
      onClick={() => {
        if (window.confirm("Forget which concept pages you’ve visited on this device?")) visitedConcepts.clear();
      }}
    >
      <RotateCcw aria-hidden />
      Reset progress
    </Button>
  );
}
