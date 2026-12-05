"use client";

import { Button } from "@/components/ui/button";
import { CONTEXTS, CONTEXT_INFO, SINK_LABEL, run, failsButSaved, DEFAULT_INPUTS, type ContextId } from "@/lib/sim/spring-execution";
import { cn } from "@/lib/utils";
import { useExec } from "./store";

const SHORT_SINK: Record<string, string> = {
  none: "-",
  caller: "Caller",
  "caller-after-commit": "Caller (from commit)",
  "async-handler": "Async handler log",
  future: "The future",
  "future-lost": "Nowhere",
  "scheduler-handler": "Scheduler log",
  "tx-log": "Transaction log",
};

/** Every context with a throwing job, side by side; picking a row loads it into the main sim. */
export function ContextMatrix() {
  const { state, dispatch, simRef } = useExec();
  const pick = (context: ContextId) => {
    dispatch({ type: "setVariant", variant: { ...DEFAULT_INPUTS, context } });
    simRef.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" });
  };
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full min-w-[34rem] text-left text-sm">
        <caption className="sr-only">Each context running a job that throws</caption>
        <thead className="bg-muted/50 text-xs">
          <tr>
            {["Context", "Thread", "In the tx", "Caller sees", "Order row", "Exception lands in"].map((h) => (
              <th key={h} scope="col" className="px-3 py-2 font-medium whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {CONTEXTS.map((c) => {
            const o = run({ ...DEFAULT_INPUTS, context: c });
            const active = state.variant.context === c;
            return (
              <tr key={c} className={cn("border-t", active && "bg-muted/40")}>
                <th scope="row" className="px-3 py-1.5 align-middle font-medium">
                  <Button variant="ghost" size="sm" aria-pressed={active} onClick={() => pick(c)} className="-ml-2 h-auto px-2 py-1 text-left whitespace-normal">
                    {CONTEXT_INFO[c].label}
                  </Button>
                </th>
                <td className="px-3 py-1.5 font-mono text-xs">{o.otherThread ? "other" : "caller’s"}</td>
                <td className="px-3 py-1.5">{o.insideCallersTx ? "Yes" : "No"}</td>
                <td className={cn("px-3 py-1.5", o.callerSees === "throws" && "text-flow-failure")}>
                  {o.callerSees === "throws" ? "Exception" : o.callerSees === "no-caller" ? "No caller" : "Normal return"}
                </td>
                <td className={cn("px-3 py-1.5", o.orderSaved === false && "text-flow-failure", o.orderSaved && "text-flow-success")}>
                  {o.orderSaved === null ? "-" : o.orderSaved ? "Saved" : "Rolled back"}
                  {failsButSaved(o) && <span className="block text-[11px] text-flow-side">but the caller saw a failure</span>}
                </td>
                <td className="px-3 py-1.5 text-xs" title={SINK_LABEL[o.sink]}>
                  {SHORT_SINK[o.sink]}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
