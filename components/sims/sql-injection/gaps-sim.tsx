"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { GAP_EXAMPLES, GAP_KINDS, gap, type GapKind, type GapOutcome } from "@/lib/sim/sql-injection";
import { cn } from "@/lib/utils";
import { SqlText } from "./sql-text";
import { useGaps } from "./store";

const KIND_LABEL: Record<GapKind, string> = {
  "string-built": "String-built JPQL / native",
  "order-by": "ORDER BY column",
  like: "LIKE wildcards",
};

function Side({ title, code, outcome, bad }: { title: string; code: string; outcome: GapOutcome; bad: boolean }) {
  return (
    <div className={cn("min-w-0 rounded-lg border p-2", bad ? "border-flow-failure/50 bg-flow-failure/5" : "border-flow-success/50 bg-flow-success/5")}>
      <p className={cn("text-xs font-medium", bad ? "text-flow-failure" : "text-flow-success")}>{title}</p>
      <pre className="mt-1 overflow-x-auto font-mono text-[10.5px] leading-4 whitespace-pre-wrap break-all">{code}</pre>
      <div className="mt-1.5 border-t pt-1.5">
        {outcome.marked.length > 0 ? <SqlText sql={outcome.sql} tokens={outcome.marked} /> : <code className="font-mono text-xs leading-5 break-all">{outcome.sql}</code>}
      </div>
      <p className="mt-1.5 text-xs leading-5" aria-live="polite">
        {outcome.result}
      </p>
      {outcome.rows.length > 0 && (
        <ul className="mt-1 flex flex-wrap gap-1">
          {outcome.rows.map((r) => (
            <li key={`${r.id}-${r.name}`} className="rounded-sm bg-muted px-1.5 py-0.5 font-mono text-[10.5px]">
              {r.name}
              {r.role !== "coupon" && r.role ? ` (${r.role})` : ""}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The three places a bound parameter does not help: query text built from input, identifiers, and LIKE wildcards. */
export function GapsSim() {
  const { state, dispatch, simRef } = useGaps();
  const inputId = useId();
  const g = gap(state.kind, state.input);
  const set = (patch: Partial<typeof state>) => dispatch({ type: "set", patch });

  return (
    <SimFrame
      ref={simRef}
      label="Where binding is not enough"
      meta={g.unsafe.compromised ? "unsafe version compromised" : "same result"}
      controls={
        <>
          <OptionPicker
            label="Case"
            options={GAP_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
            value={state.kind}
            onChange={(kind) => set({ kind, input: GAP_EXAMPLES[kind][1].input })}
          />
          <div>
            <label htmlFor={inputId} className="text-xs font-medium">
              {state.kind === "order-by" ? "sort= (from the request)" : state.kind === "like" ? "search= (from the request)" : "name= (from the request)"}
            </label>
            <input
              id={inputId}
              value={state.input}
              onChange={(e) => set({ input: e.target.value })}
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="off"
              className="mt-1 h-8 w-full rounded-lg border bg-background px-2.5 font-mono text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Example inputs">
            {GAP_EXAMPLES[state.kind].map((e) => (
              <Button key={e.label} type="button" variant="outline" size="sm" onClick={() => set({ input: e.input })}>
                {e.label}
              </Button>
            ))}
          </div>
        </>
      }
      footnote="Sample data: the four users above, and the coupon codes SALE_10, SALE-10, SALE 10, 50%OFF, 100% and PLAIN."
    >
      <div className="mt-3 grid gap-2 md:grid-cols-2">
        <Side title="Without the fix" code={g.unsafeCode} outcome={g.unsafe} bad={g.unsafe.compromised} />
        <Side title={g.fixLabel} code={g.fixCode} outcome={g.safe} bad={false} />
      </div>
    </SimFrame>
  );
}
