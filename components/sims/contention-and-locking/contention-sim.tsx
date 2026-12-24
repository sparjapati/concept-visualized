"use client";

import { useRef } from "react";
import { Pause, Play, RotateCcw, Shuffle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  ENGINES,
  MAX_ATTEMPTS,
  SHOW_ID,
  STRATEGIES,
  isolationOf,
  latest,
  outcome,
  type Engine,
  type LockWait,
  type Outcome,
  type Strategy,
  type Tone,
  type Txn,
  type TxnStatus,
  type World,
} from "@/lib/sim/contention-and-locking";
import { cn } from "@/lib/utils";
import { RACE_BUYERS, SEAT_COUNTS, type ContentionSettings, type Mode } from "./state";
import { useContention } from "./store";

const ENGINE_LABELS: Record<Engine, string> = {
  postgres: "PostgreSQL",
  mysql: "MySQL InnoDB",
};
const STRATEGY_LABELS: Record<Strategy, string> = {
  naive: "Naive",
  atomic: "Atomic",
  "for-update": "FOR UPDATE",
  optimistic: "Version",
  serializable: "Serializable",
};
const MODE_LABELS: Record<Mode, string> = {
  turns: "A and B by hand",
  race: "Race",
};

const TONE_TEXT: Record<Tone, string> = {
  neutral: "text-muted-foreground",
  primary: "text-foreground",
  success: "text-flow-success",
  failure: "text-flow-failure",
  side: "text-flow-side",
};

export const STATUS_FILL: Record<TxnStatus, string> = {
  ready: "var(--muted-foreground)",
  waiting: "var(--flow-side)",
  booked: "var(--flow-success)",
  "sold-out": "color-mix(in oklab, var(--muted-foreground) 35%, transparent)",
  "gave-up": "var(--flow-failure)",
};
const STATUS_LABELS: Record<TxnStatus, string> = {
  ready: "running",
  waiting: "waiting for a lock",
  booked: "booked",
  "sold-out": "sold out",
  "gave-up": "gave up",
};

/** N buyers racing for the last seats of one row, with the strategy the reader picks. */
export function ContentionSim() {
  const { state, dispatch, simRef } = useContention();
  const { settings, world, running } = state;
  const lastFrame = useRef<number | null>(null);
  const o = outcome(world);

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

  const set = (patch: Partial<ContentionSettings>) => dispatch({ type: "set", patch });
  const playLabel = running ? "Pause" : o.done ? "Replay" : settings.mode === "turns" ? "Play in turns" : "Play";

  const controls = (
    <>
      <div className="flex flex-wrap items-start gap-x-5 gap-y-2">
        <OptionPicker
          label="Engine"
          options={ENGINES.map((e) => ({ value: e, label: ENGINE_LABELS[e] }))}
          value={settings.engine}
          onChange={(engine) => set({ engine })}
        />
        <OptionPicker
          label="Seats left"
          options={SEAT_COUNTS.map((n) => ({
            value: String(n),
            label: String(n),
          }))}
          value={String(settings.seats)}
          onChange={(v) => set({ seats: Number(v) })}
        />
      </div>
      <OptionPicker
        label={`Strategy · ${isolationOf(settings.engine, settings.strategy)}`}
        options={STRATEGIES.map((s) => ({
          value: s,
          label: STRATEGY_LABELS[s],
        }))}
        value={settings.strategy}
        onChange={(strategy) => set({ strategy })}
      />
      <div className="flex flex-wrap items-start gap-x-5 gap-y-2">
        <OptionPicker
          label="Run"
          options={(["turns", "race"] as const).map((m) => ({
            value: m,
            label: MODE_LABELS[m],
          }))}
          value={settings.mode}
          onChange={(mode) => set({ mode })}
        />
        {settings.mode === "race" && (
          <OptionPicker
            label="Buyers"
            options={RACE_BUYERS.map((n) => ({
              value: String(n),
              label: String(n),
            }))}
            value={String(settings.raceBuyers)}
            onChange={(v) => set({ raceBuyers: Number(v) })}
          />
        )}
        {settings.strategy === "for-update" && (
          <OptionPicker
            label="Row already locked"
            options={(["wait", "nowait"] as const).map((l) => ({
              value: l,
              label: l === "wait" ? "Wait" : "NOWAIT",
            }))}
            value={settings.lockWait}
            onChange={(lockWait: LockWait) => set({ lockWait })}
          />
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {settings.mode === "race" && (
          <Button variant="ghost" size="sm" onClick={() => dispatch({ type: "shuffle" })}>
            <Shuffle aria-hidden />
            New interleaving
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "setRunning", on: !running })}>
          {running ? <Pause aria-hidden /> : <Play aria-hidden />}
          {playLabel}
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
      label="Booking the last seats"
      meta={`${o.steps} statement${o.steps === 1 ? "" : "s"}`}
      controls={controls}
      footnote={`${ENGINE_LABELS[settings.engine]}’s documented rules, one statement per step; lock waiters served in arrival order (simplified). Retries restart the transaction, at most ${MAX_ATTEMPTS} attempts (illustrative).`}
    >
      <RowCard world={world} strategy={settings.strategy} />
      {settings.mode === "turns" ? (
        <div className="mt-2 grid grid-cols-2 gap-2">
          {world.txns.map((t, i) => (
            <TxnPanel key={t.name} txn={t} onStep={() => dispatch({ type: "step", txn: i })} />
          ))}
        </div>
      ) : (
        <Crowd world={world} />
      )}
      <Caption settings={settings} o={o} world={world} />
      <dl className="mt-2 grid grid-cols-4 gap-1.5 text-center">
        <Stat label="booked" value={o.booked} tone={o.booked > 0 ? "success" : undefined} />
        <Stat label="seats left" value={o.seatsLeft} />
        <Stat label="oversold" value={o.oversold} tone={o.oversold > 0 ? "failure" : undefined} />
        <Stat label="lost upd." value={o.lostUpdates} tone={o.lostUpdates > 0 ? "failure" : undefined} />
        <Stat label="retries" value={o.retries} tone={o.retries > 0 ? "side" : undefined} />
        <Stat label="deadlocks" value={o.deadlocks} tone={o.deadlocks > 0 ? "failure" : undefined} />
        <Stat label="max wait" value={o.maxWait} tone={o.maxWait > 0 ? "side" : undefined} />
        <Stat label="gave up" value={o.gaveUp} tone={o.gaveUp > 0 ? "failure" : undefined} />
      </dl>
    </SimFrame>
  );
}

/** The contended row: committed value, the holder's uncommitted write, and who holds or waits for its lock. */
function RowCard({ world, strategy }: { world: World; strategy: Strategy }) {
  const row = latest(world);
  const name = (i: number) => world.txns[i].name;
  const lock = world.lock;
  const waiting = world.queue.map((q) => name(q.txn));
  return (
    <div className="mt-2 rounded-lg border bg-muted/40 px-2.5 py-2 font-mono text-[11px] leading-5">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <span className="text-muted-foreground">shows · id {SHOW_ID}</span>
        <span>
          seats <strong className="text-base tabular-nums">{row.seats}</strong>
        </span>
        {strategy === "optimistic" && (
          <span>
            version <strong className="tabular-nums">{row.version}</strong>
          </span>
        )}
        <span className="text-muted-foreground">bookings {world.txns.filter((t) => t.status === "booked").length}</span>
      </div>
      <div className="text-muted-foreground">
        {world.pending ? (
          <span className="text-flow-primary">
            {name(world.pending.txn)} wrote seats {world.pending.seats}, not committed: others still read {row.seats}
          </span>
        ) : (
          "no uncommitted write"
        )}
      </div>
      <div className={cn(lock || waiting.length ? "text-flow-side" : "text-muted-foreground")}>
        {lock ? `${lock.mode === "X" ? "exclusive" : "shared"} lock: ${lock.holders.map(name).join(", ")}` : "row not locked"}
        {waiting.length > 0 &&
          ` · waiting: ${waiting.length > 6 ? `${waiting.slice(0, 6).join(", ")} +${waiting.length - 6}` : waiting.join(", ")}`}
      </div>
    </div>
  );
}

const LINES_SHOWN = 2;

/** One buyer's transaction: its last statements and their results, and a button to run its next one. */
function TxnPanel({ txn, onStep }: { txn: Txn; onStep: () => void }) {
  const lines = txn.lines.slice(-LINES_SHOWN);
  const hidden = txn.lines.length - lines.length;
  return (
    <div className="flex min-w-0 flex-col rounded-lg border p-2">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="font-mono text-xs font-medium">Buyer {txn.name}</span>
        <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
          <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: STATUS_FILL[txn.status] }} />
          {STATUS_LABELS[txn.status]}
          {txn.attempt > 1 && ` · try ${txn.attempt}`}
        </span>
      </div>
      <ol className="mt-1 min-h-[6rem] flex-1 space-y-1 font-mono text-[10px] leading-[14px]" aria-live="polite">
        {hidden > 0 && <li className="text-muted-foreground">… {hidden} earlier</li>}
        {lines.map((l, k) => (
          <li key={hidden + k} className="break-words">
            <span className="text-muted-foreground">{l.sql}</span>
            {l.result && <span className={cn("block", TONE_TEXT[l.tone])}>→ {l.result}</span>}
          </li>
        ))}
      </ol>
      <Button variant="outline" size="sm" className="mt-1.5 w-full" disabled={txn.status !== "ready"} onClick={onStep}>
        Step {txn.name}
      </Button>
    </div>
  );
}

/** A crowd of buyers as dots coloured by status, and the latest events. */
function Crowd({ world }: { world: World }) {
  const events = world.events.slice(-4).reverse();
  return (
    <div className="mt-2 rounded-lg border p-2">
      <ul className="flex flex-wrap gap-1" aria-label="Buyers by status">
        {world.txns.map((t) => (
          <li
            key={t.name}
            title={`${t.name}: ${STATUS_LABELS[t.status]}${t.retries ? `, ${t.retries} retries` : ""}`}
            className={cn(
              "flex size-5 items-center justify-center rounded-full font-mono text-[8px] motion-safe:transition-colors",
              t.retries > 0 && "ring-1 ring-flow-side",
            )}
            style={{
              backgroundColor: STATUS_FILL[t.status],
              color: "var(--background)",
            }}
          >
            {t.name.slice(1)}
          </li>
        ))}
      </ul>
      <Legend
        className="mt-1.5"
        items={(["waiting", "booked", "sold-out", "gave-up"] as const).map((s) => ({ label: STATUS_LABELS[s], colour: STATUS_FILL[s] }))}
      />
      <ol className="mt-1.5 min-h-[4.5rem] space-y-0.5 font-mono text-[10px] leading-4">
        {events.length === 0 && <li className="text-muted-foreground">Press Play: each step, a random buyer runs its next statement.</li>}
        {events.map((e, k) => (
          <li key={`${e.tick}-${k}`} className={TONE_TEXT[e.tone]}>
            {e.tick}: {e.text}
          </li>
        ))}
      </ol>
    </div>
  );
}

const STRATEGY_HINT: Record<Strategy, string> = {
  naive: "Each buyer reads the count, checks it in code, and writes back the number it computed.",
  atomic: "One statement does the check and the decrement, under the row lock.",
  "for-update": "The SELECT locks the row, so the next buyer waits until the first commits.",
  optimistic: "No lock while reading; the UPDATE only matches if the version is unchanged.",
  serializable: "The same read-then-write code as the first option, at the strictest isolation level.",
};

/** What happened, in words; announced politely. */
function Caption({ settings, o, world }: { settings: ContentionSettings; o: Outcome; world: World }) {
  let text: React.ReactNode = STRATEGY_HINT[settings.strategy];
  if (o.done) {
    if (o.oversold > 0 || o.lostUpdates > 0) {
      text = (
        <>
          <strong className="text-flow-failure">
            {o.booked} bookings for {world.config.seats} seat
            {world.config.seats === 1 ? "" : "s"}
          </strong>
          : {o.lostUpdates} decrement{o.lostUpdates === 1 ? " was" : "s were"} overwritten (lost update
          {o.lostUpdates === 1 ? "" : "s"}) because each buyer wrote a value computed from a stale read.
        </>
      );
    } else {
      const cost =
        o.deadlocks > 0
          ? `${o.deadlocks} deadlock${o.deadlocks === 1 ? "" : "s"} broken by rollback`
          : o.retries > 0
            ? `${o.retries} retr${o.retries === 1 ? "y" : "ies"}`
            : o.maxWait > 0
              ? `waits of up to ${o.maxWait} statements`
              : "no waiting";
      text = (
        <>
          <strong className="text-flow-success">Correct:</strong> {o.booked} booked, {o.soldOut} told “sold out”
          {o.gaveUp > 0 && (
            <>
              , {o.gaveUp} gave up after {MAX_ATTEMPTS} attempts
            </>
          )}
          . The price: {cost}.
        </>
      );
    }
  }
  return (
    <p className="mt-2 min-h-[3.75rem] rounded-lg bg-muted px-2.5 py-2 text-xs leading-5" aria-live="polite">
      {text}
    </p>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "failure" | "side" | "success" }) {
  return (
    <div className="rounded-lg border px-1 py-0.5">
      <dt className="font-mono text-[9.5px] tracking-wider text-muted-foreground uppercase">{label}</dt>
      <dd
        className={cn(
          "font-mono text-sm tabular-nums",
          tone === "failure" && "text-flow-failure",
          tone === "side" && "text-flow-side",
          tone === "success" && "text-flow-success",
        )}
      >
        {value}
      </dd>
    </div>
  );
}
