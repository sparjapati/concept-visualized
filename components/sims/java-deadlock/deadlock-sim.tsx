"use client";

import { useRef } from "react";
import { Dices, Minus, Pause, Play, Plus, RotateCcw, StepForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  FIXED_BACKOFF,
  MAX_RANDOM_BACKOFF,
  MAX_THINK,
  MODES,
  OUTER_TASKS,
  POOL_LIMITS,
  canRun,
  codeLine,
  dumpExcerpt,
  isLockMode,
  isTryMode,
  threadState,
  type EventKind,
  type Mode,
  type SimState,
} from "@/lib/sim/java-deadlock";
import { cn } from "@/lib/utils";
import { useDeadlock } from "./store";
import { WaitForGraph } from "./wait-for-graph";

const STEP_MS = 650;

const MODE_LABELS: Record<Mode, string> = {
  opposite: "Opposite order",
  ordered: "Global order",
  tryFixed: "tryLock, fixed",
  tryRandom: "tryLock, random",
  pool: "Pool",
};
const MODE_HINT: Record<Mode, string> = {
  opposite: "transfer(a, b) and transfer(b, a) with synchronized",
  ordered: "every thread locks in id order",
  tryFixed: `tryLock, give up, sleep ${FIXED_BACKOFF} ticks`,
  tryRandom: `tryLock, give up, sleep 1–${MAX_RANDOM_BACKOFF} ticks`,
  pool: "tasks block on tasks in the same pool",
};

const KIND_TONE: Record<EventKind, string> = {
  info: "bg-muted",
  progress: "bg-flow-success/10",
  blocked: "bg-muted",
  retry: "bg-flow-side/10",
  deadlock: "bg-flow-failure/15",
  livelock: "bg-flow-failure/15",
  done: "bg-flow-success/15",
};

/** Threads, locks and the wait-for graph between them, under five ways of taking two locks. */
export function DeadlockSim() {
  const { state, dispatch, simRef } = useDeadlock();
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

  const lockMode = isLockMode(sim.mode);
  const over = sim.outcome !== "running";
  const seeded = sim.mode === "opposite" || sim.mode === "ordered" || sim.mode === "tryRandom";

  const controls = (
    <>
      <OptionPicker
        label={`Mode: ${MODE_HINT[sim.mode]}`}
        options={MODES.map((m) => ({ value: m, label: MODE_LABELS[m] }))}
        value={sim.mode}
        onChange={(mode) => dispatch({ type: "setMode", mode })}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {lockMode ? (
          <Counter
            label="Threads"
            value={sim.setup.threads}
            range={[2, 3]}
            onChange={(threads) => dispatch({ type: "setSetup", setup: { ...sim.setup, threads: threads as 2 | 3 } })}
          />
        ) : (
          <>
            <Counter
              label="Pool size"
              value={sim.setup.poolSize}
              range={POOL_LIMITS}
              onChange={(poolSize) => dispatch({ type: "setSetup", setup: { ...sim.setup, poolSize } })}
            />
            <Button
              variant="outline"
              size="xs"
              aria-pressed={sim.setup.separatePool}
              className={cn(sim.setup.separatePool && "border-flow-success/60 bg-flow-success/10")}
              onClick={() => dispatch({ type: "setSetup", setup: { ...sim.setup, separatePool: !sim.setup.separatePool } })}
            >
              Inner tasks: {sim.setup.separatePool ? "own pool" : "same pool"}
            </Button>
          </>
        )}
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
          Tick
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Replay this seed from the start" onClick={() => dispatch({ type: "reset" })}>
          <RotateCcw aria-hidden />
        </Button>
        {seeded && (
          <Button variant="ghost" size="icon-sm" aria-label="Try another seed (different think times)" onClick={() => dispatch({ type: "newSeed" })}>
            <Dices aria-hidden />
          </Button>
        )}
      </div>
    </>
  );

  return (
    <SimFrame
      ref={simRef}
      label="Wait-for graph"
      meta={`tick ${sim.tick}${seeded ? ` · seed ${sim.seed}` : ""}`}
      controls={controls}
      footnote={
        lockMode
          ? `Tick runs every thread one line, as if each had its own core; click a thread to run only it and pick the interleaving. Think time between transfers is 1–${MAX_THINK} ticks${sim.mode === "tryFixed" ? " (exactly 1 in this mode, so the threads stay in lockstep: the worst case for a fixed back-off)" : ""}. Tick counts are illustrative.`
          : `${OUTER_TASKS} outer tasks, each submitting one inner task and calling get() on it. Workers take queued tasks first come, first served.`
      }
    >
      <WaitForGraph sim={sim} />
      <Legend
        className="mt-1"
        items={[
          { label: "holds", colour: "var(--flow-primary)", shape: "square" },
          { label: "waits for (dashed)", colour: "var(--flow-side)", shape: "square" },
          { label: "cycle", colour: "var(--flow-failure)", shape: "square" },
        ]}
      />
      {lockMode ? <LockThreads sim={sim} onPick={(id) => dispatch({ type: "step", pick: id })} /> : <PoolWorkers sim={sim} />}
      <Stats sim={sim} />
      <p className={cn("mt-2 min-h-[3.75rem] rounded-lg px-2.5 py-2 text-xs leading-5", KIND_TONE[sim.event.kind])} aria-live="polite">
        {sim.event.text}
      </p>
      <div className="mt-2">
        <p className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">
          {sim.outcome === "deadlock" && lockMode ? "Excerpt: end of jcmd Thread.print" : "Excerpt: thread states in a dump"}
        </p>
        <pre
          className={cn(
            "mt-1 max-h-28 overflow-auto rounded-md px-2.5 py-1.5 font-mono text-[10.5px] leading-4 whitespace-pre-wrap",
            sim.outcome === "deadlock" ? "bg-flow-failure/10" : "bg-muted/50",
          )}
          tabIndex={0}
          aria-label="Thread dump excerpt"
        >
          {dumpExcerpt(sim)}
        </pre>
      </div>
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
      <Button variant="ghost" size="icon-xs" aria-label={`Fewer: ${label.toLowerCase()}`} disabled={value <= range[0]} onClick={() => onChange(value - 1)}>
        <Minus aria-hidden />
      </Button>
      <span className="w-3 text-center font-mono tabular-nums" aria-live="polite">
        {value}
      </span>
      <Button variant="ghost" size="icon-xs" aria-label={`More: ${label.toLowerCase()}`} disabled={value >= range[1]} onClick={() => onChange(value + 1)}>
        <Plus aria-hidden />
      </Button>
    </div>
  );
}

function stateTone(state: string, inCycle: boolean): string {
  if (inCycle) return "border-flow-failure bg-flow-failure/10";
  if (state === "BLOCKED" || state === "WAITING") return "border-muted-foreground/40 bg-muted";
  if (state === "TIMED_WAITING") return "border-flow-side/60 bg-flow-side/10";
  return "border-flow-primary/40 bg-card";
}

function LockThreads({ sim, onPick }: { sim: SimState; onPick: (id: string) => void }) {
  return (
    <ul className={cn("mt-2 grid gap-1.5", sim.threads.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
      {sim.threads.map((t) => {
        const runnable = canRun(sim, t);
        const state = threadState(sim, t);
        const inCycle = sim.cycle.includes(t.id);
        const line = codeLine(sim, t);
        return (
          <li key={t.id} className="min-w-0">
            <button
              type="button"
              disabled={!runnable}
              onClick={() => onPick(t.id)}
              aria-label={`${t.id}, ${state}, on line ${line}. ${runnable ? "Run its next line." : "Can't run now."}`}
              className={cn(
                "w-full rounded-md border px-2 py-1 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                stateTone(state, inCycle),
                runnable ? "cursor-pointer hover:ring-2 hover:ring-flow-primary/40" : "cursor-default",
              )}
            >
              <span className="flex flex-wrap items-baseline justify-between gap-x-1">
                <span className="font-mono text-xs font-medium">{t.id}</span>
                <span className={cn("font-mono text-[9px]", inCycle ? "text-flow-failure" : "text-muted-foreground")}>{state}</span>
              </span>
              <span className="block truncate font-mono text-[10px] leading-4" title={line}>
                {line}
              </span>
              <span className="block text-[10px] leading-4 text-muted-foreground">
                {t.first.toLowerCase()}→{t.second.toLowerCase()} · done {t.progress}
                {isTryMode(sim.mode) ? ` · retries ${t.retries}` : ""}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function PoolWorkers({ sim }: { sim: SimState }) {
  const tasks = new Map(sim.tasks.map((t) => [t.id, t]));
  const describe = (taskId: string | null) => {
    if (!taskId) return { text: "idle", tone: "border-dashed bg-card" };
    const task = tasks.get(taskId)!;
    if (task.state === "waiting") return { text: `${task.id}: ${task.child}.get()`, tone: sim.outcome === "deadlock" ? "border-flow-failure bg-flow-failure/10" : "border-muted-foreground/40 bg-muted" };
    return { text: `runs ${task.id}`, tone: "border-flow-primary/40 bg-card" };
  };
  const row = (label: string, ids: string[]) => (
    <p className="mt-1.5 flex flex-wrap items-center gap-1 text-[11px]">
      <span className="font-mono text-[10px] text-muted-foreground">{label}</span>
      {ids.length === 0 ? (
        <span className="text-muted-foreground">empty</span>
      ) : (
        ids.map((id) => (
          <span key={id} className="rounded bg-flow-side/15 px-1.5 font-mono">
            {id}
          </span>
        ))
      )}
    </p>
  );
  return (
    <div className="mt-2">
      <ul className="grid grid-cols-3 gap-1.5">
        {sim.workers.map((w) => {
          const d = describe(w.task);
          const waiting = w.task && tasks.get(w.task)?.state === "waiting";
          return (
            <li key={w.id} className={cn("min-w-0 rounded-md border px-2 py-1", d.tone)}>
              <span className="flex items-baseline justify-between gap-1">
                <span className="font-mono text-xs font-medium">{w.id}</span>
                <span className="text-[9px] text-muted-foreground">{w.pool === "main" ? "pool" : "inner pool"}</span>
              </span>
              <span className="block truncate font-mono text-[10px] leading-4">{d.text}</span>
              <span className="block font-mono text-[9px] leading-4 text-muted-foreground">{waiting ? "WAITING (parking)" : w.task ? "RUNNABLE" : "idle"}</span>
            </li>
          );
        })}
      </ul>
      {row("queue:", sim.queues.main)}
      {sim.setup.separatePool && row("inner queue:", sim.queues.inner)}
    </div>
  );
}

function Stats({ sim }: { sim: SimState }) {
  const outcome = sim.outcome === "running" ? "running" : sim.outcome;
  const tone = sim.outcome === "deadlock" || sim.outcome === "livelock" ? "failure" : sim.outcome === "done" ? "success" : undefined;
  if (!isLockMode(sim.mode)) {
    return (
      <dl className="mt-2 grid grid-cols-3 gap-1.5 text-center">
        <Stat label="jobs done" value={`${sim.outerDone}/${OUTER_TASKS}`} tone={sim.outerDone > 0 ? "success" : undefined} />
        <Stat label="queued" value={sim.queues.main.length + sim.queues.inner.length} />
        <Stat label="state" value={outcome} tone={tone} />
      </dl>
    );
  }
  const done = sim.threads.reduce((s, t) => s + t.progress, 0);
  const retries = sim.threads.reduce((s, t) => s + t.retries, 0);
  return (
    <dl className="mt-2 grid grid-cols-3 gap-1.5 text-center">
      <Stat label="transfers" value={done} tone={done > 0 ? "success" : undefined} />
      <Stat label="retries" value={retries} tone={retries > 0 && done === 0 ? "side" : undefined} />
      <Stat label="state" value={outcome} tone={tone} />
    </dl>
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
