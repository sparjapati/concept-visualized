"use client";

import { cn } from "@/lib/utils";

type Bar = { from: number; to: number; label: string; tone: "primary" | "failure" | "success" | "side"; dashed?: boolean };
type Lane = { title: string; bars: Bar[] };

/** Positions are percentages of one pooled thread's timeline: request A runs 0–40, request B runs 60–100. */
const LANES: Lane[] = [
  {
    title: "ThreadLocal, no remove()",
    bars: [
      { from: 4, to: 40, label: "set(alice)", tone: "primary" },
      { from: 40, to: 100, label: "still alice in request B", tone: "failure", dashed: true },
    ],
  },
  { title: "ThreadLocal + remove() in finally", bars: [{ from: 4, to: 40, label: "set → remove", tone: "primary" }] },
  {
    title: "InheritableThreadLocal",
    bars: [
      { from: 4, to: 40, label: "parent: set(alice)", tone: "primary" },
      { from: 18, to: 34, label: "child copy", tone: "side" },
    ],
  },
  {
    title: "ScopedValue",
    bars: [
      { from: 4, to: 36, label: "where(USER, alice).run { }", tone: "success" },
      { from: 14, to: 28, label: "fork: same binding", tone: "side" },
    ],
  },
];

const TONE: Record<Bar["tone"], string> = {
  primary: "border-flow-primary bg-flow-primary/20",
  failure: "border-flow-failure bg-flow-failure/15",
  success: "border-flow-success bg-flow-success/20",
  side: "border-flow-side bg-flow-side/20",
};

/** How long each mechanism keeps a value, on one pooled thread that runs request A, then request B. */
export function Lifetimes() {
  return (
    <figure className="rounded-xl border bg-card p-4" aria-label="How long each mechanism keeps a value">
      <div className="relative ml-0 sm:ml-44">
        <div className="flex text-[10px] text-muted-foreground">
          <span className="w-[40%] border-b border-dashed pb-0.5">request A</span>
          <span className="w-[20%] pb-0.5 text-center">idle</span>
          <span className="w-[40%] border-b border-dashed pb-0.5">request B</span>
        </div>
      </div>
      <ul className="mt-2 space-y-3">
        {LANES.map((lane) => (
          <li key={lane.title} className="sm:flex sm:items-center sm:gap-2">
            <p className="mb-1 text-xs font-medium sm:mb-0 sm:w-42 sm:shrink-0">{lane.title}</p>
            <div className="relative h-11 flex-1 rounded bg-muted/40">
              {lane.bars.map((b, i) => (
                <span
                  key={b.label}
                  className={cn(
                    "absolute h-5 overflow-hidden rounded border px-1 text-[10px] leading-[18px] text-ellipsis whitespace-nowrap",
                    TONE[b.tone],
                    b.dashed && "border-dashed",
                  )}
                  style={{ left: `${b.from}%`, width: `${b.to - b.from}%`, top: i === 0 ? 2 : 22 }}
                  title={b.label}
                >
                  {b.label}
                </span>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <figcaption className="mt-3 text-xs text-muted-foreground text-pretty">
        A ThreadLocal value lives as long as the thread unless removed. An inheritable value is copied into a child thread when the child is
        created, and the copy is independent from then on. A ScopedValue binding exists exactly while <code>run</code> executes, and
        StructuredTaskScope subtasks share it without copying.
      </figcaption>
    </figure>
  );
}
