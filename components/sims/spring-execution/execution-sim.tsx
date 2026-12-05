"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import {
  CONTEXTS,
  CONTEXT_INFO,
  OBSERVES,
  SINK_LABEL,
  run,
  selfInvocationApplies,
  type Inputs,
  type Observe,
  type Step,
  type TxState,
} from "@/lib/sim/spring-execution";
import { cn } from "@/lib/utils";
import { useExec } from "./store";

const TX_LABEL: Record<TxState, string> = { none: "no tx", open: "tx open", committed: "committed", "rolled-back": "rolled back" };
const TX_CLASS: Record<TxState, string> = {
  none: "border-border text-muted-foreground",
  open: "border-flow-primary/60 text-flow-primary",
  committed: "border-flow-success/60 text-flow-success",
  "rolled-back": "border-flow-failure/60 text-flow-failure",
};
const TONE_CLASS = {
  neutral: "border-border",
  ok: "border-flow-success/60 bg-flow-success/10",
  fail: "border-flow-failure/60 bg-flow-failure/10",
  side: "border-flow-side/60 bg-flow-side/10",
} as const;

const OBSERVE_LABEL: Record<Observe, string> = { ignore: "Ignores it", handle: ".exceptionally()", get: "future.get()" };

function StepRow({ step, workThread, callerThread }: { step: Step; workThread: string; callerThread: string }) {
  const worker = step.lane === "worker";
  return (
    <li
      className={cn(
        "rounded-lg border px-2 py-1.5 text-[13px] leading-5 text-pretty transition-colors motion-reduce:transition-none",
        TONE_CLASS[step.tone],
        worker && "ml-6",
      )}
    >
      {/* Thread and transaction state ride inline, so the text gets the full width of the row. */}
      <span className={cn("float-right ml-2 mt-0.5 rounded-full border px-1.5 font-mono text-[10px] leading-4", TX_CLASS[step.tx])}>{TX_LABEL[step.tx]}</span>
      <span className="mr-1.5 rounded bg-muted px-1 font-mono text-[10px] leading-4 text-muted-foreground">{worker ? workThread : callerThread}</span>
      {step.text}
    </li>
  );
}

function Fact({ label, value, tone }: { label: string; value: string; tone?: "ok" | "fail" | "side" }) {
  return (
    <div className="min-w-0">
      <dt className="font-mono text-[10px] tracking-wide text-muted-foreground uppercase">{label}</dt>
      <dd className={cn("text-[13px] leading-5 font-medium text-pretty", tone === "ok" && "text-flow-success", tone === "fail" && "text-flow-failure", tone === "side" && "text-flow-side")}>
        {value}
      </dd>
    </div>
  );
}

/** One failing piece of work run from each Spring context: its thread, transaction and where the exception lands. */
export function ExecutionSim() {
  const store = useExec();
  const { state, dispatch, simRef } = store;
  const inputs = state.variant;
  const o = run(inputs);
  const player = useFramePlayer(store, o.steps.length, 1500);
  const set = (patch: Partial<Inputs>) => dispatch({ type: "setVariant", variant: { ...inputs, ...patch } });
  const shown = o.steps.slice(0, player.step);
  const selfOk = selfInvocationApplies(inputs.context);
  const done = player.step >= o.steps.length;

  return (
    <SimFrame
      ref={simRef}
      label="One failing job, many contexts"
      meta={CONTEXT_INFO[inputs.context].label}
      controls={
        <>
          <div className="grid grid-cols-2 gap-3">
            <OptionPicker
              label="Where the work runs"
              options={CONTEXTS.map((c) => ({ value: c, label: CONTEXT_INFO[c].label }))}
              value={inputs.context}
              onChange={(context) => set({ context })}
            />
            <OptionPicker
              label="The work"
              options={[
                { value: "fails", label: "Throws" },
                { value: "works", label: "Succeeds" },
              ]}
              value={inputs.fails ? "fails" : "works"}
              onChange={(v) => set({ fails: v === "fails" })}
            />
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-3 empty:hidden">
            {/* Only the choices that matter for this context are shown. */}
            {selfOk && (
              <OptionPicker
                label="Called"
                options={[
                  { value: "proxy", label: "From another bean" },
                  { value: "self", label: "this.method()" },
                ]}
                value={inputs.selfInvocation ? "self" : "proxy"}
                onChange={(v) => set({ selfInvocation: v === "self" })}
              />
            )}
            {inputs.context === "async-future" && !inputs.selfInvocation && (
              <OptionPicker
                label="The caller's future"
                options={OBSERVES.map((v) => ({ value: v, label: OBSERVE_LABEL[v] }))}
                value={inputs.observe}
                onChange={(observe) => set({ observe })}
              />
            )}
          </div>
          <StepPlayer player={player} label="Step" />
        </>
      }
      footnote={
        selfOk
          ? undefined
          : "The framework itself invokes this work, so there is no call you could make on this, and no future to watch."
      }
    >
      <p className="mt-2 rounded bg-muted px-2 py-1 font-mono text-[11px] leading-4 break-words">{CONTEXT_INFO[inputs.context].snippet}</p>

      <ol className="mt-3 min-h-[9.5rem] space-y-1.5" aria-label="What happens, in order">
        {shown.map((s, i) => (
          <StepRow key={i} step={s} workThread={o.workThread} callerThread="http-nio-8080-exec-3" />
        ))}
      </ol>

      <dl className={cn("mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-lg border px-2.5 py-2 transition-opacity motion-reduce:transition-none", !done && "opacity-40")} aria-live="polite">
        <Fact label="Runs on" value={o.workThread} tone={o.otherThread ? "side" : undefined} />
        <Fact label="Joins the caller’s tx" value={o.insideCallersTx ? "Yes" : o.callerSees === "no-caller" ? "No caller at all" : "No"} />
        <Fact
          label="Caller sees"
          value={o.callerSees === "throws" ? "The exception" : o.callerSees === "no-caller" ? "Nothing: there is no caller" : "A normal return"}
          tone={o.callerSees === "throws" ? "fail" : undefined}
        />
        <Fact
          label="Order row"
          value={o.orderSaved === null ? "Not applicable" : o.orderSaved ? "Saved (committed)" : "Rolled back"}
          tone={o.orderSaved === null ? undefined : o.orderSaved ? "ok" : "fail"}
        />
        <div className="col-span-2 border-t pt-1.5">
          <dt className="font-mono text-[10px] tracking-wide text-muted-foreground uppercase">Exception lands in</dt>
          <dd className="text-[13px] leading-5 font-medium text-pretty">{SINK_LABEL[o.sink]}</dd>
          <dd className="mt-1 text-xs leading-4 text-muted-foreground text-pretty">{o.summary}</dd>
        </div>
      </dl>
    </SimFrame>
  );
}
