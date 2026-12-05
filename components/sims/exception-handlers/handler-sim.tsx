"use client";

import { useId } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { Switch } from "@/components/ui/switch";
import {
  HIERARCHY,
  LOCALS,
  PROFILES,
  THROWN,
  WHERES,
  resolve,
  type Advice,
  type AdviceOrder,
  type AdviceProfile,
  type ThrownName,
  type Verdict,
  type Where,
} from "@/lib/sim/exception-handlers";
import { cn } from "@/lib/utils";
import { LOCAL_LABELS, ORDER_LABELS, PROFILE_LABELS, WHERE_LABELS } from "./labels";
import { useHandlers } from "./store";

const DOT: Record<Verdict, string> = {
  asked: "bg-flow-primary",
  match: "bg-flow-side",
  miss: "border border-border bg-transparent",
  skip: "bg-muted-foreground/30",
  end: "bg-flow-failure",
};
const VERDICT_LABEL: Record<Verdict, string> = { asked: "asked", match: "matched", miss: "no match", skip: "skipped", end: "ends here" };

export function statusTone(status: number | null): string {
  if (status === null) return "border-border bg-muted/40";
  if (status >= 500) return "border-flow-failure/50 bg-flow-failure/10";
  if (status >= 400) return "border-flow-side/50 bg-flow-side/10";
  return "border-flow-success/50 bg-flow-success/10";
}

export const WRITER_LABEL = {
  handler: "your @ExceptionHandler",
  "error-page": "/error (BasicErrorController)",
  security: "a Spring Security handler",
  nobody: "nobody",
} as const;

function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void }) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={id} className="block text-xs font-medium">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="h-8 w-full rounded-lg border bg-background px-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function AdviceRow({ name, advice, onChange }: { name: string; advice: Advice; onChange: (patch: Partial<Advice>) => void }) {
  const rehId = useId();
  const present = advice.profile !== "off";
  return (
    <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] items-end gap-2">
      <Select<AdviceProfile>
        label={`${name}: handles`}
        value={advice.profile}
        options={PROFILES.map((p) => ({ value: p, label: PROFILE_LABELS[p] }))}
        onChange={(profile) => onChange({ profile })}
      />
      <Select<string>
        label={`${name}: order`}
        value={String(advice.order)}
        options={["1", "2", "none"].map((o) => ({ value: o, label: ORDER_LABELS[o] }))}
        onChange={(o) => onChange({ order: (o === "none" ? "none" : Number(o)) as AdviceOrder })}
      />
      <div className="flex h-8 items-center gap-1.5">
        <Switch id={rehId} size="sm" checked={advice.reh && present} disabled={!present} onCheckedChange={(reh) => onChange({ reh })} aria-label={`${name} extends ResponseEntityExceptionHandler`} />
        <label htmlFor={rehId} className="text-[11px] leading-3 text-muted-foreground">
          extends
          <br />
          REH
        </label>
      </div>
    </div>
  );
}

/** The thrown exception, where it was thrown, and the app's handlers: step through who is asked and who wins. */
export function HandlerSim() {
  const { state, dispatch, simRef } = useHandlers();
  const wrapId = useId();
  const run = resolve(state);
  const total = run.steps.length;
  const player = useStepPlayer(total, { sequence: JSON.stringify(state), target: simRef, intervalMs: 1100, initialStep: 0 });
  const done = player.step >= total;
  const shown = Math.max(player.step, 1);
  const current = run.steps[shown - 1];
  const inChain = state.where === "controller" || state.where === "preauthorize";

  return (
    <SimFrame
      ref={simRef}
      label="Who answers this exception?"
      meta={done ? (run.status === null ? "no response" : `HTTP ${run.status}`) : `step ${player.step} of ${total}`}
      controls={
        <>
          <div className="grid grid-cols-2 gap-2">
            <Select<ThrownName>
              label="Exception thrown"
              value={state.thrown}
              options={THROWN.map((t) => ({ value: t, label: t }))}
              onChange={(thrown) => dispatch({ type: "set", patch: { thrown } })}
            />
            <Select<Where>
              label="Thrown from"
              value={state.where}
              options={WHERES.map((w) => ({ value: w, label: WHERE_LABELS[w] }))}
              onChange={(where) => dispatch({ type: "set", patch: { where } })}
            />
          </div>
          <div className="flex items-center gap-2">
            <Switch id={wrapId} size="sm" checked={state.wrapped} onCheckedChange={(wrapped) => dispatch({ type: "set", patch: { wrapped } })} />
            <label htmlFor={wrapId} className="text-xs">
              Arrives wrapped as the cause of a <code className="font-mono text-[11px]">RuntimeException</code>
            </label>
          </div>
          <OptionPicker
            label="Local @ExceptionHandler in the controller"
            options={LOCALS.map((l) => ({ value: l, label: LOCAL_LABELS[l] }))}
            value={state.local}
            onChange={(local) => dispatch({ type: "set", patch: { local } })}
          />
          <AdviceRow name="Advice A" advice={state.a} onChange={(patch) => dispatch({ type: "advice", slot: "a", patch })} />
          <AdviceRow name="Advice B" advice={state.b} onChange={(patch) => dispatch({ type: "advice", slot: "b", patch })} />
          <StepPlayer player={player} label="Step" />
        </>
      }
      footnote="Orange: a handler was found. Blue: asked. Grey: skipped. Red: the chain ends at the container. Distances count steps up the exception's class hierarchy."
    >
      {state.where === "preauthorize" && state.thrown !== "AccessDeniedException" && (
        <p className="mt-2 text-xs text-muted-foreground">@PreAuthorize can only throw AccessDeniedException, so that is what is thrown.</p>
      )}
      <p className="mt-2 font-mono text-[11px] text-muted-foreground" aria-label="Class hierarchy of the exception">
        {state.wrapped && inChain ? "RuntimeException (wrapper), cause: " : ""}
        {HIERARCHY[run.effective].join(" → ")}
      </p>
      <ol className="mt-2 space-y-px" aria-label="Resolver chain, in the order Spring asks">
        {run.steps.map((s, i) => {
          const visible = i < player.step;
          const isCurrent = !done && i === player.step - 1;
          return (
            <li
              key={`${i}-${s.actor}`}
              className={cn(
                "flex items-center gap-2 rounded px-1.5 py-[3px] text-xs transition-colors motion-reduce:transition-none",
                isCurrent && "bg-muted",
                !visible && "opacity-40",
              )}
            >
              <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", visible ? DOT[s.verdict] : "border border-border")} />
              <span className="min-w-0 flex-1 truncate">{s.actor}</span>
              <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{visible ? VERDICT_LABEL[s.verdict] : ""}</span>
            </li>
          );
        })}
      </ol>

      <div className="mt-2 min-h-[4.5rem] text-xs leading-4 text-pretty" aria-live="polite">
        {player.step === 0 ? (
          <p>Press Next or Play to follow the exception through the chain.</p>
        ) : (
          <>
            <p>{current.text}</p>
            {current.candidates.length > 0 && (
              <ul className="mt-1 flex flex-wrap gap-1" aria-label="Handlers that fit, by class distance">
                {current.candidates.map((c) => (
                  <li key={c.declared} className={cn("rounded border px-1.5 py-0.5 font-mono text-[10px]", c.winner ? "border-flow-side bg-flow-side/10" : "text-muted-foreground")}>
                    {c.declared} d={c.distance}
                    {c.inherited ? " (REH)" : ""}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      {done && (
        <div className={cn("mt-2 rounded-lg border px-2.5 py-2", statusTone(run.status))}>
          <p className="text-sm font-medium">{run.status === null ? "No HTTP response from this failure" : `HTTP ${run.status}, decided by ${run.decidedBy}`}</p>
          <p className="mt-0.5 text-[11px] leading-4">Body written by: {WRITER_LABEL[run.writer]}</p>
          <p className="mt-1 text-[11px] leading-4 text-muted-foreground text-pretty">{run.why}</p>
        </div>
      )}
    </SimFrame>
  );
}
