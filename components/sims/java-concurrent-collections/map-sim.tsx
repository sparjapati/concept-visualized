"use client";

import { useId, useRef } from "react";
import { Dices, FastForward, Pause, Play, RotateCcw, StepForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  CAPACITY,
  COUNT_KINDS,
  INITIAL_KEYS,
  ITER_KINDS,
  THREAD_LIMITS,
  VOCAB,
  countSummary,
  isDone,
  iterSummary,
  type ActTone,
  type BinAct,
  type CountKind,
  type CountState,
  type IterKind,
  type IterState,
} from "@/lib/sim/java-concurrent-collections";
import { cn } from "@/lib/utils";
import { isOver, type Scenario } from "./state";
import { useSharedMap } from "./store";

const STEP_MS = 450;

const COUNT_LABELS: Record<CountKind, string> = {
  hashmap: "HashMap",
  syncRacy: "sync get+put",
  syncLocked: "sync + lock",
  chmRacy: "CHM get+put",
  chmMerge: "CHM merge",
};
const COUNT_CODE: Record<CountKind, string> = {
  hashmap: "val m = HashMap<String, Int>()\nm[w] = (m[w] ?: 0) + 1        // no lock at all",
  syncRacy: "val m = Collections.synchronizedMap(HashMap())\nm[w] = (m[w] ?: 0) + 1        // each call locks; the pair doesn't",
  syncLocked: "synchronized(m) { m[w] = (m[w] ?: 0) + 1 }\n// one lock held across get and put",
  chmRacy: "val m = ConcurrentHashMap<String, Int>()\nm[w] = (m[w] ?: 0) + 1        // safe calls, racy pair",
  chmMerge: "val m = ConcurrentHashMap<String, Int>()\nm.merge(w, 1, Int::plus)      // one atomic call",
};
const ITER_LABELS: Record<IterKind, string> = {
  hashmap: "HashMap",
  syncNoLock: "sync, no lock",
  syncLocked: "sync + lock",
  chm: "CHM",
  cow: "CopyOnWrite",
};
const ITER_CODE: Record<IterKind, string> = {
  hashmap: "for ((k, v) in hashMap) read(k)    // writers: put(...)",
  syncNoLock: "for ((k, v) in syncMap) read(k)    // iterator not locked",
  syncLocked: "synchronized(syncMap) { for ((k, v) in syncMap) read(k) }",
  chm: "for ((k, v) in chm) read(k)        // weakly consistent",
  cow: "for (k in cowList) read(k)         // iterates a snapshot",
};

const TONE: Record<ActTone, string> = {
  work: "border-flow-primary/40 bg-card",
  lock: "border-flow-primary bg-flow-primary/15",
  cas: "border-flow-success/60 bg-flow-success/10",
  casFail: "border-flow-side bg-flow-side/15",
  blocked: "border-muted-foreground/40 bg-muted",
  lost: "border-flow-failure bg-flow-failure/15",
  done: "border-muted-foreground/30 bg-muted",
  idle: "border-muted-foreground/30 bg-card",
};
const BIN_TONE: Record<BinAct, string> = {
  cas: "border-flow-success bg-flow-success/15",
  casFail: "border-flow-side bg-flow-side/15",
  lock: "border-flow-primary bg-flow-primary/15",
  write: "border-flow-primary/50",
  lost: "border-flow-failure bg-flow-failure/15",
};

/** Threads sharing one map: counting words, or iterating while others write. */
export function MapSim() {
  const { state, dispatch, simRef } = useSharedMap();
  const { scenario, playing } = state;
  const last = useRef<number | null>(null);
  const sliderId = useId();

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

  const over = isOver(state);
  const tick = scenario === "count" ? state.count.tick : state.iter.tick;

  const controls = (
    <>
      <OptionPicker<Scenario>
        label="Scenario"
        options={[
          { value: "count", label: "Count words" },
          { value: "iterate", label: "Iterate while writing" },
        ]}
        value={scenario}
        onChange={(s) => dispatch({ type: "setScenario", scenario: s })}
      />
      {scenario === "count" ? (
        <OptionPicker<CountKind>
          label="Shared map"
          options={COUNT_KINDS.map((k) => ({ value: k, label: COUNT_LABELS[k] }))}
          value={state.countKind}
          onChange={(kind) => dispatch({ type: "setCountKind", kind })}
        />
      ) : (
        <OptionPicker<IterKind>
          label="Collection"
          options={ITER_KINDS.map((k) => ({ value: k, label: ITER_LABELS[k] }))}
          value={state.iterKind}
          onChange={(kind) => dispatch({ type: "setIterKind", kind })}
        />
      )}
      <div className="flex items-center gap-3 text-sm">
        <span id={sliderId} className="shrink-0 text-xs font-medium">
          Threads
        </span>
        <Slider
          aria-labelledby={sliderId}
          aria-valuetext={`${state.threads} threads`}
          className="min-w-16 flex-1"
          min={THREAD_LIMITS[0]}
          max={THREAD_LIMITS[1]}
          step={1}
          value={state.threads}
          onValueChange={(v) => dispatch({ type: "setThreads", threads: singleValue(v) })}
        />
        <span className="w-24 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
          {scenario === "count" ? `${state.threads}` : `1 reader + ${Math.max(1, state.threads - 1)}`}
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
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "step" })} disabled={over}>
          <StepForward aria-hidden />
          Step
        </Button>
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "finish" })} disabled={over}>
          <FastForward aria-hidden />
          Finish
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
      label="Threads sharing a map"
      meta={`tick ${tick} · seed ${state.seed}`}
      controls={controls}
      footnote={
        scenario === "count"
          ? "Seeded model: each tick, every thread that can run does one atomic step, in a random order; only one thread per tick can hold a given lock. Keys land in 16 bins by String.hashCode, as in Java. Ticks and ops/tick are illustrative, not a benchmark."
          : "Seeded model: each tick the reader takes one next() and each writer may add one key. Real fail-fast detection is best-effort; here it always fires."
      }
    >
      {scenario === "count" ? <CountView sim={state.count} /> : <IterView sim={state.iter} />}
    </SimFrame>
  );
}

function Code({ text }: { text: string }) {
  return <pre className="mt-3 overflow-x-auto rounded-md bg-muted/50 px-2.5 py-1.5 font-mono text-[11px] leading-4">{text}</pre>;
}

function Bins({ keysOf, actOf, cursorBin }: { keysOf: (b: number) => string[]; actOf: (b: number) => string | undefined; cursorBin?: number | null }) {
  return (
    <ol className="mt-2 grid grid-cols-8 gap-1" aria-label="The map's 16 bins">
      {Array.from({ length: CAPACITY }, (_, b) => {
        const keys = keysOf(b);
        return (
          <li
            key={b}
            className={cn(
              "min-h-12 min-w-0 rounded border px-0.5 py-0.5 text-center",
              keys.length === 0 && "border-dashed",
              actOf(b),
              cursorBin === b && "ring-2 ring-flow-primary",
            )}
          >
            <span className="block font-mono text-[9px] text-muted-foreground">{b}</span>
            {keys.map((k) => (
              <span key={k} className="block truncate font-mono text-[10px] leading-3.5">
                {k}
              </span>
            ))}
          </li>
        );
      })}
    </ol>
  );
}

function CountView({ sim }: { sim: CountState }) {
  const s = countSummary(sim);
  const lockQueue = sim.threads.filter((t) => t.last.tone === "blocked").map((t) => t.id);
  const sync = sim.kind === "syncRacy" || sim.kind === "syncLocked";
  return (
    <>
      <Code text={COUNT_CODE[sim.kind]} />
      <Bins
        keysOf={(b) => sim.bins[b].map((n) => `${n.key}=${n.count}`)}
        actOf={(b) => (sim.binActs[b] ? BIN_TONE[sim.binActs[b]] : undefined)}
      />
      <p className="mt-1.5 min-h-5 text-[11px] text-muted-foreground">
        {sync ? (
          <>
            map lock: <span className="font-mono text-foreground">{sim.heldBy ?? sim.mapLock ?? "free"}</span>
            {lockQueue.length > 0 && <> · waiting: <span className="font-mono text-foreground">{lockQueue.join(" ")}</span></>}
          </>
        ) : sim.kind === "hashmap" ? (
          "no locks: nothing stops two threads in one bin"
        ) : (
          <>per-bin: CAS into an empty bin, else synchronized on its first node{lockQueue.length > 0 && <> · waiting: {lockQueue.join(" ")}</>}</>
        )}
      </p>
      <ul className="mt-1 grid grid-cols-2 gap-1 sm:grid-cols-4">
        {sim.threads.map((t) => (
          <li key={t.id} className={cn("min-w-0 rounded-md border px-1.5 py-1", isDone(t) && t.last.tone !== "lost" ? TONE.done : TONE[t.last.tone])}>
            <span className="flex items-baseline justify-between gap-1">
              <span className="font-mono text-[11px] font-medium">{t.id}</span>
              <span className="font-mono text-[10px] text-muted-foreground">
                {Math.min(t.index, t.words.length)}/{t.words.length}
              </span>
            </span>
            <span className="block text-[10px] leading-3.5 break-words">{t.last.text}</span>
          </li>
        ))}
      </ul>
      <table className="mt-2 w-full text-center font-mono text-[11px]">
        <thead>
          <tr className="text-muted-foreground">
            <th className="text-left font-normal">word</th>
            {VOCAB.map((w) => (
              <th key={w} className="font-normal">
                {w}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="text-left text-muted-foreground">expected</td>
            {VOCAB.map((w) => (
              <td key={w}>{s.expectedByWord[w]}</td>
            ))}
          </tr>
          <tr>
            <td className="text-left text-muted-foreground">actual</td>
            {VOCAB.map((w) => (
              <td key={w} className={cn(s.done && s.actualByWord[w] !== s.expectedByWord[w] && "text-flow-failure")}>
                {s.actualByWord[w]}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      <dl className="mt-2 grid grid-cols-4 gap-1.5 text-center">
        <Stat label="counted" value={`${s.actual}/${s.expected}`} tone={s.done ? (s.lost === 0 ? "success" : "failure") : undefined} />
        <Stat label="lost" value={s.lost} tone={s.lost > 0 ? "failure" : undefined} />
        <Stat label="waits" value={s.blockedTicks} tone={s.blockedTicks > 0 ? "side" : undefined} />
        <Stat label="ops/tick*" value={s.opsPerTick} />
      </dl>
      <p className={cn("mt-2 min-h-[3.25rem] rounded-lg px-2.5 py-1.5 text-xs leading-5", eventTone(sim))} aria-live="polite">
        {sim.event}
      </p>
      <Legend
        className="mt-2"
        items={[
          { label: "CAS", colour: "var(--flow-success)", shape: "square" },
          { label: "locked", colour: "var(--flow-primary)", shape: "square" },
          { label: "CAS failed", colour: "var(--flow-side)", shape: "square" },
          { label: "lost", colour: "var(--flow-failure)", shape: "square" },
        ]}
      />
    </>
  );
}

function eventTone(sim: CountState): string {
  const s = countSummary(sim);
  if (s.done) return s.lost === 0 ? "bg-flow-success/10" : "bg-flow-failure/15";
  return sim.threads.some((t) => t.last.tone === "lost") ? "bg-flow-failure/10" : "bg-muted";
}

function IterView({ sim }: { sim: IterState }) {
  const s = iterSummary(sim);
  const cow = sim.kind === "cow";
  const originals = new Set<string>(INITIAL_KEYS);
  return (
    <>
      <Code text={ITER_CODE[sim.kind]} />
      {cow ? (
        <div className="mt-2 space-y-1.5 font-mono text-[11px]">
          <ArrayRow label="reader's snapshot" items={sim.snapshot} cursor={sim.index} />
          <ArrayRow label={`list now (${s.copies} copies)`} items={sim.list} />
        </div>
      ) : (
        <Bins
          keysOf={(b) => sim.bins[b]}
          actOf={(b) => (sim.bins[b].some((k) => !originals.has(k)) ? "border-flow-side/60" : undefined)}
          cursorBin={sim.outcome === "running" ? sim.lastBin : null}
        />
      )}
      {sim.kind === "syncLocked" && (
        <p className="mt-1.5 text-[11px] text-muted-foreground">
          map lock: <span className="font-mono text-foreground">{sim.lockHeld ? "reader" : "free"}</span> · writers blocked: {sim.writerBlockedTicks} thread-ticks
        </p>
      )}
      <div className="mt-2 rounded-md border px-2 py-1.5">
        <p className="font-mono text-[10px] text-muted-foreground">reader saw ({s.seen.length})</p>
        <p className="mt-0.5 flex min-h-5 flex-wrap gap-1">
          {s.seen.map((k) => (
            <span key={k} className={cn("rounded px-1.5 font-mono text-[11px]", originals.has(k) ? "bg-flow-primary/15" : "bg-flow-side/20")}>
              {k}
            </span>
          ))}
        </p>
      </div>
      <dl className="mt-2 grid grid-cols-4 gap-1.5 text-center">
        <Stat
          label="result"
          value={sim.outcome === "running" ? "…" : sim.outcome === "cme" ? "CME" : "ok"}
          tone={sim.outcome === "cme" ? "failure" : sim.outcome === "done" ? "success" : undefined}
        />
        <Stat label="added" value={s.added.length} />
        <Stat label="added seen" value={s.seenAdded.length} tone={s.seenAdded.length > 0 ? "side" : undefined} />
        <Stat label={cow ? "copied" : "size"} value={cow ? s.copiedElements : s.size} />
      </dl>
      <p
        className={cn(
          "mt-2 min-h-[3.25rem] rounded-lg px-2.5 py-1.5 text-xs leading-5",
          sim.outcome === "cme" ? "bg-flow-failure/15" : sim.outcome === "done" ? "bg-flow-success/10" : "bg-muted",
        )}
        aria-live="polite"
      >
        {sim.event}
      </p>
      <Legend
        className="mt-2"
        items={[
          { label: "original key", colour: "var(--flow-primary)", shape: "square" },
          { label: "added during iteration", colour: "var(--flow-side)", shape: "square" },
        ]}
      />
    </>
  );
}

function ArrayRow({ label, items, cursor }: { label: string; items: string[]; cursor?: number }) {
  return (
    <div>
      <p className="text-[10px] text-muted-foreground">{label}</p>
      <p className="mt-0.5 flex flex-wrap gap-1">
        {items.map((k, i) => (
          <span
            key={`${k}-${i}`}
            className={cn(
              "rounded border px-1.5",
              INITIAL_KEYS.includes(k as (typeof INITIAL_KEYS)[number]) ? "border-flow-primary/50" : "border-flow-side/60 bg-flow-side/10",
              cursor !== undefined && i < cursor && "bg-flow-primary/15",
            )}
          >
            {k}
          </span>
        ))}
      </p>
    </div>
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
