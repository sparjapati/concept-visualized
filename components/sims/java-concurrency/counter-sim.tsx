"use client";

import { Dices, Lock, RotateCcw, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  MODES,
  THREAD_NAMES,
  canStep,
  enumerate,
  expectedFinal,
  isBlocked,
  isFinished,
  lostUpdateSchedule,
  nextOp,
  program,
  replay,
  verdictOf,
  type Mode,
  type Op,
  type ThreadId,
  type World,
} from "@/lib/sim/java-concurrency";
import { cn } from "@/lib/utils";
import { useCounter } from "./store";

export const MODE_LABELS: Record<Mode, string> = {
  plain: "Plain int",
  volatile: "volatile int",
  synchronized: "synchronized",
  atomic: "AtomicInteger",
  trylock: "tryLock()",
};

const OP_TEXT: Record<Mode, Partial<Record<Op, string>>> = {
  plain: { read: "tmp = count", add: "tmp = tmp + 1", write: "count = tmp" },
  volatile: { read: "tmp = count", add: "tmp = tmp + 1", write: "count = tmp" },
  synchronized: { lock: "synchronized (lock) {", read: "tmp = count", add: "tmp = tmp + 1", write: "count = tmp", unlock: "}" },
  atomic: { read: "old = count.get()", add: "new = old + 1", cas: "compareAndSet(old, new)" },
  trylock: { trylock: "if (!lock.tryLock()) skip", read: "tmp = count", add: "tmp = tmp + 1", write: "count = tmp", unlock: "lock.unlock()" },
};

const VERDICT_TEXT = {
  correct: { tone: "text-flow-success", text: "Correct: no update lost." },
  "lost-update": { tone: "text-flow-failure", text: "Lost update: two increments, one effect." },
  skipped: { tone: "text-flow-side", text: "Nothing corrupted, but tryLock turned one increment away." },
} as const;

function ThreadColumn({ world, t, onStep }: { world: World; t: ThreadId; onStep: () => void }) {
  const th = world.threads[t];
  const ops = program(world.mode);
  const blocked = isBlocked(world, t);
  const next = nextOp(world, t);
  const status = th.done ? "finished" : blocked ? "blocked on the lock" : "ready";
  const done = world.increments - th.left;
  return (
    <div className="rounded-lg border p-2">
      <div className="flex items-center justify-between">
        <p className="font-mono text-xs font-medium">Thread {THREAD_NAMES[t]}</p>
        <p className={cn("text-[10px]", blocked ? "text-flow-failure" : "text-muted-foreground")}>{status}</p>
      </div>
      <ol className="mt-1.5 space-y-0.5 font-mono text-[11px] leading-4">
        {ops.map((op, i) => {
          const here = !th.done && th.pc === i;
          return (
            <li
              key={`${op}${i}`}
              aria-current={here ? "step" : undefined}
              className={cn("rounded px-1.5 py-0.5", here ? "bg-flow-primary/15 font-medium text-foreground" : "text-muted-foreground", th.done && "opacity-50")}
            >
              {OP_TEXT[world.mode][op]}
            </li>
          );
        })}
      </ol>
      <p className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-muted-foreground">
        <span>
          {world.mode === "atomic" ? "new" : "tmp"} = {th.local ?? "–"}
        </span>
        <span>
          {done}/{world.increments} done
        </span>
      </p>
      <Button size="xs" variant="outline" className="mt-1.5 w-full" disabled={!canStep(world, t)} onClick={onStep}>
        {th.done ? "Finished" : blocked ? "Waiting for lock" : `Run ${THREAD_NAMES[t]}: ${next}`}
      </Button>
    </div>
  );
}

/** Two threads running `count++` under a schedule the reader picks, one step at a time. */
export function CounterSim() {
  const { state, dispatch, simRef } = useCounter();
  const world = replay(state.mode, state.increments, state.schedule);
  const finished = isFinished(world);
  const verdict = verdictOf(world);
  const all = enumerate(state.mode, state.increments);
  const want = expectedFinal(state.increments);
  const usesLock = state.mode === "synchronized" || state.mode === "trylock";
  const last = world.events.at(-1);
  const losing = lostUpdateSchedule(state.mode, state.increments);

  return (
    <SimFrame
      ref={simRef}
      label="Two threads, one counter"
      meta={`schedule: ${state.schedule.map((t) => THREAD_NAMES[t]).join(" ") || "none yet"}`}
      controls={
        <>
          <OptionPicker
            label="Protect count with"
            options={MODES.map((m) => ({ value: m, label: MODE_LABELS[m] }))}
            value={state.mode}
            onChange={(mode) => dispatch({ type: "set", mode })}
          />
          <OptionPicker
            label="Increments per thread"
            options={[
              { value: "1", label: "1" },
              { value: "2", label: "2" },
            ]}
            value={String(state.increments)}
            onChange={(v) => dispatch({ type: "set", increments: Number(v) })}
          />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => dispatch({ type: "reset" })}>
              <RotateCcw aria-hidden /> Reset
            </Button>
            <Button size="sm" variant="outline" onClick={() => dispatch({ type: "roll" })}>
              <Dices aria-hidden /> Random schedule
            </Button>
            <Button size="sm" variant="outline" disabled={!losing} onClick={() => losing && dispatch({ type: "set", schedule: losing })}>
              <Zap aria-hidden /> Show a bad schedule
            </Button>
          </div>
        </>
      }
      footnote={`You are the scheduler: each button runs one step of one thread. Both threads start with count = 0 and each does ${state.increments} × count++, so the right answer is ${want}.`}
    >
      <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2">
        <div>
          <p className="font-mono text-[10px] tracking-widest text-muted-foreground uppercase">count (shared)</p>
          <p className="font-mono text-3xl leading-8 tabular-nums">{world.shared}</p>
        </div>
        {usesLock && (
          <p className={cn("flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs", world.lockOwner !== null ? "border-flow-side/60 bg-flow-side/10" : "text-muted-foreground")}>
            <Lock aria-hidden className="size-3.5" />
            {world.lockOwner !== null ? `held by ${THREAD_NAMES[world.lockOwner]}` : "free"}
          </p>
        )}
        {world.mode === "atomic" && <p className="text-xs text-muted-foreground">CAS retries: {world.casFailures}</p>}
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        {([0, 1] as const).map((t) => (
          <ThreadColumn key={t} world={world} t={t} onStep={() => dispatch({ type: "step", thread: t })} />
        ))}
      </div>

      <p className="mt-2 min-h-12 text-sm leading-5 text-pretty" aria-live="polite">
        {finished && verdict ? (
          <>
            <strong className={VERDICT_TEXT[verdict].tone}>
              count = {world.shared} (expected {want}). {VERDICT_TEXT[verdict].text}
            </strong>
          </>
        ) : last ? (
          last.text
        ) : (
          "Pick a thread to run its first step."
        )}
      </p>

      <div className="mt-1 rounded-lg border p-2">
        <p className="text-xs font-medium">
          All {all.schedules.toLocaleString("en-US")} possible schedules, by final count
        </p>
        <ul className="mt-1.5 space-y-1">
          {all.outcomes.map((o) => {
            const ok = o.final === want;
            return (
              <li key={o.final} className="flex items-center gap-2 font-mono text-[11px]">
                <span className="w-14 shrink-0">count = {o.final}</span>
                <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <span
                    className={cn("block h-full rounded-full motion-reduce:transition-none", ok ? "bg-flow-success" : "bg-flow-failure")}
                    style={{ width: `${(o.schedules / all.schedules) * 100}%` }}
                  />
                </span>
                <span className="w-24 shrink-0 text-right tabular-nums">
                  {o.schedules.toLocaleString("en-US")} ({Math.round((o.schedules / all.schedules) * 100)}%)
                </span>
              </li>
            );
          })}
        </ul>
        {state.mode === "atomic" && (
          <p className="mt-1 text-[11px] text-muted-foreground">
            {all.casRetrySchedules.toLocaleString("en-US")} of these schedules make a CAS fail and retry, and still end on {want}.
          </p>
        )}
      </div>
      <Legend
        className="mt-2"
        items={[
          { label: "right answer", colour: "var(--flow-success)" },
          { label: "wrong answer", colour: "var(--flow-failure)" },
          { label: "next step", colour: "var(--flow-primary)" },
        ]}
      />
    </SimFrame>
  );
}
