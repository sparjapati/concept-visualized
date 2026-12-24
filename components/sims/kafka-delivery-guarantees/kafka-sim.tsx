"use client";

import { useRef } from "react";
import { Minus, Pause, Play, Plus, RotateCcw, ServerCrash, SkipForward, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  ACKS,
  BROKERS,
  COMMIT_MODES,
  KEYS,
  MAX_CONSUMERS,
  MAX_PARTITIONS,
  MIN_INSYNC,
  MIN_PARTITIONS,
  REPLICATION_FACTOR,
  TOTAL_RECORDS,
  activeConsumers,
  awaitingAck,
  isSkipped,
  keyTag,
  lagOf,
  outcome,
  recLabel,
  type Acks,
  type CommitMode,
  type KeyMode,
  type Outcome,
  type Partition,
  type Tone,
  type World,
} from "@/lib/sim/kafka-delivery-guarantees";
import { cn } from "@/lib/utils";
import type { KafkaSettings } from "./state";
import { useKafka } from "./store";

const COMMIT_LABELS: Record<CommitMode, string> = {
  before: "Before",
  after: "After",
  transactional: "In a txn",
};
const ACK_LABELS: Record<Acks, string> = { "0": "0", "1": "1", all: "all" };
const KEY_LABELS: Record<KeyMode, string> = { keyed: "User id", none: "None" };

const TONE_TEXT: Record<Tone, string> = {
  neutral: "text-muted-foreground",
  primary: "text-foreground",
  success: "text-flow-success",
  failure: "text-flow-failure",
  side: "text-flow-side",
};

/** How many offsets of each partition's log are drawn. */
const WINDOW = 10;

const keyColour = (key: string) => entityColour(Math.max(0, (KEYS as readonly string[]).indexOf(key)));

/** A producer, a three-broker topic and a consumer group: offsets, commits, crashes and what they cost. */
export function KafkaSim() {
  const { state, dispatch, simRef } = useKafka();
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

  const set = (patch: Partial<KafkaSettings>) => dispatch({ type: "set", patch });
  const liveCount = activeConsumers(world).length;
  const removable = world.consumers.filter((c) => c.status === "active" && c.member && !c.leaving).length > 1;

  const controls = (
    <>
      <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
        <OptionPicker
          label="Partitions"
          options={Array.from({ length: MAX_PARTITIONS - MIN_PARTITIONS + 1 }, (_, i) => {
            const n = String(i + MIN_PARTITIONS);
            return { value: n, label: n };
          })}
          value={String(settings.partitions)}
          onChange={(v) => set({ partitions: Number(v) })}
        />
        <div className="space-y-1.5">
          <p className="text-xs font-medium">Consumers</p>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Remove a consumer"
              disabled={world.tick === 0 ? settings.consumers <= 1 : !removable || o.done}
              onClick={() => dispatch({ type: "removeConsumer" })}
            >
              <Minus aria-hidden />
            </Button>
            <span className="w-6 text-center font-mono text-sm tabular-nums" aria-live="polite">
              {liveCount}
            </span>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Add a consumer"
              disabled={liveCount >= MAX_CONSUMERS || o.done}
              onClick={() => dispatch({ type: "addConsumer" })}
            >
              <Plus aria-hidden />
            </Button>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-start gap-x-5 gap-y-2">
        <OptionPicker
          label="Commit offset"
          options={COMMIT_MODES.map((m) => ({ value: m, label: COMMIT_LABELS[m] }))}
          value={settings.commit}
          onChange={(commit) => set({ commit })}
        />
        <OptionPicker
          label="Record key"
          options={(["keyed", "none"] as const).map((k) => ({ value: k, label: KEY_LABELS[k] }))}
          value={settings.keys}
          onChange={(keys) => set({ keys })}
        />
      </div>
      <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
        <OptionPicker
          label="acks"
          options={ACKS.map((a) => ({ value: a, label: ACK_LABELS[a] }))}
          value={settings.acks}
          onChange={(acks) => set({ acks })}
        />
        <div className="space-y-1.5">
          <p className="text-xs font-medium">Crash</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              aria-label="Crash a consumer mid-batch"
              disabled={o.done || world.pendingCrash || world.consumers.every((c) => c.status !== "active")}
              onClick={() => dispatch({ type: "crashConsumer" })}
            >
              <Zap aria-hidden />
              {world.pendingCrash ? "Pending…" : "Consumer"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              aria-label="Crash a partition leader"
              disabled={o.done || world.brokerDown !== null}
              onClick={() => dispatch({ type: "crashBroker" })}
            >
              <ServerCrash aria-hidden />
              Leader
            </Button>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-1">
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "setRunning", on: !running })}>
          {running ? <Pause aria-hidden /> : <Play aria-hidden />}
          {running ? "Pause" : o.done ? "Replay" : "Play"}
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Step one tick" disabled={o.done} onClick={() => dispatch({ type: "step" })}>
          <SkipForward aria-hidden />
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
      label="Topic “orders”, one group"
      meta={`tick ${world.tick}`}
      controls={controls}
      footnote={
        <>
          <Legend
            items={[
              { label: "committed", colour: "var(--flow-success)", shape: "square" },
              { label: "in a batch", colour: "var(--flow-primary)", shape: "ring" },
              { label: "not replicated", colour: "var(--muted-foreground)", shape: "ring" },
              { label: "skipped", colour: "var(--flow-failure)", shape: "ring" },
              { label: "duplicate", colour: "var(--flow-side)", shape: "ring" },
            ]}
          />
          <p className="mt-1.5">
            Real murmur2 hashing, range assignment, RF {REPLICATION_FACTOR}, min.insync {MIN_INSYNC}; eager rebalances. Timings illustrative.
          </p>
        </>
      }
    >
      <ProducerLine world={world} acks={settings.acks} />
      <div className="mt-2 space-y-1" role="list" aria-label="Partitions">
        {world.partitions.map((p) => (
          <PartitionRow key={p.index} world={world} p={p} />
        ))}
      </div>
      <ConsumerLine world={world} />
      <KeyOrder world={world} />
      <Caption world={world} o={o} />
      <dl className="mt-2 grid grid-cols-4 gap-1.5 text-center">
        <Stat label="sent" value={o.produced} />
        <Stat label="processed" value={o.processed} tone={o.done && o.processed === o.produced ? "success" : undefined} />
        <Stat label="lost" value={o.lost} tone={o.lost > 0 ? "failure" : undefined} />
        <Stat label="dupes" value={o.duplicates} tone={o.duplicates > 0 ? "side" : undefined} />
        <Stat label="lag" value={o.lag} tone={o.lag > 6 ? "side" : undefined} />
        <Stat label="out of order" value={o.orderBreaks} tone={o.orderBreaks > 0 ? "failure" : undefined} />
        <Stat label="rebalances" value={o.rebalances} tone={o.rebalances > 0 ? "side" : undefined} />
        <Stat label="aborted" value={o.aborted} tone={o.aborted > 0 ? "success" : undefined} />
      </dl>
    </SimFrame>
  );
}

/** The producer's progress and the three brokers. */
function ProducerLine({ world, acks }: { world: World; acks: Acks }) {
  const waiting = awaitingAck(world);
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px]">
      <span className="text-muted-foreground">
        sent {world.produced}/{TOTAL_RECORDS}
        {acks === "all" && waiting > 0 && ` · ${waiting} unacked`}
        {world.retries.length > 0 && <span className="text-flow-side"> · {world.retries.length} to retry</span>}
      </span>
      <span className="ml-auto flex gap-1" aria-label="Brokers">
        {Array.from({ length: BROKERS }, (_, b) => (
          <span
            key={b}
            className={cn(
              "rounded border px-1.5 leading-5",
              world.brokerDown === b ? "border-flow-failure text-flow-failure line-through" : "text-muted-foreground",
            )}
          >
            B{b + 1}
          </span>
        ))}
      </span>
    </div>
  );
}

/** One partition: its leader, owner, the last offsets of its log, the committed offset and the lag. */
function PartitionRow({ world, p }: { world: World; p: Partition }) {
  const len = p.log.length;
  const start = Math.max(0, Math.min(p.committed - 1, len - WINDOW + 1));
  const owner = p.owner === null ? null : world.consumers[p.owner];
  const batch = owner?.batch && owner.batch.partition === p.index ? owner.batch : null;
  const lag = lagOf(p);
  return (
    <div
      role="listitem"
      aria-label={`Partition ${p.index}: ${len} records, committed offset ${p.committed}, lag ${lag}`}
      className="flex items-center gap-1.5"
    >
      <div className="w-11 shrink-0 font-mono text-[10px] leading-3">
        <div className="font-medium">p{p.index}</div>
        <div className="text-muted-foreground">
          {p.leader === null ? <span className="text-flow-failure">no leader</span> : `B${p.leader + 1}`}
          {owner && ` ${owner.name}`}
        </div>
      </div>
      <ol className="grid min-w-0 flex-1 grid-cols-10 gap-0.5">
        {Array.from({ length: WINDOW }, (_, k) => {
          const offset = start + k;
          const r = p.log[offset];
          const committedMark = offset === p.committed;
          if (!r) {
            return (
              <li key={offset} className="relative h-[22px] rounded-sm border border-dashed border-border/60">
                {committedMark && <CommitBar />}
              </li>
            );
          }
          const effects = world.effects[r.id] ?? 0;
          const inBatch = batch ? batch.offsets.slice(batch.done).includes(offset) : false;
          const unreplicated = offset >= p.hw;
          const skipped = isSkipped(world, p, r);
          const colour = keyColour(r.key);
          return (
            <li
              key={offset}
              title={`offset ${offset}: ${recLabel(r)} (key “${r.key}”)${effects > 1 ? `, processed ${effects}×` : ""}`}
              className={cn(
                "relative flex h-[22px] min-w-0 items-center justify-center overflow-hidden rounded-sm border font-mono text-[9px] leading-none motion-safe:transition-opacity",
                offset < p.committed && !skipped && "opacity-45",
                unreplicated && "border-dashed opacity-50",
                inBatch && "ring-2 ring-flow-primary",
                skipped && "border-flow-failure text-flow-failure line-through ring-1 ring-flow-failure",
                effects > 1 && "ring-2 ring-flow-side",
              )}
              style={{
                backgroundColor: `color-mix(in oklab, ${colour} 28%, transparent)`,
                borderColor: skipped ? undefined : colour,
              }}
            >
              {recLabel(r)}
              {committedMark && <CommitBar />}
            </li>
          );
        })}
      </ol>
      <div className={cn("w-9 shrink-0 text-right font-mono text-[10px] tabular-nums", lag > 6 ? "text-flow-side" : "text-muted-foreground")}>
        lag {lag}
      </div>
    </div>
  );
}

/** The committed offset: a green bar before the first offset a new owner would read. */
function CommitBar() {
  return <span aria-hidden className="absolute inset-y-[-3px] left-[-2px] w-[3px] rounded-full bg-flow-success" />;
}

/** Every consumer in the group: what it owns and how far through its batch it is. */
function ConsumerLine({ world }: { world: World }) {
  const shown = world.consumers.filter((c) => c.status !== "left");
  return (
    <ul className="mt-2 flex flex-wrap gap-1 font-mono text-[10px]" aria-label="Consumers">
      {shown.map((c) => {
        const crashed = c.status === "crashed";
        const idle = !crashed && c.partitions.length === 0;
        return (
          <li
            key={c.name}
            className={cn(
              "rounded border px-1.5 leading-5",
              crashed && "border-flow-failure text-flow-failure",
              c.leaving && "border-flow-side text-flow-side",
              idle && "text-muted-foreground",
            )}
          >
            {c.name}{" "}
            {crashed
              ? c.member
                ? "crashed"
                : "restarting"
              : idle
                ? "idle"
                : `p${c.partitions.join(",p")}${c.batch ? ` ${c.batch.done}/${c.batch.offsets.length}` : ""}`}
            {c.leaving && " leaving"}
          </li>
        );
      })}
      {world.rebalancePending && <li className="px-1 leading-5 text-flow-side">rebalance pending…</li>}
    </ul>
  );
}

/** The newest record applied per key, red when a key's records were applied out of order. */
function KeyOrder({ world }: { world: World }) {
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px]">
      <span className="text-muted-foreground">applied per key:</span>
      {KEYS.map((k) => {
        const last = world.lastSeq[k];
        const broken = (world.keyBreaks[k] ?? 0) > 0;
        return (
          <span key={k} className={cn("flex items-center gap-0.5", broken ? "text-flow-failure" : "text-muted-foreground")}>
            <span aria-hidden className="size-2 rounded-[2px]" style={{ backgroundColor: keyColour(k) }} />
            {keyTag(k)}
            {last ?? "–"}
            {broken && "!"}
          </span>
        );
      })}
    </div>
  );
}

const HINT: Record<CommitMode, string> = {
  before: "Commits the batch’s end offset as soon as it is polled, then processes: at most once.",
  after: "Processes the batch, then commits its end offset: at least once.",
  transactional: "Writes each batch’s outputs and its offsets in one Kafka transaction: exactly once for a read_committed reader.",
};

/** What just happened, in words; announced politely. */
function Caption({ world, o }: { world: World; o: Outcome }) {
  const last = world.events.at(-1);
  let text: React.ReactNode = HINT[world.config.commit];
  if (o.done) {
    const bad = o.lost > 0 || o.duplicates > 0 || o.orderBreaks > 0;
    text = bad ? (
      <>
        <strong className="text-flow-failure">Done:</strong> {o.processed} of {o.produced} processed
        {o.lost > 0 && <>, {o.lost} lost{o.lostOnWrite > 0 ? ` (${o.lostOnWrite} on write)` : ""}</>}
        {o.duplicates > 0 && <>, {o.duplicates} processed twice</>}
        {o.orderBreaks > 0 && <>, {o.orderBreaks} applied out of order</>}.
      </>
    ) : (
      <>
        <strong className="text-flow-success">Done:</strong> all {o.produced} records processed exactly once, in order per key
        {o.aborted > 0 && <> ({o.aborted} aborted output{o.aborted === 1 ? "" : "s"} never seen)</>}
        {o.dedupedRetries > 0 && <> ({o.dedupedRetries} duplicate retr{o.dedupedRetries === 1 ? "y" : "ies"} dropped by the broker)</>}.
      </>
    );
  } else if (world.pendingCrash) {
    text = "Waiting for a consumer to be part-way through a batch…";
  } else if (last && world.tick - last.tick <= 3) {
    text = <span className={TONE_TEXT[last.tone]}>{last.text}</span>;
  }
  return (
    <p className="mt-2 min-h-[3.25rem] rounded-lg bg-muted px-2.5 py-1.5 text-xs leading-5" aria-live="polite">
      {text}
    </p>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "failure" | "side" | "success" }) {
  return (
    <div className="rounded-lg border px-1 py-0.5">
      <dt className="font-mono text-[9px] tracking-wider text-muted-foreground uppercase">{label}</dt>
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
