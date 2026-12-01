"use client";

import { useId, useState } from "react";
import { Eye } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SimFrame } from "@/components/viz/sim-frame";
import { cn } from "@/lib/utils";

export type FailureKind = {
  key: string;
  /** Short name for the picker button. */
  short: string;
  name: string;
  example: React.ReactNode;
  /** What really happened, one entry per possibility the caller can't tell apart (or just one). */
  realities: string[];
  /** What the caller sees, the same in every reality. */
  callerSees: string;
  callerKnows: React.ReactNode;
  action: React.ReactNode;
  tone: "primary" | "failure" | "side";
};

const ACTION_TONES = {
  primary: "border-flow-primary/40 bg-flow-primary/10",
  failure: "border-flow-failure/40 bg-flow-failure/10",
  side: "border-flow-side/50 bg-flow-side/10",
} as const;

/** Pick a kind of failure: what may really have happened, what the caller can see, and what to do. */
export function FailureKinds({ kinds }: { kinds: FailureKind[] }) {
  const [picked, setPicked] = useState(kinds[0].key);
  const labelId = useId();
  const current = kinds.find((k) => k.key === picked) ?? kinds[0];
  return (
    <SimFrame label="Four kinds of failure" meta="what the caller can tell">
      <p id={labelId} className="mt-3 text-sm font-medium">
        Which kind of failure?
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
        {kinds.map((k) => (
          <ToggleGroupItem key={k.key} value={k.key}>
            {k.short}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      <div aria-live="polite">
        <p className="mt-4 text-sm leading-6">
          <span className="font-medium">{current.name}.</span> <span className="text-muted-foreground">{current.example}</span>
        </p>
        <ol className={cn("mt-3 grid gap-2", current.realities.length > 1 && "sm:grid-cols-2", current.realities.length > 2 && "md:grid-cols-3")}>
          {current.realities.map((r, i) => (
            <li key={r} className="rounded-lg border p-2.5 text-sm leading-6">
              <p className="font-mono text-[0.7rem] tracking-wide text-muted-foreground uppercase">
                {current.realities.length > 1 ? `Reality ${i + 1}` : "Reality"}
              </p>
              <p>{r}</p>
              <p className="mt-1.5 flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
                <Eye aria-hidden className="size-3.5 shrink-0" />
                caller sees: {current.callerSees}
              </p>
            </li>
          ))}
        </ol>
        <dl className="mt-3 grid gap-2 text-sm leading-6 sm:grid-cols-[9rem_minmax(0,1fr)]">
          <dt className="font-medium text-muted-foreground">Caller knows</dt>
          <dd>{current.callerKnows}</dd>
          <dt className="font-medium text-muted-foreground">What to do</dt>
          <dd className={cn("rounded-lg border px-3 py-2", ACTION_TONES[current.tone])}>{current.action}</dd>
        </dl>
      </div>
    </SimFrame>
  );
}
