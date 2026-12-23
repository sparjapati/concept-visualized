"use client";

import { useRef } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { SliderRow } from "@/components/sims/tomcat-threading/slider-row";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  FLIGHT_MS,
  PATTERNS,
  RECENT_MAX,
  VIEW_MS,
  callerEndsAt,
  counts,
  type Decision,
  type PatternKey,
  type Policy,
  type PoolSim,
  type QueueKind,
  type Route,
} from "@/lib/sim/java-thread-pools";
import { cn } from "@/lib/utils";
import { usePool } from "./store";

const CORE_OPTIONS = [0, 1, 2, 3, 4, 6, 8] as const;
const MAX_OPTIONS = [1, 2, 3, 4, 6, 8, 12, 16, Infinity] as const;
const CAPACITY_OPTIONS = [1, 2, 4, 6, 8, 10, 15, 20] as const;

const QUEUE_LABELS: Record<QueueKind, string> = {
  synchronous: "SynchronousQueue",
  bounded: "ArrayBlockingQueue",
  unbounded: "LinkedBlockingQueue",
};
const POLICY_LABELS: Record<Policy, string> = {
  abort: "AbortPolicy",
  callerRuns: "CallerRunsPolicy",
  discard: "DiscardPolicy",
  discardOldest: "DiscardOldestPolicy",
};

export const ROUTE_COLOUR: Record<Route, string> = {
  "new-core": "var(--flow-primary)",
  reused: "var(--flow-primary)",
  queued: "var(--muted-foreground)",
  "new-extra": "var(--flow-side)",
  caller: "var(--flow-success)",
  aborted: "var(--flow-failure)",
  discarded: "var(--flow-failure)",
  evicted: "var(--flow-failure)",
};

const fmtMax = (n: number) => (Number.isFinite(n) ? String(n) : "∞");
const secs = (ms: number) => `${(ms / 1000).toFixed(ms < 10 * 1000 ? 1 : 0)} s`;

/** A ThreadPoolExecutor fed by one submitter thread, following execute()'s exact rules. */
export function PoolSimView() {
  const { state, dispatch, simRef } = usePool();
  const { sim, running } = state;
  const { config } = sim;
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

  const idx = (options: readonly number[], v: number) => Math.max(0, options.indexOf(v));

  const controls = (
    <div className="space-y-3">
      <SliderRow label="Core size" options={CORE_OPTIONS} index={idx(CORE_OPTIONS, config.core)} onIndex={(i) => dispatch({ type: "set", patch: { core: CORE_OPTIONS[i] } })} format={String} />
      <SliderRow label="Max size" options={MAX_OPTIONS} index={idx(MAX_OPTIONS, config.max)} onIndex={(i) => dispatch({ type: "set", patch: { max: MAX_OPTIONS[i] } })} format={fmtMax} />
      {config.queue === "bounded" && (
        <SliderRow
          label="Capacity"
          options={CAPACITY_OPTIONS}
          index={idx(CAPACITY_OPTIONS, config.capacity)}
          onIndex={(i) => dispatch({ type: "set", patch: { capacity: CAPACITY_OPTIONS[i] } })}
          format={String}
        />
      )}
      <div className="grid grid-cols-2 gap-3">
        <OptionPicker
          dropdown
          label="Tasks"
          options={(Object.keys(PATTERNS) as PatternKey[]).map((p) => ({ value: p, label: PATTERNS[p].label }))}
          value={config.pattern}
          onChange={(pattern) => dispatch({ type: "set", patch: { pattern } })}
        />
        <OptionPicker
          dropdown
          label="Work queue"
          options={(Object.keys(QUEUE_LABELS) as QueueKind[]).map((q) => ({ value: q, label: QUEUE_LABELS[q] }))}
          value={config.queue}
          onChange={(queue) => dispatch({ type: "set", patch: { queue } })}
        />
        <OptionPicker
          dropdown
          label="Rejection policy"
          options={(Object.keys(POLICY_LABELS) as Policy[]).map((p) => ({ value: p, label: POLICY_LABELS[p] }))}
          value={config.policy}
          onChange={(policy) => dispatch({ type: "set", patch: { policy } })}
        />
        <div className="flex items-end justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => dispatch({ type: "setRunning", on: !running })}>
            {running ? <Pause aria-hidden /> : <Play aria-hidden />}
            {running ? "Pause" : "Play"}
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Reset" onClick={() => dispatch({ type: "reset" })}>
            <RotateCcw aria-hidden />
          </Button>
        </div>
      </div>
    </div>
  );

  const c = counts(sim);
  return (
    <SimFrame
      ref={simRef}
      label="ThreadPoolExecutor"
      meta={`t = ${(sim.now / 1000).toFixed(1)} s`}
      controls={controls}
      footnote={`Tasks: ${PATTERNS[config.pattern].hint}; keepAliveTime ${config.keepAliveMs / 1000} s. Illustrative numbers. Changing a setting rebuilds the pool; leaving the tab pauses it.`}
    >
      <Diagram sim={sim} />
      <Status sim={sim} />
      <dl className="mt-2 grid grid-cols-6 gap-1 text-center">
        <Stat label="pool" value={c.pool} />
        <Stat label="active" value={c.active} />
        <Stat label="queued" value={c.queued} />
        <Stat label="done" value={sim.totals.completed} tone={sim.totals.completed > 0 ? "success" : undefined} />
        <Stat label="rejected" value={sim.totals.rejected} tone={sim.totals.rejected > 0 ? "failure" : undefined} />
        <Stat label="caller" value={sim.totals.callerRan} />
      </dl>
      <Chart sim={sim} />
      <Latencies sim={sim} />
      <Legend
        className="mt-2"
        items={[
          { label: "new core thread", colour: ROUTE_COLOUR["new-core"], shape: "square" },
          { label: "queued", colour: ROUTE_COLOUR.queued, shape: "square" },
          { label: "thread above core", colour: ROUTE_COLOUR["new-extra"], shape: "square" },
          { label: "caller ran it", colour: ROUTE_COLOUR.caller, shape: "square" },
          { label: "rejected", colour: ROUTE_COLOUR.aborted, shape: "dot" },
        ]}
      />
    </SimFrame>
  );
}

// ---------------------------------------------------------------------------------------------

const DW = 340;
const DH = 118;
const SUB = { x: 2, y: 34, w: 58, h: 40 };
const Q = { x: 74, y: 40, w: 104, h: 16 };
const BIN = { x: 74, y: 88, w: 104, h: 24 };
const W0 = { x: 190, y: 16 };
const CELL = 15;
const GAP = 3;
const PER_ROW = 8;
const MAX_CELLS = 32;

function cellPos(i: number) {
  return { x: W0.x + (i % PER_ROW) * (CELL + GAP), y: W0.y + Math.floor(i / PER_ROW) * (CELL + GAP) };
}

function queueSlots(sim: PoolSim): number {
  const { queue, capacity } = sim.config;
  if (queue === "synchronous") return 0;
  if (queue === "bounded") return capacity;
  return 9;
}

/** Submitter → queue → worker threads, with a reject bin, and a dot flying for each new decision. */
function Diagram({ sim }: { sim: PoolSim }) {
  const { config, workers, now } = sim;
  const sorted = [...workers].sort((a, b) => a.id - b.id);
  const slotsShown = Number.isFinite(config.max) ? Math.min(config.max, MAX_CELLS) : Math.min(MAX_CELLS, Math.max(PER_ROW, Math.ceil(workers.length / PER_ROW) * PER_ROW));
  const nSlots = queueSlots(sim);
  const slotW = nSlots > 0 ? (Q.w - (nSlots - 1) * 2) / nSlots : 0;
  const shownQueue = Math.min(sim.queue.length, nSlots);
  // The head of the queue sits at the right, nearest the threads.
  const slotX = (fromHead: number) => Q.x + Q.w - (fromHead + 1) * slotW - fromHead * 2;
  const caller = sim.callerTask;
  const callerProgress = caller && caller.startMs !== null ? Math.min(1, (now - caller.startMs) / caller.serviceMs) : 0;
  const lastRejectAt = sim.recent.findLast((o) => o.latencyMs === null)?.atMs ?? -Infinity;
  const coreCells = Math.min(config.core, PER_ROW);

  const target = (route: Route, workerId: number | null) => {
    if (workerId !== null) {
      const i = sorted.findIndex((w) => w.id === workerId);
      if (i >= 0 && i < MAX_CELLS) {
        const p = cellPos(i);
        return { x: p.x + CELL / 2, y: p.y + CELL / 2 };
      }
      return { x: W0.x + 70, y: W0.y + 8 };
    }
    if (route === "queued") return { x: shownQueue > 0 ? slotX(shownQueue - 1) + slotW / 2 : Q.x + 4, y: Q.y + Q.h / 2 };
    if (route === "caller") return { x: SUB.x + SUB.w / 2, y: SUB.y + SUB.h / 2 };
    return { x: BIN.x + BIN.w / 2, y: BIN.y + BIN.h / 2 };
  };

  return (
    <svg
      viewBox={`0 0 ${DW} ${DH}`}
      className="mt-3 block w-full"
      role="img"
      aria-label={`${workers.length} threads (core ${config.core}, max ${fmtMax(config.max)}), ${sim.queue.length} queued, ${sim.totals.rejected} rejected.`}
    >
      {/* submitter */}
      <text x={SUB.x} y={SUB.y - 5} className="fill-muted-foreground font-mono text-[8px]">
        submitter
      </text>
      <rect x={SUB.x} y={SUB.y} width={SUB.w} height={SUB.h} rx={6} fill="var(--card)" stroke={caller ? ROUTE_COLOUR.caller : "var(--border)"} strokeWidth={1.2} />
      {caller ? (
        <>
          <rect x={SUB.x + 1} y={SUB.y + SUB.h - 7} width={(SUB.w - 2) * callerProgress} height={6} rx={2} fill={ROUTE_COLOUR.caller} />
          <text x={SUB.x + SUB.w / 2} y={SUB.y + 16} textAnchor="middle" className="fill-foreground font-mono text-[8px]">
            running
          </text>
          <text x={SUB.x + SUB.w / 2} y={SUB.y + 26} textAnchor="middle" className="fill-foreground font-mono text-[8px]">
            #{caller.id} itself
          </text>
        </>
      ) : (
        <text x={SUB.x + SUB.w / 2} y={SUB.y + 23} textAnchor="middle" className="fill-foreground font-mono text-[9px]">
          execute()
        </text>
      )}

      {/* queue */}
      <text x={Q.x} y={Q.y - 5} className="fill-muted-foreground font-mono text-[8px]">
        {config.queue === "synchronous" ? "hand-off, holds nothing" : config.queue === "bounded" ? `queue ${sim.queue.length}/${config.capacity}` : `queue ${sim.queue.length} / unbounded`}
      </text>
      {nSlots === 0 ? (
        <line x1={Q.x} y1={Q.y + Q.h / 2} x2={Q.x + Q.w} y2={Q.y + Q.h / 2} className="stroke-muted-foreground" strokeDasharray="3 3" />
      ) : (
        Array.from({ length: nSlots }, (_, i) => (
          <rect
            key={i}
            x={slotX(i)}
            y={Q.y}
            width={slotW}
            height={Q.h}
            rx={2}
            fill={i < shownQueue ? ROUTE_COLOUR.queued : "none"}
            stroke="var(--border)"
            strokeDasharray={config.queue === "unbounded" && i === nSlots - 1 ? "2 2" : undefined}
          />
        ))
      )}
      {config.queue === "unbounded" && sim.queue.length > nSlots && (
        <text x={Q.x} y={Q.y + Q.h + 10} className="fill-flow-side font-mono text-[8px]">
          +{sim.queue.length - nSlots} more waiting
        </text>
      )}

      {/* reject bin */}
      <rect
        x={BIN.x}
        y={BIN.y}
        width={BIN.w}
        height={BIN.h}
        rx={6}
        fill={now - lastRejectAt < FLIGHT_MS ? "color-mix(in oklab, var(--flow-failure) 18%, transparent)" : "var(--card)"}
        stroke="var(--flow-failure)"
        strokeDasharray="3 2"
      />
      <text x={BIN.x + BIN.w / 2} y={BIN.y + 15} textAnchor="middle" className="fill-flow-failure font-mono text-[8.5px]">
        rejected: {sim.totals.rejected}
      </text>

      {/* threads */}
      <text x={W0.x} y={W0.y - 5} className="fill-muted-foreground font-mono text-[8px]">
        threads {workers.length} · core {config.core} · max {fmtMax(config.max)}
      </text>
      {Array.from({ length: slotsShown }, (_, i) => {
        const p = cellPos(i);
        const w = sorted[i];
        const busy = Boolean(w?.task);
        const ttl = w && !w.task && w.timed ? Math.max(0, 1 - (now - w.idleSince) / config.keepAliveMs) : null;
        return (
          <g key={i}>
            <rect
              x={p.x}
              y={p.y}
              width={CELL}
              height={CELL}
              rx={3}
              fill={busy ? "var(--flow-primary)" : w ? "var(--muted)" : "none"}
              stroke={w ? "var(--flow-primary)" : "var(--border)"}
              strokeDasharray={w ? undefined : "2 2"}
            />
            {ttl !== null && <rect x={p.x + 1.5} y={p.y + CELL - 3.5} width={(CELL - 3) * ttl} height={2} fill="var(--flow-side)" />}
          </g>
        );
      })}
      {workers.length > MAX_CELLS && (
        <text x={W0.x} y={W0.y + 4 * (CELL + GAP) + 8} className="fill-flow-side font-mono text-[8px]">
          +{workers.length - MAX_CELLS} more threads
        </text>
      )}
      {coreCells > 0 && (
        <>
          <line x1={W0.x} y1={W0.y - 2} x2={W0.x + coreCells * (CELL + GAP) - GAP} y2={W0.y - 2} className="stroke-flow-primary" strokeWidth={1} />
        </>
      )}

      {/* the latest decisions in flight */}
      {sim.flights.map((f) => {
        const k = Math.min(1, Math.max(0, (now - f.atMs) / FLIGHT_MS));
        const from = { x: SUB.x + SUB.w, y: SUB.y + SUB.h / 2 };
        const to = target(f.route, f.workerId);
        const x = from.x + (to.x - from.x) * k;
        const y = from.y + (to.y - from.y) * k;
        return <circle key={f.taskId} cx={x} cy={y} r={3.2} fill={ROUTE_COLOUR[f.route]} stroke="var(--card)" strokeWidth={0.8} />;
      })}
    </svg>
  );
}

function decisionText(d: Decision, sim: PoolSim): React.ReactNode {
  const { core, max, queue, capacity, policy } = sim.config;
  const id = <strong>#{d.taskId}</strong>;
  const full = queue === "synchronous" ? "no idle thread to hand it to" : `queue full (${d.queueBefore}/${capacity})`;
  switch (d.route) {
    case "new-core":
      return <>Task {id}: {d.poolBefore} threads &lt; core {core}, so a new thread starts for it, even if another is idle.</>;
    case "reused":
      return <>Task {id}: pool at core; offered to the queue, and an idle thread took it at once.</>;
    case "queued":
      return d.startedThread ? (
        <>Task {id}: core is {core}, so it was queued, and a thread was started because the pool had none.</>
      ) : d.evictedId !== undefined ? (
        <>Task {id}: queue full, pool at max; DiscardOldestPolicy dropped queued #{d.evictedId} and queued this one.</>
      ) : (
        <>
          Task {id}: {d.poolBefore} threads ≥ core {core}, so it waits in the queue ({d.queueBefore + 1}
          {queue === "bounded" ? `/${capacity}` : ""}).
        </>
      );
    case "new-extra":
      return (
        <>
          Task {id}: {full}, {d.poolBefore} &lt; max {fmtMax(max)}: a new thread runs <em>this</em> task, ahead of the queue.
        </>
      );
    case "caller":
      return <>Task {id}: {full}, pool at max. CallerRunsPolicy: the submitter runs it itself and can’t submit until done.</>;
    case "aborted":
      return <>Task {id}: {full}, pool at max. AbortPolicy throws RejectedExecutionException; the task is lost.</>;
    case "discarded":
      return policy === "discardOldest" ? (
        <>Task {id}: nothing queued to drop, so the sim drops it (the real policy retries execute()).</>
      ) : (
        <>Task {id}: {full}, pool at max. DiscardPolicy drops it silently.</>
      );
    case "evicted":
      return null;
  }
}

function Status({ sim }: { sim: PoolSim }) {
  const d = sim.log.at(-1);
  const behind = sim.callerTask ? Math.max(0, callerEndsAt(sim) - sim.arrivals.plannedAt(sim.nextIndex)) : 0;
  const avg = sim.totals.completed ? sim.totals.latencySum / sim.totals.completed : 0;
  return (
    <p className="mt-2 min-h-[3.75rem] rounded-lg bg-muted px-2.5 py-2 text-xs leading-5" aria-live="polite">
      {d ? decisionText(d, sim) : "Press Play: one submitter thread calls execute() for each task."}
      {sim.totals.completed > 0 && (
        <span className="text-muted-foreground">
          {" "}
          Avg latency {secs(avg)}
          {behind > 0 && `; submitter ${secs(behind)} behind schedule`}.
        </span>
      )}
    </p>
  );
}

const CW = 340;
const CH = 62;
const PAD_L = 4;
const PAD_T = 10;

/** Pool size and queue length over the last VIEW_MS, with the core and max lines. */
function Chart({ sim }: { sim: PoolSim }) {
  const { samples, now, config } = sim;
  const from = now - VIEW_MS;
  const finiteMax = Number.isFinite(config.max) ? config.max : 0;
  const yMax = Math.max(4, finiteMax, ...samples.map((s) => Math.max(s.pool, s.queue)));
  const x = (t: number) => PAD_L + ((t - from) / VIEW_MS) * (CW - PAD_L * 2);
  const y = (v: number) => CH - 2 - (Math.min(v, yMax) / yMax) * (CH - PAD_T - 4);
  const path = (key: "pool" | "queue") => samples.map((s, i) => `${i ? "L" : "M"}${x(s.t).toFixed(1)},${y(s[key]).toFixed(1)}`).join(" ");
  const guides = [
    { v: config.core, label: "core" },
    ...(finiteMax ? [{ v: finiteMax, label: "max" }] : []),
  ].filter((g) => g.v > 0);
  return (
    <svg viewBox={`0 0 ${CW} ${CH}`} className="mt-2 block w-full rounded-md bg-muted/40" role="img" aria-label={`Over the last ${VIEW_MS / 1000} s: pool size and queue length.`}>
      {guides.map((g) => (
        <g key={g.label}>
          <line x1={PAD_L} x2={CW - PAD_L} y1={y(g.v)} y2={y(g.v)} className="stroke-muted-foreground" strokeWidth={0.5} strokeDasharray="2 3" />
          <text x={CW - PAD_L - 1} y={y(g.v) - 2} textAnchor="end" className="fill-muted-foreground font-mono text-[7px]">
            {g.label} {g.v}
          </text>
        </g>
      ))}
      <path d={path("queue")} fill="none" stroke="var(--flow-side)" strokeWidth={1.3} strokeDasharray="4 2" />
      <path d={path("pool")} fill="none" stroke="var(--flow-primary)" strokeWidth={1.6} />
      <text x={PAD_L + 2} y={8} className="font-mono text-[7.5px]">
        <tspan className="fill-flow-primary">— pool size</tspan>
        <tspan className="fill-flow-side" dx={8}>
          - - queue length
        </tspan>
        <tspan className="fill-muted-foreground" dx={8}>
          last {VIEW_MS / 1000} s
        </tspan>
      </text>
    </svg>
  );
}

const LW = 340;
const LH = 40;

/** One bar per recent task: its latency (planned arrival → done), or a red mark if it was dropped. */
function Latencies({ sim }: { sim: PoolSim }) {
  const outcomes = sim.recent;
  const peak = Math.max(1, ...outcomes.map((o) => o.latencyMs ?? 0));
  const bw = (LW - 8) / RECENT_MAX;
  return (
    <svg viewBox={`0 0 ${LW} ${LH}`} className="mt-2 block w-full rounded-md bg-muted/40" role="img" aria-label={`Latency of the last ${outcomes.length} tasks; the longest took ${secs(peak)}.`}>
      <text x={6} y={8} className="fill-muted-foreground font-mono text-[7.5px]">
        latency of the last {RECENT_MAX} tasks (tallest {secs(peak)})
      </text>
      {outcomes.map((o, i) => {
        const x = 4 + i * bw;
        if (o.latencyMs === null) {
          return <circle key={`${o.taskId}-${o.route}`} cx={x + bw / 2} cy={LH - 4} r={2} fill={ROUTE_COLOUR.aborted} />;
        }
        const h = Math.max(1.5, (o.latencyMs / peak) * (LH - 14));
        return <rect key={`${o.taskId}-${o.route}`} x={x + 0.6} y={LH - 1 - h} width={bw - 1.2} height={h} rx={1} fill={ROUTE_COLOUR[o.route]} />;
      })}
    </svg>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "failure" | "success" }) {
  return (
    <div className="rounded-lg border px-0.5 py-1">
      <dt className="font-mono text-[9px] tracking-wide text-muted-foreground uppercase">{label}</dt>
      <dd className={cn("font-mono text-sm tabular-nums", tone === "failure" && "text-flow-failure", tone === "success" && "text-flow-success")}>{value}</dd>
    </div>
  );
}
