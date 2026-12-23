"use client";

import { useRef } from "react";
import { FastForward, Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  COMMON_POOL_SIZE,
  CORES,
  MODES,
  OS_THREAD_LIMIT,
  PLATFORM_STACK_MB,
  POOL_SIZES,
  TASK_COUNTS,
  VIRTUAL_STACK_KB,
  WORKLOADS,
  callerBlocks,
  snapshotRun,
  type Mode,
  type RunConfig,
  type RunSnapshot,
  type Workload,
} from "@/lib/sim/java-multithreading";
import { cn } from "@/lib/utils";
import { SIM_RATE } from "./state";
import { useThreads } from "./store";

export const MODE_LABELS: Record<Mode, string> = {
  thread: "Thread/task",
  pool: "Pool",
  future: "Future.get",
  "cf-common": "CF default",
  "cf-pool": "CF own pool",
  virtual: "Virtual",
};
const MODE_HINT: Record<Mode, string> = {
  thread: "new Thread(task).start() for every task",
  pool: "Executors.newFixedThreadPool(n)",
  future: "pool.submit(callable), then future.get()",
  "cf-common": `supplyAsync(task): ForkJoinPool.commonPool(), ${COMMON_POOL_SIZE} threads`,
  "cf-pool": "supplyAsync(task, pool) with your own pool",
  virtual: "Executors.newVirtualThreadPerTaskExecutor()",
};
const WORKLOAD_LABELS: Record<Workload, string> = { io: "I/O-bound", cpu: "CPU-bound" };
const usesPoolSize = (m: Mode) => m === "pool" || m === "future" || m === "cf-pool";

const COLOURS = {
  done: "var(--flow-success)",
  running: "var(--flow-primary)",
  io: "color-mix(in oklab, var(--flow-primary) 35%, transparent)",
  ready: "var(--flow-side)",
  queued: "var(--muted-foreground)",
  failed: "var(--flow-failure)",
};

const sec = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(ms >= 10_000 ? 1 : 2)} s` : `${ms} ms`);

/** What this step is doing right now, and the failure it shows, in words. */
function verdict(c: RunConfig, s: RunSnapshot): React.ReactNode {
  const finished = s.finishedAtMs !== null;
  const ioIdle = c.workload === "io" && !finished && s.running < CORES && s.waitingIo > 0;
  switch (c.mode) {
    case "thread":
      if (s.failed > 0)
        return (
          <>
            <strong className="text-flow-failure">OutOfMemoryError: unable to create native thread</strong> at thread {OS_THREAD_LIMIT + 1}{" "}
            (illustrative OS limit). The other {s.failed} tasks never started.
          </>
        );
      if (c.workload === "cpu")
        return (
          <>
            {c.tasks} threads time-sliced over {CORES} cores: no task gets ahead, so nearly all finish at the very end
            {s.meanLatencyMs !== null && <> (mean {sec(s.meanLatencyMs)})</>}.
          </>
        );
      return (
        <>
          Fast here, but every task costs a whole platform thread: {c.tasks} threads and about {c.tasks * PLATFORM_STACK_MB} MB of stack reserved. Try{" "}
          {TASK_COUNTS[TASK_COUNTS.length - 1]} tasks.
        </>
      );
    case "pool":
    case "future":
    case "cf-pool": {
      const caller =
        c.mode === "future" ? (
          <>
            {" "}
            <strong>The caller is blocked in get()</strong>
            {finished ? <> for all {sec(s.callerBlockedMs)}.</> : "."}
          </>
        ) : c.mode === "cf-pool" ? (
          <> The caller is free (callbacks), but each blocking call still holds a pool thread.</>
        ) : null;
      if (ioIdle)
        return (
          <>
            All {c.poolSize} threads are blocked on I/O while cores sit idle; {s.queued} tasks wait in the unbounded queue.{caller}
          </>
        );
      return (
        <>
          {c.poolSize} threads reused for {c.tasks} tasks{s.queued > 0 ? `, ${s.queued} waiting in the queue` : ""}.{caller}
        </>
      );
    }
    case "cf-common":
      return c.workload === "io" ? (
        <>
          <strong className="text-flow-failure">Blocking I/O on the {COMMON_POOL_SIZE}-thread common pool.</strong> {s.queued} tasks queued, and every
          other parallel stream and default async task in the JVM queues behind them.
        </>
      ) : (
        <>
          CPU work on the common pool: {COMMON_POOL_SIZE} threads for {CORES} cores, so one core stays idle (the submitting thread isn’t in the pool).
        </>
      );
    case "virtual":
      return c.workload === "io" ? (
        <>
          {c.tasks} virtual threads on {CORES} carrier threads: a blocked virtual thread unmounts, so waiting costs almost nothing.
        </>
      ) : (
        <>
          <strong>No gain on CPU work:</strong> still {CORES} cores. Virtual threads make waiting cheap, not computing faster.
        </>
      );
  }
}

/** One batch of tasks run under the chosen step of the chain. */
export function RunSim() {
  const { state, dispatch, simRef } = useThreads();
  const { run, running } = state;
  const c = run.config;
  const s = snapshotRun(run);
  const lastFrame = useRef<number | null>(null);

  useSimClock(
    (frameMs) => {
      const prev = lastFrame.current;
      lastFrame.current = frameMs;
      if (prev !== null) dispatch({ type: "tick", dtMs: frameMs - prev });
    },
    { running, target: simRef },
  );

  useStopOnLeave({
    running,
    stop: () => dispatch({ type: "setRunning", on: false }),
    resume: () => dispatch({ type: "setRunning", on: true }),
  });

  const total = c.tasks;
  const segments = [
    { key: "done", n: s.done, colour: COLOURS.done },
    { key: "running", n: s.running, colour: COLOURS.running },
    { key: "ready", n: s.ready, colour: COLOURS.ready },
    { key: "io", n: s.waitingIo, colour: COLOURS.io },
    { key: "queued", n: s.queued, colour: COLOURS.queued },
    { key: "failed", n: s.failed, colour: COLOURS.failed },
  ];
  const work = WORKLOADS[c.workload];

  const controls = (
    <>
      <OptionPicker
        label={`Step: ${MODE_HINT[c.mode]}`}
        options={MODES.map((m) => ({ value: m, label: MODE_LABELS[m] }))}
        value={c.mode}
        onChange={(mode) => dispatch({ type: "configure", patch: { mode } })}
      />
      <div className="flex flex-wrap gap-x-5 gap-y-3">
        <OptionPicker
          label="Workload"
          options={(["io", "cpu"] as const).map((w) => ({ value: w, label: WORKLOAD_LABELS[w] }))}
          value={c.workload}
          onChange={(workload) => dispatch({ type: "configure", patch: { workload } })}
        />
        <OptionPicker
          label="Tasks"
          options={TASK_COUNTS.map((n) => ({ value: String(n), label: String(n) }))}
          value={String(c.tasks)}
          onChange={(v) => dispatch({ type: "configure", patch: { tasks: Number(v) } })}
        />
        {usesPoolSize(c.mode) && (
          <OptionPicker
            label="Pool size"
            options={POOL_SIZES.map((n) => ({ value: String(n), label: String(n) }))}
            value={String(c.poolSize)}
            onChange={(v) => dispatch({ type: "configure", patch: { poolSize: Number(v) } })}
          />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "setRunning", on: !running })}>
          {running ? <Pause aria-hidden /> : <Play aria-hidden />}
          {running ? "Pause" : s.finishedAtMs !== null ? "Run again" : "Run"}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => dispatch({ type: "skip" })} disabled={s.finishedAtMs !== null}>
          <FastForward aria-hidden />
          Skip to end
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Reset" onClick={() => dispatch({ type: "reset" })}>
          <RotateCcw aria-hidden />
        </Button>
      </div>
    </>
  );

  return (
    <SimFrame
      ref={simRef}
      label="One batch, each step"
      meta={`t = ${sec(run.now)}`}
      controls={controls}
      footnote={
        <>
          Illustrative: {CORES} cores, each task {work.ioMs > 0 ? `waits ${work.ioMs} ms on I/O, then computes ${work.cpuMs} ms` : `computes ${work.cpuMs} ms`}, an OS limit of{" "}
          {OS_THREAD_LIMIT} threads, {PLATFORM_STACK_MB} MB of stack per platform thread (the real default is platform-dependent) and {VIRTUAL_STACK_KB}{" "}
          KB per virtual thread. Time runs at {SIM_RATE}× and pauses when you leave the tab.
        </>
      }
    >
      <p className="mt-3 min-h-[4.5rem] rounded-lg bg-muted px-2.5 py-2 text-xs leading-5" aria-live="polite">
        {verdict(c, s)}
      </p>

      <div className="mt-3 flex items-center gap-2 text-xs">
        <span className="text-muted-foreground">CPU cores</span>
        <span className="flex gap-1" aria-label={`${s.running} of ${CORES} cores busy`} role="img">
          {s.coreBusy.map((busy, i) => (
            <span key={i} className={cn("size-4 rounded-[3px] border", busy && "border-flow-primary bg-flow-primary")} />
          ))}
        </span>
        <span className="font-mono tabular-nums">
          {s.running}/{CORES} busy
        </span>
      </div>

      <div className="mt-3">
        <p className="mb-1 text-xs text-muted-foreground">{total} tasks</p>
        <div
          className="flex h-5 w-full overflow-hidden rounded-md border"
          role="img"
          aria-label={`${s.done} done, ${s.running} running, ${s.ready} ready for a core, ${s.waitingIo} waiting on I/O, ${s.queued} queued, ${s.failed} failed`}
        >
          {segments.map((seg) =>
            seg.n > 0 ? <span key={seg.key} style={{ width: `${(seg.n / total) * 100}%`, backgroundColor: seg.colour }} /> : null,
          )}
        </div>
        <Legend
          className="mt-1.5"
          items={[
            { label: "done", colour: COLOURS.done, shape: "square" },
            { label: "on a core", colour: COLOURS.running, shape: "square" },
            { label: "ready", colour: COLOURS.ready, shape: "square" },
            { label: "waiting I/O", colour: COLOURS.io, shape: "square" },
            { label: "queued", colour: COLOURS.queued, shape: "square" },
            { label: "failed", colour: COLOURS.failed, shape: "square" },
          ]}
        />
      </div>

      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Stat label="OS threads" value={String(s.platformThreads)} tone={s.failed > 0 ? "failure" : undefined} />
        <Stat label="virtual thr." value={c.mode === "virtual" ? String(s.virtualThreads) : "–"} />
        <Stat label="stack mem." value={`${s.memoryMb} MB`} tone={s.memoryMb >= 400 ? "failure" : undefined} />
        <Stat label="mean latency" value={s.meanLatencyMs === null ? "–" : sec(s.meanLatencyMs)} />
        <Stat label="finished" value={s.finishedAtMs === null ? "–" : sec(s.finishedAtMs)} tone={s.finishedAtMs !== null ? "success" : undefined} />
        <Stat
          label="caller"
          value={callerBlocks(c.mode) ? "blocked" : "free"}
          tone={c.mode === "future" ? "failure" : !callerBlocks(c.mode) ? "success" : undefined}
        />
      </dl>
    </SimFrame>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "failure" | "success" }) {
  return (
    <div className="rounded-lg border px-1 py-1">
      <dt className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">{label}</dt>
      <dd className={cn("font-mono text-sm tabular-nums", tone === "failure" && "text-flow-failure", tone === "success" && "text-flow-success")}>{value}</dd>
    </div>
  );
}
