"use client";

import { useRef } from "react";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { cn } from "@/lib/utils";

type Arr = { name: string; items: string[]; live: boolean; reader?: number; garbage?: boolean };
type Frame = { text: string; arrays: Arr[]; lock: string };

const FRAMES: Frame[] = [
  {
    text: "A CopyOnWriteArrayList holds one array through a volatile field. The reader starts iterating: its iterator keeps a reference to that array, v1.",
    arrays: [{ name: "v1", items: ["A", "B", "C"], live: true, reader: 0 }],
    lock: "free",
  },
  {
    text: "The reader has read A. A writer calls add(D): it takes the list's lock (writers queue on it, readers never do) and copies v1 into a new, longer array v2.",
    arrays: [
      { name: "v1", items: ["A", "B", "C"], live: true, reader: 1 },
      { name: "v2", items: ["A", "B", "C", "D"], live: false },
    ],
    lock: "writer",
  },
  {
    text: "The writer publishes v2 with one volatile write (setArray) and releases the lock. New readers get v2. The old reader still holds v1, which is never modified.",
    arrays: [
      { name: "v1", items: ["A", "B", "C"], live: false, reader: 2 },
      { name: "v2", items: ["A", "B", "C", "D"], live: true },
    ],
    lock: "free",
  },
  {
    text: "The reader finishes with A, B, C: a consistent snapshot, no ConcurrentModificationException, and no sign of D. Its iterator can't remove or set either (UnsupportedOperationException).",
    arrays: [
      { name: "v1", items: ["A", "B", "C"], live: false, reader: 3 },
      { name: "v2", items: ["A", "B", "C", "D"], live: true },
    ],
    lock: "free",
  },
  {
    text: "Nobody references v1 any more, so it is garbage. The price: every add, set or remove copied the whole array. For a list of n elements that is O(n) time and a second array’s worth of memory per write.",
    arrays: [
      { name: "v1", items: ["A", "B", "C"], live: false, garbage: true },
      { name: "v2", items: ["A", "B", "C", "D"], live: true },
    ],
    lock: "free",
  },
];

/** Steps through a copy-on-write add while a reader iterates the old array. */
export function CowSteps() {
  const ref = useRef<HTMLDivElement>(null);
  const player = useStepPlayer(FRAMES.length - 1, { initialStep: 0, intervalMs: 2600, target: ref });
  const frame = FRAMES[player.step];
  return (
    <SimFrame ref={ref} label="Copy-on-write" meta={`lock: ${frame.lock}`} controls={<StepPlayer player={player} />}>
      <div className="mt-3 space-y-2">
        {frame.arrays.map((a) => (
          <div key={a.name} className={cn("flex flex-wrap items-center gap-2", a.garbage && "opacity-40")}>
            <span className="w-28 shrink-0 font-mono text-[11px] text-muted-foreground">
              {a.name}
              {a.live ? " ← list" : ""}
              {a.reader !== undefined ? " ← reader" : ""}
              {a.garbage ? " (garbage)" : ""}
            </span>
            <span className="flex gap-1">
              {a.items.map((item, i) => (
                <span
                  key={item}
                  className={cn(
                    "flex h-8 w-9 items-center justify-center rounded-md border font-mono text-xs",
                    a.live ? "border-flow-primary/60" : "border-muted-foreground/40",
                    a.reader !== undefined && i < a.reader && "bg-flow-success/15",
                    item === "D" && "border-flow-side bg-flow-side/10",
                  )}
                >
                  {item}
                </span>
              ))}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-3 min-h-[4.5rem] text-sm leading-6" aria-live="polite">
        {frame.text}
      </p>
    </SimFrame>
  );
}
