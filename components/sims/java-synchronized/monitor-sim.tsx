"use client";

import { RotateCcw, Recycle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import {
  LOCK_STATE_LABEL,
  MARK_TAG,
  SCENARIOS,
  availableMoves,
  canDeflate,
  objectLabel,
  type LockState,
  type Monitor,
  type Sim,
  type SimThread,
} from "@/lib/sim/java-synchronized";
import { cn } from "@/lib/utils";
import type { Variant } from "./state";
import { useSynchronized } from "./store";

const STEP_MS = 2000;
const LOCK_STATES: LockState[] = ["unlocked", "fast", "inflated"];

const SCENARIO_OPTIONS: { value: Variant; label: string }[] = [
  { value: "free", label: "Your moves" },
  ...SCENARIOS.map((s) => ({ value: s.id, label: s.label })),
];

/** Three threads and two objects' monitors: owner, hold count, entry set, wait set and the HotSpot lock state. */
export function MonitorSim() {
  const store = useSynchronized();
  const { state, dispatch, simRef } = store;
  const player = useFramePlayer(store, state.frames.length - 1, STEP_MS);
  const sim = state.frames[player.step];
  const actor = state.actor;
  const moves = availableMoves(sim, actor);

  const controls = (
    <>
      <div className="space-y-2">
        <OptionPicker
          label="Scenario"
          options={SCENARIO_OPTIONS}
          value={state.variant}
          onChange={(v) => dispatch({ type: "setVariant", variant: v, play: v !== "free" })}
        />
        <StepPlayer player={player} label={state.variant === "free" ? "Move" : "Step"} />
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Thread making the calls">
          <span className="mr-1 text-xs font-medium">Calls by</span>
          {sim.threads.map((t) => (
            <Button
              key={t.id}
              variant={actor === t.id ? "secondary" : "ghost"}
              size="xs"
              aria-pressed={actor === t.id}
              onClick={() => dispatch({ type: "setActor", actor: t.id })}
              className={cn(actor === t.id && "ring-1 ring-ring")}
            >
              <Chip index={t.id} />
              {t.name}
            </Button>
          ))}
          <Button variant="ghost" size="icon-xs" className="ml-auto" aria-label="Reset: nobody holds anything" onClick={() => dispatch({ type: "reset" })}>
            <RotateCcw aria-hidden />
          </Button>
        </div>
        <div className="flex min-h-6 flex-wrap gap-1">
          {moves.length === 0 ? (
            <span className="text-xs leading-6 text-muted-foreground">
              {sim.threads[actor].name} is {sim.threads[actor].state}: it can’t run code until it gets the monitor or is notified.
            </span>
          ) : (
            moves.map((m) => (
              <Button key={m.id} variant="outline" size="xs" onClick={() => dispatch({ type: "act", action: m.action })} className="font-mono">
                {m.label}
              </Button>
            ))
          )}
          {canDeflate(sim) && (
            <Button variant="outline" size="xs" onClick={() => dispatch({ type: "act", action: { type: "deflate" } })}>
              <Recycle aria-hidden />
              deflate idle monitor
            </Button>
          )}
        </div>
      </div>
    </>
  );

  return (
    <SimFrame
      ref={simRef}
      label="Monitors"
      meta={sim.world.id === "string" ? "one interned String" : "two lock objects"}
      controls={controls}
      footnote="Owner, holds, entry and wait sets are Java’s rules. The lock-state row and HotSpot line are an illustrative model of HotSpot’s lightweight locking (JDK 23+; brief spinning not shown). Where the JVM may pick any thread, the sim picks the longest waiter."
    >
      <div className={cn("mt-3 grid gap-2", sim.monitors.length > 1 && "grid-cols-2")}>
        {sim.monitors.map((m) => (
          <MonitorCard key={m.obj} sim={sim} monitor={m} />
        ))}
      </div>
      <ThreadTable sim={sim} />
      <Caption sim={sim} />
    </SimFrame>
  );
}

// ---------------------------------------------------------------------------------------------

function Chip({ index, className }: { index: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-flex size-3.5 shrink-0 items-center justify-center rounded-full font-mono text-[9px] leading-none text-white", className)}
      style={{ backgroundColor: entityColour(index) }}
    >
      {index + 1}
    </span>
  );
}

function Chips({ ids, empty, names }: { ids: number[]; empty: string; names: string[] }) {
  if (ids.length === 0) return <span className="text-muted-foreground">{empty}</span>;
  return (
    <span className="inline-flex gap-0.5 align-middle" aria-label={ids.map((i) => names[i]).join(", ")}>
      {ids.map((i) => (
        <Chip key={i} index={i} />
      ))}
    </span>
  );
}

function MonitorCard({ sim, monitor: m }: { sim: Sim; monitor: Monitor }) {
  const obj = sim.world.objects.find((o) => o.id === m.obj)!;
  const refs = sim.world.refs.filter((r) => r.obj === m.obj);
  const names = sim.threads.map((t) => t.name);
  return (
    <div className="min-w-0 rounded-lg border px-2.5 py-2 text-xs">
      <p className="truncate font-mono font-semibold">{obj.label}</p>
      <p className="mb-1 text-[10px] leading-3 text-muted-foreground">
        {refs.length > 1 ? `named by ${refs.map((r) => r.code.split(":")[0]).join(" and ")}` : obj.note}
      </p>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5">
        <dt className="text-muted-foreground">owner</dt>
        <dd>
          <Chips ids={m.owner === null ? [] : [m.owner]} empty="free" names={names} />
          {m.owner !== null && <span className="ml-1 font-mono">holds {m.holds}</span>}
        </dd>
        <dt className="text-muted-foreground">entry set</dt>
        <dd>
          <Chips ids={m.entry} empty="–" names={names} />
        </dd>
        <dt className="text-muted-foreground">wait set</dt>
        <dd>
          <Chips ids={m.waitSet} empty="–" names={names} />
        </dd>
      </dl>
      <div className="mt-1.5 flex flex-wrap gap-0.5" aria-label={`HotSpot lock state: ${LOCK_STATE_LABEL[m.lock]}, tag ${MARK_TAG[m.lock]}`}>
        {LOCK_STATES.map((s) => (
          <span
            key={s}
            className={cn(
              "rounded px-1 py-px font-mono text-[9.5px] leading-4",
              s === m.lock ? "bg-flow-primary text-white" : "bg-muted text-muted-foreground",
            )}
          >
            {s === "inflated" ? "monitor" : s === "fast" ? "fast" : "unlocked"} {MARK_TAG[s]}
          </span>
        ))}
      </div>
    </div>
  );
}

const STATE_TONE: Record<SimThread["state"], string> = {
  RUNNABLE: "text-flow-success",
  BLOCKED: "text-flow-failure",
  WAITING: "text-flow-side",
};

function where(sim: Sim, t: SimThread): string {
  if (t.state === "BLOCKED" && t.blockedOn)
    return `${t.reason === "relock" ? "re-locking" : "waiting to lock"} ${objectLabel(sim.world, t.blockedOn)}`;
  if (t.state === "WAITING" && t.waitingOn) return `in ${objectLabel(sim.world, t.waitingOn)}.wait()`;
  return t.held.length ? "running inside" : "running, no locks";
}

function ThreadTable({ sim }: { sim: Sim }) {
  return (
    <ul className="mt-2 divide-y rounded-lg border text-xs" aria-label="Threads">
      {sim.threads.map((t) => (
        <li key={t.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-2.5 py-1.5">
          <span className="inline-flex items-center gap-1 font-medium">
            <Chip index={t.id} />
            {t.name}
          </span>
          <span className={cn("font-mono text-[10.5px] font-semibold", STATE_TONE[t.state])}>{t.state}</span>
          <span className="text-muted-foreground">{where(sim, t)}</span>
          {t.held.length > 0 && <span className="font-mono">{t.held.map((o) => objectLabel(sim.world, o)).join(" › ")}</span>}
          <span className="ml-auto font-mono text-[10px] text-muted-foreground" title="HotSpot's per-thread lock stack (illustrative)">
            lock stack [{t.lockStack.map((o) => objectLabel(sim.world, o)).join(", ")}]
          </span>
        </li>
      ))}
    </ul>
  );
}

function Caption({ sim }: { sim: Sim }) {
  const e = sim.event;
  return (
    <div className="mt-2 space-y-1" aria-live="polite">
      <p className={cn("min-h-[54px] rounded-lg bg-muted px-2.5 py-1.5 text-xs leading-[18px]", e?.tone === "error" && "text-flow-failure")}>
        {e?.error && <strong className="mr-1">{e.error}.</strong>}
        {e?.text}
      </p>
      <p className="min-h-[34px] rounded-lg border border-dashed px-2.5 py-1 text-[11px] leading-4 text-muted-foreground">
        <span className="font-mono text-[10px] tracking-wider uppercase">HotSpot · </span>
        {e?.hotspot ?? "No change to the object header on this step."}
      </p>
    </div>
  );
}
