"use client";

import { useRef } from "react";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { LIFECYCLE_STEPS, type LifecycleStep, type WorkerState } from "@/lib/sim/pwa";
import { cn } from "@/lib/utils";

const STATE_LABELS: Record<WorkerState, string> = {
  none: "not yet",
  installing: "installing",
  waiting: "waiting",
  activating: "activating",
  active: "active",
  controlling: "controlling",
  redundant: "redundant",
};

const STATE_CLASS: Record<WorkerState, string> = {
  none: "border-dashed text-muted-foreground",
  installing: "border-flow-primary/50 bg-flow-primary/5",
  waiting: "border-flow-side/60 bg-flow-side/10",
  activating: "border-flow-primary/50 bg-flow-primary/5",
  active: "border-flow-primary/60 bg-flow-primary/10",
  controlling: "border-flow-success/60 bg-flow-success/10",
  redundant: "text-muted-foreground line-through opacity-60",
};

const BEFORE: LifecycleStep = {
  title: "A page with no service worker",
  v1: "none",
  v2: "none",
  pageController: "none",
  detail: "Every request goes straight to the network, as on any website. Press Play or Next to register one.",
};

/** Two versions of a service worker moving through install, waiting, activate and control. */
export function LifecycleStepper() {
  const ref = useRef<HTMLDivElement>(null);
  const player = useStepPlayer(LIFECYCLE_STEPS.length, { initialStep: 0, intervalMs: 2200, target: ref });
  const step = player.step === 0 ? BEFORE : LIFECYCLE_STEPS[player.step - 1];
  return (
    <SimFrame ref={ref} label="Service worker lifecycle" meta={step.pageController === "none" ? "page: uncontrolled" : `page → ${step.pageController}`}>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {(["v1", "v2"] as const).map((v) => (
          <div key={v} className={cn("rounded-lg border px-3 py-2 transition-colors", STATE_CLASS[step[v]])}>
            <p className="font-mono text-xs">sw.js {v}</p>
            <p className="text-sm font-medium">{STATE_LABELS[step[v]]}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 font-medium">{step.title}</p>
      <p className="mt-1 min-h-[4.5rem] text-sm leading-6 text-muted-foreground text-pretty">{step.detail}</p>
      <div className="mt-3">
        <StepPlayer player={player} />
      </div>
    </SimFrame>
  );
}
