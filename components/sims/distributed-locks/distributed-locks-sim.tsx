"use client";

import { useRef } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  FAULTS,
  LOCK_STYLES,
  TTL,
  WORKERS,
  believersUpTo,
  formatTicks,
  runFor,
  snapshotAt,
  type Fault,
  type Lane,
  type LockStyle,
  type Run,
  type Snapshot,
  type Tone,
  type Write,
} from "@/lib/sim/distributed-locks";
import { cn } from "@/lib/utils";
import type { LockSettings } from "./state";
import { useLockSim } from "./store";

const STYLE_LABELS: Record<LockStyle, string> = {
  ttl: "Redis TTL",
  fenced: "TTL + token",
  session: "ZooKeeper",
};
const FAULT_LABELS: Record<Fault, string> = {
  none: "None",
  "gc-pause": "GC pause",
  "slow-write": "Slow write",
  failover: "Failover",
};

const LANE_FILL: Record<Lane, string> = {
  none: "transparent",
  waiting: "var(--flow-side)",
  holding: "var(--flow-success)",
  stale: "var(--flow-failure)",
};
const LANE_LABELS: Record<Lane, string> = {
  none: "idle",
  waiting: "waiting",
  holding: "holds the lock",
  stale: "thinks it holds it",
};
const TONE_TEXT: Record<Tone, string> = {
  neutral: "text-muted-foreground",
  primary: "text-foreground",
  success: "text-flow-success",
  failure: "text-flow-failure",
  side: "text-flow-side",
};

/** Three workers take turns on one lock to write to storage; the reader picks the lock style and a fault. */
export function DistributedLocksSim() {
  const { state, dispatch, simRef } = useLockSim();
  const { settings, tick, running } = state;
  const run = runFor(settings.style, settings.fault);
  const snap = snapshotAt(run, tick);
  const done = snap.tick >= run.end;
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

  const set = (patch: Partial<LockSettings>) => dispatch({ type: "set", patch });

  const controls = (
    <>
      <OptionPicker
        label="Lock"
        options={LOCK_STYLES.map((s) => ({ value: s, label: STYLE_LABELS[s] }))}
        value={settings.style}
        onChange={(style) => set({ style })}
      />
      <OptionPicker
        label="Fault on A"
        options={FAULTS.map((f) => ({ value: f, label: FAULT_LABELS[f] }))}
        value={settings.fault}
        onChange={(fault) => set({ fault })}
      />
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "setRunning", on: !running })}>
          {running ? <Pause aria-hidden /> : <Play aria-hidden />}
          {running ? "Pause" : done ? "Replay" : snap.tick > 0 ? "Resume" : "Play"}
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
      label="Three workers, one lock, one storage service"
      meta={`t = ${formatTicks(snap.tick)}`}
      controls={controls}
      footnote={`Illustrative timings: TTL and session timeout ${formatTicks(TTL)}, writes 0.5 s, A’s GC pause 15 s, the held packet 9 s.`}
    >
      <ServerCard run={run} snap={snap} />
      <Timeline run={run} snap={snap} />
      <StorageCard style={settings.style} snap={snap} />
      <Caption run={run} snap={snap} done={done} />
      <Stats run={run} snap={snap} />
    </SimFrame>
  );
}

/** The lock server: up or down, who holds the lock, the server-side lease left, tokens issued. */
function ServerCard({ run, snap }: { run: Run; snap: Snapshot }) {
  const zk = run.style === "session";
  const title = zk ? "ZooKeeper ensemble · /locks/report" : "Redis primary · key lock:report";
  const pct = snap.leaseLeft === null ? 0 : Math.max(0, Math.min(1, snap.leaseLeft / TTL)) * 100;
  return (
    <div className="mt-2 rounded-lg border bg-muted/40 px-2.5 py-2 font-mono text-[11px] leading-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-muted-foreground">{title}</span>
        <span className={snap.up ? "text-flow-success" : "text-flow-failure"}>{snap.up ? "up" : zk ? "electing" : "down"}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-2">
        <span>
          holder <strong>{snap.holder === null ? "none" : WORKERS[snap.holder]}</strong>
        </span>
        <span className="text-muted-foreground">{zk ? "session left" : "TTL left"}</span>
        <span
          className="relative h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-muted"
          role="meter"
          aria-label={zk ? "Holder's session time left" : "Lock key's TTL left"}
          aria-valuemin={0}
          aria-valuemax={TTL / 10}
          aria-valuenow={snap.leaseLeft === null ? 0 : snap.leaseLeft / 10}
        >
          <span
            className="absolute inset-y-0 left-0 rounded-full"
            style={{ width: `${pct}%`, backgroundColor: pct < 30 ? "var(--flow-failure)" : "var(--flow-success)" }}
          />
        </span>
        <span className="w-9 text-right tabular-nums">{snap.leaseLeft === null ? "–" : formatTicks(snap.leaseLeft)}</span>
      </div>
      <div className="text-muted-foreground">
        {run.style === "ttl" && "no fencing token: storage can’t tell holders apart"}
        {run.style === "fenced" && <>INCR lock:report:token → tokens issued: {snap.counter}</>}
        {zk && (
          <>
            nodes:{" "}
            {snap.queue.length === 0
              ? "none"
              : snap.queue.map((q) => `lock-${q.seq} (${WORKERS[q.worker]})`).join(" ← ")}
          </>
        )}
      </div>
    </div>
  );
}

type Segment = { from: number; to: number; lane: Lane; paused: boolean };

function segmentsOf(run: Run, worker: number, upTo: number): Segment[] {
  const out: Segment[] = [];
  for (let t = 0; t <= upTo; t++) {
    const lane = run.lanes[worker][t];
    const paused = run.paused[worker][t];
    const last = out[out.length - 1];
    if (last && last.lane === lane && last.paused === paused) last.to = t + 1;
    else out.push({ from: t, to: t + 1, lane, paused });
  }
  return out.filter((s) => s.lane !== "none");
}

const pctOf = (t: number, end: number) => `${(t / (end + 1)) * 100}%`;

/** One lane per worker: waiting, holding, or thinks it holds; GC pauses striped; writes as dots where they reach storage. */
function Timeline({ run, snap }: { run: Run; snap: Snapshot }) {
  const end = run.end;
  const marks = snap.events.filter((e) => e.mark);
  return (
    <div className="mt-2 rounded-lg border p-2">
      <div className="space-y-1.5">
        {WORKERS.map((w, i) => {
          const lane = snap.lanes[i];
          const token = run.workers[i].token;
          const acquired = run.acquiredAt[i] >= 0 && run.acquiredAt[i] <= snap.tick;
          return (
            <div key={w}>
              <div className="flex flex-wrap items-baseline gap-x-1.5 font-mono text-[10px] leading-4">
                <span className="font-semibold" style={{ color: entityColour(i) }}>
                  {w}
                </span>
                <span className={lane === "stale" ? "text-flow-failure" : "text-muted-foreground"}>{LANE_LABELS[lane]}</span>
                {snap.paused[i] && <span className="text-flow-failure">· frozen (GC)</span>}
                {token !== null && acquired && <span className="text-muted-foreground">· token {token}</span>}
              </div>
              <div className="relative h-3.5 rounded-sm bg-muted/60">
                {segmentsOf(run, i, snap.tick).map((s) => (
                  <span
                    key={s.from}
                    className="absolute inset-y-0"
                    style={{
                      left: pctOf(s.from, end),
                      width: pctOf(s.to - s.from, end),
                      backgroundColor: LANE_FILL[s.lane],
                      backgroundImage: s.paused
                        ? "repeating-linear-gradient(135deg, transparent 0 3px, color-mix(in oklab, var(--background) 70%, transparent) 3px 5px)"
                        : undefined,
                    }}
                  />
                ))}
                {run.writes
                  .filter((wr) => wr.from === i && wr.sentAt <= snap.tick)
                  .map((wr) => (
                    <WriteMark key={wr.sentAt} write={wr} tick={snap.tick} end={end} />
                  ))}
                <span aria-hidden className="absolute -inset-y-0.5 w-px bg-foreground/50" style={{ left: pctOf(snap.tick, end) }} />
              </div>
            </div>
          );
        })}
      </div>
      <div className="relative mt-0.5 h-2.5 overflow-hidden text-[8px] leading-none text-flow-failure" aria-hidden>
        {marks.map((m) => (
          <span key={`${m.tick}-${m.mark}`} className="absolute top-0 -translate-x-1/2" style={{ left: pctOf(m.tick, end) }}>
            ▲
          </span>
        ))}
      </div>
      <p className="min-h-4 font-mono text-[10px] leading-4 text-flow-failure">
        {marks.map((m) => `▲ ${formatTicks(m.tick)} ${m.mark}`).join(" · ")}
      </p>
      <Legend
        className="mt-0.5 text-[10px]"
        items={[
          { label: "holds", colour: LANE_FILL.holding, shape: "square" },
          { label: "waiting", colour: LANE_FILL.waiting, shape: "square" },
          { label: "thinks it holds", colour: LANE_FILL.stale, shape: "square" },
          { label: "write accepted", colour: "var(--flow-primary)" },
          { label: "rejected", colour: "var(--muted-foreground)", shape: "ring" },
        ]}
      />
    </div>
  );
}

/** A write in flight (a line from send to now) and, once it lands, a dot: blue accepted, red accepted though stale, ring rejected. */
function WriteMark({ write, tick, end }: { write: Write; tick: number; end: number }) {
  const landed = write.arriveAt <= tick;
  const to = Math.min(write.arriveAt, tick);
  const colour = !landed ? "var(--foreground)" : !write.accepted ? "var(--muted-foreground)" : write.stale ? "var(--flow-failure)" : "var(--flow-primary)";
  return (
    <>
      <span
        aria-hidden
        className="absolute top-1/2 h-px -translate-y-1/2 border-t border-dashed"
        style={{ left: pctOf(write.sentAt, end), width: pctOf(to - write.sentAt, end), borderColor: "var(--foreground)" }}
      />
      {landed && (
        <span
          title={write.accepted ? (write.stale ? "stale write accepted" : "write accepted") : "write rejected"}
          className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
          style={{
            left: pctOf(write.arriveAt, end),
            borderColor: colour,
            backgroundColor: write.accepted ? colour : "var(--background)",
          }}
        />
      )}
    </>
  );
}

/** Storage: the report's current value, the highest token seen, and the latest writes. */
function StorageCard({ style, snap }: { style: LockStyle; snap: Snapshot }) {
  const recent = snap.writes.slice(-3).reverse();
  return (
    <div className="mt-2 rounded-lg border px-2.5 py-2 font-mono text-[11px] leading-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-muted-foreground">storage · report</span>
        <span>
          written by <strong>{snap.value === null ? "nobody yet" : WORKERS[snap.value]}</strong>
          {style !== "ttl" && <span className="text-muted-foreground"> · highest token {snap.maxToken}</span>}
        </span>
      </div>
      <ol className="min-h-[3.75rem]" aria-live="polite">
        {recent.length === 0 && <li className="text-muted-foreground">no writes yet</li>}
        {recent.map((w) => (
          <li key={w.sentAt} className="flex flex-wrap gap-x-1.5">
            <span className="text-muted-foreground tabular-nums">{formatTicks(w.arriveAt)}</span>
            <span>
              {WORKERS[w.from]}
              {w.token !== null && ` · token ${w.token}`}
            </span>
            <span className={!w.accepted ? "text-flow-success" : w.stale ? "text-flow-failure" : "text-foreground"}>
              {!w.accepted ? `rejected (${w.token} < ${w.maxSeen})` : w.stale ? "accepted, but stale" : "accepted"}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

const VERDICT_TEXT: Record<Run["outcome"]["verdict"], { title: string; tone: Tone }> = {
  safe: { title: "Safe:", tone: "success" },
  fenced: { title: "Fenced:", tone: "success" },
  corrupted: { title: "Corrupted:", tone: "failure" },
};

function verdictDetail(run: Run): string {
  const o = run.outcome;
  if (o.verdict === "safe") {
    return run.style === "session" && run.fault === "failover"
      ? "the new leader still had A’s node, so nobody else got the lock."
      : "one holder at a time, and every write came from the current holder.";
  }
  if (o.verdict === "fenced") {
    return o.maxBelievers > 1
      ? "two workers believed they held the lock, but storage rejected the old token, so the stale write did no harm."
      : "the late packet carried an old token and storage rejected it.";
  }
  if (o.duplicateToken) return "the promoted replica lost the counter too and issued token 1 twice, so storage couldn’t tell A from B.";
  if (run.fault === "slow-write") return "A’s delayed packet arrived after newer writes and overwrote them; nothing could tell it was old.";
  return "a worker that no longer held the lock wrote, and storage accepted it.";
}

/** The latest event while running; the verdict at the end. */
function Caption({ run, snap, done }: { run: Run; snap: Snapshot; done: boolean }) {
  const last = snap.events[snap.events.length - 1];
  let text: React.ReactNode = "Press Play. A takes the lock first; B and C wait.";
  if (done) {
    const v = VERDICT_TEXT[run.outcome.verdict];
    text = (
      <>
        <strong className={TONE_TEXT[v.tone]}>{v.title}</strong> {verdictDetail(run)}
      </>
    );
  } else if (last && snap.tick > 0) {
    text = (
      <span className={TONE_TEXT[last.tone === "neutral" ? "primary" : last.tone]}>
        {formatTicks(last.tick)}: {last.text}
      </span>
    );
  }
  return (
    <p className="mt-2 min-h-[4.25rem] rounded-lg bg-muted px-2.5 py-2 text-xs leading-5" aria-live="polite">
      {text}
    </p>
  );
}

function Stats({ run, snap }: { run: Run; snap: Snapshot }) {
  const accepted = snap.writes.filter((w) => w.accepted && !w.stale).length;
  const staleIn = snap.writes.filter((w) => w.accepted && w.stale).length;
  const staleOut = snap.writes.filter((w) => !w.accepted).length;
  const believers = believersUpTo(run, snap.tick);
  return (
    <dl className="mt-2 grid grid-cols-4 gap-1.5 text-center">
      <Stat label="good writes" value={accepted} />
      <Stat label="stale in" value={staleIn} tone={staleIn > 0 ? "failure" : undefined} />
      <Stat label="stale out" value={staleOut} tone={staleOut > 0 ? "success" : undefined} />
      <Stat label="max holders" value={believers} tone={believers > 1 ? "failure" : undefined} />
    </dl>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "failure" | "success" }) {
  return (
    <div className="rounded-lg border px-1 py-0.5">
      <dt className="font-mono text-[9.5px] tracking-wider text-muted-foreground uppercase">{label}</dt>
      <dd className={cn("font-mono text-sm tabular-nums", tone === "failure" && "text-flow-failure", tone === "success" && "text-flow-success")}>
        {value}
      </dd>
    </div>
  );
}
