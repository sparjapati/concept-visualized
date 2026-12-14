"use client";

import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import {
  COLD_BUCKET_SEC,
  COLD_DB_CAPACITY_PER_SEC,
  COLD_DURATION_SEC,
  COLD_EVENT_SEC,
  COLD_FIXES,
  COLD_HOT_EVERY,
  COLD_JITTER_SEC,
  COLD_KEYS,
  COLD_POOL,
  COLD_QUERY_SEC,
  COLD_RATE_PER_SEC,
  COLD_SCENARIOS,
  COLD_TIMEOUT_SEC,
  type ColdBucket,
  type ColdFix,
  type ColdScenario,
  type KeyState,
} from "@/lib/sim/thundering-herd";
import { cn } from "@/lib/utils";
import { coldRun } from "./avalanche-state";
import { useAvalanche } from "./avalanche-store";

export const SCENARIO_LABELS: Record<ColdScenario, string> = {
  stampede: "Hot key expires",
  "batch-ttl": "Batch, same TTL",
  restart: "Cache restarts",
};

export const FIX_LABELS: Record<ColdFix, string> = {
  none: "None",
  "single-flight": "Single-flight",
  "serve-stale": "Serve stale",
  "ttl-jitter": "TTL jitter",
  "warm-replica": "Warm replica",
};

const SCENARIO_TEXT: Record<ColdScenario, string> = {
  stampede: `Stampede: only the hot key (1 in ${COLD_HOT_EVERY} requests) expires at ${COLD_EVENT_SEC} s.`,
  "batch-ttl": `Avalanche: all ${COLD_KEYS} keys were warmed together with the same TTL, ending at ${COLD_EVENT_SEC} s.`,
  restart: `Avalanche: the cache node restarts at ${COLD_EVENT_SEC} s with nothing persisted, so all ${COLD_KEYS} keys are gone.`,
};

const FIX_TEXT: Record<ColdFix, string> = {
  none: "Every miss queries the database itself.",
  "single-flight": "One query per key at a time; other readers of that key wait for it.",
  "serve-stale": "An expired value is served while one refresh runs. A restart leaves nothing to serve.",
  "ttl-jitter": `Each key’s TTL is spread ±${COLD_JITTER_SEC} s. That moves when keys expire; it can’t refill an emptied cache.`,
  "warm-replica": "A replica holding the same keys takes over on a restart. It mirrors the primary’s expiries, so it can’t stop those.",
};

const KEY_CLASS: Record<KeyState, string> = {
  cached: "fill-flow-success",
  stale: "fill-flow-side",
  cold: "fill-flow-failure",
};

const W = 340;
const H = 154;
const PAD = { l: 26, r: 6, t: 16 };
const AXIS_Y = 116;
const Y_MAX = COLD_RATE_PER_SEC;
const STRIP_COLS = 30;
const CELL = (W - PAD.l - PAD.r) / STRIP_COLS;
const STRIP_H = 2 * CELL + 14;

const x = (t: number) => PAD.l + (t / COLD_DURATION_SEC) * (W - PAD.l - PAD.r);
/** Square-root scale, so a burst of 160/s and a capacity of 20/s both stay readable. */
const y = (perSec: number) => AXIS_Y - Math.sqrt(Math.min(perSec, Y_MAX) / Y_MAX) * (AXIS_Y - PAD.t);
const barW = x(COLD_BUCKET_SEC) - x(0) - 0.6;

function sums(buckets: ColdBucket[]) {
  return buckets.reduce(
    (acc, b) => ({
      queries: acc.queries + b.queries,
      failed: acc.failed + b.failed,
      stale: acc.stale + b.stale,
      peak: Math.max(acc.peak, b.queries / COLD_BUCKET_SEC),
    }),
    { queries: 0, failed: 0, stale: 0, peak: 0 },
  );
}

/** One hot key expiring vs every key going cold at once, under one fix at a time. */
export function AvalancheSim() {
  const store = useAvalanche();
  const { state, dispatch, simRef } = store;
  const { scenario, fix } = state.variant;
  const run = coldRun(state.variant);
  const player = useFramePlayer(store, run.buckets.length, 90);
  const shown = run.buckets.slice(0, player.step);
  const s = sums(shown);
  const keysQueried = new Set(shown.flatMap((b) => b.queried));
  const keys = shown.at(-1)?.keys ?? Array<KeyState>(COLD_KEYS).fill("cached");
  const jittered = fix === "ttl-jitter" && scenario === "batch-ttl";
  const eventLabel =
    scenario === "restart" ? (fix === "warm-replica" ? "restart: replica takes over" : "cache restarts") : scenario === "stampede" ? "hot key expires" : jittered ? "expiries spread" : "batch expires";
  const coldNow = keys.filter((k) => k === "cold").length;

  return (
    <SimFrame
      ref={simRef}
      label="Stampede vs avalanche"
      meta={`t = ${(player.step * COLD_BUCKET_SEC).toFixed(1)} s`}
      controls={
        <>
          <OptionPicker
            label="What goes cold"
            options={COLD_SCENARIOS.map((v) => ({ value: v, label: SCENARIO_LABELS[v] }))}
            value={scenario}
            onChange={(v) => dispatch({ type: "setVariant", variant: { scenario: v, fix } })}
          />
          <OptionPicker
            label="Fix"
            options={COLD_FIXES.map((v) => ({ value: v, label: FIX_LABELS[v] }))}
            value={fix}
            onChange={(v) => dispatch({ type: "setVariant", variant: { scenario, fix: v } })}
          />
          <StepPlayer player={player} />
        </>
      }
      footnote={`Illustrative numbers: ${COLD_RATE_PER_SEC} requests/s over ${COLD_KEYS} keys, one of them hot; a database with ${COLD_POOL} connections and ${COLD_QUERY_SEC} s queries (${COLD_DB_CAPACITY_PER_SEC} a second); a request waiting over ${COLD_TIMEOUT_SEC} s gives up. The modelled database never slows down when overloaded, so a real one fares worse. Leaving the tab pauses the run.`}
    >
      <p className="mt-2 text-sm text-pretty">
        {SCENARIO_TEXT[scenario]} {FIX_TEXT[fix]}
      </p>
      <svg
        viewBox={`0 0 ${W} ${H + STRIP_H}`}
        className="mt-2 block w-full"
        role="img"
        aria-label={`${SCENARIO_LABELS[scenario]} with ${FIX_LABELS[fix]}: ${s.queries} database queries for ${keysQueried.size} different keys and ${s.failed} requests that gave up so far; ${coldNow} of ${COLD_KEYS} keys cold now. The database can finish ${COLD_DB_CAPACITY_PER_SEC} queries a second.`}
      >
        {[20, 50, 100, 160].map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth={0.5} />
            <text x={PAD.l - 3} y={y(v) + 3} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
              {v}
            </text>
          </g>
        ))}
        {jittered ? (
          <rect x={x(COLD_EVENT_SEC - COLD_JITTER_SEC)} y={PAD.t} width={x(2 * COLD_JITTER_SEC) - x(0)} height={AXIS_Y - PAD.t} className="fill-muted" opacity={0.6} />
        ) : (
          <line x1={x(COLD_EVENT_SEC)} x2={x(COLD_EVENT_SEC)} y1={PAD.t} y2={AXIS_Y} strokeDasharray="2 2" className="stroke-muted-foreground" strokeWidth={0.6} />
        )}
        <text x={x(jittered ? COLD_EVENT_SEC - COLD_JITTER_SEC : COLD_EVENT_SEC)} y={PAD.t - 6} className="fill-muted-foreground font-mono text-[8px]">
          {eventLabel}
        </text>
        {shown.map((b) => (
          <g key={b.t}>
            {b.queries > 0 && <rect x={x(b.t)} y={y(b.queries / COLD_BUCKET_SEC)} width={barW} height={AXIS_Y - y(b.queries / COLD_BUCKET_SEC)} className="fill-flow-primary" />}
            {b.failed > 0 && (
              <rect x={x(b.t)} y={AXIS_Y + 2} width={barW} height={Math.min(16, (b.failed / COLD_BUCKET_SEC / Y_MAX) * 40)} className="fill-flow-failure" />
            )}
          </g>
        ))}
        <line x1={PAD.l} x2={W - PAD.r} y1={y(COLD_DB_CAPACITY_PER_SEC)} y2={y(COLD_DB_CAPACITY_PER_SEC)} strokeDasharray="4 3" className="stroke-flow-side" strokeWidth={1} />
        <text x={W - PAD.r} y={y(COLD_DB_CAPACITY_PER_SEC) - 3} textAnchor="end" className="fill-flow-side font-mono text-[8px]">
          what the database can do
        </text>
        <line x1={PAD.l} x2={W - PAD.r} y1={AXIS_Y} y2={AXIS_Y} className="stroke-muted-foreground" strokeWidth={0.75} />
        {[0, 4, 8, 12].map((t) => (
          <text key={t} x={x(t)} y={H - 4} textAnchor={t === 0 ? "start" : "middle"} className="fill-muted-foreground font-mono text-[8px]">
            {t} s
          </text>
        ))}

        <text x={PAD.l} y={H + 9} className="fill-muted-foreground font-mono text-[8px]">
          {`the ${COLD_KEYS} keys now (first = the hot key): ${coldNow} cold`}
        </text>
        {keys.map((k, i) => (
          <rect
            key={i}
            x={PAD.l + (i % STRIP_COLS) * CELL + 0.6}
            y={H + 13 + Math.floor(i / STRIP_COLS) * CELL + 0.6}
            width={CELL - 1.2}
            height={CELL - 1.2}
            rx={1.5}
            className={cn(KEY_CLASS[k], i === 0 && "stroke-foreground")}
            strokeWidth={i === 0 ? 1.2 : 0}
          />
        ))}
      </svg>
      <Legend
        items={[
          { label: "queries/s to the database", colour: "var(--flow-primary)", shape: "square" },
          { label: "gave up", colour: "var(--flow-failure)", shape: "square" },
          { label: "key cached", colour: "var(--flow-success)", shape: "square" },
          { label: "served stale", colour: "var(--flow-side)", shape: "square" },
          { label: "key cold", colour: "var(--flow-failure)", shape: "square" },
        ]}
      />
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Stat label="db queries" value={s.queries} />
        <Stat label="keys queried" value={keysQueried.size} />
        <Stat label="peak q/s" value={s.peak} tone={s.peak > COLD_DB_CAPACITY_PER_SEC ? "side" : undefined} />
        <Stat label="served stale" value={s.stale} tone={s.stale > 0 ? "side" : undefined} />
        <Stat label="cold keys now" value={coldNow} tone={coldNow > 0 ? "failure" : undefined} />
        <Stat label="gave up" value={s.failed} tone={s.failed > 0 ? "failure" : undefined} />
      </dl>
    </SimFrame>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "failure" | "side" }) {
  return (
    <div className="rounded-lg border px-1 py-1.5">
      <dt className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">{label}</dt>
      <dd className={cn("font-mono text-sm tabular-nums", tone === "failure" && "text-flow-failure", tone === "side" && "text-flow-side")}>{value}</dd>
    </div>
  );
}
