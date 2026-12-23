"use client";

import { useRef } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { SliderRow } from "@/components/sims/tomcat-threading/slider-row";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  CARRIERS,
  PLATFORM_STACK_KB,
  TICK_MS,
  VIRTUAL_STACK_KB,
  memoryEstimate,
  vtCounts,
  type Mode,
  type Pinning,
  type Task,
  type TaskStatus,
  type VtEvent,
  type VtEventKind,
  type VtSim,
  type Workload,
} from "@/lib/sim/java-virtual-threads";
import { cn } from "@/lib/utils";
import { useVt } from "./store";

const POOL_OPTIONS = [4, 8, 16, 32, 48] as const;
const TASK_OPTIONS = [16, 32, 48] as const;
const PERMIT_OPTIONS = [0, 2, 4, 8] as const;

export const PINNING_LABELS: Record<Pinning, string> = {
  none: "Plain blocking call",
  sync21: "Inside synchronized, JDK 21–23",
  sync24: "Inside synchronized, JDK 24+",
  native: "Under a native frame (any JDK)",
};

export const STATUS_COLOUR: Record<TaskStatus, string> = {
  runnable: "var(--muted-foreground)",
  queued: "var(--muted-foreground)",
  running: "var(--flow-primary)",
  pinnedIo: "var(--flow-failure)",
  parkedIo: "var(--flow-side)",
  blockedIo: "var(--flow-side)",
  waitPermit: "var(--muted-foreground)",
  done: "var(--flow-success)",
};

const secs = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
const fmtMem = (kb: number) => (kb >= 1024 ? `${(kb / 1024).toFixed(kb >= 10 * 1024 ? 0 : 1)} MB` : `${kb} KB`);

/** Virtual threads on 4 carriers, or a fixed platform pool, running the same batch of tasks. */
export function VtSimView() {
  const { state, dispatch, simRef } = useVt();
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
  const isVirtual = config.mode === "virtual";
  const finished = sim.finishedAt !== null;

  const controls = (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <OptionPicker<Mode>
          label="Threads"
          options={[
            { value: "virtual", label: "Virtual" },
            { value: "platform", label: "Platform pool" },
          ]}
          value={config.mode}
          onChange={(mode) => dispatch({ type: "set", patch: { mode } })}
        />
        <OptionPicker<Workload>
          label="Each task"
          options={[
            { value: "io", label: "I/O-bound" },
            { value: "cpu", label: "CPU-bound" },
          ]}
          value={config.workload}
          onChange={(workload) => dispatch({ type: "set", patch: { workload } })}
        />
      </div>
      {isVirtual ? (
        <OptionPicker<Pinning>
          dropdown
          label="Where the blocking I/O call sits"
          options={(Object.keys(PINNING_LABELS) as Pinning[]).map((p) => ({ value: p, label: PINNING_LABELS[p] }))}
          value={config.pinning}
          onChange={(pinning) => dispatch({ type: "set", patch: { pinning } })}
          disabled={config.workload === "cpu"}
        />
      ) : (
        <SliderRow
          label="Pool size"
          options={POOL_OPTIONS}
          index={idx(POOL_OPTIONS, config.poolSize)}
          onIndex={(i) => dispatch({ type: "set", patch: { poolSize: POOL_OPTIONS[i] } })}
          format={String}
        />
      )}
      <SliderRow label="Tasks" options={TASK_OPTIONS} index={idx(TASK_OPTIONS, config.tasks)} onIndex={(i) => dispatch({ type: "set", patch: { tasks: TASK_OPTIONS[i] } })} format={String} />
      {config.workload === "io" && (
        <SliderRow
          label="DB permits"
          options={PERMIT_OPTIONS}
          index={idx(PERMIT_OPTIONS, config.permits)}
          onIndex={(i) => dispatch({ type: "set", patch: { permits: PERMIT_OPTIONS[i] } })}
          format={(n) => (n === 0 ? "no Semaphore" : `Semaphore(${n})`)}
        />
      )}
      <div className="flex items-center justify-end gap-2">
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "setRunning", on: !running })}>
          {running ? <Pause aria-hidden /> : <Play aria-hidden />}
          {running ? "Pause" : finished ? "Run again" : "Play"}
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Reset" onClick={() => dispatch({ type: "reset" })}>
          <RotateCcw aria-hidden />
        </Button>
      </div>
    </div>
  );

  const c = vtCounts(sim);
  const live = config.tasks - c.done;
  const mem = memoryEstimate(config, live);
  return (
    <SimFrame
      ref={simRef}
      label={isVirtual ? "Virtual threads on carriers" : "Platform thread pool"}
      meta={`t = ${secs(sim.now)}`}
      controls={controls}
      footnote={
        <>
          Illustrative: 4 cores; an I/O task is 20 ms CPU → 300 ms DB call → 20 ms CPU, a CPU task 340 ms. Stacks: {PLATFORM_STACK_KB / 1024} MB
          reserved per platform thread (Linux/x64 default), ~{VIRTUAL_STACK_KB} KB of heap per shallow virtual thread. Slowed 4×.
        </>
      }
    >
      <Diagram sim={sim} />
      <Caption sim={sim} />
      {isVirtual ? (
        <dl className="mt-2 grid grid-cols-3 gap-1 text-center sm:grid-cols-6">
          <Stat label="carriers" value={`${c.mounted}/${CARRIERS}`} />
          <Stat label="pinned" value={c.pinned} tone={c.pinned > 0 ? "failure" : undefined} />
          <Stat label="parked" value={c.parked + c.waitingPermit} />
          <Stat label="runnable" value={c.runnable} />
          <Stat label="finished" value={c.done} tone={c.done > 0 ? "success" : undefined} />
          <Stat label="unmounts" value={sim.unmounts} />
        </dl>
      ) : (
        <dl className="mt-2 grid grid-cols-3 gap-1 text-center sm:grid-cols-6">
          <Stat label="threads" value={config.poolSize} />
          <Stat label="on CPU" value={c.running} />
          <Stat label="blocked" value={c.blocked + c.waitingPermit} tone={c.blocked + c.waitingPermit > 0 ? "side" : undefined} />
          <Stat label="queued" value={c.runnable} />
          <Stat label="finished" value={c.done} tone={c.done > 0 ? "success" : undefined} />
          <Stat label="cores" value={CARRIERS} />
        </dl>
      )}
      <p className="mt-2 font-mono text-xs leading-5 text-muted-foreground tabular-nums">
        {finished ? (
          <span className="text-foreground">
            All {config.tasks} done in <strong>{secs(sim.finishedAt!)}</strong>
          </span>
        ) : (
          <>finish: running…</>
        )}
        {" · "}
        {c.throughput.toFixed(0)} tasks/s · stacks ≈ {fmtMem(mem.kb)}
      </p>
      <Legend
        className="mt-2"
        items={[
          { label: "on CPU", colour: STATUS_COLOUR.running },
          { label: isVirtual ? "parked in I/O (unmounted)" : "blocked in I/O (thread held)", colour: STATUS_COLOUR.parkedIo },
          ...(isVirtual ? [{ label: "pinned: carrier held", colour: STATUS_COLOUR.pinnedIo }] : []),
          { label: isVirtual ? "runnable" : "queued", colour: STATUS_COLOUR.runnable },
          ...(config.permits > 0 ? [{ label: "waiting for a permit", colour: STATUS_COLOUR.waitPermit, shape: "ring" as const }] : []),
        ]}
      />
    </SimFrame>
  );
}

// ---------------------------------------------------------------------------------------------

const W = 340;
const PITCH = 14;
const PER_ROW = 24;
const CELL_PITCH = 21;
const CELLS_PER_ROW = 16;
const BOX_W = 80;
const BOX_H = 34;
const DOT_R = 4.5;

type Layout = {
  height: number;
  slotsY: number;
  queueY: number;
  heapY: number | null;
  doneY: number;
  cellRows: number;
  rows: number;
};

function layout(sim: VtSim): Layout {
  const { config } = sim;
  const rows = Math.ceil(config.tasks / PER_ROW);
  const cellRows = Math.ceil(config.poolSize / CELLS_PER_ROW);
  const slotsY = 16;
  const slotsH = config.mode === "virtual" ? BOX_H : cellRows * CELL_PITCH;
  const queueY = slotsY + slotsH + 22;
  const gridH = rows * PITCH;
  const heapY = config.mode === "virtual" ? queueY + gridH + 18 : null;
  const doneY = (heapY ?? queueY) + gridH + 18;
  return { height: doneY + 14, slotsY, queueY, heapY, doneY, cellRows, rows };
}

const gridPos = (i: number, top: number) => ({ x: 8 + (i % PER_ROW) * PITCH, y: top + 6 + Math.floor(i / PER_ROW) * PITCH });
const boxX = (i: number) => 2 + i * (BOX_W + 5);
const cellPos = (i: number, top: number) => ({ x: 2 + (i % CELLS_PER_ROW) * CELL_PITCH, y: top + Math.floor(i / CELLS_PER_ROW) * CELL_PITCH });

/** Where a task's dot sits: on its carrier / thread, in the run queue, or on the heap. */
function dotPos(sim: VtSim, L: Layout, t: Task, heapOrder: Map<number, number>): { x: number; y: number } | null {
  if (t.status === "done") return null;
  if (t.slot !== null) {
    if (sim.config.mode === "virtual") return { x: boxX(t.slot) + 12, y: L.slotsY + BOX_H / 2 };
    const p = cellPos(t.slot, L.slotsY);
    return { x: p.x + 9.5, y: p.y + 9.5 };
  }
  const q = sim.queue.indexOf(t.id);
  if (q >= 0) return gridPos(q, L.queueY);
  const h = heapOrder.get(t.id);
  if (h !== undefined && L.heapY !== null) return gridPos(h, L.heapY);
  return null;
}

function Diagram({ sim }: { sim: VtSim }) {
  const reduced = useReducedMotion();
  const { config, tasks } = sim;
  const L = layout(sim);
  const isVirtual = config.mode === "virtual";
  const heapOrder = new Map(tasks.filter((t) => t.slot === null && (t.status === "parkedIo" || t.status === "waitPermit")).map((t, i) => [t.id, i]));
  const c = vtCounts(sim);
  const onSlot = new Map(tasks.filter((t) => t.slot !== null).map((t) => [t.slot!, t]));
  const doneW = W - 4;

  return (
    <svg
      viewBox={`0 0 ${W} ${L.height}`}
      className="mt-2 block w-full"
      role="img"
      aria-label={
        isVirtual
          ? `${c.mounted} of ${CARRIERS} carriers busy, ${c.pinned} pinned, ${c.parked} virtual threads parked in I/O, ${c.runnable} runnable, ${c.done} of ${config.tasks} finished.`
          : `${config.poolSize} platform threads: ${c.running} on CPU, ${c.blocked} blocked in I/O, ${c.runnable} tasks queued, ${c.done} of ${config.tasks} finished.`
      }
    >
      <text x={2} y={10} className="fill-muted-foreground font-mono text-[8px]">
        {isVirtual
          ? `carriers: ${CARRIERS} platform threads (ForkJoinPool, parallelism = cores)`
          : `pool: ${config.poolSize} platform threads, sharing ${CARRIERS} cores`}
      </text>
      {isVirtual
        ? Array.from({ length: CARRIERS }, (_, i) => {
            const t = onSlot.get(i);
            const pinned = t?.status === "pinnedIo";
            return (
              <g key={i}>
                <rect
                  x={boxX(i)}
                  y={L.slotsY}
                  width={BOX_W}
                  height={BOX_H}
                  rx={6}
                  fill={pinned ? "color-mix(in oklab, var(--flow-failure) 14%, transparent)" : "var(--card)"}
                  stroke={pinned ? "var(--flow-failure)" : t ? "var(--flow-primary)" : "var(--border)"}
                  strokeWidth={1.2}
                />
                <text x={boxX(i) + 24} y={L.slotsY + 14} className="fill-foreground font-mono text-[8px]">
                  {t ? `VT #${t.id}` : `carrier ${i}`}
                </text>
                <text x={boxX(i) + 24} y={L.slotsY + 25} className={cn("font-mono text-[7.5px]", pinned ? "fill-flow-failure" : "fill-muted-foreground")}>
                  {t ? (pinned ? "pinned, I/O" : "on CPU") : "idle"}
                </text>
              </g>
            );
          })
        : Array.from({ length: config.poolSize }, (_, i) => {
            const p = cellPos(i, L.slotsY);
            const t = onSlot.get(i);
            const held = t && t.status !== "running";
            return (
              <rect
                key={i}
                x={p.x}
                y={p.y}
                width={19}
                height={19}
                rx={3}
                fill={held ? "color-mix(in oklab, var(--flow-side) 16%, transparent)" : "var(--card)"}
                stroke={t ? (held ? "var(--flow-side)" : "var(--flow-primary)") : "var(--border)"}
                strokeDasharray={t ? undefined : "2 2"}
              />
            );
          })}

      <text x={2} y={L.queueY - 4} className="fill-muted-foreground font-mono text-[8px]">
        {isVirtual ? `scheduler queue: ${c.runnable} runnable virtual threads (FIFO)` : `pool queue: ${c.runnable} tasks waiting for a thread`}
      </text>
      <rect x={1} y={L.queueY} width={W - 2} height={L.rows * PITCH} rx={4} fill="none" stroke="var(--border)" strokeDasharray="2 3" />

      {L.heapY !== null && (
        <>
          <text x={2} y={L.heapY - 4} className="fill-muted-foreground font-mono text-[8px]">
            heap: {c.parked + c.waitingPermit} unmounted virtual threads, stacks saved as stack chunks
          </text>
          <rect
            x={1}
            y={L.heapY}
            width={W - 2}
            height={L.rows * PITCH}
            rx={4}
            fill="color-mix(in oklab, var(--flow-side) 6%, transparent)"
            stroke="var(--border)"
            strokeDasharray="2 3"
          />
        </>
      )}

      <text x={2} y={L.doneY - 4} className="fill-muted-foreground font-mono text-[8px]">
        finished {c.done}/{config.tasks}
        {config.permits > 0 && ` · DB permits free ${sim.freePermits}/${config.permits}`}
      </text>
      <rect x={2} y={L.doneY} width={doneW} height={7} rx={3} fill="var(--muted)" />
      <rect x={2} y={L.doneY} width={(doneW * c.done) / Math.max(1, config.tasks)} height={7} rx={3} fill="var(--flow-success)" />

      {tasks.map((t) => {
        const p = dotPos(sim, L, t, heapOrder);
        if (!p) return null;
        const ring = t.status === "waitPermit";
        return (
          <circle
            key={t.id}
            r={DOT_R}
            cx={0}
            cy={0}
            fill={ring ? "var(--card)" : STATUS_COLOUR[t.status]}
            stroke={ring ? STATUS_COLOUR.waitPermit : "var(--card)"}
            strokeWidth={ring ? 1.6 : 0.8}
            style={{ transform: `translate(${p.x}px, ${p.y}px)`, transition: reduced ? undefined : "transform 180ms ease-out" }}
          />
        );
      })}
    </svg>
  );
}

const PRIORITY: VtEventKind[] = ["pinned", "waitPermit", "unmount", "permit", "resume", "mount", "done"];

function eventText(e: VtEvent, sim: VtSim): React.ReactNode {
  const id = <strong>VT #{e.taskId}</strong>;
  switch (e.kind) {
    case "pinned":
      return (
        <>
          {id} blocked in I/O while pinned ({sim.config.pinning === "native" ? "a native frame is on its stack" : "inside synchronized, JDK 21–23"}):
          carrier {e.slot} is stuck with it for the whole wait.
        </>
      );
    case "waitPermit":
      return <>{id} found no free permit: it parks in Semaphore.acquire() and unmounts, freeing its carrier.</>;
    case "unmount":
      return (
        <>
          {id} blocked on the DB call and unmounted: its stack is now on the heap, and carrier {e.slot} mounts the next runnable thread.
          {sim.config.pinning === "sync24" && " It was inside synchronized: since JDK 24 that no longer pins."}
        </>
      );
    case "permit":
      return <>A permit was released and handed to {id}, the longest waiter; it is runnable again.</>;
    case "resume":
      return <>{id}’s I/O completed: it is runnable again and resumes on whichever carrier is free.</>;
    case "mount":
      return <>Carrier {e.slot} mounts {id}.</>;
    case "done":
      return <>{id} finished.</>;
  }
}

function Caption({ sim }: { sim: VtSim }) {
  const { config } = sim;
  const c = vtCounts(sim);
  let text: React.ReactNode;
  if (sim.now === 0) {
    text = config.mode === "virtual" ? "Press Play: every task gets its own virtual thread, all runnable at once." : `Press Play: ${config.poolSize} platform threads take tasks from the pool’s queue.`;
  } else if (sim.finishedAt !== null) {
    text =
      config.workload === "cpu"
        ? "Done. CPU-bound: 4 cores do the same work whatever the threads, so the finish time doesn’t change."
        : config.permits > 0
          ? `Done. The Semaphore let at most ${config.permits} DB calls run at once, so the DB’s limit, not the threads, set the pace.`
          : config.mode === "platform"
            ? `Done. At most ${config.poolSize} tasks were in flight at once, because each held its thread through the I/O.`
            : config.pinning === "sync21" || config.pinning === "native"
              ? "Done. Every task held its carrier through the I/O, so 4 carriers behaved like a pool of 4 platform threads."
              : "Done. The carriers never waited on I/O: every blocked virtual thread unmounted.";
  } else if (config.mode === "platform") {
    const held = c.blocked + c.waitingPermit;
    text =
      held > 0 ? (
        <>
          {held} of {config.poolSize} threads are blocked{c.waitingPermit > 0 ? " in I/O or waiting for a permit" : " in I/O"}, holding their thread and
          doing nothing; {c.runnable} tasks wait in the queue.
        </>
      ) : c.running > CARRIERS ? (
        <>
          {c.running} threads want the CPU but there are {CARRIERS} cores: the OS time-slices them.
        </>
      ) : (
        <>{c.running} threads on the CPU.</>
      );
  } else {
    const recent = sim.log.filter((e) => e.atMs >= sim.now - TICK_MS);
    const pick = PRIORITY.map((k) => recent.findLast((e) => e.kind === k)).find(Boolean);
    text = pick ? eventText(pick, sim) : c.pinned > 0 ? `${c.pinned} carriers are pinned, waiting on I/O.` : "Carriers keep running mounted virtual threads.";
  }
  return (
    <p className="mt-2 min-h-[3.75rem] rounded-lg bg-muted px-2.5 py-2 text-xs leading-5" aria-live="polite">
      {text}
    </p>
  );
}

function Stat({ label, value, tone }: { label: string; value: number | string; tone?: "failure" | "success" | "side" }) {
  return (
    <div className="rounded-lg border px-0.5 py-1">
      <dt className="font-mono text-[9px] tracking-wide text-muted-foreground uppercase">{label}</dt>
      <dd
        className={cn(
          "font-mono text-sm tabular-nums",
          tone === "failure" && "text-flow-failure",
          tone === "success" && "text-flow-success",
          tone === "side" && "text-flow-side",
        )}
      >
        {value}
      </dd>
    </div>
  );
}
