"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  BUCKET_SECONDS,
  CLIENTS,
  HANDSHAKES_PER_SEC,
  RECONNECT_HORIZON,
  STRATEGIES,
  reconnect,
  type Strategy,
} from "@/lib/sim/websockets";

export const STRATEGY_LABELS: Record<Strategy, string> = { immediate: "Retry at once", backoff: "Backoff, no jitter", jitter: "Backoff + jitter" };

const fmt = (n: number) => Math.round(n).toLocaleString("en-IN");

const W = 360;
const H = 110;
const PAD = 4;
/** The y-axis tops out at 20,000 attempts/s; anything above is clipped and labelled. */
const Y_MAX = 20_000;
const xAt = (bucket: number) => PAD + (bucket / (RECONNECT_HORIZON / BUCKET_SECONDS)) * (W - 2 * PAD);
const yAt = (perSec: number) => H - PAD - (Math.min(perSec, Y_MAX) / Y_MAX) * (H - 2 * PAD);

function path(series: number[]) {
  return series.map((v, b) => `${b === 0 ? "M" : "L"}${xAt(b).toFixed(1)},${yAt(v / BUCKET_SECONDS).toFixed(1)}`).join(" ");
}

/** 10,000 clients dropped by a deploy, reconnecting with no delay, plain exponential backoff, or backoff with full jitter. */
export function ReconnectStorm() {
  const [strategy, setStrategy] = useState<Strategy>("immediate");
  const r = reconnect(strategy);
  const clipped = r.peakAttemptsPerSec > Y_MAX;

  return (
    <SimFrame
      label="Reconnecting after a deploy"
      meta={`${fmt(CLIENTS)} clients`}
      controls={
        <OptionPicker
          label="Clients reconnect with"
          options={STRATEGIES.map((s) => ({ value: s, label: STRATEGY_LABELS[s] }))}
          value={strategy}
          onChange={setStrategy}
        />
      }
      footnote={`The remaining servers can complete ${fmt(HANDSHAKES_PER_SEC)} handshakes a second (TLS and auth); the rest are turned away and retried. Backoff starts at 1 s and doubles up to 30 s.`}
    >
      <div className="mt-3 grid grid-cols-3 gap-2">
        {[
          { label: "Everyone back", value: r.allBackAt === null ? `${fmt(r.backByEnd)} by ${RECONNECT_HORIZON} s` : `at ${r.allBackAt} s` },
          { label: "Peak attempts", value: `${fmt(r.peakAttemptsPerSec)}/s` },
          { label: "Turned away", value: fmt(r.turnedAway) },
        ].map((t) => (
          <div key={t.label} className="rounded-lg border px-2 py-1.5">
            <p className="text-[10px] leading-3 text-muted-foreground">{t.label}</p>
            <p className="mt-0.5 font-mono text-sm tabular-nums">{t.value}</p>
          </div>
        ))}
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 block w-full" role="img" aria-label={`Connection attempts per second over ${RECONNECT_HORIZON} seconds, peaking at ${fmt(r.peakAttemptsPerSec)}.`}>
        <line x1={PAD} x2={W - PAD} y1={yAt(HANDSHAKES_PER_SEC)} y2={yAt(HANDSHAKES_PER_SEC)} className="stroke-flow-failure/70" strokeDasharray="3 2" />
        <text x={W - PAD} y={yAt(HANDSHAKES_PER_SEC) - 3} textAnchor="end" className="fill-flow-failure font-mono text-[8px]">
          capacity {fmt(HANDSHAKES_PER_SEC)}/s
        </text>
        <path d={path(r.attempts)} className="fill-none stroke-flow-side" strokeWidth={1.25} />
        <path d={path(r.connected)} className="fill-none stroke-flow-success" strokeWidth={1.25} />
        {clipped && (
          <text x={W - PAD} y={PAD + 8} textAnchor="end" className="fill-flow-side font-mono text-[8px]">
            ↑ off the chart: {fmt(r.peakAttemptsPerSec)}/s
          </text>
        )}
        <line x1={PAD} x2={W - PAD} y1={H - PAD} y2={H - PAD} className="stroke-border" />
      </svg>
      <div className="flex justify-between font-mono text-[9px] text-muted-foreground">
        <span>0 s</span>
        <span>
          <span className="text-flow-side">attempts</span> · <span className="text-flow-success">connected</span> per second
        </span>
        <span>{RECONNECT_HORIZON} s</span>
      </div>

      <p className="mt-2 text-sm text-pretty" aria-live="polite">
        {strategy === "immediate"
          ? `Fastest on paper, by brute force: ${fmt(r.peakAttemptsPerSec)} attempts a second against capacity for ${fmt(HANDSHAKES_PER_SEC)}. Real servers and load balancers buckling under that load turn the retries into the outage.`
          : strategy === "backoff"
            ? `Every client waits the same 1 s, 2 s, 4 s…, so they come back in synchronised waves that each overload the servers again. After ${RECONNECT_HORIZON} s only ${fmt(r.backByEnd)} are back.`
            : `The random delay spreads clients over each backoff window, so attempts stay within reach of capacity. Everyone is back by ${r.allBackAt} s, with a fraction of the turned-away attempts.`}
      </p>
    </SimFrame>
  );
}
