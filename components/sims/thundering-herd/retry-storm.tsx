"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  RETRY_ATTEMPTS,
  RETRY_BASE_SEC,
  RETRY_BUCKET_SEC,
  RETRY_CLIENTS,
  RETRY_POLICIES,
  RETRY_WINDOW_SEC,
  retryHistogram,
  type RetryPolicy,
} from "@/lib/sim/thundering-herd";

const LABELS: Record<RetryPolicy, string> = {
  fixed: "Fixed 1 s",
  exponential: "Exponential",
  "exponential-jitter": "Exponential + jitter",
};

const RULE: Record<RetryPolicy, string> = {
  fixed: "every client waits 1 s between tries",
  exponential: "every client waits 1, 2, 4, then 8 s",
  "exponential-jitter": "every client waits a random time up to 1, 2, 4, then 8 s",
};

const W = 340;
const H = 120;
const PAD = { l: 26, r: 6, t: 8, b: 18 };
const x = (t: number) => PAD.l + (t / RETRY_WINDOW_SEC) * (W - PAD.l - PAD.r);
const y = (n: number) => H - PAD.b - (n / RETRY_CLIENTS) * (H - PAD.t - PAD.b);

/** A transient failure at t = 0 and every client's retries, under three backoff policies. */
export function RetryStorm() {
  const [policy, setPolicy] = useState<RetryPolicy>("fixed");
  const histogram = retryHistogram(policy);
  const peak = Math.max(...histogram);
  const barW = x(RETRY_BUCKET_SEC) - x(0) - 0.6;

  return (
    <SimFrame
      label="A retry storm"
      meta={`peak ${peak} retries in ${RETRY_BUCKET_SEC * 1000} ms`}
      controls={
        <OptionPicker label="Backoff" options={RETRY_POLICIES.map((p) => ({ value: p, label: LABELS[p] }))} value={policy} onChange={setPolicy} />
      }
      footnote={`${RETRY_CLIENTS} clients’ requests fail at 0 s and each retries ${RETRY_ATTEMPTS} times: ${RULE[policy]}. Base delay ${RETRY_BASE_SEC} s.`}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-3 block w-full"
        role="img"
        aria-label={`${LABELS[policy]}: at most ${peak} of ${RETRY_CLIENTS} clients retry in the same ${RETRY_BUCKET_SEC * 1000} ms.`}
      >
        {[0, 100, 200].map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth={0.5} />
            <text x={PAD.l - 3} y={y(v) + 3} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
              {v}
            </text>
          </g>
        ))}
        {histogram.map((n, i) =>
          n > 0 ? (
            <rect
              key={i}
              x={x(i * RETRY_BUCKET_SEC)}
              y={y(n)}
              width={barW}
              height={y(0) - y(n)}
              className={n > RETRY_CLIENTS / 2 ? "fill-flow-failure" : "fill-flow-primary"}
            />
          ) : null,
        )}
        {[0, 4, 8, 12, 16].map((t, i, all) => (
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
    </SimFrame>
  );
}
