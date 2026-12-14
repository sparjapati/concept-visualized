"use client";

import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import {
  BASE_SEC,
  BUCKET_SEC,
  CAP_SEC,
  CAPACITY_PER_SEC,
  CLIENTS,
  DURATION_SEC,
  FIXED_SEC,
  MAX_ATTEMPTS,
  OUTAGE_SEC,
  STRATEGIES,
  type RetryBucket,
  type Strategy,
} from "@/lib/sim/retries";
import { cn } from "@/lib/utils";
import { retryRun } from "./state";
import { useRetry } from "./store";

export const STRATEGY_LABELS: Record<Strategy, string> = {
  none: "No retry",
  immediate: "Immediate retry",
  fixed: "Fixed delay",
  exponential: "Exponential backoff",
  "full-jitter": "Full jitter",
  "equal-jitter": "Equal jitter",
  decorrelated: "Decorrelated jitter",
};

const RULE: Record<Strategy, string> = {
  none: "A failed call is reported straight back to the caller.",
  immediate: "Retry the moment the error arrives.",
  fixed: `Wait ${FIXED_SEC} s, every time.`,
  exponential: `Wait min(${CAP_SEC}, ${BASE_SEC} × 2ⁿ) s: ${BASE_SEC}, 1, 2, 4, then ${CAP_SEC} s.`,
  "full-jitter": `Wait random(0, min(${CAP_SEC}, ${BASE_SEC} × 2ⁿ)) s.`,
  "equal-jitter": "Wait half the exponential backoff, plus random(0, the other half).",
  decorrelated: `Wait min(${CAP_SEC}, random(${BASE_SEC}, 3 × the previous wait)) s.`,
};

/** Calls per second; taller bars are clipped and marked. */
const Y_MAX = 240;
const W = 340;
const H = 160;
const PAD = { l: 26, r: 6, t: 18 };
const AXIS_Y = 142;
const ROW_H = 6;
const STRIP_TOP = 10;

const x = (t: number) => PAD.l + (t / DURATION_SEC) * (W - PAD.l - PAD.r);
const y = (perSec: number) => AXIS_Y - (Math.min(perSec, Y_MAX) / Y_MAX) * (AXIS_Y - PAD.t);
const barW = x(BUCKET_SEC) - x(0) - 0.6;

function sums(buckets: RetryBucket[]) {
  return buckets.reduce(
    (acc, b) => ({ ok: acc.ok + b.ok, failed: acc.failed + b.failed, gaveUp: acc.gaveUp + b.gaveUp }),
    { ok: 0, failed: 0, gaveUp: 0 },
  );
}

/** CLIENTS clients retrying against a server that is down, then capacity-limited, under one strategy. */
export function RetrySim() {
  const store = useRetry();
  const { state, dispatch, simRef } = store;
  const run = retryRun(state.variant);
  const player = useFramePlayer(store, run.buckets.length, 110);
  const now = player.step * BUCKET_SEC;
  const shown = run.buckets.slice(0, player.step);
  const s = sums(shown);
  const done = player.step >= run.buckets.length;
  const peakAfter = Math.max(0, ...shown.filter((b) => b.t >= OUTAGE_SEC).map((b) => (b.ok + b.failed) / BUCKET_SEC));
  const lastServed = done && run.totals.lastSuccessAt !== null ? `${run.totals.lastSuccessAt.toFixed(1)} s` : done ? "never" : "…";
  const stripH = STRIP_TOP + run.samples.length * ROW_H + 2;

  return (
    <SimFrame
      ref={simRef}
      label="Outage and retries"
      meta={`t = ${now.toFixed(1)} s`}
      controls={
        <>
          <OptionPicker
            label="Retry strategy"
            options={STRATEGIES.map((v) => ({ value: v, label: STRATEGY_LABELS[v] }))}
            value={state.variant}
            onChange={(v) => dispatch({ type: "setVariant", variant: v })}
          />
          <StepPlayer player={player} />
        </>
      }
      footnote={`Illustrative numbers. ${CLIENTS} clients each make one call just as the server goes down for ${OUTAGE_SEC} s. Once back, it serves ${CAPACITY_PER_SEC} calls/s and rejects the rest with a 503. Each client makes at most ${MAX_ATTEMPTS} attempts; n counts retries from 0. Randomness is seeded, so a run repeats exactly.`}
    >
      <p className="mt-2 min-h-10 text-sm text-pretty">{RULE[state.variant]}</p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-2 block w-full"
        role="img"
        aria-label={`Calls per second reaching the server with ${STRATEGY_LABELS[state.variant]}: ${s.ok + s.failed} calls so far, ${s.ok} served. The server can serve ${CAPACITY_PER_SEC} a second after it recovers at ${OUTAGE_SEC} s.`}
      >
        <rect x={x(0)} y={PAD.t} width={x(OUTAGE_SEC) - x(0)} height={AXIS_Y - PAD.t} className="fill-flow-failure/10" />
        <text x={x(OUTAGE_SEC / 2)} y={7} textAnchor="middle" className="fill-flow-failure font-mono text-[8px]">
          server down
        </text>
        {[0, 120, 240].map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth={0.5} />
            <text x={PAD.l - 3} y={y(v) + 3} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
              {v}
            </text>
          </g>
        ))}
        {shown.map((b) => {
          const total = (b.ok + b.failed) / BUCKET_SEC;
          if (total === 0) return null;
          const okTop = y(b.ok / BUCKET_SEC);
          return (
            <g key={b.t}>
              <rect x={x(b.t)} y={y(total)} width={barW} height={okTop - y(total)} className="fill-flow-failure" />
              {b.ok > 0 && <rect x={x(b.t)} y={okTop} width={barW} height={AXIS_Y - okTop} className="fill-flow-success" />}
              {total > Y_MAX && (
                <polygon
                  points={`${x(b.t)},${PAD.t - 1} ${x(b.t) + barW},${PAD.t - 1} ${x(b.t) + barW / 2},${PAD.t - 6}`}
                  className="fill-flow-failure"
                />
              )}
            </g>
          );
        })}
        <line x1={x(OUTAGE_SEC)} x2={W - PAD.r} y1={y(CAPACITY_PER_SEC)} y2={y(CAPACITY_PER_SEC)} strokeDasharray="4 3" className="stroke-flow-side" strokeWidth={1} />
        <text x={W - PAD.r} y={y(CAPACITY_PER_SEC) - 3} textAnchor="end" className="fill-flow-side font-mono text-[8px]">
          what the server can serve
        </text>
        <line x1={PAD.l} x2={W - PAD.r} y1={AXIS_Y} y2={AXIS_Y} className="stroke-muted-foreground" strokeWidth={0.75} />
        {[0, 10, 20, 30].map((t, i, all) => (
          <text
            key={t}
            x={x(t)}
            y={H - 4}
            textAnchor={i === 0 ? "start" : i === all.length - 1 ? "end" : "middle"}
            className="fill-muted-foreground font-mono text-[8px]"
          >
            {t} s
          </text>
        ))}
      </svg>
      <svg
        viewBox={`0 0 ${W} ${stripH}`}
        className="mt-1 block w-full"
        role="img"
        aria-label={`When ${run.samples.length} of the ${CLIENTS} clients made their attempts.`}
      >
        <text x={PAD.l} y={STRIP_TOP - 1} className="fill-muted-foreground font-mono text-[8px]">
          {run.samples.length} of the {CLIENTS} clients, one row each
        </text>
        {run.samples.map((c, row) => {
          const cy = STRIP_TOP + 5 + row * ROW_H;
          return (
            <g key={c.client}>
              <line x1={PAD.l} x2={W - PAD.r} y1={cy} y2={cy} className="stroke-border" strokeWidth={0.4} />
              {c.attempts
                .filter((a) => a.t < now)
                .map((a, i) => (
                  <circle key={i} cx={x(a.t)} cy={cy} r={2} className={a.ok ? "fill-flow-success" : "fill-flow-failure"} />
                ))}
            </g>
          );
        })}
      </svg>
      <Legend
        items={[
          { label: "served", colour: "var(--flow-success)", shape: "square" },
          { label: "rejected (503)", colour: "var(--flow-failure)", shape: "square" },
          { label: "server capacity", colour: "var(--flow-side)", shape: "square" },
        ]}
      />
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Stat label="calls sent" value={s.ok + s.failed} />
        <Stat label="clients served" value={s.ok} tone={s.ok > 0 ? "success" : undefined} />
        <Stat label="gave up" value={s.gaveUp} tone={s.gaveUp > 0 ? "failure" : undefined} />
        <Stat label="peak calls/s" value={Math.round(Math.max(0, ...shown.map((b) => (b.ok + b.failed) / BUCKET_SEC)))} />
        <Stat label="peak after up" value={Math.round(peakAfter)} tone={peakAfter > CAPACITY_PER_SEC ? "failure" : undefined} />
        <Stat label="last served" value={lastServed} />
      </dl>
    </SimFrame>
  );
}

function Stat({ label, value, tone }: { label: string; value: number | string; tone?: "failure" | "success" }) {
  return (
    <div className="rounded-lg border px-1 py-1.5">
      <dt className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">{label}</dt>
      <dd className={cn("font-mono text-sm tabular-nums", tone === "failure" && "text-flow-failure", tone === "success" && "text-flow-success")}>
        {value}
      </dd>
    </div>
  );
}
