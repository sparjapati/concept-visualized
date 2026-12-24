"use client";

import { useId, useMemo, useRef, type ActionDispatch } from "react";
import { Dices, FastForward, Pause, Play, RotateCcw, Sigma, StepForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import type { FramePlayerAction } from "@/components/viz/frame-player";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  MAX_THREADS,
  MIN_THREADS,
  MISS_ROUNDS,
  WAKE_ROUNDS,
  abaFrames,
  expectedTotal,
  lostUpdates,
  threadName,
  throughputCurve,
  total,
  type AbaVariant,
  type CounterMode,
  type CounterState,
  type CounterThread,
  type NodeId,
  type NoteKind,
} from "@/lib/sim/java-atomics";
import { cn } from "@/lib/utils";
import type { View } from "./state";
import { useAtomics } from "./store";

const ROUND_MS = 600;

const VIEW_LABELS: Record<View, string> = {
  plain: "int",
  volatile: "volatile",
  synchronized: "synchronized",
  atomic: "AtomicLong",
  adder: "LongAdder",
  aba: "ABA",
};

const CODE: Record<CounterMode, string> = {
  plain: "var count = 0\ncount++            // read, add 1, write: three steps",
  volatile: "@Volatile var count = 0\ncount++            // visible, still three steps",
  synchronized: "synchronized(lock) { count++ }\n// one at a time; the rest park",
  atomic: "do { v = count.get() }\nwhile (!count.compareAndSet(v, v + 1))",
  adder: "adder.increment()  // CAS base, or this\n                   // thread's cell; sum() adds all",
};

const PCS: Record<CounterMode, string[]> = {
  plain: ["read", "compute", "write"],
  volatile: ["read", "compute", "write"],
  synchronized: ["lock", "read", "compute", "write", "unlock"],
  atomic: ["read", "compute", "cas"],
  adder: ["read", "compute", "cas"],
};

const NOTE_TONE: Partial<Record<NoteKind, string>> = {
  lost: "text-flow-failure",
  "cas-fail": "text-flow-failure",
  "cas-ok": "text-flow-success",
  write: "text-flow-success",
  park: "text-flow-side",
  parked: "text-flow-side",
  wake: "text-flow-side",
  stall: "text-muted-foreground",
  done: "text-muted-foreground",
};

/** The page's main sim: threads racing to increment one counter, plus the ABA preset. */
export function CounterSim() {
  const { state, dispatch, simRef } = useAtomics();
  const { view } = state;
  return (
    <SimFrame
      ref={simRef}
      label={view === "aba" ? "ABA on a lock-free stack" : "Threads incrementing one counter"}
      meta={view === "aba" ? undefined : `round ${state.sim.round} · seed ${state.sim.seed}`}
      controls={
        <>
          <OptionPicker
            label="Implementation"
            options={(Object.keys(VIEW_LABELS) as View[]).map((v) => ({ value: v, label: VIEW_LABELS[v] }))}
            value={view}
            onChange={(v) => dispatch({ type: "setView", view: v })}
          />
          {view === "aba" ? <AbaControls /> : <CounterControls />}
        </>
      }
      footnote={
        view === "aba"
          ? "A Treiber stack: pop() reads top and top.next, then CASes top from the node it read to its next. The interleaving is fixed so both variants meet the same race."
          : `Illustrative timing: per round, each thread takes one step (seeded order). Fetching a line another core wrote: +${MISS_ROUNDS} round; an unpark: ${WAKE_ROUNDS} rounds. Real JVMs may spin before parking.`
      }
    >
      {view === "aba" ? <AbaView /> : <CounterView sim={state.sim} />}
    </SimFrame>
  );
}

function CounterControls() {
  const { state, dispatch, simRef } = useAtomics();
  const { sim, playing } = state;
  const sliderId = useId();
  const last = useRef<number | null>(null);

  useSimClock(
    (now) => {
      if (last.current === null || now - last.current >= ROUND_MS) {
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

  return (
    <>
      <div className="flex items-center gap-3 text-sm">
        <span id={sliderId} className="shrink-0 text-xs font-medium">
          Threads
        </span>
        <Slider
          aria-labelledby={sliderId}
          aria-valuetext={`${state.threads} threads`}
          className="min-w-16 flex-1"
          min={MIN_THREADS}
          max={MAX_THREADS}
          step={1}
          value={state.threads}
          onValueChange={(v) => dispatch({ type: "setThreads", threads: singleValue(v) })}
        />
        <span className="w-4 shrink-0 text-right font-mono text-xs" aria-hidden>
          {state.threads}
        </span>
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
        <Button variant="outline" size="icon-sm" aria-label="Run one round" title="One round" onClick={() => dispatch({ type: "step" })} disabled={sim.finished}>
          <StepForward aria-hidden />
        </Button>
        <Button variant="outline" size="icon-sm" aria-label="Run to the end" title="Run to the end" onClick={() => dispatch({ type: "runToEnd" })} disabled={sim.finished}>
          <FastForward aria-hidden />
        </Button>
        {sim.mode === "adder" && (
          <Button variant="outline" size="sm" onClick={() => dispatch({ type: "callSum" })} disabled={sim.finished || sim.sumReader !== null}>
            <Sigma aria-hidden />
            sum()
          </Button>
        )}
        <Button variant="ghost" size="icon-sm" aria-label="Replay this seed from the start" onClick={() => dispatch({ type: "reset" })}>
          <RotateCcw aria-hidden />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Try another seed (a different schedule)" onClick={() => dispatch({ type: "newSeed" })}>
          <Dices aria-hidden />
        </Button>
      </div>
    </>
  );
}

function CounterView({ sim }: { sim: CounterState }) {
  const lost = lostUpdates(sim);
  const value = total(sim);
  const expected = expectedTotal(sim);
  const perHundred = sim.round === 0 ? "–" : ((sim.ops / sim.round) * 100).toFixed(0);
  return (
    <>
      <pre className="mt-3 overflow-x-auto rounded-md bg-muted/50 px-2.5 py-1.5 font-mono text-[11px] leading-4">{CODE[sim.mode]}</pre>
      <SharedState sim={sim} />
      <ul className="mt-2 space-y-0.5" aria-label="Threads">
        {sim.threads.map((t) => (
          <ThreadRow key={t.id} sim={sim} t={t} />
        ))}
      </ul>
      <dl className="mt-2 grid grid-cols-4 gap-1.5 text-center">
        <Stat label="count / expected" value={`${value} / ${expected}`} tone={sim.finished ? (value === expected ? "success" : "failure") : undefined} />
        <Stat label="lost updates" value={String(lost)} tone={lost > 0 ? "failure" : undefined} />
        {sim.mode === "synchronized" ? (
          <Stat label="parks / wakes" value={`${sim.parks} / ${sim.wakes}`} tone={sim.parks > 0 ? "side" : undefined} />
        ) : (
          <Stat label="CAS failed / tried" value={`${sim.casFailures} / ${sim.casAttempts}`} tone={sim.casFailures > 0 ? "failure" : undefined} />
        )}
        <Stat label="incr. / 100 rounds" value={perHundred} />
      </dl>
      <Verdict sim={sim} />
      <CostChart threads={sim.threads.length} mode={sim.mode} />
    </>
  );
}

function SharedState({ sim }: { sim: CounterState }) {
  if (sim.mode !== "adder") {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-md border border-flow-primary/50 bg-flow-primary/10 px-2 py-1 font-mono">count = {sim.value}</span>
        {sim.mode === "synchronized" && (
          <span className={cn("rounded-full border px-2 py-0.5 font-mono text-[11px]", sim.lockOwner !== null ? "border-flow-primary/60" : "text-muted-foreground")}>
            monitor: {sim.lockOwner === null ? "free" : threadName(sim.lockOwner)}
            {sim.parked.length > 0 && ` · parked: ${sim.parked.map(threadName).join(", ")}`}
          </span>
        )}
      </div>
    );
  }
  const reader = sim.sumReader;
  const cells = sim.cells ?? [];
  const box = (key: string, label: string, v: number | null, readingIndex: number) => (
    <span
      key={key}
      className={cn(
        "flex min-w-11 flex-col items-center rounded-md border px-1.5 py-0.5 font-mono",
        v === null ? "border-dashed text-muted-foreground" : "border-flow-primary/50 bg-flow-primary/10",
        reader && reader.pos === readingIndex && "ring-2 ring-flow-side",
        reader && reader.pos > readingIndex && "opacity-60",
      )}
    >
      <span className="text-[9px] text-muted-foreground">{label}</span>
      <span className="text-xs">{v ?? "·"}</span>
    </span>
  );
  return (
    <div className="mt-2 text-xs">
      <div className="flex flex-wrap items-center gap-1" role="img" aria-label={`LongAdder: base ${sim.base}, ${cells.length} cells, sum ${total(sim)}`}>
        {box("base", "base", sim.base, 0)}
        {cells.length === 0 ? (
          <span className="text-[11px] text-muted-foreground">no cells yet (no contention)</span>
        ) : (
          cells.map((c, i) => box(`c${i}`, `cell ${i}`, c, i + 1))
        )}
      </div>
      <p className="mt-1 font-mono text-[11px] text-muted-foreground">
        {reader
          ? `sum() walking… ${reader.partial} so far (counter was ${reader.atStart} when it started)`
          : sim.lastSum
            ? `sum() returned ${sim.lastSum.value}: the counter was ${sim.lastSum.atStart} when it started and ${sim.lastSum.atEnd} when it returned`
            : `sum() = base + cells = ${total(sim)}`}
      </p>
    </div>
  );
}

function ThreadRow({ sim, t }: { sim: CounterState; t: CounterThread }) {
  const pcs = PCS[sim.mode];
  const status = t.status === "done" ? "done" : t.status === "parked" ? "parked" : t.status === "waking" ? "waking" : t.status === "stalled" ? "stalled" : t.pc;
  return (
    <li className="flex items-start gap-2 text-[11px] leading-4">
      <span className="w-5 shrink-0 font-mono font-medium">{threadName(t.id)}</span>
      <span className="flex shrink-0 gap-0.5 pt-1" aria-label={`${t.done} of ${sim.perThread} increments`}>
        {Array.from({ length: sim.perThread }, (_, i) => (
          <span key={i} className={cn("size-1.5 rounded-full", i < t.done ? "bg-flow-success" : "bg-muted-foreground/25")} />
        ))}
      </span>
      <span className="flex shrink-0 gap-px" aria-label={`next step: ${status}`}>
        {pcs.map((p) => (
          <span
            key={p}
            className={cn(
              "rounded-sm px-0.5 font-mono text-[9px] uppercase",
              t.status !== "done" && t.pc === p ? (t.status === "ready" ? "bg-flow-primary/20 text-foreground" : "bg-flow-side/20") : "text-muted-foreground/60",
            )}
          >
            {p === "compute" ? "+1" : p}
          </span>
        ))}
      </span>
      <span className={cn("min-w-0 flex-1", t.note ? NOTE_TONE[t.note.kind] : "text-muted-foreground")}>{t.note?.text ?? "ready"}</span>
    </li>
  );
}

function Verdict({ sim }: { sim: CounterState }) {
  if (!sim.finished) return null;
  const lost = lostUpdates(sim);
  const text =
    lost > 0
      ? `Finished: ${lost} of ${expectedTotal(sim)} increments were lost. Each thread’s write replaced a value it had read before another thread’s write.`
      : sim.mode === "synchronized"
        ? `Exact. Threads parked ${sim.parks} times and each wake-up cost a context switch.`
        : sim.mode === "atomic"
          ? `Exact, with no thread ever blocked: ${sim.casFailures} CASes failed and were retried.`
          : sim.mode === "adder"
            ? `Exact. Only ${sim.casFailures} CASes failed: threads mostly update different cells.`
            : "Exact: with one thread nothing interleaves.";
  return (
    <p className={cn("mt-2 rounded-lg px-2.5 py-1.5 text-xs leading-5", lost > 0 ? "bg-flow-failure/10" : "bg-flow-success/10")} aria-live="polite">
      {text}
    </p>
  );
}

const CURVE_MODES = ["synchronized", "atomic", "adder"] as const;

/** Illustrative cost model: increments per round as threads rise, from running the same model. */
function CostChart({ threads, mode }: { threads: number; mode: CounterMode }) {
  const points = useMemo(() => throughputCurve(), []);
  const W = 240;
  const H = 48;
  const maxY = Math.max(...points.map((p) => p.perRound));
  const x = (t: number) => 8 + ((t - 1) / (MAX_THREADS - 1)) * (W - 16);
  const y = (v: number) => H - 4 - (v / maxY) * (H - 10);
  return (
    <figure className="mt-2">
      <figcaption className="font-mono text-[10px] text-muted-foreground">illustrative: increments per round vs threads (same model, 24 each)</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-0.5 block h-12 w-full rounded-md bg-muted/40" role="img" aria-label="LongAdder rises with threads, AtomicLong stays flat, synchronized stays lowest">
        <line x1={x(threads)} x2={x(threads)} y1={2} y2={H - 2} stroke="var(--muted-foreground)" strokeDasharray="2 2" strokeWidth={0.75} />
        {CURVE_MODES.map((m, i) => {
          const line = points.filter((p) => p.mode === m);
          return (
            <polyline
              key={m}
              fill="none"
              stroke={entityColour(i)}
              strokeWidth={m === mode ? 2.5 : 1.25}
              points={line.map((p) => `${x(p.threads)},${y(p.perRound)}`).join(" ")}
            />
          );
        })}
      </svg>
      <Legend
        className="mt-1"
        items={CURVE_MODES.map((m, i) => ({ label: VIEW_LABELS[m], colour: entityColour(i) }))}
      />
    </figure>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "success" | "failure" | "side" }) {
  return (
    <div className="rounded-md border px-1 py-1">
      <dt className="font-mono text-[9px] leading-3 tracking-wider text-muted-foreground uppercase">{label}</dt>
      <dd
        className={cn(
          "font-mono text-sm tabular-nums",
          tone === "success" && "text-flow-success",
          tone === "failure" && "text-flow-failure",
          tone === "side" && "text-flow-side",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

/* ---------------------------------------------------------------- ABA view */

const ABA_VARIANTS: { value: AbaVariant; label: string }[] = [
  { value: "reference", label: "AtomicReference" },
  { value: "stamped", label: "AtomicStampedReference" },
];

function useAbaPlayer() {
  const { state, dispatch, simRef } = useAtomics();
  const frames = useMemo(() => abaFrames(state.aba.variant), [state.aba.variant]);
  const abaDispatch = useMemo<ActionDispatch<[FramePlayerAction<AbaVariant>]>>(() => (action) => dispatch({ type: "aba", action }), [dispatch]);
  const player = useFramePlayer({ state: state.aba, dispatch: abaDispatch, simRef }, frames.length - 1, 2200);
  return { frames, player, variant: state.aba.variant, abaDispatch };
}

function AbaControls() {
  const { player, variant, abaDispatch } = useAbaPlayer();
  return (
    <>
      <OptionPicker label="top is a…" options={ABA_VARIANTS} value={variant} onChange={(v) => abaDispatch({ type: "setVariant", variant: v })} />
      <StepPlayer player={player} />
    </>
  );
}

function AbaView() {
  const { state } = useAtomics();
  const frames = useMemo(() => abaFrames(state.aba.variant), [state.aba.variant]);
  const f = frames[Math.min(state.aba.step, frames.length - 1)];
  const stamped = state.aba.variant === "stamped";
  const nodes: NodeId[] = ["A", "B", "C"];
  return (
    <div className="mt-3 space-y-3">
      <div className="flex flex-wrap items-center gap-1.5" role="img" aria-label={`Stack from top: ${f.chain.join(", ") || "empty"}`}>
        <span className="rounded-md border border-flow-primary/50 bg-flow-primary/10 px-2 py-1 font-mono text-xs">
          top{stamped ? ` [${f.top ?? "null"}, ${f.stamp}]` : ` = ${f.top ?? "null"}`}
        </span>
        {f.chain.map((n) => (
          <span key={n} className="flex items-center gap-1.5">
            <span aria-hidden className="text-muted-foreground">→</span>
            <span
              className={cn(
                "flex size-8 items-center justify-center rounded-md border font-mono text-sm",
                f.outcome === "corrupt" && f.held.T2.includes(n) ? "border-flow-failure bg-flow-failure/15" : "bg-card",
              )}
            >
              {n}
            </span>
          </span>
        ))}
        <span aria-hidden className="text-muted-foreground">→ null</span>
      </div>
      <dl className="grid grid-cols-3 gap-1.5 text-[11px]">
        {nodes.map((n) => (
          <div key={n} className={cn("rounded-md border px-2 py-1 font-mono", f.lost.includes(n) && "border-flow-failure bg-flow-failure/10")}>
            <dt className="text-muted-foreground">node {n}</dt>
            <dd>
              next = {f.next[n] ?? "null"}
              {f.lost.includes(n) && <span className="block text-flow-failure">lost</span>}
            </dd>
          </div>
        ))}
      </dl>
      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
        <div className={cn("rounded-md border px-2 py-1", f.actor === "T1" && "border-flow-primary")}>
          <p className="font-mono font-medium">T1</p>
          <p className="text-muted-foreground">
            {f.t1
              ? `read top = ${stamped ? `[${f.t1.top}, ${f.t1.stamp}]` : f.t1.top}, next = ${f.t1.next ?? "null"}`
              : f.held.T1.length > 0
                ? `popped ${f.held.T1.join(", ")}`
                : "about to pop()"}
          </p>
        </div>
        <div className={cn("rounded-md border px-2 py-1", f.actor === "T2" && "border-flow-primary")}>
          <p className="font-mono font-medium">T2</p>
          <p className="text-muted-foreground">{f.held.T2.length > 0 ? `holds ${f.held.T2.join(", ")} (free list)` : "about to pop()"}</p>
        </div>
      </div>
      <p
        className={cn(
          "min-h-[6.5rem] rounded-lg px-2.5 py-2 text-xs leading-5",
          f.outcome === "corrupt" || f.cas === "fail" ? "bg-flow-failure/10" : f.outcome === "ok" ? "bg-flow-success/10" : "bg-muted",
        )}
        aria-live="polite"
      >
        {f.text}
      </p>
    </div>
  );
}
