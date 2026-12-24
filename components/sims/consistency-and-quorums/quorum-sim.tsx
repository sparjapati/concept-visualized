"use client";

import { useId, useRef } from "react";
import { Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Switch } from "@/components/ui/switch";
import { Legend } from "@/components/viz/legend";
import { SimFrame } from "@/components/viz/sim-frame";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  MAX_DELAY_MS,
  MAX_N,
  MAX_TAIL_MS,
  MIN_DELAY_MS,
  MIN_N,
  SLOW_LAG_MS,
  WRITE_TIMEOUT_MS,
  overlaps,
  quorum,
  versionAt,
  type Fault,
  type QuorumConfig,
  type QuorumRun,
} from "@/lib/sim/consistency-and-quorums";
import { cn } from "@/lib/utils";
import { BATCH_RUNS } from "./state";
import { useQuorum } from "./store";

const NAMES = ["A", "B", "C", "D", "E"];
const FAULT_LABEL: Record<Fault, string> = { ok: "ok", slow: "slow", down: "down" };

/** The Cassandra consistency level a count of replicas corresponds to, for a replication factor n. */
export function levelName(count: number, n: number): string {
  if (count === n) return "ALL";
  if (count === quorum(n)) return "QUORUM";
  return ["ONE", "TWO", "THREE", "FOUR"][count - 1] ?? String(count);
}

const fmtCount = (x: number) => x.toLocaleString("en-US");
const ms = (t: number) => `${Math.round(t)} ms`;

/** A replica set taking one write and then one read, with N, W and R the reader sets. */
export function QuorumSim() {
  const { state, dispatch, simRef } = useQuorum();
  const { config, run, stats, seed } = state;
  const lastFrame = useRef<number | null>(null);
  // With reduced motion, every run is shown at its end state instead of animating.
  const reduced = useReducedMotion();
  const running = state.running && !reduced;
  const now = reduced ? run.endAt : state.now;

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
    stop: () => dispatch({ type: "stop" }),
    resume: () => dispatch({ type: "play" }),
    settle: () => dispatch({ type: "settle" }),
  });

  const set = (patch: Partial<QuorumConfig>) => dispatch({ type: "set", patch });
  const anyDown = config.faults.slice(0, config.n).includes("down");

  const controls = (
    <>
      <div className="space-y-2.5">
        <CountSlider label="N replicas" value={config.n} min={MIN_N} max={MAX_N} onChange={(n) => set({ n })} />
        <CountSlider
          label="W write acks"
          value={config.w}
          min={1}
          max={config.n}
          onChange={(w) => set({ w })}
          hint={levelName(config.w, config.n)}
        />
        <CountSlider
          label="R read replies"
          value={config.r}
          min={1}
          max={config.n}
          onChange={(r) => set({ r })}
          hint={levelName(config.r, config.n)}
        />
      </div>
      <div>
        <p className="mb-1.5 text-xs text-muted-foreground">Replicas: press to cycle ok → slow → down</p>
        <div className="flex flex-wrap gap-1.5">
          {config.faults.slice(0, config.n).map((f, i) => (
            <Button
              key={i}
              variant="outline"
              size="xs"
              className={cn("font-mono", f === "slow" && "border-flow-side text-flow-side", f === "down" && "border-flow-failure text-flow-failure")}
              aria-label={`Replica ${NAMES[i]}: ${FAULT_LABEL[f]}. Press to change.`}
              onClick={() => dispatch({ type: "cycleFault", replica: i })}
            >
              {NAMES[i]}: {FAULT_LABEL[f]}
            </Button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <label className={cn("flex items-center gap-2", !anyDown && "text-muted-foreground")}>
          <Switch checked={config.sloppy} onCheckedChange={(sloppy) => set({ sloppy })} />
          Sloppy quorum
        </label>
        <label className="flex items-center gap-2">
          <Switch checked={config.readRepair} onCheckedChange={(readRepair) => set({ readRepair })} />
          Read repair
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button size="sm" onClick={() => dispatch({ type: "go" })}>
          <Play aria-hidden />
          Write, then read
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Replay this run" onClick={() => dispatch({ type: "replay" })}>
          <RotateCcw aria-hidden />
        </Button>
      </div>
    </>
  );

  return (
    <SimFrame
      ref={simRef}
      label="Quorum reads and writes"
      meta={`run #${seed} · t = ${ms(now)}`}
      controls={controls}
      footnote={`Illustrative: ${MIN_DELAY_MS}–${MAX_DELAY_MS} ms each way, 3 in 10 writes held up to ${MAX_TAIL_MS} ms more. Slow applies writes ${SLOW_LAG_MS} ms late; down misses the write and is back for the read. Writes time out at ${WRITE_TIMEOUT_MS} ms; reads ask R random replicas.`}
    >
      <Diagram run={run} now={now} />
      <Caption config={config} run={run} now={now} />
      <dl className="mt-2 grid grid-cols-4 gap-1.5 text-center">
        <Stat
          label="R + W"
          value={`${config.r + config.w} ${overlaps(config.n, config.w, config.r) ? ">" : "≤"} ${config.n}`}
          tone={overlaps(config.n, config.w, config.r) ? "success" : "side"}
        />
        <Stat label={`stale /${fmtCount(BATCH_RUNS)}`} value={fmtCount(stats.stale)} tone={stats.stale > 0 ? "failure" : "success"} />
        <Stat label="writes failed" value={fmtCount(stats.failed)} tone={stats.failed > 0 ? "failure" : undefined} />
        <Stat label="saw failed" value={fmtCount(stats.failedSeen)} tone={stats.failedSeen > 0 ? "side" : undefined} />
      </dl>
      <Legend
        className="mt-2"
        items={[
          { label: "new value (v2)", colour: "var(--flow-primary)", shape: "square" },
          { label: "old value (v1)", colour: "var(--muted-foreground)", shape: "square" },
          { label: "in both W and R sets", colour: "var(--flow-success)", shape: "ring" },
          { label: "hint on a stand-in", colour: "var(--flow-side)", shape: "square" },
        ]}
      />
    </SimFrame>
  );
}

function CountSlider({
  label,
  value,
  min,
  max,
  onChange,
  hint,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-3 text-sm">
      <span id={id} className="w-28 font-medium">
        {label}
      </span>
      <Slider
        aria-labelledby={id}
        aria-valuetext={hint ? `${value}, ${hint}` : String(value)}
        className="min-w-16 flex-1"
        min={min}
        max={max}
        step={1}
        value={value}
        disabled={min === max}
        onValueChange={(v) => onChange(singleValue(v))}
      />
      <span className="w-24 text-right font-mono text-xs tabular-nums" aria-hidden>
        {value}
        {hint && <span className="text-muted-foreground"> {hint}</span>}
      </span>
    </div>
  );
}

/** What the run shows, in words, once the read is back; announced politely. */
function Caption({ config, run, now }: { config: QuorumConfig; run: QuorumRun; now: number }) {
  const { n, w, r } = config;
  const overlap = overlaps(n, w, r);
  let text: React.ReactNode;
  if (now < run.readDoneAt) {
    text = overlap ? (
      <>
        R + W = {r + w} &gt; N = {n}: any {r} replicas share at least one with any {w}, so a strict quorum read must meet a replica that
        acked the write.
      </>
    ) : (
      <>
        R + W = {r + w} ≤ N = {n}: the {r} replica{r === 1 ? "" : "s"} read can all miss the {w} that acked, and return the old value.
      </>
    );
  } else {
    const repaired = run.repaired.map((i) => NAMES[i]).join(", ");
    const repair =
      run.repaired.length > 0 ? ` Read repair wrote v${run.result} back to ${repaired}.` : config.readRepair ? "" : " Read repair is off, so stale replicas stay stale until anti-entropy runs.";
    const hinted = run.acks.some((a) => a.kind === "hint");
    switch (run.outcome) {
      case "stale":
        text = (
          <>
            <strong className="text-flow-failure">Stale read:</strong> the write was acknowledged, but every replica the read asked still
            had v1.
            {hinted && " The ack came partly from a stand-in’s hint, which no read consults."}
            {repair}
          </>
        );
        break;
      case "failed-write-seen":
        text = (
          <>
            <strong className="text-flow-side">The client was told the write failed</strong>, yet the read returned v2: the replicas it did
            reach kept it. Nothing rolls them back.{repair}
          </>
        );
        break;
      case "fresh":
        text = run.acked ? (
          <>
            <strong className="text-flow-success">Fresh read:</strong> at least one replica asked had v2, and the coordinator returns the
            newest version it sees.{repair}
          </>
        ) : (
          <>The write timed out and the read returned v1. Ask again and it may return v2: some replicas kept the failed write.{repair}</>
        );
        break;
    }
  }
  return (
    <p className="mt-2 min-h-[4.75rem] rounded-lg bg-muted px-2.5 py-2 text-xs leading-5" aria-live="polite">
      {text}
    </p>
  );
}

const VW = 340;
const VH = 196;
const CO = { x: 6, y: 78, w: 78, h: 40 };
const REP = { x: 214, w: 64, h: 26 };
const HINT = { x: 292, w: 44 };
const TOP = 20;
const BOTTOM = 176;

/** One write, one read: messages moving between the coordinator and the replicas. */
function Diagram({ run, now }: { run: QuorumRun; now: number }) {
  const { n, w, r } = run.config;
  const ys = Array.from({ length: n }, (_, i) => TOP + (i * (BOTTOM - TOP)) / (n - 1));
  const from = { x: CO.x + CO.w, y: CO.y + CO.h / 2 };
  const at = (i: number, f: number) => ({ x: from.x + (REP.x - from.x) * f, y: from.y + (ys[i] - from.y) * f });
  const frac = (t0: number, t1: number) => Math.min(1, Math.max(0, (now - t0) / (t1 - t0)));
  const live = (t0: number, t1: number) => now >= t0 && now < t1;

  const timeoutAt = run.ackAt ?? WRITE_TIMEOUT_MS;
  const acksIn = run.acks.filter((a) => a.at <= now).length;
  const writeDone = now >= timeoutAt;
  const readStarted = now >= run.readAt;
  const repliesIn = run.replies.filter((p) => p.replyAt <= now).length;
  const readDone = now >= run.readDoneAt;
  const ackers = new Set(run.acks.filter((a) => a.kind === "replica" && a.at <= now).map((a) => a.replica));
  const readers = new Set(readStarted ? run.replies.map((p) => p.replica) : []);

  const writeLine = writeDone ? (run.acked ? "write OK" : "write timed out") : `write ${acksIn}/${w} acks`;
  const readLine = !readStarted ? "" : readDone ? `read → v${run.result}` : `read ${repliesIn}/${r}`;

  return (
    <svg
      viewBox={`0 0 ${VW} ${VH}`}
      className="mt-3 block w-full rounded-md bg-muted/40"
      role="img"
      aria-label={`Coordinator and ${n} replicas. ${writeLine}${readLine ? `; ${readLine}` : ""}.`}
    >
      {ys.map((y, i) => (
        <line key={`l${i}`} x1={from.x} y1={from.y} x2={REP.x} y2={y} className="stroke-border" strokeWidth={0.8} />
      ))}

      {/* Coordinator */}
      <rect x={CO.x} y={CO.y} width={CO.w} height={CO.h} rx={5} className="fill-card stroke-foreground/50" strokeWidth={0.8} />
      <text x={CO.x + CO.w / 2} y={CO.y - 4} textAnchor="middle" className="fill-muted-foreground font-mono text-[7.5px]">
        coordinator
      </text>
      <text
        x={CO.x + CO.w / 2}
        y={CO.y + 16}
        textAnchor="middle"
        className={cn(
          "font-mono text-[8px]",
          writeDone ? (run.acked ? "fill-flow-success" : "fill-flow-failure") : "fill-foreground",
        )}
      >
        {writeLine}
      </text>
      <text
        x={CO.x + CO.w / 2}
        y={CO.y + 29}
        textAnchor="middle"
        className={cn(
          "font-mono text-[8px]",
          !readDone
            ? "fill-foreground"
            : run.outcome === "stale"
              ? "fill-flow-failure"
              : run.outcome === "failed-write-seen"
                ? "fill-flow-side"
                : "fill-flow-success",
        )}
      >
        {readLine}
      </text>

      {/* Replicas */}
      {ys.map((y, i) => {
        const fault = run.config.faults[i];
        const v = versionAt(run, i, now);
        const down = fault === "down" && !readStarted;
        const both = ackers.has(i) && readers.has(i);
        const repairedNow = readDone && run.repaired.includes(i);
        return (
          <g key={`r${i}`}>
            <rect
              x={REP.x}
              y={y - REP.h / 2}
              width={REP.w}
              height={REP.h}
              rx={5}
              fill={v === 2 ? "color-mix(in oklab, var(--flow-primary) 22%, transparent)" : "var(--card)"}
              stroke={both ? "var(--flow-success)" : fault === "down" ? "var(--flow-failure)" : fault === "slow" ? "var(--flow-side)" : "var(--border)"}
              strokeWidth={both ? 2 : 1}
              strokeDasharray={down ? "3 2" : undefined}
            />
            <text x={REP.x + 6} y={y + 3} className="fill-foreground font-mono text-[9px] font-semibold">
              {NAMES[i]}
            </text>
            <text
              x={REP.x + REP.w - 5}
              y={y + 3}
              textAnchor="end"
              className={cn("font-mono text-[9px]", v === 2 ? "fill-flow-primary" : "fill-muted-foreground")}
            >
              v{v}
            </text>
            {fault !== "ok" && (
              <text x={REP.x + REP.w / 2} y={y + REP.h / 2 + 7} textAnchor="middle" className="fill-muted-foreground font-mono text-[6.5px]">
                {fault === "slow" ? "slow" : down ? "down" : "back up"}
              </text>
            )}
            {repairedNow && (
              <text x={REP.x + REP.w / 2} y={y - REP.h / 2 - 2} textAnchor="middle" className="fill-flow-success font-mono text-[6.5px]">
                repaired
              </text>
            )}
            <SetTag x={REP.x - 20} y={y} label="W" on={ackers.has(i)} />
            <SetTag x={REP.x - 10} y={y} label="R" on={readers.has(i)} />
            {run.hintAt[i] !== null && now >= run.hintAt[i]! && (
              <g>
                <rect
                  x={HINT.x}
                  y={y - 9}
                  width={HINT.w}
                  height={18}
                  rx={4}
                  fill="color-mix(in oklab, var(--flow-side) 22%, transparent)"
                  stroke="var(--flow-side)"
                  strokeWidth={0.8}
                />
                <text x={HINT.x + HINT.w / 2} y={y + 3} textAnchor="middle" className="fill-flow-side font-mono text-[7px]">
                  hint v2
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* Write messages */}
      {ys.map((y, i) => {
        const fault = run.config.faults[i];
        const travel = run.delay[i] + run.tail[i];
        if (fault === "down") {
          if (run.hintAt[i] !== null) {
            const t = run.hintAt[i]!;
            if (!live(0, t)) return null;
            const f = frac(0, t);
            const p = f < 0.8 ? at(i, f / 0.8) : { x: REP.x + (HINT.x - REP.x) * ((f - 0.8) / 0.2), y };
            return <circle key={`w${i}`} cx={p.x} cy={p.y} r={2.6} fill="var(--flow-side)" />;
          }
          if (now < run.delay[i]) {
            const p = at(i, (frac(0, run.delay[i]) * 0.6));
            return <circle key={`w${i}`} cx={p.x} cy={p.y} r={2.6} fill="var(--flow-primary)" />;
          }
          if (readStarted) return null;
          const p = at(i, 0.6);
          return (
            <text key={`w${i}`} x={p.x} y={p.y + 3} textAnchor="middle" className="fill-flow-failure font-mono text-[9px]">
              ✕
            </text>
          );
        }
        if (!live(0, run.applyAt[i])) return null;
        const p = at(i, frac(0, travel));
        return <circle key={`w${i}`} cx={p.x} cy={p.y} r={2.6} fill="var(--flow-primary)" />;
      })}

      {/* Acks */}
      {ys.map((_, i) => {
        const fault = run.config.faults[i];
        const t0 = fault === "down" ? run.hintAt[i] : run.applyAt[i];
        if (t0 === null || !Number.isFinite(t0)) return null;
        const t1 = t0 + run.delay[i];
        if (!live(t0, t1)) return null;
        const p = at(i, 1 - frac(t0, t1));
        return <circle key={`a${i}`} cx={p.x} cy={p.y} r={1.8} fill={fault === "down" ? "var(--flow-side)" : "var(--flow-success)"} />;
      })}

      {/* Read requests and replies */}
      {run.replies.map((p) => {
        if (live(run.readAt, p.arriveAt)) {
          const q = at(p.replica, frac(run.readAt, p.arriveAt));
          return <rect key={`q${p.replica}`} x={q.x - 2.2} y={q.y - 2.2} width={4.4} height={4.4} className="fill-foreground" />;
        }
        if (live(p.arriveAt, p.replyAt)) {
          const q = at(p.replica, 1 - frac(p.arriveAt, p.replyAt));
          return (
            <rect
              key={`q${p.replica}`}
              x={q.x - 2.6}
              y={q.y - 2.6}
              width={5.2}
              height={5.2}
              fill={p.version === 2 ? "var(--flow-primary)" : "var(--muted-foreground)"}
            />
          );
        }
        return null;
      })}

      <text x={4} y={VH - 4} className="fill-muted-foreground font-mono text-[7px]">
        ● write · ■ read · tags: W acked, R read
      </text>
    </svg>
  );
}

function SetTag({ x, y, label, on }: { x: number; y: number; label: string; on: boolean }) {
  if (!on) return null;
  return (
    <text x={x} y={y + 3} className={cn("font-mono text-[8px] font-semibold", label === "W" ? "fill-flow-primary" : "fill-foreground")}>
      {label}
    </text>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "failure" | "side" | "success" }) {
  return (
    <div className="rounded-lg border px-1 py-1">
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
