"use client";

import { useId, useRef } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  BUCKETS,
  CATS,
  CORES,
  MODES,
  N_OPTIONS,
  SHARED,
  STRIP,
  THRESHOLD_OPTIONS,
  makeCost,
  speedup,
  type Act,
  type Cat,
  type Mode,
  type Run,
  type View,
} from "@/lib/sim/java-fork-join";
import { cn } from "@/lib/utils";
import { playRate } from "./state";
import { useForkJoin } from "./store";

export const MODE_LABELS: Record<Mode, string> = {
  single: "1 thread",
  poolChunks: "Pool: chunks",
  poolRecursive: "Pool: recursive",
  forkJoin: "ForkJoin",
  stream: "Parallel stream",
};
const SHORT_LABELS: Record<Mode, string> = {
  single: "1 thread",
  poolChunks: "pool: chunks",
  poolRecursive: "pool: recursive",
  forkJoin: "ForkJoin",
  stream: "parallel stream",
};
const FRAME_LABELS: Record<Mode, string> = {
  single: "Plain loop",
  poolChunks: "Pool, pre-cut chunks",
  poolRecursive: "Pool, recursive split",
  forkJoin: "ForkJoinPool",
  stream: "Parallel stream",
};

export const CAT_COLOUR: Record<Exclude<Cat, "work">, string> = {
  overhead: "var(--flow-side)",
  idle: "var(--muted)",
  wait: "var(--muted-foreground)",
  blocked: "var(--flow-failure)",
};

/** 1.0M, 250k, 7.8k, 62 */
export function fmtSize(n: number): string {
  if (n >= 1000 * 1000) return `${(n / (1000 * 1000)).toFixed(n % (1000 * 1000) ? 1 : 0)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10 * 1000 || n % 1000 === 0 ? 0 : 1)}k`;
  return String(Math.round(n));
}

/** Simulated ns as µs or ms. */
export function fmtTime(ns: number): string {
  const us = ns / 1000;
  if (us >= 10 * 1000) return `${(us / 1000).toFixed(1)} ms`;
  if (us >= 100) return `${Math.round(us)} µs`;
  return `${us.toFixed(1)} µs`;
}

const usesThreshold = (m: Mode) => m === "forkJoin" || m === "poolChunks" || m === "poolRecursive";

/** Summing an array on 4 illustrative cores, five ways, with every deque, steal and idle moment shown. */
export function ForkJoinSimView() {
  const { state, dispatch, simRef } = useForkJoin();
  const { config, run, view, running, compare } = state;
  const lastFrame = useRef<number | null>(null);
  const unevenId = useId();
  const blockingId = useId();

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

  const controls = (
    <div className="space-y-3">
      <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2">
        <OptionPicker
          dropdown
          label="Runs on"
          options={MODES.map((m) => ({ value: m, label: MODE_LABELS[m] }))}
          value={config.mode}
          onChange={(mode) => dispatch({ type: "set", patch: { mode } })}
        />
        <OptionPicker
          dropdown
          label="Elements (N)"
          options={N_OPTIONS.map((n) => ({ value: String(n), label: n.toLocaleString("en-GB") }))}
          value={String(config.n)}
          onChange={(v) => dispatch({ type: "set", patch: { n: Number(v) } })}
        />
        {usesThreshold(config.mode) ? (
          <OptionPicker
            dropdown
            label={config.mode === "poolChunks" ? "Chunk size" : "Threshold"}
            options={THRESHOLD_OPTIONS.map((n) => ({ value: String(n), label: n.toLocaleString("en-GB") }))}
            value={String(config.threshold)}
            onChange={(v) => dispatch({ type: "set", patch: { threshold: Number(v) } })}
          />
        ) : (
          <div className="space-y-1.5">
            <p className="text-xs font-medium">Leaf size</p>
            <p className="flex h-8 items-center text-xs leading-4 text-muted-foreground">
              {config.mode === "stream" ? `N ÷ ${4 * (CORES - 1)} = ${fmtSize(run.threshold)}` : "no tasks"}
            </p>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <label htmlFor={unevenId} className="flex items-center gap-2 text-sm font-medium">
          <Switch id={unevenId} checked={config.uneven} onCheckedChange={(uneven) => dispatch({ type: "set", patch: { uneven } })} />
          Uneven work
        </label>
        {config.mode === "stream" && (
          <label htmlFor={blockingId} className="flex items-center gap-2 text-sm font-medium">
            <Switch id={blockingId} checked={config.blocking} onCheckedChange={(blocking) => dispatch({ type: "set", patch: { blocking } })} />
            Blocking call in pool
          </label>
        )}
        <div className="ml-auto flex items-center gap-2">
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

  return (
    <SimFrame
      ref={simRef}
      label={FRAME_LABELS[config.mode]}
      meta={`t = ${fmtTime(view.t)}`}
      controls={controls}
      footnote={`Illustrative: ${CORES} cores, 1 ns per element, 100 ns per task, 300 ns per steal, 5 µs to wake a thread. Playback is stretched to about 7 s; times shown are simulated.`}
    >
      <Threads run={run} view={view} />
      <TreeAndStrip run={run} view={view} />
      <Timeline run={run} view={view} />
      <Status run={run} view={view} />
      <CompareBars compare={compare} mode={config.mode} />
      <Legend
        className="mt-2"
        items={[
          ...run.workers.filter((w) => w.role !== "submitter").map((w) => ({ label: w.label, colour: entityColour(w.id), shape: "square" as const })),
          { label: "overhead", colour: CAT_COLOUR.overhead, shape: "square" },
          { label: "waiting", colour: CAT_COLOUR.wait, shape: "square" },
          ...(config.blocking && config.mode === "stream" ? [{ label: "blocked I/O", colour: CAT_COLOUR.blocked, shape: "square" as const }] : []),
        ]}
      />
    </SimFrame>
  );
}

// ---------------------------------------------------------------------------------------------

const W = 340;
const ROW = 19;
const TOP = 12;
const CELL_X = 182;
const CELL_W = 20;
const CELL_GAP = 2;
const MAX_CELLS = 7;

const ACT_TEXT: Record<Act, string> = {
  leaf: "summing",
  split: "fork + compute",
  combine: "combining",
  steal: "stealing",
  lock: "queue lock",
  submit: "submitting",
  idle: "idle",
  "join-wait": "waits in join()",
  "get-wait": "blocked in get()",
  blocked: "blocked in I/O",
  finished: "done",
};

function actColour(act: Act, w: number): string {
  switch (act) {
    case "leaf":
      return entityColour(w);
    case "split":
    case "combine":
    case "steal":
    case "lock":
    case "submit":
      return CAT_COLOUR.overhead;
    case "join-wait":
    case "get-wait":
      return CAT_COLOUR.wait;
    case "blocked":
      return CAT_COLOUR.blocked;
    default:
      return "var(--muted)";
  }
}

/** Each thread's state and its deque (base at the left, top at the right), plus recent steals as arrows. */
function Threads({ run, view }: { run: Run; view: View }) {
  const { mode } = run.config;
  const pool = mode === "poolChunks" || mode === "poolRecursive";
  const fjQueues = mode === "forkJoin" || mode === "stream";
  const rows: { kind: "shared" | "thread"; id: number }[] = [
    ...(pool ? [{ kind: "shared" as const, id: SHARED }] : []),
    ...run.workers.map((w) => ({ kind: "thread" as const, id: w.id })),
  ];
  const rowOf = (q: number) => rows.findIndex((r) => (q === SHARED ? r.kind === "shared" : r.kind === "thread" && r.id === q));
  const y = (i: number) => TOP + i * ROW;
  const H = TOP + rows.length * ROW + 2;
  const window = playRate(run) * 600;
  const steals = view.recentTakes.filter((t) => (t.how === "steal" || t.how === "help") && view.t - t.t < window);
  const size = (task: number) => run.tasks[task].hi - run.tasks[task].lo;

  const cells = (queue: number[], rowY: number, fifo: boolean) => {
    const shown = queue.slice(0, MAX_CELLS);
    return (
      <>
        {shown.map((task, i) => (
          <g key={`${task}`}>
            <rect
              x={CELL_X + i * (CELL_W + CELL_GAP)}
              y={rowY + 3}
              width={CELL_W}
              height={ROW - 7}
              rx={2}
              fill="var(--card)"
              stroke={i === 0 ? "var(--flow-primary)" : "var(--border)"}
              strokeWidth={i === 0 ? 1.1 : 0.8}
            />
            <text x={CELL_X + i * (CELL_W + CELL_GAP) + CELL_W / 2} y={rowY + ROW / 2 + 2.5} textAnchor="middle" className="fill-foreground font-mono text-[6.5px]">
              {fmtSize(size(task))}
            </text>
          </g>
        ))}
        {queue.length > MAX_CELLS && (
          <text x={W - 2} y={rowY + ROW - 2} textAnchor="end" className="fill-flow-side font-mono text-[6.5px]">
            +{queue.length - MAX_CELLS}
          </text>
        )}
        {queue.length === 0 && (
          <text x={CELL_X} y={rowY + ROW / 2 + 2.5} className="fill-muted-foreground font-mono text-[6.5px]">
            {fifo ? "empty" : "deque empty"}
          </text>
        )}
      </>
    );
  };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 block w-full" role="img" aria-label={threadsLabel(run, view)}>
      <text x={2} y={8} className="fill-muted-foreground font-mono text-[7px]">
        thread · state
      </text>
      <text x={CELL_X} y={8} className="fill-muted-foreground font-mono text-[7px]">
        {fjQueues ? "deque: base (steal) … top (push/pop) →" : pool ? "shared FIFO queue: head first →" : ""}
      </text>
      {rows.map((r, i) => {
        const rowY = y(i);
        if (r.kind === "shared") {
          return (
            <g key="shared">
              <rect x={0} y={rowY + 1} width={W} height={ROW - 2} rx={4} fill="color-mix(in oklab, var(--flow-primary) 7%, transparent)" />
              <text x={4} y={rowY + ROW / 2 + 2.5} className="fill-foreground font-mono text-[7.5px]">
                queue · {view.shared.length} waiting, one lock
              </text>
              {cells(view.shared, rowY, true)}
            </g>
          );
        }
        const w = run.workers[r.id];
        const th = view.threads[r.id];
        const colour = actColour(th.act, r.id);
        const task = th.task >= 0 && (th.act === "leaf" || th.act === "split") ? ` ${fmtSize(size(th.task))}` : "";
        return (
          <g key={r.id}>
            <rect x={2} y={rowY + 4} width={6} height={ROW - 9} rx={1.5} fill={w.role === "submitter" ? "var(--muted-foreground)" : entityColour(r.id)} />
            <text x={12} y={rowY + ROW / 2 + 2.5} className="fill-foreground font-mono text-[7.5px]">
              {w.label}
            </text>
            <rect x={52} y={rowY + 4} width={124} height={ROW - 9} rx={3} fill={colour} opacity={th.act === "idle" || th.act === "finished" ? 0.6 : 0.9} />
            <text
              x={56}
              y={rowY + ROW / 2 + 2.5}
              className={cn("font-mono text-[7px]", th.act === "leaf" || th.act === "blocked" ? "fill-background" : "fill-foreground")}
            >
              {ACT_TEXT[th.act]}
              {task}
            </text>
            {fjQueues && cells(view.deques[r.id], rowY, false)}
            {pool && w.role === "worker" && (
              <text x={CELL_X} y={rowY + ROW / 2 + 2.5} className="fill-muted-foreground font-mono text-[6.5px]">
                no deque: takes from the queue
              </text>
            )}
          </g>
        );
      })}
      {steals.map((s) => {
        const from = rowOf(s.q);
        const to = rowOf(s.w);
        if (from < 0 || to < 0) return null;
        const k = Math.min(1, (view.t - s.t) / window);
        const x1 = CELL_X - 2;
        const y1 = y(from) + ROW / 2;
        const y2 = y(to) + ROW / 2;
        return (
          <path
            key={`${s.t}-${s.task}`}
            d={`M${x1},${y1} C${x1 - 22},${y1} ${x1 - 22},${y2} ${x1 - 6},${y2}`}
            fill="none"
            stroke={s.how === "help" ? "var(--flow-success)" : "var(--flow-primary)"}
            strokeWidth={1.6}
            opacity={1 - k * 0.8}
          />
        );
      })}
    </svg>
  );
}

function threadsLabel(run: Run, view: View): string {
  return run.workers
    .map((w) => `${w.label}: ${ACT_TEXT[view.threads[w.id].act]}${run.config.mode === "forkJoin" || run.config.mode === "stream" ? `, ${view.deques[w.id].length} in deque` : ""}`)
    .join("; ");
}

// ---------------------------------------------------------------------------------------------

const TH = 74;
const STRIP_Y = 56;

/** The top of the split tree (who took each node) over the array strip (who summed each part). */
function TreeAndStrip({ run, view }: { run: Run; view: View }) {
  const { n, mode, uneven } = run.config;
  const x = (i: number) => 2 + (i / n) * (W - 4);
  const levelY = (d: number) => 4 + d * 12;
  const cellW = (W - 4) / STRIP;
  const cost = makeCost(run.config);
  // Which strip cells are dearer than average (uneven work).
  const dear = uneven ? Array.from({ length: STRIP }, (_, i) => cost((i * n) / STRIP, ((i + 1) * n) / STRIP) > (2.5 * n) / STRIP) : [];
  return (
    <svg viewBox={`0 0 ${W} ${TH}`} className="mt-1 block w-full rounded-md bg-muted/40" role="img" aria-label="The top of the split tree, and which thread summed each part of the array.">
      {mode === "poolChunks" ? (
        <text x={6} y={22} className="fill-muted-foreground font-mono text-[7.5px]">
          no tree: the submitter cut the array into {run.tasks.length} chunks up front
        </text>
      ) : (
        run.treeIds.map((id, i) => {
          const t = run.tasks[id];
          const who = view.treeWorker[i];
          const finished = view.treeDone[i];
          return (
            <rect
              key={id}
              x={x(t.lo) + 0.6}
              y={levelY(t.depth)}
              width={Math.max(1, x(t.hi) - x(t.lo) - 1.2)}
              height={9}
              rx={2}
              fill={who >= 0 ? entityColour(who) : "none"}
              fillOpacity={finished ? 0.9 : 0.35}
              stroke={who >= 0 ? entityColour(who) : "var(--border)"}
              strokeDasharray={who >= 0 ? undefined : "2 2"}
            />
          );
        })
      )}
      {mode !== "poolChunks" && run.treeIds.length > 1 && (
        <text x={W - 4} y={levelY(0) + 7} textAnchor="end" className="fill-muted-foreground font-mono text-[6.5px]">
          split tree, top 4 levels
        </text>
      )}
      {dear.map((d, i) =>
        d ? <rect key={i} x={2 + i * cellW} y={STRIP_Y - 4} width={cellW} height={2} fill="var(--flow-side)" /> : null,
      )}
      {view.strip.map((w, i) => (
        <rect key={i} x={2 + i * cellW} y={STRIP_Y} width={cellW + 0.2} height={8} fill={w >= 0 ? entityColour(w) : "var(--muted)"} />
      ))}
      <text x={2} y={TH - 2} className="fill-muted-foreground font-mono text-[6.5px]">
        array [0, {fmtSize(n)}): colour = thread that summed it{uneven ? "; orange tick = dearer elements" : ""}
      </text>
    </svg>
  );
}

// ---------------------------------------------------------------------------------------------

const TLH = 7;

/** Per thread: what it did over time (work in its colour, overhead, waiting, idle), up to now. */
function Timeline({ run, view }: { run: Run; view: View }) {
  const rows = run.workers;
  const H = rows.length * TLH + 10;
  const bw = (W - 40) / BUCKETS;
  const shown = Math.min(BUCKETS, Math.floor(view.t / run.bucketNs + 1e-9));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 block w-full" role="img" aria-label={`Timeline: ${rows.map((w) => `${w.label} idle ${idlePct(run, w.id)}%`).join(", ")}.`}>
      {rows.map((w, r) => {
        const y = r * TLH;
        return (
          <g key={w.id}>
            <text x={0} y={y + TLH - 1.5} className="fill-muted-foreground font-mono text-[5.5px]">
              {w.label}
            </text>
            <rect x={36} y={y + 0.5} width={W - 40} height={TLH - 1.5} fill="var(--muted)" opacity={0.4} />
            {run.buckets[w.id].slice(0, shown).map((b, i) => {
              let acc = 0;
              const total = run.bucketNs;
              return CATS.map((c) => {
                const h = ((b[c] ?? 0) / total) * (TLH - 1.5);
                const yy = y + 0.5 + acc;
                acc += h;
                if (h <= 0.05 || c === "idle") return null;
                return <rect key={`${i}-${c}`} x={36 + i * bw} y={yy} width={bw + 0.15} height={h} fill={c === "work" ? entityColour(w.id) : CAT_COLOUR[c]} />;
              });
            })}
          </g>
        );
      })}
      <text x={36} y={H - 1} className="fill-muted-foreground font-mono text-[5.5px]">
        0
      </text>
      <text x={W - 4} y={H - 1} textAnchor="end" className="fill-muted-foreground font-mono text-[5.5px]">
        {fmtTime(run.totalNs)} · gaps = idle
      </text>
    </svg>
  );
}

function avgIdle(run: Run): number {
  const busy = run.workers.filter((w) => w.role !== "submitter");
  return Math.round(busy.reduce((a, w) => a + idlePct(run, w.id), 0) / busy.length);
}

function idlePct(run: Run, w: number): number {
  const p = run.perWorker[w];
  return Math.round(((p.idle + p.wait + p.blocked) / Math.max(run.totalNs, 1)) * 100);
}

// ---------------------------------------------------------------------------------------------

function Status({ run, view }: { run: Run; view: View }) {
  const label = (w: number) => run.workers[w]?.label ?? "the pool";
  const size = (task: number) => fmtSize(run.tasks[task].hi - run.tasks[task].lo);
  const { mode } = run.config;
  let text: React.ReactNode;
  if (view.deadlock) {
    text = (
      <span className="text-flow-failure">
        Deadlock at {fmtTime(run.totalNs)}: all {CORES} threads wait in get() for halves still in the queue, and no thread is left to run them.
      </span>
    );
  } else if (view.done) {
    const s = speedup(run);
    text = (
      <>
        Done in <strong>{fmtTime(run.totalNs)}</strong> vs {fmtTime(run.seqNs)} for a plain loop: <strong className={s < 1 ? "text-flow-failure" : "text-flow-success"}>×{s.toFixed(2)}</strong>
        {s < 1 ? ", slower than one thread." : "."}
        {mode !== "single" && ` ${run.tasks.length.toLocaleString("en-GB")} tasks`}
        {mode === "forkJoin" || mode === "stream" ? `, ${run.steals} steals, ${run.helps} helps.` : mode !== "single" ? "." : ""}
        {` Idle avg ${avgIdle(run)}%.`}
      </>
    );
  } else if (view.idx === 0) {
    text = START_TEXT[mode];
  } else {
    const e = view.lastNote;
    if (e?.type === "take" && e.how === "steal") {
      text = (
        <>
          {label(e.w)} stole a {size(e.task)}-element task from the <strong>base</strong> of {label(e.q)}’s deque: the oldest, biggest piece.
        </>
      );
    } else if (e?.type === "take" && e.how === "help") {
      text = (
        <>
          {label(e.w)} is in join() on a stolen task, so it <strong>helps</strong>: it took a {size(e.task)}-element subtask of it from {label(e.q)}’s deque.
        </>
      );
    } else if (e?.type === "take" && e.how === "pop") {
      text = (
        <>
          {label(e.w)} joins its left half: still on <strong>top</strong> of its own deque, so it pops it and runs it itself (LIFO).
        </>
      );
    } else if (e?.type === "act" && e.act === "blocked") {
      text = <>Two common-pool workers are stuck in another request’s blocking I/O: this stream gets one worker plus the calling thread.</>;
    } else {
      text = RUNNING_TEXT[mode];
    }
  }
  return (
    <p className="mt-2 min-h-[3.75rem] rounded-lg bg-muted px-2.5 py-2 text-xs leading-5" aria-live="polite">
      {text}
    </p>
  );
}

const START_TEXT: Record<Mode, string> = {
  single: "Press Play: one thread loops over every element. No tasks, no overhead, one core.",
  poolChunks: "Press Play: a submitter cuts the array into chunks and submits each to the pool’s one shared queue; idle threads take them.",
  poolRecursive: "Press Play: each task submits its left half to the shared queue, computes its right half, then blocks in get() on the left.",
  forkJoin: "Press Play: pool.invoke(root). Each task forks its left half onto its own deque, computes its right half, then joins.",
  stream: "Press Play: the calling thread starts the stream and splits it; common-pool workers wake and steal pieces.",
};
const RUNNING_TEXT: Record<Mode, string> = {
  single: "One core sums; the other three sit idle.",
  poolChunks: "Every take and every submit goes through the queue’s single lock.",
  poolRecursive: "Threads that called get() hold their thread while they wait.",
  forkJoin: "Owners push and pop at the top of their deques; thieves take from the base.",
  stream: "The stream forks one half and keeps splitting the other; the last child to finish completes its parent.",
};

const CBH = 11;

/** The same input run every way: total time per mode, a deadlock marked in red. */
function CompareBars({ compare, mode }: { compare: State["compare"]; mode: Mode }) {
  const max = Math.max(...compare.filter((c) => !c.deadlock).map((c) => c.totalNs), 1);
  const H = compare.length * CBH + 10;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 block w-full rounded-md bg-muted/40" role="img" aria-label={compare.map((c) => `${SHORT_LABELS[c.mode]}: ${c.deadlock ? "deadlock" : fmtTime(c.totalNs)}`).join(", ")}>
      <text x={4} y={8} className="fill-muted-foreground font-mono text-[6.5px]">
        same input, every way (total time)
      </text>
      {compare.map((c, i) => {
        const y = 11 + i * CBH;
        const len = c.deadlock ? 0 : (c.totalNs / max) * (W - 150);
        return (
          <g key={c.mode}>
            <text x={4} y={y + 7} className={cn("font-mono text-[7px]", c.mode === mode ? "fill-foreground font-semibold" : "fill-muted-foreground")}>
              {SHORT_LABELS[c.mode]}
            </text>
            {c.deadlock ? (
              <text x={76} y={y + 7} className="fill-flow-failure font-mono text-[7px]">
                deadlock
              </text>
            ) : (
              <>
                <rect x={76} y={y + 1} width={Math.max(1, len)} height={CBH - 3} rx={1.5} fill={c.speedup < 1 ? "var(--flow-failure)" : "var(--flow-primary)"} opacity={c.mode === mode ? 1 : 0.5} />
                <text x={80 + len} y={y + 7} className="fill-foreground font-mono text-[6.5px]">
                  {fmtTime(c.totalNs)} · ×{c.speedup.toFixed(2)}
                </text>
              </>
            )}
          </g>
        );
      })}
    </svg>
  );
}

type State = ReturnType<typeof useForkJoin>["state"];
