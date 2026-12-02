"use client";

import { useMemo } from "react";
import { Legend } from "@/components/viz/legend";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  RESTART_BUCKET_MS,
  RESTART_RATE_PER_SEC,
  RESTART_WORKERS,
  SLOW_START_MS,
  WARMUP_MS,
  formatMs,
  restartScenario,
  type RestartBucket,
} from "@/lib/sim/load-balancing";

const W = 320;
const H = 150;
const PAD = { l: 34, r: 8, t: 8, b: 24 };
const MAX_SHARE = 0.4;
const FAIR = 0.25;

const x = (sec: number) => PAD.l + (sec / (SLOW_START_MS / 1000)) * (W - PAD.l - PAD.r);
const y = (share: number) => PAD.t + (1 - share / MAX_SHARE) * (H - PAD.t - PAD.b);

function path(buckets: RestartBucket[]): string {
  const half = RESTART_BUCKET_MS / 2000;
  return buckets.map((b, i) => `${i === 0 ? "M" : "L"}${x(b.fromSec + half).toFixed(1)},${y(b.share).toFixed(1)}`).join(" ");
}

const sentWhileCold = (b: RestartBucket[]) => b.slice(0, WARMUP_MS / RESTART_BUCKET_MS).reduce((n, x) => n + x.sent, 0);

/** api-4 restarts cold under least connections: its share of new requests, with and without slow start. */
export function RestartRamp() {
  const { without, withRamp } = useMemo(() => ({ without: restartScenario(false), withRamp: restartScenario(true) }), []);
  const coldWithout = sentWhileCold(without);
  const coldWith = sentWhileCold(withRamp);
  const firstLatency = without[0].meanLatencyMs;
  const warmLatency = without[without.length - 1].meanLatencyMs;

  return (
    <SimFrame
      label="A restarted backend’s share of traffic"
      meta="least connections"
      footnote={`Four backends with ${RESTART_WORKERS} workers each at ${RESTART_RATE_PER_SEC} requests/s; api-4 restarts at 0 s with a cold JIT and empty caches, running at a quarter of its speed and warming up over ${WARMUP_MS / 1000} s. Slow start ramps its weight over ${SLOW_START_MS / 1000} s.`}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-3 block w-full"
        role="img"
        aria-label={`Without slow start api-4 gets ${coldWithout} requests in its first ${WARMUP_MS / 1000} seconds while cold, averaging ${formatMs(firstLatency)} in its first ${RESTART_BUCKET_MS / 1000} seconds; with slow start it gets ${coldWith}, and its share ramps up to a fair quarter by ${SLOW_START_MS / 1000} seconds.`}
      >
        {[0, 0.1, 0.2, 0.3, 0.4].map((s) => (
          <g key={s}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(s)} y2={y(s)} className="stroke-border" strokeWidth={0.5} />
            <text x={PAD.l - 4} y={y(s) + 3} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
              {s * 100}%
            </text>
          </g>
        ))}
        {/* the cold period */}
        <rect x={x(0)} y={PAD.t} width={x(WARMUP_MS / 1000) - x(0)} height={H - PAD.t - PAD.b} className="fill-flow-primary/8" />
        <text x={x(WARMUP_MS / 2000)} y={PAD.t + 10} textAnchor="middle" className="fill-flow-primary font-mono text-[8px]">
          cold
        </text>
        <line x1={PAD.l} x2={W - PAD.r} y1={y(FAIR)} y2={y(FAIR)} strokeDasharray="3 3" className="stroke-muted-foreground" strokeWidth={0.75} />
        {/* at the left, where both lines are still well below a fair share */}
        <text x={x(0) + 3} y={y(FAIR) - 3} className="fill-muted-foreground font-mono text-[8px]">
          fair share
        </text>
        {[0, 10, 20, 30].map((sec, i, all) => (
          <text
            key={sec}
            x={x(sec)}
            y={H - 8}
            textAnchor={i === 0 ? "start" : i === all.length - 1 ? "end" : "middle"}
            className="fill-muted-foreground font-mono text-[8px]"
          >
            {sec} s
          </text>
        ))}
        <path d={path(without)} fill="none" stroke="var(--flow-failure)" strokeWidth={1.75} />
        <path d={path(withRamp)} fill="none" stroke="var(--flow-success)" strokeWidth={1.75} />
      </svg>
      <Legend
        className="mt-1"
        items={[
          { label: "no slow start", colour: "var(--flow-failure)" },
          { label: "slow start", colour: "var(--flow-success)" },
        ]}
      />
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-lg border border-l-4 border-l-flow-failure p-2.5">
          <dt className="text-xs text-muted-foreground">No slow start, while cold</dt>
          <dd>
            <span className="font-mono tabular-nums">{coldWithout}</span> requests; in its first {RESTART_BUCKET_MS / 1000} s they
            average <span className="font-mono tabular-nums">{formatMs(firstLatency)}</span> (warm: {formatMs(warmLatency)})
          </dd>
        </div>
        <div className="rounded-lg border border-l-4 border-l-flow-success p-2.5">
          <dt className="text-xs text-muted-foreground">Slow start, while cold</dt>
          <dd>
            <span className="font-mono tabular-nums">{coldWith}</span> requests, then a steady ramp
          </dd>
        </div>
      </dl>
    </SimFrame>
  );
}
