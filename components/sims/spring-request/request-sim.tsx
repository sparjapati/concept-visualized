"use client";

import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import {
  ADVICE_MODES,
  FAULTS,
  FAULT_INFO,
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
  none: "None",
  specific: "Specific handlers",
  catchall: "+ catch-all",
};

const STATUS_LABEL: Record<HookStatus, string> = {
  pending: "",
  ok: "ran",
  failed: "threw",
  stopped: "stopped",
  handled: "handled",
  skipped: "skipped",
};


const BOX_LABEL: Record<HookId, string> = {
  logIn: "Logging filter, before",
  security: "Spring Security filters",
  dispatch: "HandlerMapping",
  preA: "A.preHandle",
  preB: "B.preHandle",
  args: "Body + @Valid",
  controller: "Controller",
  service: "Service → DB",
  resolver: "Resolvers",
  render: "Converters",
  post: "postHandle B→A",
  after: "afterCompletion B→A",
  logOut: "Logging filter, after",
  errorPage: "/error page",
};

const BOX: Record<HookStatus, string> = {
  pending: "border-border",
  ok: "border-flow-success/70 bg-flow-success/10",
  failed: "border-flow-failure/70 bg-flow-failure/15",
  stopped: "border-flow-failure/70 bg-flow-failure/15",
  handled: "border-flow-side/70 bg-flow-side/15",
  skipped: "border-dashed border-muted-foreground/30 text-muted-foreground",
};

/** A labelled container: Tomcat, the filter chain, DispatcherServlet. */
function Layer({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className={cn("rounded-lg border border-dashed border-foreground/25 p-1.5", className)}>
      <p className="mb-1 font-mono text-[10px] leading-3 tracking-wider text-muted-foreground uppercase">{label}</p>
      <div className="space-y-1">{children}</div>
    </div>
  );
}

/** A row of component boxes, in the order the request meets them. */
function Row({ children }: { children: React.ReactNode }) {
  return (
    <div role="list" className="flex gap-1">
      {children}
    </div>
  );
}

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

  const box = (hook: HookId) => {
    const status = statusOf(hook);
    const current = !done && latest?.hook === hook;
    return (
      <div
        key={hook}
        role="listitem"
        aria-label={`${HOOK_LABELS[hook]}: ${STATUS_LABEL[status] || "not reached yet"}`}
        aria-current={current ? "step" : undefined}
        className={cn(
          "flex min-h-8 min-w-0 flex-1 items-center justify-between gap-1 rounded-md border px-1.5 py-0.5 transition-colors motion-reduce:transition-none",
          BOX[status],
          current && "ring-2 ring-foreground",
        )}
      >
        <span className="text-[11px] leading-3.5 text-pretty">{BOX_LABEL[hook]}</span>
        {STATUS_LABEL[status] && <span className="shrink-0 font-mono text-[9px] leading-3 text-muted-foreground">{STATUS_LABEL[status]}</span>}
      </div>
    );
  };

  return (
    <SimFrame
      ref={simRef}
      label="One request, one failure"
      meta={done ? `HTTP ${run.status}` : `step ${player.step} of ${total}`}
      controls={
        <>
          <div className="grid grid-cols-2 gap-3">
            <OptionPicker
              label="Inject a failure"
              options={FAULTS.map((f) => ({ value: f, label: FAULT_LABELS[f] }))}
              value={state.fault}
              onChange={(fault) => dispatch({ type: "set", fault })}
            />
            <OptionPicker
              label="@ControllerAdvice"
              dropdown
              options={ADVICE_MODES.map((a) => ({ value: a, label: ADVICE_LABELS[a] }))}
              value={state.advice}
              onChange={(advice) => dispatch({ type: "set", advice })}
            />
          </div>
          <StepPlayer player={player} label="Step" />
        </>
      }
      footnote={
        <Legend
          items={[
            { label: "ran", colour: "var(--flow-success)", shape: "square" },
            { label: "threw or stopped", colour: "var(--flow-failure)", shape: "square" },
            { label: "handled the error", colour: "var(--flow-side)", shape: "square" },
            { label: "skipped", colour: "var(--muted-foreground)", shape: "ring" },
          ]}
        />
      }
    >
      <p className="mt-2 text-xs text-muted-foreground text-pretty">{FAULT_INFO[state.fault].summary}</p>
      <Layer label="Tomcat" className="mt-2">
        <Layer label="Servlet filter chain">
          <Row>{box("logIn")}{box("security")}</Row>
          <Layer label="DispatcherServlet">
            <Row>{box("dispatch")}{box("preA")}{box("preB")}</Row>
            <Row>{box("args")}{box("controller")}{box("service")}</Row>
            <Row>{box("resolver")}{box("render")}</Row>
            <Row>{box("post")}{box("after")}</Row>
          </Layer>
          <Row>{box("logOut")}</Row>
        </Layer>
        <Row>{box("errorPage")}</Row>
      </Layer>

      <p className="mt-2 min-h-8 text-xs leading-4 text-pretty" aria-live="polite">
        {done ? run.caption : (latest?.text ?? "Press Next or Play to follow the request in.")}
      </p>

      {done && (
        <div className={cn("mt-2 rounded-lg border px-2.5 py-2", statusTone(run.status))}>
          <p className="text-sm font-medium">
            HTTP {run.status}, by {run.respondedBy}
          </p>
          <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] leading-4">
            {[
              ["@ControllerAdvice", run.adviceRan ? "ran" : "didn’t run"],
              ["postHandle", run.postHandleRan ? "ran" : "skipped"],
              [
                "afterCompletion",
                run.afterCompletionBy.length
                  ? `${run.afterCompletionBy.join(", ")}${run.afterCompletionEx ? ` (ex = ${run.afterCompletionEx})` : ""}`
                  : "nobody",
              ],
              ["Transaction", run.transaction],
            ].map(([term, value]) => (
              <div key={term} className="min-w-0">
                <dt className="text-muted-foreground">{term}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </SimFrame>
  );
}
