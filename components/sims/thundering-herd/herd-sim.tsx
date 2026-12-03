"use client";

import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import {
  BUCKET_SEC,
  CLIENT_TIMEOUT_SEC,
  DB_CAPACITY_PER_SEC,
  DURATION_SEC,
  INSTANCES,
  KEYS,
  MITIGATIONS,
  POOL,
  QUERY_SEC,
  RATE_PER_SEC,
  TTL_SEC,
  type Bucket,
  type Mitigation,
} from "@/lib/sim/thundering-herd";
import { cn } from "@/lib/utils";
import { herdRun } from "./state";
import { useHerd } from "./store";

export const MITIGATION_LABELS: Record<Mitigation, string> = {
  none: "None",
  "sync-per-jvm": "sync = true",
  "distributed-lock": "Distributed lock",
  "stale-while-revalidate": "Stale-while-revalidate",
  "jittered-ttl": "Jittered TTL",
  "early-expiry": "Early expiry",
  "background-refresh": "Background refresh",
};

const WHAT_A_MISS_DOES: Record<Mitigation, string> = {
  none: "Every request that misses queries the database itself.",
  "sync-per-jvm": "Single-flight inside each JVM: one query per key per instance; the rest of that instance waits for it.",
  "distributed-lock": "Single-flight across the fleet: one query per key; everyone else waits for it.",
  "stale-while-revalidate": "Readers get the expired value at once while one background query refreshes it.",
  "jittered-ttl": "Each key’s TTL is 20 s ± 4 s, so the keys stop expiring together. A miss still queries the database.",
  "early-expiry": "A reader may refresh a key before it expires, more likely the closer expiry is (XFetch).",
  "background-refresh": "A scheduled job re-loads each hot key 2 s before it would expire.",
};

/** Bucket queries are drawn as a rate, per second. */
const Y_MAX = 70;
const W = 340;
const H = 168;
const PAD = { l: 26, r: 6, t: 8 };
const AXIS_Y = 120;
const FAIL_H = 26;

const x = (t: number) => PAD.l + (t / DURATION_SEC) * (W - PAD.l - PAD.r);
const y = (perSec: number) => AXIS_Y - (Math.min(perSec, Y_MAX) / Y_MAX) * (AXIS_Y - PAD.t);
const barW = x(BUCKET_SEC) - x(0) - 0.6;

/** Requests per bucket served from where; the sum over the steps so far. */
function sums(buckets: Bucket[]) {
  return buckets.reduce(
    (acc, b) => ({
      hits: acc.hits + b.hits,
      stale: acc.stale + b.stale,
      waited: acc.waited + b.waited,
      failed: acc.failed + b.failed,
      queries: acc.queries + b.queries,
    }),
    { hits: 0, stale: 0, waited: 0, failed: 0, queries: 0 },
  );
}

/** Hot keys expiring under load, with one mitigation, as database load over time. */
export function HerdSim() {
  const store = useHerd();
  const { state, dispatch, simRef } = store;
  const run = herdRun(state.variant);
  const player = useFramePlayer(store, run.buckets.length, 110);
  const shown = run.buckets.slice(0, player.step);
  const s = sums(shown);
  const now = shown.at(-1);
  const expiries = state.variant === "jittered-ttl" ? run.expiries : [TTL_SEC];

  return (
    <SimFrame
      ref={simRef}
      label="Hot keys expiring under load"
      meta={`t = ${(player.step * BUCKET_SEC).toFixed(1)} s`}
      controls={
        <>
          <OptionPicker
            label="Mitigation"
            options={MITIGATIONS.map((m) => ({ value: m, label: MITIGATION_LABELS[m] }))}
            value={state.variant}
            onChange={(m) => dispatch({ type: "setVariant", variant: m })}
          />
          <StepPlayer player={player} />
        </>
      }
      footnote={`${INSTANCES} app instances share one cache in front of a database with ${POOL} connections. ${RATE_PER_SEC} requests/s are spread over ${KEYS} hot keys, warmed together with a ${TTL_SEC} s TTL. A reload takes ${QUERY_SEC} s; a request waiting over ${CLIENT_TIMEOUT_SEC} s gives up. Leaving the tab pauses the run.`}
    >
      <p className="mt-2 text-sm text-pretty">{WHAT_A_MISS_DOES[state.variant]}</p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-2 block w-full"
        role="img"
        aria-label={`Database queries per second over ${DURATION_SEC} seconds with ${MITIGATION_LABELS[state.variant]}: ${s.queries} queries and ${s.failed} failed requests so far. The database can finish ${DB_CAPACITY_PER_SEC} a second.`}
      >
        {[0, 20, 40, 60].map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth={0.5} />
            <text x={PAD.l - 3} y={y(v) + 3} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
              {v}
            </text>
          </g>
        ))}
        {expiries.map((e, i) => (
          <line key={i} x1={x(e)} x2={x(e)} y1={PAD.t} y2={AXIS_Y} strokeDasharray="2 2" className="stroke-muted-foreground" strokeWidth={0.6} />
        ))}
        <text x={x(Math.min(...expiries)) - 3} y={PAD.t + 7} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
          {expiries.length > 1 ? "first expiries" : "first expiry"}
        </text>
        {shown.map((b) => (
          <g key={b.t}>
            {b.queries > 0 && (
              <rect x={x(b.t)} y={y(b.queries / BUCKET_SEC)} width={barW} height={AXIS_Y - y(b.queries / BUCKET_SEC)} className="fill-flow-primary" />
            )}
            {b.failed > 0 && (
              <rect x={x(b.t)} y={AXIS_Y + 2} width={barW} height={Math.min(FAIL_H, (b.failed / BUCKET_SEC / Y_MAX) * (AXIS_Y - PAD.t))} className="fill-flow-failure" />
            )}
          </g>
        ))}
        <line x1={PAD.l} x2={W - PAD.r} y1={y(DB_CAPACITY_PER_SEC)} y2={y(DB_CAPACITY_PER_SEC)} strokeDasharray="4 3" className="stroke-flow-side" strokeWidth={1} />
        <text x={W - PAD.r} y={y(DB_CAPACITY_PER_SEC) - 3} textAnchor="end" className="fill-flow-side font-mono text-[8px]">
          what the database can do
        </text>
        <line x1={PAD.l} x2={W - PAD.r} y1={AXIS_Y} y2={AXIS_Y} className="stroke-muted-foreground" strokeWidth={0.75} />
        {[0, 10, 20, 30, 40].map((t) => (
          <text key={t} x={x(t)} y={H - 4} textAnchor={t === 0 ? "start" : "middle"} className="fill-muted-foreground font-mono text-[8px]">
            {t} s
          </text>
        ))}
      </svg>
      <Legend
        items={[
          { label: "queries/s to the database", colour: "var(--flow-primary)", shape: "square" },
          { label: "requests that gave up", colour: "var(--flow-failure)", shape: "square" },
        ]}
      />
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Stat label="from cache" value={s.hits} />
        <Stat label="served stale" value={s.stale} tone={s.stale > 0 ? "side" : undefined} />
        <Stat label="waited" value={s.waited} />
        <Stat label="db queries" value={s.queries} />
        <Stat label="db queue now" value={now?.queue ?? 0} tone={(now?.queue ?? 0) > 0 ? "side" : undefined} />
        <Stat label="gave up" value={s.failed} tone={s.failed > 0 ? "failure" : undefined} />
      </dl>
    </SimFrame>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "failure" | "side" }) {
  return (
    <div className="rounded-lg border px-1 py-1.5">
      <dt className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">{label}</dt>
      <dd className={cn("font-mono text-sm tabular-nums", tone === "failure" && "text-flow-failure", tone === "side" && "text-flow-side")}>
        {value}
      </dd>
    </div>
  );
}
