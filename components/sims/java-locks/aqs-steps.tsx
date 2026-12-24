"use client";

import { useRef } from "react";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { cn } from "@/lib/utils";

type Node = { id: string; parked: boolean };
type Frame = { state: number; owner: string | null; queue: Node[]; text: string };

const FRAMES: Frame[] = [
  { state: 0, owner: null, queue: [], text: "A ReentrantLock is an AQS subclass. Its whole lock state is one int: 0 means free, and the owner thread is recorded beside it." },
  { state: 1, owner: "T1", queue: [], text: "T1 calls lock(): one compareAndSetState(0, 1) succeeds, and T1 is the owner. No queue, no system call: the uncontended path is a single CAS." },
  { state: 1, owner: "T1", queue: [{ id: "T2", parked: false }], text: "T2 calls lock(): its CAS fails because state is 1. It appends a node for itself to the tail of the wait queue (a variant of a CLH queue)." },
  { state: 1, owner: "T1", queue: [{ id: "T2", parked: true }, { id: "T3", parked: true }], text: "T2 rechecks once more, then calls LockSupport.park() and sleeps: a thread dump shows it WAITING (parking). T3 arrives, queues behind it and parks too." },
  { state: 2, owner: "T1", queue: [{ id: "T2", parked: true }, { id: "T3", parked: true }], text: "T1 calls lock() again inside its own critical section: reentrancy just increments state to 2 (getHoldCount() returns 2)." },
  { state: 0, owner: null, queue: [{ id: "T2", parked: false }, { id: "T3", parked: true }], text: "T1 unlocks twice: state goes 2 → 1 → 0. Reaching 0 frees the lock, and release() calls LockSupport.unpark() on the first queued thread, T2." },
  { state: 1, owner: "T2", queue: [{ id: "T3", parked: true }], text: "T2 wakes and retries its CAS. Non-fair: a newcomer could win that race first (barging), and T2 would park again, still first in line. Fair: newcomers see a queued predecessor and queue instead. Here T2 wins and owns the lock." },
];

/** AQS step by step: one int of state, a FIFO queue of parked threads, park and unpark. */
export function AqsSteps() {
  const ref = useRef<HTMLDivElement>(null);
  const player = useStepPlayer(FRAMES.length - 1, { initialStep: 0, intervalMs: 2600, target: ref });
  const f = FRAMES[player.step];
  return (
    <SimFrame ref={ref} label="AbstractQueuedSynchronizer" meta={`step ${player.step + 1} of ${FRAMES.length}`} controls={<StepPlayer player={player} />}>
      <div className="mt-3 flex flex-wrap items-stretch gap-2" role="img" aria-label={`state ${f.state}, owner ${f.owner ?? "none"}, queue ${f.queue.map((n) => n.id).join(", ") || "empty"}`}>
        <div className={cn("min-w-24 rounded-md border px-2.5 py-1.5", f.state > 0 ? "border-flow-primary bg-flow-primary/10" : "border-dashed")}>
          <p className="font-mono text-[10px] text-muted-foreground uppercase">int state</p>
          <p className="font-mono text-lg tabular-nums">{f.state}</p>
          <p className="text-[11px]">owner: {f.owner ?? "none"}</p>
        </div>
        <div className="min-w-0 flex-1 rounded-md border px-2.5 py-1.5">
          <p className="font-mono text-[10px] text-muted-foreground uppercase">wait queue: head → tail</p>
          <ol className="mt-1 flex flex-wrap items-center gap-1">
            <li className="rounded border border-dashed px-1.5 font-mono text-[11px] text-muted-foreground">head</li>
            {f.queue.map((n) => (
              <li key={n.id} className="flex items-center gap-1">
                <span aria-hidden className="text-muted-foreground">→</span>
                <span className={cn("rounded border px-1.5 font-mono text-[11px]", n.parked ? "border-flow-side/70 bg-flow-side/15" : "border-flow-primary/60 bg-flow-primary/10")}>
                  {n.id} {n.parked ? "parked" : "running"}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <p className="mt-3 min-h-[6rem] text-sm leading-6 text-pretty" aria-live="polite">
        {f.text}
      </p>
    </SimFrame>
  );
}
