"use client";

import { useRef } from "react";
import { Dices, Minus, Pause, Play, Plus, RotateCcw, StepForward, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  LIMITS,
  MODES,
  WORK_STEPS,
  canRun,
  nextAction,
  type BufferConfig,
  type EventKind,
  type Mode,
  type SimState,
  type SimThread,
  type WaitSet,
} from "@/lib/sim/java-thread-coordination";
import { cn } from "@/lib/utils";
import { useBuffer } from "./store";

const STEP_MS = 700;

const MODE_LABELS: Record<Mode, string> = {
  if: "if",
  notify: "notify()",
  notifyAll: "notifyAll()",
  condition: "Condition",
  queue: "Queue",
};
const MODE_HINT: Record<Mode, string> = {
  if: "if + wait() + notifyAll()",
  notify: "while + wait() + notify()",
  notifyAll: "while + wait() + notifyAll()",
  condition: "ReentrantLock + notFull/notEmpty",
  queue: "ArrayBlockingQueue put/take",
};
/** The consumer's side of each mode; producers mirror it. */
const CODE: Record<Mode, string> = {
  if: "if (count == 0) wait()      // no re-check\ntake(); notifyAll()",
  notify: "while (count == 0) wait()\ntake(); notify()            // wakes any one",
  notifyAll: "while (count == 0) wait()\ntake(); notifyAll()         // wakes all",
  condition: "while (count == 0) notEmpty.await()\ntake(); notFull.signal()    // a producer",
  queue: "val item = queue.take()\n// the waiting is inside the queue",
};

const KIND_TONE: Record<EventKind, string> = {
  info: "bg-muted",
  wait: "bg-flow-side/10",
  wake: "bg-flow-primary/10",
  wasted: "bg-flow-side/15",
  error: "bg-flow-failure/15",
  stall: "bg-flow-failure/15",
};

/** Producers and consumers sharing a bounded buffer, under five ways of waiting. */
export function BufferSim() {
  const { state, dispatch, simRef } = useBuffer();
  const { sim, playing } = state;
  const last = useRef<number | null>(null);

  useSimClock(
    (now) => {
      if (last.current === null || now - last.current >= STEP_MS) {
        if (last.current !== null) dispatch({ type: "step" });
        last.current = now;
      }
    },
    { running: playing, target: simRef },
  );

  useStopOnLeave({
    running: playing,
    stop: () => dispatch({ type: "setPlaying", on: false }),
    resume: () => {
      last.current = null;
      dispatch({ type: "setPlaying", on: true });
    },
  });

  const setConfig = (patch: Partial<BufferConfig>) => dispatch({ type: "setConfig", config: { ...sim.config, ...patch } });
  const anyWaiting = sim.threads.some((t) => t.status === "waiting");
  const over = sim.outcome !== "running";

  const controls = (
    <>
      <OptionPicker
        label={`Mode: ${MODE_HINT[sim.mode]}`}
        options={MODES.map((m) => ({ value: m, label: MODE_LABELS[m] }))}
        value={sim.mode}
        onChange={(mode) => dispatch({ type: "setMode", mode })}
      />
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <Counter label="Producers" value={sim.config.producers} range={LIMITS.producers} onChange={(producers) => setConfig({ producers })} />
        <Counter label="Consumers" value={sim.config.consumers} range={LIMITS.consumers} onChange={(consumers) => setConfig({ consumers })} />
        <Counter label="Slots" value={sim.config.capacity} range={LIMITS.capacity} onChange={(capacity) => setConfig({ capacity })} />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            last.current = null;
            dispatch({ type: "setPlaying", on: !playing });
          }}
        >
          {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          {playing ? "Pause" : "Play"}
        </Button>
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "step" })} disabled={over}>
          <StepForward aria-hidden />
          Step
        </Button>
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "spurious" })} disabled={over || !anyWaiting}>
          <Zap aria-hidden />
          Spurious wakeup
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Replay this seed from the start" onClick={() => dispatch({ type: "reset" })}>
          <RotateCcw aria-hidden />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Try another seed (a different schedule)" onClick={() => dispatch({ type: "newSeed" })}>
          <Dices aria-hidden />
        </Button>
      </div>
    </>
  );

  return (
    <SimFrame
      ref={simRef}
      label="Bounded buffer"
      meta={`step ${sim.steps} · seed ${sim.seed}`}
      controls={controls}
      footnote={`Seeded scheduler: Step and Play run a random runnable thread; click a thread to run it yourself. Using an item takes ${WORK_STEPS.consumer} steps, making one ${WORK_STEPS.producer} (illustrative). notify() and signal() wake the longest waiter; the JLS leaves notify()'s choice arbitrary.`}
    >
      <pre className="mt-3 overflow-x-auto rounded-md bg-muted/50 px-2.5 py-1.5 font-mono text-[11px] leading-4">
        <span className="text-muted-foreground">{"// consumer side; producers mirror it\n"}</span>
        {CODE[sim.mode]}
      </pre>
      <BufferRow sim={sim} />
      <WaitSets sim={sim} />
      <Threads sim={sim} onPick={(id) => dispatch({ type: "step", pick: id })} />
      <dl className="mt-3 grid grid-cols-4 gap-1.5 text-center">
        <Stat label="consumed" value={sim.consumed} tone={sim.consumed > 0 ? "success" : undefined} />
        <Stat label="wakeups" value={sim.wakeups} />
        <Stat label="wasted" value={sim.wasted} tone={sim.wasted > 0 ? "side" : undefined} />
        <Stat
          label="state"
          value={sim.outcome === "running" ? "ok" : sim.outcome}
          tone={sim.outcome === "running" ? undefined : "failure"}
        />
      </dl>
      <p className={cn("mt-2 min-h-[4.5rem] rounded-lg px-2.5 py-2 text-xs leading-5", KIND_TONE[sim.event.kind])} aria-live="polite">
        {sim.event.text}
      </p>
      <Legend
        className="mt-2"
        items={[
          { label: "runnable / has the lock", colour: "var(--flow-primary)", shape: "square" },
          { label: "blocked on lock", colour: "var(--muted-foreground)", shape: "square" },
          { label: "waiting", colour: "var(--flow-side)", shape: "square" },
        ]}
      />
    </SimFrame>
  );
}

function Counter({
  label,
  value,
  range,
  onChange,
}: {
  label: string;
  value: number;
  range: readonly [number, number];
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex items-center gap-1 text-xs">
      <span className="font-medium">{label}</span>
      <Button variant="ghost" size="icon-xs" aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= range[0]} onClick={() => onChange(value - 1)}>
        <Minus aria-hidden />
      </Button>
      <span className="w-3 text-center font-mono tabular-nums" aria-live="polite">
        {value}
      </span>
      <Button variant="ghost" size="icon-xs" aria-label={`More ${label.toLowerCase()}`} disabled={value >= range[1]} onClick={() => onChange(value + 1)}>
        <Plus aria-hidden />
      </Button>
    </div>
  );
}

function BufferRow({ sim }: { sim: SimState }) {
  const slots = Array.from({ length: sim.config.capacity }, (_, i) => sim.buffer[i]);
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-1.5" role="img" aria-label={`Buffer: ${sim.buffer.length} of ${sim.config.capacity} slots full.`}>
        <span className="mr-1 font-mono text-[10px] tracking-wider text-muted-foreground uppercase">buffer</span>
        {slots.map((item, i) => (
          <span
            key={i}
            className={cn(
              "flex h-8 w-10 items-center justify-center rounded-md border font-mono text-xs",
              item !== undefined ? "border-flow-success/60 bg-flow-success/15" : "border-dashed text-muted-foreground",
            )}
          >
            {item !== undefined ? `#${item}` : "·"}
          </span>
        ))}
      </div>
      <span
        className={cn(
          "rounded-full border px-2.5 py-1 font-mono text-[11px]",
          sim.lockOwner ? "border-flow-primary/60 bg-flow-primary/10" : "text-muted-foreground",
        )}
      >
        {sim.mode === "queue" ? "queue's lock" : sim.mode === "condition" ? "lock" : "monitor"}: {sim.lockOwner ?? "free"}
      </span>
    </div>
  );
}

const SET_LABEL: Record<WaitSet, string> = { monitor: "wait set (one per monitor)", notFull: "notFull (producers)", notEmpty: "notEmpty (consumers)" };

function WaitSets({ sim }: { sim: SimState }) {
  const sets: WaitSet[] = sim.mode === "condition" || sim.mode === "queue" ? ["notFull", "notEmpty"] : ["monitor"];
  const blocked = sim.threads.filter((t) => t.status === "blocked");
  const box = (label: string, ids: string[], tone: string) => (
    <div key={label} className="min-w-0 rounded-md border px-2 py-1.5">
      <p className="font-mono text-[10px] text-muted-foreground">{label}</p>
      <p className="mt-0.5 flex min-h-5 flex-wrap gap-1">
        {ids.length === 0 ? (
          <span className="text-[11px] text-muted-foreground">empty</span>
        ) : (
          ids.map((id) => (
            <span key={id} className={cn("rounded px-1.5 font-mono text-[11px]", tone)}>
              {id}
            </span>
          ))
        )}
      </p>
    </div>
  );
  return (
    <div className={cn("mt-2 grid gap-1.5", sets.length === 2 ? "grid-cols-3" : "grid-cols-2")}>
      {box("blocked on the lock", blocked.map((t) => t.id), "bg-muted-foreground/20")}
      {sets.map((set) =>
        box(
          SET_LABEL[set],
          sim.threads
            .filter((t) => t.status === "waiting" && t.waitOn === set)
            .sort((a, b) => a.waitSeq - b.waitSeq)
            .map((t) => t.id),
          "bg-flow-side/20",
        ),
      )}
    </div>
  );
}

function statusOf(sim: SimState, t: SimThread): { label: string; tone: string } {
  if (sim.outcome === "broken" && sim.event.thread === t.id) return { label: "broke it", tone: "border-flow-failure bg-flow-failure/15" };
  if (t.status === "waiting") {
    const on = t.waitOn === "monitor" ? "wait()" : `${t.waitOn}`;
    return { label: `waiting: ${on}`, tone: "border-flow-side/70 bg-flow-side/10" };
  }
  if (t.status === "blocked") return { label: t.wokenBy ? `woken (${t.wokenBy}), blocked` : "blocked on lock", tone: "border-muted-foreground/40 bg-muted" };
  if (sim.lockOwner === t.id) return { label: "holds the lock", tone: "border-flow-primary bg-flow-primary/15" };
  return { label: t.pc === "work" ? "working" : "runnable", tone: "border-flow-primary/40 bg-card" };
}

function Threads({ sim, onPick }: { sim: SimState; onPick: (id: string) => void }) {
  return (
    <ul className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
      {sim.threads.map((t) => {
        const runnable = canRun(sim, t);
        const s = statusOf(sim, t);
        const next = nextAction(sim, t);
        return (
          <li key={t.id}>
            <button
              type="button"
              disabled={!runnable}
              onClick={() => onPick(t.id)}
              aria-label={`${t.id}, ${t.role}: ${s.label}. ${runnable ? `Run its next step: ${next}.` : "Can't run now."}`}
              className={cn(
                "w-full rounded-md border px-2 py-1 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                s.tone,
                runnable ? "cursor-pointer hover:ring-2 hover:ring-flow-primary/40" : "cursor-default",
              )}
            >
              <span className="flex items-baseline justify-between gap-1">
                <span className="font-mono text-xs font-medium">{t.id}</span>
                <span className="text-[10px] text-muted-foreground">{t.role}</span>
              </span>
              <span className="block text-[11px] leading-4">{s.label}</span>
              <span className="block text-[10px] leading-4 text-muted-foreground">{runnable ? `▸ ${next}` : " "}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Stat({ label, value, tone }: { label: string; value: number | string; tone?: "success" | "side" | "failure" }) {
  return (
    <div className="rounded-md border px-1 py-1">
      <dt className="font-mono text-[9px] tracking-wider text-muted-foreground uppercase">{label}</dt>
      <dd
        className={cn(
          "font-mono text-sm tabular-nums",
          tone === "success" && "text-flow-success",
          tone === "side" && "text-flow-side",
          tone === "failure" && "text-flow-failure",
        )}
      >
        {value}
      </dd>
    </div>
  );
}
