"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import {
  ADVICE_MODES,
  FAULTS,
  FAULT_INFO,
  HOOKS,
  HOOK_LABELS,
  runRequest,
  type AdviceMode,
  type Fault,
  type HookId,
  type HookStatus,
} from "@/lib/sim/spring-request";
import { cn } from "@/lib/utils";
import { useRequest } from "./store";

export const FAULT_LABELS: Record<Fault, string> = {
  none: "No fault",
  "bad-token": "Bad token",
  "wrong-role": "Wrong role",
  "filter-bug": "Filter bug",
  "no-route": "No such route",
  "interceptor-no": "Interceptor says no",
  "bad-json": "Bad JSON",
  "invalid-field": "Invalid field",
  "status-exception": "ResponseStatusException",
  "not-found": "Not found",
  "service-bug": "Service bug",
  "db-conflict": "DB conflict",
};

export const ADVICE_LABELS: Record<AdviceMode, string> = {
  none: "No advice",
  specific: "Specific handlers",
  catchall: "Plus catch-all Exception",
};

const STATUS_LABEL: Record<HookStatus, string> = {
  pending: "",
  ok: "ran",
  failed: "threw",
  stopped: "stopped",
  handled: "handled",
  skipped: "skipped",
};

const DOT: Record<HookStatus, string> = {
  pending: "border border-border bg-transparent",
  ok: "bg-flow-success",
  failed: "bg-flow-failure",
  stopped: "bg-flow-failure",
  handled: "bg-flow-side",
  skipped: "bg-muted-foreground/30",
};

const LAYER: Record<HookId, string> = {
  logIn: "filter",
  security: "filter",
  dispatch: "MVC",
  preA: "MVC",
  preB: "MVC",
  args: "MVC",
  controller: "app",
  service: "app",
  resolver: "MVC",
  render: "MVC",
  post: "MVC",
  after: "MVC",
  logOut: "filter",
  errorPage: "Tomcat",
};

function statusTone(status: number): string {
  if (status >= 500) return "border-flow-failure/50 bg-flow-failure/10";
  if (status >= 400) return "border-flow-side/50 bg-flow-side/10";
  return "border-flow-success/50 bg-flow-success/10";
}

/** One request, one injected failure: which layers ran, who answered, and which hooks were skipped. */
export function RequestSim() {
  const { state, dispatch, simRef } = useRequest();
  const run = runRequest(state.fault, state.advice);
  const total = run.steps.length;
  const player = useStepPlayer(total, { sequence: `${state.fault}|${state.advice}`, target: simRef, intervalMs: 800 });
  const done = player.step >= total;
  const seen = run.steps.slice(0, player.step);
  const latest = seen.at(-1);

  const statusOf = (hook: HookId): HookStatus => {
    if (done) return run.hooks[hook].status;
    const last = [...seen].reverse().find((s) => s.hook === hook);
    return last ? last.outcome : "pending";
  };

  return (
    <SimFrame
      ref={simRef}
      label="One request, one failure"
      meta={done ? `HTTP ${run.status}` : `step ${player.step} of ${total}`}
      controls={
        <>
          <OptionPicker
            label="Inject a failure"
            options={FAULTS.map((f) => ({ value: f, label: FAULT_LABELS[f] }))}
            value={state.fault}
            onChange={(fault) => dispatch({ type: "set", fault })}
          />
          <OptionPicker
            label="@ControllerAdvice in the app"
            options={ADVICE_MODES.map((a) => ({ value: a, label: ADVICE_LABELS[a] }))}
            value={state.advice}
            onChange={(advice) => dispatch({ type: "set", advice })}
          />
          <StepPlayer player={player} label="Step" />
        </>
      }
      footnote="Green ran, red threw or stopped the chain, orange handled the error, grey was skipped. Filter, MVC and app are the layer each hook belongs to."
    >
      <p className="mt-2 text-xs text-muted-foreground text-pretty">{FAULT_INFO[state.fault].summary}</p>
      <ol className="mt-2 space-y-px" aria-label="Pipeline hooks in order">
        {HOOKS.map((hook) => {
          const status = statusOf(hook);
          const current = !done && latest?.hook === hook;
          return (
            <li
              key={hook}
              className={cn(
                "flex items-center gap-2 rounded px-1.5 py-[3px] text-xs transition-colors motion-reduce:transition-none",
                current && "bg-muted",
                status === "skipped" && "text-muted-foreground",
              )}
            >
              <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", DOT[status])} />
              <span className="w-12 shrink-0 font-mono text-[10px] text-muted-foreground">{LAYER[hook]}</span>
              <span className="min-w-0 flex-1 truncate">{HOOK_LABELS[hook]}</span>
              <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{STATUS_LABEL[status]}</span>
            </li>
          );
        })}
      </ol>

      <p className="mt-2 min-h-8 text-xs leading-4 text-pretty" aria-live="polite">
        {done ? run.caption : (latest?.text ?? "Press Next or Play to follow the request in.")}
      </p>

      {done && (
        <div className={cn("mt-2 rounded-lg border px-2.5 py-2", statusTone(run.status))}>
          <p className="text-sm font-medium">
            HTTP {run.status}, by {run.respondedBy}
          </p>
          <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] leading-4">
            <dt className="text-muted-foreground">@ControllerAdvice ran</dt>
            <dd>{run.adviceRan ? "yes" : "no"}</dd>
            <dt className="text-muted-foreground">postHandle ran</dt>
            <dd>{run.postHandleRan ? "yes" : "no"}</dd>
            <dt className="text-muted-foreground">afterCompletion ran for</dt>
            <dd>{run.afterCompletionBy.length ? `${run.afterCompletionBy.join(", ")}${run.afterCompletionEx ? ` (ex = ${run.afterCompletionEx})` : ""}` : "nobody"}</dd>
            <dt className="text-muted-foreground">Transaction</dt>
            <dd>{run.transaction}</dd>
          </dl>
        </div>
      )}
    </SimFrame>
  );
}
