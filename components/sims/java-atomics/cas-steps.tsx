"use client";

import { useRef } from "react";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { cn } from "@/lib/utils";

type Lane = { line: number; note: string; tone?: "ok" | "fail" };
type Frame = { count: number; text: string; t1: Lane; t2: Lane };

const LOOP = ["while (true) {", "  val v = count.get()", "  val next = v + 1", "  if (count.compareAndSet(v, next)) return next", "}"];

/** Two threads run the same CAS loop; T2's CAS fails once because T1 got there first. */
const FRAMES: Frame[] = [
  { count: 5, text: "count is 5. Both threads call increment().", t1: { line: 0, note: "start" }, t2: { line: 0, note: "start" } },
  { count: 5, text: "Both read 5. Nothing stops two threads reading the same value; a CAS loop doesn’t lock.", t1: { line: 1, note: "v = 5" }, t2: { line: 1, note: "v = 5" } },
  { count: 5, text: "Both compute 6 in their own registers. Nothing shared has changed yet.", t1: { line: 2, note: "next = 6" }, t2: { line: 2, note: "next = 6" } },
  {
    count: 6,
    text: "T1’s CAS runs first: the hardware compares count with 5, finds 5, and writes 6 in one indivisible step. T1 returns 6.",
    t1: { line: 3, note: "CAS(5 → 6) ✓", tone: "ok" },
    t2: { line: 2, note: "next = 6" },
  },
  {
    count: 6,
    text: "T2’s CAS compares count with 5 and finds 6, so it writes nothing and returns false. Without the CAS, T2 would have written 6 over 6: a lost update.",
    t1: { line: 4, note: "done" },
    t2: { line: 3, note: "CAS(5 → 6) ✗", tone: "fail" },
  },
  { count: 6, text: "T2 goes round the loop: it reads the fresh value 6. It never slept; it just did its work again.", t1: { line: 4, note: "done" }, t2: { line: 1, note: "v = 6" } },
  { count: 6, text: "T2 computes 7 from the fresh value.", t1: { line: 4, note: "done" }, t2: { line: 2, note: "next = 7" } },
  { count: 7, text: "T2’s CAS finds 6, as expected, and writes 7. Two increments, count = 7, one retry and no lock.", t1: { line: 4, note: "done" }, t2: { line: 3, note: "CAS(6 → 7) ✓", tone: "ok" } },
];

/** A step-through of the read → compute → CAS → retry loop for two threads. */
export function CasSteps() {
  const ref = useRef<HTMLDivElement>(null);
  const player = useStepPlayer(FRAMES.length - 1, { initialStep: 0, intervalMs: 2200, target: ref });
  const f = FRAMES[player.step];
  return (
    <SimFrame ref={ref} label="The CAS retry loop, two threads" meta={`count = ${f.count}`} controls={<StepPlayer player={player} />}>
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {(["t1", "t2"] as const).map((k) => {
          const lane = f[k];
          return (
            <div key={k} className="min-w-0 rounded-md border p-2">
              <p className="flex flex-wrap justify-between gap-1 font-mono text-xs">
                <span className="font-medium">{k.toUpperCase()}</span>
                <span className={cn(lane.tone === "ok" && "text-flow-success", lane.tone === "fail" && "text-flow-failure")}>{lane.note}</span>
              </p>
              <pre className="mt-1 overflow-x-auto font-mono text-[11px] leading-5">
                {LOOP.map((line, i) => (
                  <span
                    key={i}
                    className={cn(
                      "block rounded-sm px-1",
                      i === lane.line && (lane.tone === "ok" ? "bg-flow-success/15" : lane.tone === "fail" ? "bg-flow-failure/15" : "bg-flow-primary/15"),
                    )}
                  >
                    {line}
                  </span>
                ))}
              </pre>
            </div>
          );
        })}
      </div>
      <p className="mt-3 min-h-[4.5rem] text-sm leading-6" aria-live="polite">
        {f.text}
      </p>
    </SimFrame>
  );
}
