"use client";

import { Lock, RotateCcw, Skull } from "lucide-react";
import { Button } from "@/components/ui/button";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  LOCK_ORDERS,
  THREAD_NAMES,
  canStepDeadlock,
  deadlockProgram,
  deadlockStatus,
  enumerateDeadlock,
  findDeadlockSchedule,
  hasCycle,
  isDeadlockBlocked,
  nextDeadlockOp,
  replayDeadlock,
  waitFor,
  type DeadlockOp,
  type DeadlockWorld,
  type LockName,
  type LockOrder,
  type ThreadId,
} from "@/lib/sim/java-concurrency";
import { cn } from "@/lib/utils";
import { useLocks } from "./store";

const ORDER_LABELS: Record<LockOrder, string> = {
  opposite: "A: X then Y, B: Y then X",
  same: "Both: X then Y (global order)",
  trylock: "B uses tryLock with a timeout",
};

const opText = (op: DeadlockOp) => (op.kind === "work" ? "work()" : op.kind === "trylock" ? `${op.lock}.tryLock(timeout)` : `${op.lock}.${op.kind}()`);

function Column({ world, t, onStep }: { world: DeadlockWorld; t: ThreadId; onStep: () => void }) {
  const ops = deadlockProgram(world.order, t);
  const next = nextDeadlockOp(world, t);
  const blocked = isDeadlockBlocked(world, t);
  const status = world.backedOff[t] ? "backed off" : next === null ? "finished" : blocked ? `waiting for ${next.lock}` : "ready";
  return (
    <div className="rounded-lg border p-2">
      <div className="flex items-center justify-between">
        <p className="font-mono text-xs font-medium">Thread {THREAD_NAMES[t]}</p>
        <p className={cn("text-[10px]", blocked ? "text-flow-failure" : "text-muted-foreground")}>{status}</p>
      </div>
      <ol className="mt-1.5 space-y-0.5 font-mono text-[11px] leading-4">
        {ops.map((op, i) => (
          <li
            key={i}
            aria-current={world.pcs[t] === i && next !== null ? "step" : undefined}
            className={cn(
              "rounded px-1.5 py-0.5",
              world.pcs[t] === i && next !== null ? (blocked ? "bg-flow-failure/15 font-medium" : "bg-flow-primary/15 font-medium") : "text-muted-foreground",
              (world.pcs[t] > i || next === null) && "opacity-50",
            )}
          >
            {opText(op)}
          </li>
        ))}
      </ol>
      <Button size="xs" variant="outline" className="mt-1.5 w-full" disabled={!canStepDeadlock(world, t)} onClick={onStep}>
        {next === null ? "Done" : blocked ? "Blocked" : `Run ${THREAD_NAMES[t]}: ${opText(next)}`}
      </Button>
    </div>
  );
}

/** Two threads, two locks: the reader steps them and sees which schedules deadlock. */
export function DeadlockSim() {
  const { state, dispatch, simRef } = useLocks();
  const world = replayDeadlock(state.order, state.schedule);
  const status = deadlockStatus(world);
  const all = enumerateDeadlock(state.order);
  const bad = findDeadlockSchedule(state.order);
  const last = world.events.at(-1);
  const cycle = hasCycle(world);

  return (
    <SimFrame
      ref={simRef}
      label="Two locks, two threads"
      meta={`${all.schedules} schedules`}
      controls={
        <>
          <OptionPicker
            label="Lock order"
            options={LOCK_ORDERS.map((o) => ({ value: o, label: ORDER_LABELS[o] }))}
            value={state.order}
            onChange={(order) => dispatch({ type: "set", order })}
          />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => dispatch({ type: "reset" })}>
              <RotateCcw aria-hidden /> Reset
            </Button>
            <Button size="sm" variant="outline" disabled={!bad} onClick={() => bad && dispatch({ type: "set", schedule: bad })}>
              <Skull aria-hidden /> Show me a deadlock
            </Button>
          </div>
        </>
      }
      footnote="Each thread locks, works, then unlocks in reverse order. Blocking on a held lock is the only way a thread waits."
    >
      <div className="mt-3 grid grid-cols-2 gap-2">
        {(["X", "Y"] as LockName[]).map((l) => (
          <p
            key={l}
            className={cn(
              "flex items-center justify-between rounded-lg border px-3 py-2 text-sm",
              world.owner[l] !== null ? "border-flow-side/60 bg-flow-side/10" : "text-muted-foreground",
            )}
          >
            <span className="flex items-center gap-1.5 font-mono">
              <Lock aria-hidden className="size-3.5" /> lock {l}
            </span>
            <span>{world.owner[l] !== null ? `held by ${THREAD_NAMES[world.owner[l] as ThreadId]}` : "free"}</span>
          </p>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {([0, 1] as const).map((t) => (
          <Column key={t} world={world} t={t} onStep={() => dispatch({ type: "step", thread: t })} />
        ))}
      </div>
      <p className="mt-2 min-h-16 text-sm leading-5 text-pretty" aria-live="polite">
        {status === "deadlock" ? (
          <strong className="text-flow-failure">
            Deadlock.{" "}
            {cycle
              ? waitFor(world)
                  .map((e) => `${THREAD_NAMES[e.waiter]} waits for ${e.lock}, held by ${THREAD_NAMES[e.holder]}`)
                  .join("; ")
              : ""}
            . Neither can ever move again.
          </strong>
        ) : status === "finished" ? (
          <strong className="text-flow-success">
            {world.backedOff[0] || world.backedOff[1] ? "Finished: one thread backed off and can retry later." : "Both threads finished."}
          </strong>
        ) : last ? (
          last.text
        ) : (
          "Run a step of either thread."
        )}
      </p>
      <p className="rounded-lg border px-3 py-2 text-xs">
        Of all <strong>{all.schedules}</strong> schedules: <span className="text-flow-success">{all.finished} finish</span>,{" "}
        <span className="text-flow-failure">{all.deadlocked} deadlock</span>
        {all.backedOff > 0 && (
          <>
            , <span className="text-flow-side">{all.backedOff} end with a thread backing off</span>
          </>
        )}
        .
      </p>
    </SimFrame>
  );
}
