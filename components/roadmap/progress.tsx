"use client";

import { Check, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCompletedConcepts } from "@/hooks/use-completed-concepts";
import { countCompleted, completedConcepts } from "@/lib/completed-concepts";
import { cn } from "@/lib/utils";

/** A roadmap step's number, or a tick once the reader has marked that concept complete. */
export function StepBadge({ slug, number }: { slug: string; number: number }) {
  const completed = useCompletedConcepts().has(slug);
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full font-mono text-xs tabular-nums",
        completed ? "bg-flow-success/15 text-flow-success" : "bg-flow-primary/15 text-flow-primary",
      )}
    >
      {completed ? <Check className="size-4" /> : number}
    </span>
  );
}

/** Tells screen readers a step is completed, since the tick itself is decorative. */
export function CompletedNote({ slug }: { slug: string }) {
  return useCompletedConcepts().has(slug) ? <span className="sr-only"> (completed)</span> : null;
}

/** "N of M completed" for one track's published steps. */
export function TrackCompleted({ slugs }: { slugs: string[] }) {
  const n = countCompleted(slugs, useCompletedConcepts());
  return (
    <p className="text-sm text-muted-foreground">
      <span className="font-mono tabular-nums text-foreground">{n}</span> of{" "}
      <span className="font-mono tabular-nums">{slugs.length}</span> completed
    </p>
  );
}

/** Forgets every completed mark on this device, after asking. Disabled while there is nothing to forget. */
export function ResetProgress() {
  const none = useCompletedConcepts().size === 0;
  return (
    <Button
      variant="outline"
      className="max-sm:h-10"
      disabled={none}
      onClick={() => {
        if (window.confirm("Clear the concepts you’ve marked as completed on this device?")) completedConcepts.clear();
      }}
    >
      <RotateCcw aria-hidden />
      Reset progress
    </Button>
  );
}
