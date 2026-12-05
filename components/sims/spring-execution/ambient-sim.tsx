"use client";

import { useRef, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { CONTEXTS, CONTEXT_INFO, HOLDERS, HOLDER_LABEL, HOLDER_WHEN_MISSING, ambient, type ContextId, type Presence } from "@/lib/sim/spring-execution";
import { cn } from "@/lib/utils";

const PRESENCE_LABEL: Record<Presence, string> = { yes: "Available", no: "Missing", stale: "Bound, but already committed" };
const PRESENCE_CLASS: Record<Presence, string> = {
  yes: "border-flow-success/60 bg-flow-success/10",
  no: "border-flow-failure/60 bg-flow-failure/10",
  stale: "border-flow-side/60 bg-flow-side/10",
};

/** Which thread-bound holders each context can read, with and without a TaskDecorator. */
export function AmbientSim() {
  const ref = useRef<HTMLDivElement>(null);
  const [context, setContext] = useState<ContextId>("async-void");
  const [decorated, setDecorated] = useState(false);
  const a = ambient(context, decorated);
  const poolContext = context === "async-void" || context === "async-future" || context === "async-event";

  return (
    <SimFrame
      ref={ref}
      label="What the work can read"
      meta={CONTEXT_INFO[context].label}
      controls={
        <>
          <OptionPicker
            label="Where the work runs"
            options={CONTEXTS.map((c) => ({ value: c, label: CONTEXT_INFO[c].label }))}
            value={context}
            onChange={setContext}
          />
          <label className={cn("flex items-center gap-2 text-sm", !poolContext && "opacity-50")}>
            <Switch checked={decorated && poolContext} onCheckedChange={setDecorated} disabled={!poolContext} />
            A TaskDecorator copies the request, security context and MDC onto the pool thread
          </label>
        </>
      }
      footnote="A scheduled job has no originating thread to copy from, so nothing can propagate. A transaction is bound to one thread and is never copied."
    >
      <ul className="mt-3 grid gap-2 sm:grid-cols-2" aria-live="polite">
        {HOLDERS.map((h) => (
          <li key={h} className={cn("rounded-lg border px-2.5 py-2 transition-colors motion-reduce:transition-none", PRESENCE_CLASS[a[h]])}>
            <p className="font-mono text-[11px] font-medium">{HOLDER_LABEL[h]}</p>
            <p className="text-sm font-medium">{PRESENCE_LABEL[a[h]]}</p>
            <p className="mt-0.5 text-xs leading-4 text-muted-foreground text-pretty">
              {a[h] === "no" ? HOLDER_WHEN_MISSING[h] : a[h] === "stale" ? "reads work, but the data is committed: new writes need REQUIRES_NEW" : "reads the caller’s value"}
            </p>
          </li>
        ))}
      </ul>
    </SimFrame>
  );
}
