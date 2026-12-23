"use client";

import { useRef, useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { cn } from "@/lib/utils";

type Variant = "latch" | "barrier" | "broken";
type Lane = "running" | "waiting" | "released" | "done" | "failed" | "action";
type Frame = { text: string; counter: string; lanes: Record<string, Lane> };

const LANE_STYLE: Record<Lane, { label: string; tone: string }> = {
  running: { label: "working", tone: "border-flow-primary/50 bg-card" },
  waiting: { label: "waiting", tone: "border-flow-side/70 bg-flow-side/10" },
  released: { label: "released", tone: "border-flow-success/60 bg-flow-success/15" },
  done: { label: "carried on", tone: "border-muted-foreground/30 bg-muted" },
  failed: { label: "exception", tone: "border-flow-failure bg-flow-failure/15" },
  action: { label: "runs barrier action", tone: "border-flow-primary bg-flow-primary/15" },
};

const FRAMES: Record<Variant, Frame[]> = {
  latch: [
    {
      text: "main calls latch.await(). The count is 3, so main waits. The workers are still busy.",
      counter: "count = 3",
      lanes: { main: "waiting", W1: "running", W2: "running", W3: "running" },
    },
    {
      text: "W1 finishes and calls countDown(): the count drops to 2. W1 doesn’t wait for anyone; it just carries on.",
      counter: "count = 2",
      lanes: { main: "waiting", W1: "done", W2: "running", W3: "running" },
    },
    {
      text: "W2 counts down to 1. Still closed.",
      counter: "count = 1",
      lanes: { main: "waiting", W1: "done", W2: "done", W3: "running" },
    },
    {
      text: "W3 counts down to 0: the gate opens and every thread in await() is released at once.",
      counter: "count = 0 (open)",
      lanes: { main: "released", W1: "done", W2: "done", W3: "done" },
    },
    {
      text: "Round two? The count can’t be reset: await() now returns immediately and countDown() does nothing. A second round needs a new latch.",
      counter: "count = 0 forever",
      lanes: { main: "released", W1: "done", W2: "done", W3: "done" },
    },
  ],
  barrier: [
    {
      text: "Three threads compute their part of round 1 against new CyclicBarrier(3) { merge() }.",
      counter: "0 of 3 arrived · round 1",
      lanes: { T1: "running", T2: "running", T3: "running" },
    },
    {
      text: "T1 is done first and calls await(): it waits for the others.",
      counter: "1 of 3 arrived · round 1",
      lanes: { T1: "waiting", T2: "running", T3: "running" },
    },
    {
      text: "T2 arrives and waits too.",
      counter: "2 of 3 arrived · round 1",
      lanes: { T1: "waiting", T2: "waiting", T3: "running" },
    },
    {
      text: "T3 arrives last, so T3 runs the barrier action (merge the results) before anyone is released.",
      counter: "3 of 3 arrived · round 1",
      lanes: { T1: "waiting", T2: "waiting", T3: "action" },
    },
    {
      text: "All three are released, and the barrier resets itself for round 2: the same object, no new barrier needed.",
      counter: "0 of 3 arrived · round 2",
      lanes: { T1: "released", T2: "released", T3: "released" },
    },
    {
      text: "Round 2: T2 happens to arrive first this time and waits. The meeting point repeats as many times as you like.",
      counter: "1 of 3 arrived · round 2",
      lanes: { T1: "running", T2: "waiting", T3: "running" },
    },
  ],
  broken: [
    {
      text: "T1 calls await(); T2 calls await(5, SECONDS). Both wait for T3.",
      counter: "2 of 3 arrived",
      lanes: { T1: "waiting", T2: "waiting", T3: "running" },
    },
    {
      text: "T3 throws an exception before it reaches the barrier. It will never arrive.",
      counter: "2 of 3 arrived",
      lanes: { T1: "waiting", T2: "waiting", T3: "failed" },
    },
    {
      text: "T2’s 5 s run out: it gets a TimeoutException, and leaving early breaks the barrier.",
      counter: "broken",
      lanes: { T1: "waiting", T2: "failed", T3: "failed" },
    },
    {
      text: "All or none: T1 is thrown out with BrokenBarrierException instead of waiting forever. Every later await() throws at once, until reset() or a new barrier.",
      counter: "broken",
      lanes: { T1: "failed", T2: "failed", T3: "failed" },
    },
  ],
};

/** Steps through a CountDownLatch, a CyclicBarrier, and a barrier that breaks. */
export function GateSteps() {
  const ref = useRef<HTMLDivElement>(null);
  const [variant, setVariant] = useState<Variant>("latch");
  const frames = FRAMES[variant];
  const player = useStepPlayer(frames.length - 1, { sequence: variant, initialStep: 0, intervalMs: 2200, target: ref });
  const frame = frames[player.step];
  return (
    <SimFrame
      ref={ref}
      label="Latch vs barrier"
      meta={frame.counter}
      controls={
        <>
          <OptionPicker
            label="Gate"
            options={[
              { value: "latch", label: "CountDownLatch(3)" },
              { value: "barrier", label: "CyclicBarrier(3)" },
              { value: "broken", label: "Broken barrier" },
            ]}
            value={variant}
            onChange={setVariant}
          />
          <StepPlayer player={player} />
        </>
      }
    >
      <ul className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {Object.entries(frame.lanes).map(([name, lane]) => (
          <li key={name} className={cn("rounded-md border px-2 py-1.5", LANE_STYLE[lane].tone)}>
            <span className="block font-mono text-xs font-medium">{name}</span>
            <span className="block text-[11px]">{LANE_STYLE[lane].label}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 min-h-[4.5rem] text-sm leading-6" aria-live="polite">
        {frame.text}
      </p>
    </SimFrame>
  );
}
