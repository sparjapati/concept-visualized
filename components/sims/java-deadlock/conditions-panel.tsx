"use client";

import { Check, X } from "lucide-react";
import { CONDITIONS, conditionsFor, type ConditionKey, type Mode } from "@/lib/sim/java-deadlock";
import { cn } from "@/lib/utils";
import { useDeadlock } from "./store";

const MEANING: Record<ConditionKey, string> = {
  mutualExclusion: "A lock has one owner at a time.",
  holdAndWait: "A thread keeps what it holds while it waits for more.",
  noPreemption: "Nothing can take a lock away from its owner.",
  circularWait: "The waits can close into a ring.",
};

/** Why each mode does or doesn't meet the condition, keyed by mode, for the conditions it breaks. */
const BROKEN_BY: Partial<Record<Mode, Partial<Record<ConditionKey, string>>>> = {
  ordered: { circularWait: "Everyone locks in the same order, so every wait points “up”: a ring can’t close." },
  tryFixed: { holdAndWait: "A failed tryLock releases the first lock before waiting." },
  tryRandom: { holdAndWait: "A failed tryLock releases the first lock before waiting." },
  pool: { circularWait: "Inner tasks run on their own workers, which nobody is blocking." },
};

const MODE_NAME: Record<Mode, string> = {
  opposite: "Opposite order",
  ordered: "Global order",
  tryFixed: "tryLock, fixed back-off",
  tryRandom: "tryLock, random back-off",
  pool: "Pool",
};

/** Coffman's four conditions, lit up for the main sim's current mode. */
export function ConditionsPanel() {
  const { state } = useDeadlock();
  const { mode, setup } = state.sim;
  const holds = conditionsFor(mode, setup.separatePool);
  const allHold = Object.values(holds).every(Boolean);
  const modeName = mode === "pool" && setup.separatePool ? "Pool, separate inner pool" : MODE_NAME[mode];
  const broken = mode === "pool" && !setup.separatePool ? undefined : BROKEN_BY[mode];

  return (
    <div className="rounded-xl border p-3 sm:p-4" role="group" aria-label="The four Coffman conditions for the sim’s current mode">
      <p className="text-xs text-muted-foreground">
        Sim mode: <span className="font-medium text-foreground">{modeName}</span>
      </p>
      <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
        {CONDITIONS.map((c) => {
          const on = holds[c.key];
          return (
            <li
              key={c.key}
              className={cn("rounded-lg border px-3 py-2 text-sm", on ? "border-flow-failure/40 bg-flow-failure/5" : "border-flow-success/60 bg-flow-success/10")}
            >
              <p className="flex flex-wrap items-center gap-x-1.5 font-medium">
                {on ? <X aria-hidden className="size-4 text-flow-failure" /> : <Check aria-hidden className="size-4 text-flow-success" />}
                {c.name}
                <span className="sr-only">{on ? ": holds" : ": broken"}</span>
                <span className="ml-auto text-[11px] font-normal text-muted-foreground">paper: {c.paperName}</span>
              </p>
              <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{on ? MEANING[c.key] : broken?.[c.key]}</p>
            </li>
          );
        })}
      </ul>
      <p className={cn("mt-2 text-sm font-medium", allHold ? "text-flow-failure" : "text-flow-success")} aria-live="polite">
        {allHold ? "All four can hold: a deadlock is possible." : "One condition is broken: a deadlock is impossible."}
        {mode === "tryFixed" && <span className="font-normal text-muted-foreground"> (A livelock is still possible.)</span>}
      </p>
    </div>
  );
}
