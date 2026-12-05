"use client";

import { useId } from "react";
import { ArrowDown, ArrowUp, Circle } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Switch } from "@/components/ui/switch";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import {
  BATCH_SIZE,
  LANES,
  MAX_AUTHORS,
  MIN_AUTHORS,
  OPS,
  normalise,
  traceOf,
  type Config,
  type CtxState,
  type Fix,
  type IdStrategy,
  type Op,
  type Tone,
} from "@/lib/sim/jpa-stack";
import { cn } from "@/lib/utils";
import { useStack } from "./store";

const OP_LABEL: Record<Op, string> = {
  find: "findById(1)",
  save: "save(new user)",
  merge: "save(user with id)",
  dirty: "change a field",
  lazy: "findAll + lazy books",
};

const FIX: { value: Fix; label: string }[] = [
  { value: "none", label: "None" },
  { value: "join-fetch", label: "join fetch" },
  { value: "batch", label: `@BatchSize(${BATCH_SIZE})` },
];
const ID: { value: IdStrategy; label: string }[] = [
  { value: "identity", label: "IDENTITY" },
  { value: "sequence", label: "SEQUENCE" },
];

const ACTIVE: Record<Tone, string> = {
  primary: "border-flow-primary bg-flow-primary/15",
  success: "border-flow-success bg-flow-success/15",
  failure: "border-flow-failure bg-flow-failure/15",
  side: "border-flow-side bg-flow-side/15",
};
const CARD: Record<Tone, string> = {
  primary: "border-flow-primary/50 bg-flow-primary/10",
  success: "border-flow-success/50 bg-flow-success/10",
  failure: "border-flow-failure/50 bg-flow-failure/10",
  side: "border-flow-side/50 bg-flow-side/10",
};
const CTX: Record<CtxState, string> = {
  managed: "border-flow-primary/60 bg-flow-primary/10",
  new: "border-flow-side/60 bg-flow-side/10",
  dirty: "border-flow-side/60 bg-flow-side/10",
  proxy: "border-dashed border-border text-muted-foreground",
  loaded: "border-flow-success/60 bg-flow-success/10",
  detached: "border-flow-failure/50 text-muted-foreground line-through",
};

function ToggleRow({ id, label, hint, checked, disabled, onChange }: { id: string; label: string; hint?: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="flex items-start gap-2 text-sm">
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} className="mt-0.5" />
      <label htmlFor={id} className={cn("leading-5", disabled && "text-muted-foreground")}>
        {label}
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </label>
    </div>
  );
}

/** One repository call traced down the stack: toggle the transaction, the cache and the fetch plan, and watch the SQL change. */
export function StackSim() {
  const store = useStack();
  const { state, dispatch, simRef } = store;
  const trace = traceOf(state.variant);
  const player = useFramePlayer(store, trace.frames.length - 1, 1300);
  const f = trace.frames[player.step];
  const c = trace.config;
  const ids = useId();
  const set = (patch: Partial<Config>) => dispatch({ type: "setVariant", variant: { ...state.variant, ...patch } });
  const sharedSession = c.transactional || c.osiv;
  const sqlSoFar = trace.frames.slice(0, player.step + 1).filter((x) => x.sql).length;
  const cacheLabel = c.op === "lazy" ? "Books already loaded in this session" : "User#1 already in the persistence context";
  const notes = normalise(state.variant).notes;

  return (
    <SimFrame
      ref={simRef}
      label="One call, down the stack"
      meta={`${sqlSoFar} of ${trace.metrics.sqlCount} SQL`}
      controls={
        <>
          <OptionPicker label="Your code calls" options={OPS.map((o) => ({ value: o, label: OP_LABEL[o] }))} value={c.op} onChange={(op) => set({ op })} />
          <div className="space-y-2.5">
            <ToggleRow id={`${ids}-tx`} label="Service method is @Transactional" checked={c.transactional} onChange={(transactional) => set({ transactional })} />
            <ToggleRow id={`${ids}-osiv`} label="Open-in-view" hint="spring.jpa.open-in-view, on by default" checked={c.osiv} onChange={(osiv) => set({ osiv })} />
            {c.op !== "save" && (
              <ToggleRow id={`${ids}-cache`} label={cacheLabel} hint={sharedSession ? undefined : "needs @Transactional or open-in-view"} checked={c.cached} disabled={!sharedSession} onChange={(cached) => set({ cached })} />
            )}
          </div>
          {c.op === "save" && <OptionPicker label="Id generation" options={ID} value={c.idStrategy} onChange={(idStrategy) => set({ idStrategy })} />}
          {c.op === "lazy" && (
            <>
              <OptionPicker label="Fetch plan" options={FIX} value={c.fix} onChange={(fix) => set({ fix })} />
              <div className="flex items-center gap-3 text-sm">
                <span id={`${ids}-n`} className="shrink-0 font-medium">
                  Authors
                </span>
                <Slider aria-labelledby={`${ids}-n`} aria-valuetext={`${c.authors} authors`} className="min-w-16 flex-1" min={MIN_AUTHORS} max={MAX_AUTHORS} step={1} value={c.authors} onValueChange={(v) => set({ authors: singleValue(v) })} />
                <span className="w-6 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
                  {c.authors}
                </span>
              </div>
            </>
          )}
        </>
      }
      footnote={notes[0] ?? "Blue: the call moving down or back up. Green: answered or committed. Orange: queued or deferred. Red: a cost or a failure."}
    >
      <ol className="mt-3 space-y-1">
        {LANES.map((lane) => {
          const active = lane.id === f.lane;
          const Icon = f.dir === "down" ? ArrowDown : f.dir === "up" ? ArrowUp : Circle;
          return (
            <li
              key={lane.id}
              aria-current={active ? "step" : undefined}
              className={cn("flex items-center gap-2 rounded-md border px-2 py-1 transition-colors motion-reduce:transition-none", active ? ACTIVE[f.tone] : "border-border text-muted-foreground")}
            >
              <span className="w-28 shrink-0 text-xs leading-4 font-medium">{lane.label}</span>
              <span className="min-w-0 flex-1 truncate text-[10px] leading-4">{lane.sub}</span>
              {active && <Icon aria-hidden className="size-3.5 shrink-0" />}
            </li>
          );
        })}
      </ol>

      <div className={cn("mt-2 rounded-lg border px-2.5 py-2", CARD[f.tone])} aria-live="polite">
        <p className="text-sm font-medium">{f.title}</p>
        <p className="mt-0.5 min-h-[3.75rem] text-xs leading-5 text-pretty">{f.detail}</p>
      </div>

      <pre className="mt-2 min-h-[2.75rem] overflow-x-auto rounded-md border bg-muted/40 px-2 py-1.5 font-mono text-[11px] leading-4 whitespace-pre-wrap break-words">
        {f.sql ?? "-- no SQL at this step"}
      </pre>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
        <span className={cn("rounded border px-1.5 py-0.5", f.sessionOpen ? "border-flow-primary/60 bg-flow-primary/10" : "border-border text-muted-foreground")}>session {f.sessionOpen ? "open" : "closed"}</span>
        <span className={cn("rounded border px-1.5 py-0.5", f.connHeld ? "border-flow-side/60 bg-flow-side/10" : "border-border text-muted-foreground")}>connection {f.connHeld ? "borrowed" : "in the pool"}</span>
        {f.ctx.length === 0 ? (
          <span className="text-muted-foreground">context empty</span>
        ) : (
          f.ctx.map((e) => (
            <span key={e.label} className={cn("rounded border px-1.5 py-0.5 font-mono", CTX[e.state])}>
              {e.label}
            </span>
          ))
        )}
      </div>

      <div className="mt-2">
        <StepPlayer player={player} label="Step" />
      </div>

      <div className={cn("mt-2 rounded-lg border px-2.5 py-2", trace.outcome.kind === "ok" ? "border-flow-success/50 bg-flow-success/10" : "border-flow-failure/50 bg-flow-failure/10")}>
        <p className="text-sm font-medium">{trace.outcome.title}</p>
        <p className="text-xs leading-5 text-pretty">{trace.outcome.detail}</p>
        <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
          {trace.metrics.sqlCount} SQL · {trace.metrics.connectionBorrows} connection borrow{trace.metrics.connectionBorrows === 1 ? "" : "s"} · held for {trace.metrics.connectionHeldFrames} of {trace.frames.length} steps
        </p>
      </div>
    </SimFrame>
  );
}
