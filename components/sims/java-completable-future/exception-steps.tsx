"use client";

import { useRef, useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { CHAIN, chainSource, exceptionSteps, type ChainStageState, type FailVariant } from "@/lib/sim/java-completable-future";
import { cn } from "@/lib/utils";

const VARIANTS: { value: FailVariant; label: string }[] = [
  { value: "throws", label: "The supplier throws" },
  { value: "manual", label: "completeExceptionally(e)" },
];

const BADGE: Record<ChainStageState, { text: string; className: string }> = {
  pending: { text: "", className: "" },
  ran: { text: "ran", className: "bg-flow-primary/15 text-flow-primary" },
  skipped: { text: "skipped", className: "bg-flow-failure/15 text-flow-failure" },
  recovered: { text: "recovered", className: "bg-flow-success/15 text-flow-success" },
};

/** Steps a failure down a chain: which callbacks run, which are skipped, and what each stage holds. */
export function ExceptionSteps() {
  const ref = useRef<HTMLDivElement>(null);
  const [variant, setVariant] = useState<FailVariant>("throws");
  const steps = exceptionSteps(variant);
  const player = useStepPlayer(steps.length, { sequence: variant, initialStep: 0, intervalMs: 1800, target: ref });
  const current = player.step > 0 ? steps[player.step - 1] : null;
  const states = current?.states ?? CHAIN.map(() => "pending" as const);

  return (
    <SimFrame
      ref={ref}
      label="Where an exception goes"
      controls={
        <>
          <OptionPicker label="How the source fails" options={VARIANTS} value={variant} onChange={setVariant} />
          <StepPlayer player={player} />
        </>
      }
    >
      <ol className="mt-3 space-y-1 font-mono text-[0.78rem]">
        {CHAIN.map((stage, i) => {
          const st = states[i];
          const reached = current !== null && i === player.step - 1;
          return (
            <li
              key={stage.code}
              className={cn(
                "flex flex-wrap items-center justify-between gap-x-2 rounded-md border px-2 py-1",
                reached && "border-flow-side",
                st === "skipped" && "text-muted-foreground line-through decoration-flow-failure/60",
              )}
            >
              <span className="[overflow-wrap:anywhere]">{i === 0 ? chainSource(variant) : stage.code}</span>
              {st !== "pending" && <span className={cn("rounded px-1.5 text-[0.7rem] no-underline", BADGE[st].className)}>{BADGE[st].text}</span>}
            </li>
          );
        })}
      </ol>
      <div className="mt-3 min-h-[5.5rem] rounded-lg bg-muted px-2.5 py-2 text-xs leading-5" aria-live="polite">
        {current ? (
          <>
            <p>
              Holds: <code className="font-mono">{current.holds}</code>
            </p>
            <p className="mt-1">{current.text}</p>
          </>
        ) : (
          <p className="text-muted-foreground">Press Play or step forward: the source fails with an IOException.</p>
        )}
      </div>
    </SimFrame>
  );
}
