"use client";

import { useId, useState } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SimFrame } from "@/components/viz/sim-frame";
import { cn } from "@/lib/utils";

export type StepOutcome = {
  key: string;
  /** Short name for the picker button. */
  short: string;
  outcome: string;
  example: React.ReactNode;
  meaning: string;
  action: React.ReactNode;
  tone: "primary" | "failure" | "side";
};

const ACTION_TONES = {
  primary: "border-flow-primary/40 bg-flow-primary/10",
  failure: "border-flow-failure/40 bg-flow-failure/10",
  side: "border-flow-side/50 bg-flow-side/10",
} as const;

/** Pick what came back from a step; see what it means and what the orchestrator should do. */
export function OutcomePicker({ outcomes }: { outcomes: StepOutcome[] }) {
  const [picked, setPicked] = useState(outcomes[0].key);
  const labelId = useId();
  const current = outcomes.find((o) => o.key === picked) ?? outcomes[0];
  return (
    <SimFrame label="Retry, compensate, wait or reconcile?" meta={`${outcomes.length} kinds of not-success`}>
      <p id={labelId} className="mt-3 text-sm font-medium">
        The step didn’t return success. What came back?
      </p>
      <ToggleGroup
        aria-labelledby={labelId}
        variant="outline"
        size="sm"
        className="mt-2 flex-wrap"
        value={[picked]}
        onValueChange={(value) => {
          if (value[0]) setPicked(value[0]);
        }}
      >
        {outcomes.map((o) => (
          <ToggleGroupItem key={o.key} value={o.key}>
            {o.short}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <dl className="mt-4 grid gap-3 text-sm leading-6 sm:grid-cols-[9rem_minmax(0,1fr)]" aria-live="polite">
        <dt className="font-medium text-muted-foreground">Outcome</dt>
        <dd className="font-medium">{current.outcome}</dd>
        <dt className="font-medium text-muted-foreground">Example</dt>
        <dd>{current.example}</dd>
        <dt className="font-medium text-muted-foreground">What it means</dt>
        <dd>{current.meaning}</dd>
        <dt className="font-medium text-muted-foreground">Action</dt>
        <dd className={cn("rounded-lg border px-3 py-2", ACTION_TONES[current.tone])}>{current.action}</dd>
      </dl>
    </SimFrame>
  );
}
