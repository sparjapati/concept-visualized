"use client";

import { useRef } from "react";
import { Dices, FastForward, Minus, Pause, Play, Plus, RotateCcw, StepForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  LIMITS,
  LOCKS,
  TIMING,
  javaState,
  supportsFairness,
  supportsTimeout,
  throughput,
  type EventKind,
  type LockConfig,
  type LockKind,
  type LockSim,
  type Mix,
  type ReadLength,
  type SimThread,
} from "@/lib/sim/java-locks";
import { cn } from "@/lib/utils";
import { useLocks } from "./store";

const STEP_MS = 160;

const LOCK_LABELS: Record<LockKind, string> = {
  synchronized: "synchronized",
  reentrant: "ReentrantLock",
  rrwl: "ReadWrite",
  stamped: "Stamped",
};
const LOCK_HINT: Record<LockKind, string> = {
  synchronized: "synchronized (intrinsic monitor)",
  reentrant: "ReentrantLock",
  rrwl: "ReentrantReadWriteLock",
  stamped: "StampedLock, optimistic reads",
};

const KIND_TONE: Record<EventKind, string> = {
  info: "bg-muted",
  acquire: "bg-flow-primary/10",
  barge: "bg-flow-side/15",
  timeout: "bg-flow-side/15",
  validate: "bg-flow-success/10",
  invalid: "bg-flow-failure/10",
  deadlock: "bg-flow-failure/15",
};

/** R readers and W writers sharing data behind the lock the reader picks. */
export function LocksSim() {
  const { state, dispatch, simRef } = useLocks();
  const { sim, playing } = state;
  const { config } = sim;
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

  const set = (patch: Partial<LockConfig>) => dispatch({ type: "setConfig", config: { ...config, ...patch } });
  const over = sim.outcome !== "running";
  const tp = throughput(sim);

  const controls = (
    <>
      <OptionPicker
        label={`Lock: ${LOCK_HINT[config.lock]}`}
        options={LOCKS.map((l) => ({ value: l, label: LOCK_LABELS[l] }))}
        value={config.lock}
        onChange={(lock) => set({ lock, upgrade: lock === "rrwl" && config.upgrade })}
      />
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
        {supportsFairness(config.lock) && (
          <label className="flex items-center gap-1.5">
            <Switch size="sm" checked={config.fair} onCheckedChange={(fair) => set({ fair })} />
            fair
          </label>
        )}
        {supportsTimeout(config.lock) ? (
          <label className="flex items-center gap-1.5">
            <Switch size="sm" checked={config.timeout} onCheckedChange={(timeout) => set({ timeout })} />
            tryLock({TIMING.timeoutTicks} ms)
          </label>
        ) : (
          <span className="text-muted-foreground">no fairness flag, no tryLock</span>
        )}
        {config.lock === "rrwl" && (
          <label className="flex items-center gap-1.5">
            <Switch size="sm" checked={config.upgrade} onCheckedChange={(upgrade) => set({ upgrade })} />
            R1 upgrades read → write
          </label>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <Counter label="Readers" value={config.readers} range={LIMITS.readers} onChange={(readers) => set({ readers })} />
        <Counter label="Writers" value={config.writers} range={LIMITS.writers} onChange={(writers) => set({ writers })} />
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[3fr_2fr]">
        <OptionPicker<Mix>
          label="Writes"
          options={[
            { value: "read-heavy", label: "rare" },
            { value: "balanced", label: "some" },
            { value: "write-heavy", label: "constant" },
          ]}
          value={config.mix}
          onChange={(mix) => set({ mix })}
        />
        <OptionPicker<ReadLength>
          label="Read section"
          options={[
            { value: "short", label: `${TIMING.readTicks.short} ms` },
            { value: "long", label: `${TIMING.readTicks.long} ms` },
          ]}
          value={config.reads}
          onChange={(reads) => set({ reads })}
        />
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
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "skip", ticks: 500 })} disabled={over}>
          <FastForward aria-hidden />
          +500 ms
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
      label="Readers vs writers"
      meta={`t = ${sim.tick} ms · seed ${sim.seed}`}
      controls={controls}
      footnote={`Illustrative: 1 tick = 1 ms, a write takes ${TIMING.writeTicks} ms, waking a parked thread 1 ms, read-write lock bookkeeping ${TIMING.rwOverhead} ms. Rules follow the JDK 25 sources (StampedLock simplified).`}
    >
      <Holder sim={sim} />
      <Queue sim={sim} />
      <Threads sim={sim} />
      <dl className="mt-2 grid grid-cols-3 gap-1.5 text-center">
        <Stat label="reads/s" value={Math.round(tp.readsPerSec)} tone="success" />
        <Stat label="writes/s" value={Math.round(tp.writesPerSec)} tone="success" />
        <Stat label="worst read" value={`${sim.stats.worstRead} ms`} tone={sim.stats.worstRead >= 30 ? "failure" : undefined} />
        <Stat label="worst write" value={`${sim.stats.worstWrite} ms`} tone={sim.stats.worstWrite >= 30 ? "failure" : undefined} />
        {config.lock === "stamped" ? (
          <>
            <Stat label="validated" value={sim.stats.optimisticOk} tone="success" />
            <Stat label="fell back" value={sim.stats.optimisticFail} tone={sim.stats.optimisticFail > 0 ? "side" : undefined} />
          </>
        ) : (
          <>
            <Stat label="barged" value={sim.stats.barges} tone={sim.stats.barges > 0 ? "side" : undefined} />
            {config.timeout && supportsTimeout(config.lock) ? (
              <Stat label="timeouts" value={sim.stats.timeouts} tone={sim.stats.timeouts > 0 ? "side" : undefined} />
            ) : (
              <Stat label="state" value={over ? "stuck" : "ok"} tone={over ? "failure" : undefined} />
            )}
          </>
        )}
      </dl>
      <p className={cn("mt-2 min-h-[3.75rem] rounded-lg px-2.5 py-1.5 text-xs leading-5", KIND_TONE[sim.event.kind])} aria-live="polite">
        {sim.event.text}
      </p>
      <Legend
        className="mt-2"
        items={[
          { label: "reading", colour: "var(--flow-success)", shape: "square" },
          { label: "writing / exclusive", colour: "var(--flow-primary)", shape: "square" },
          { label: "waiting", colour: "var(--flow-side)", shape: "square" },
          { label: "optimistic (no lock)", colour: "var(--flow-success)", shape: "ring" },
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

function Holder({ sim }: { sim: LockSim }) {
  const exclusive = sim.writeHolder;
  const readers = sim.readHolders;
  const optimistic = sim.threads.filter((t) => t.phase === "optimistic").map((t) => t.id);
  const label = exclusive
    ? `${exclusive} holds it exclusively`
    : readers.length > 0
      ? `${readers.length} reader${readers.length === 1 ? "" : "s"} share the read lock`
      : "free";
  return (
    <div className="mt-2 rounded-md border px-2.5 py-1" role="img" aria-label={`Lock: ${label}.`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">lock</span>
        <span className="text-[11px] text-muted-foreground">{label}</span>
      </div>
      <div className="mt-1 flex min-h-6 flex-wrap items-center gap-1">
        {exclusive && <Chip id={exclusive} tone="border-flow-primary bg-flow-primary/20" />}
        {readers.map((id) => (
          <Chip key={id} id={id} tone="border-flow-success/70 bg-flow-success/20" />
        ))}
        {optimistic.map((id) => (
          <Chip key={id} id={id} tone="border-flow-success/70 border-dashed" suffix="stamp" />
        ))}
        {!exclusive && readers.length === 0 && optimistic.length === 0 && <span className="text-[11px] text-muted-foreground">nobody</span>}
      </div>
    </div>
  );
}

function Queue({ sim }: { sim: LockSim }) {
  return (
    <div className="mt-1.5 rounded-md border px-2.5 py-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">wait queue (head first)</span>
        <span className="text-[11px] text-muted-foreground">{sim.queue.length}</span>
      </div>
      <ol className="mt-1 flex min-h-6 flex-wrap items-center gap-1">
        {sim.queue.length === 0 && <li className="text-[11px] text-muted-foreground">empty</li>}
        {sim.queue.map((id) => {
          const t = sim.threads.find((x) => x.id === id)!;
          return (
            <li key={id}>
              <Chip
                id={id}
                tone={t.phase === "woken" ? "border-flow-primary/60 bg-flow-primary/10" : "border-flow-side/70 bg-flow-side/15"}
                suffix={`${t.want === "read" && sim.config.lock !== "synchronized" && sim.config.lock !== "reentrant" ? "R" : "W"}${t.phase === "woken" ? " ↑" : ""}`}
              />
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Chip({ id, tone, suffix }: { id: string; tone: string; suffix?: string }) {
  return (
    <span className={cn("rounded border px-1.5 font-mono text-[11px] leading-5", tone)}>
      {id}
      {suffix && <span className="ml-1 text-[9px] text-muted-foreground">{suffix}</span>}
    </span>
  );
}

function describe(sim: LockSim, t: SimThread): { label: string; tone: string } {
  const state = javaState(sim, t);
  if (t.phase === "hold") {
    const exclusive = sim.writeHolder === t.id;
    return exclusive
      ? { label: t.role === "reader" ? "reads, exclusive" : "writing", tone: "border-flow-primary bg-flow-primary/15" }
      : { label: "reading", tone: "border-flow-success/70 bg-flow-success/15" };
  }
  if (t.phase === "optimistic") return { label: "optimistic read", tone: "border-dashed border-flow-success/70" };
  if (t.phase === "woken") return { label: "unparked", tone: "border-flow-primary/50 bg-flow-primary/5" };
  if (t.phase === "wait") {
    const what = t.upgrading ? "wants write" : state;
    return { label: what, tone: "border-flow-side/70 bg-flow-side/10" };
  }
  return { label: "thinking", tone: "bg-card" };
}

function Threads({ sim }: { sim: LockSim }) {
  return (
    <ul className="mt-1.5 grid grid-cols-3 gap-1">
      {sim.threads.map((t) => {
        const d = describe(sim, t);
        const waited = t.waitedSince === null ? null : sim.tick - t.waitedSince;
        return (
          <li key={t.id} className={cn("rounded-md border px-1.5 py-0.5", d.tone)}>
            <span className="flex items-baseline justify-between gap-1">
              <span className="font-mono text-xs font-medium">{t.id}</span>
              <span className="font-mono text-[10px] text-muted-foreground">{waited !== null ? `${waited} ms` : ""}</span>
            </span>
            <span className="block truncate text-[10px] leading-4">{d.label}</span>
          </li>
        );
      })}
    </ul>
  );
}

function Stat({ label, value, tone }: { label: string; value: number | string; tone?: "success" | "side" | "failure" }) {
  return (
    <div className="rounded-md border px-1 py-0.5">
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
