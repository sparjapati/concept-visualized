"use client";

import { PathNext } from "@/components/guided-paths";
import { usePathname } from "next/navigation";
import { CircleCheck } from "lucide-react";
import { fireConfetti } from "@/components/confetti";
import { useCompletedConcepts } from "@/hooks/use-completed-concepts";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { completedConcepts } from "@/lib/completed-concepts";
import { cn } from "@/lib/utils";

/**
 * "Mark this concept as completed", near the end of every concept page. Ticking it records the page for the
 * roadmap's progress and fires confetti (just the message under reduced motion); unticking removes it.
 *
 * It sits just after the page's "Key takeaways" section (`Section` renders it for id "key-takeaways" or
 * "takeaways"). Pages without that section get the copy ConceptPage renders after the content:
 * `placement="end"` hides itself with CSS when the article already has the section one, so a page never shows two
 * and nothing moves on hydration.
 */
export function CompletionCheck({ placement }: { placement: "section" | "end" }) {
  const slug = usePathname()?.match(/^\/concepts\/([^/]+)/)?.[1] ?? null;
  const done = useCompletedConcepts().has(slug ?? "");
  const reducedMotion = useReducedMotion();
  if (slug === null) return null;

  return (
    <div
      data-completion={placement}
      className={cn(
        "rounded-xl border p-4 transition-colors sm:p-5",
        done && "border-flow-success/40 bg-flow-success/5",
        placement === "end" && "[article:has([data-completion=section])_&]:hidden",
      )}
    >
      <label className="flex min-h-10 cursor-pointer items-center gap-3 font-medium">
        <input
          type="checkbox"
          checked={done}
          onChange={(e) => {
            if (e.target.checked) {
              completedConcepts.add(slug);
              if (!reducedMotion) fireConfetti();
            } else {
              completedConcepts.remove(slug);
            }
          }}
          className="size-5 shrink-0 cursor-pointer accent-[var(--flow-success)]"
        />
        Mark this concept as completed
        {done && <CircleCheck aria-hidden className="size-5 text-flow-success" />}
      </label>
      <p aria-live="polite" className="mt-1 pl-8 text-sm text-muted-foreground">
        {done ? "Completed. It’s ticked off on the roadmap." : "Ticks it off on the roadmap, saved on this device only."}
      </p>
      <PathNext slug={slug} />
    </div>
  );
}
