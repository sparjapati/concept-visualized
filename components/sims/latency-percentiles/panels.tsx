"use client";

import { useId, useState } from "react";
import { Bar } from "@/components/sims/load-balancing/bar";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  BUCKET_LAYOUTS,
  CO_INTERVAL_MS,
  CO_STALL_MS,
  SLO_MS,
  averagingReport,
  bucketSample,
  coordinatedOmission,
  fanOutSlowShare,
  histogramQuantile,
  percentile,
  type BucketLayout,
} from "@/lib/sim/latency-percentiles";
import { cn } from "@/lib/utils";
import { fmtMs } from "./percentile-sim";

/** Two servers’ p99s averaged, against the p99 of their merged requests. */
export function AveragingPanel() {
  const r = averagingReport();
  return (
    <SimFrame label="Two servers, one fleet" meta="p99">
      <table className="mt-3 w-full text-sm">
        <tbody className="divide-y">
          {r.perServer.map((s) => (
            <tr key={s.name}>
              <th scope="row" className="py-1.5 text-left font-medium">
                {s.name}
              </th>
              <td className="py-1.5 text-right text-xs text-muted-foreground">{s.requests.toLocaleString("en")} requests</td>
              <td className="py-1.5 pl-3 text-right font-mono tabular-nums">{fmtMs(s.p99)}</td>
            </tr>
          ))}
          <tr className="text-flow-failure">
            <th scope="row" className="py-1.5 text-left font-medium">
              Average of the two p99s
            </th>
            <td />
            <td className="py-1.5 pl-3 text-right font-mono tabular-nums">{fmtMs(r.averaged)}</td>
          </tr>
          <tr className="text-flow-success">
            <th scope="row" className="py-1.5 text-left font-medium">
              p99 of all requests, merged
            </th>
            <td />
            <td className="py-1.5 pl-3 text-right font-mono tabular-nums">{fmtMs(r.merged)}</td>
          </tr>
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground text-pretty">
        B’s ten requests can’t move a million-request fleet’s p99; averaging gives them half the vote.
      </p>
    </SimFrame>
  );
}

const LAYOUT_LABELS: Record<BucketLayout, string> = { coarse: "…100, 250…", "slo-edge": "…100, 200, 250…" };

/** The same 1000 latencies reported through two bucket layouts, against a 200 ms SLO. */
export function BucketPanel() {
  const [layout, setLayout] = useState<BucketLayout>("coarse");
  const sample = bucketSample();
  const truth = percentile(sample, 99);
  const reported = histogramQuantile([...BUCKET_LAYOUTS[layout]], sample, 0.99);
  const breach = reported > SLO_MS;
  return (
    <SimFrame
      label="p99 from histogram buckets"
      meta={`SLO: p99 < ${SLO_MS} ms`}
      controls={
        <OptionPicker
          label="Bucket edges (ms)"
          options={(Object.keys(BUCKET_LAYOUTS) as BucketLayout[]).map((l) => ({ value: l, label: LAYOUT_LABELS[l] }))}
          value={layout}
          onChange={setLayout}
        />
      }
      footnote="histogram_quantile finds the bucket that holds the 99th percentile and interpolates linearly inside it."
    >
      <dl className="mt-3 grid grid-cols-2 gap-2 text-center" aria-live="polite">
        <div className="rounded-lg border p-2">
          <dt className="text-xs text-muted-foreground">True p99</dt>
          <dd className="font-mono text-lg tabular-nums text-flow-success">{fmtMs(truth)}</dd>
        </div>
        <div className={cn("rounded-lg border p-2", breach && "border-flow-failure/50 bg-flow-failure/10")}>
          <dt className="text-xs text-muted-foreground">Reported p99</dt>
          <dd className={cn("font-mono text-lg tabular-nums", breach ? "text-flow-failure" : "text-flow-success")}>{fmtMs(reported)}</dd>
        </div>
      </dl>
      <p className="mt-2 text-sm text-pretty">
        {breach
          ? `The rank falls in the 100–250 ms bucket, and interpolation across that wide bucket puts it past ${SLO_MS} ms: an alert for a breach that didn’t happen.`
          : `With an edge at ${SLO_MS} ms the rank falls in the 100–200 ms bucket, so the estimate can’t cross the SLO.`}
      </p>
    </SimFrame>
  );
}

/** One user request fanning out to N backend calls, each slow with the backend’s tail probability. */
export function FanOutPanel() {
  const [calls, setCalls] = useState(100);
  const [tail, setTail] = useState("0.01");
  const id = useId();
  const share = fanOutSlowShare(calls, Number(tail));
  return (
    <SimFrame
      label="Fan-out"
      meta={`${calls} call${calls === 1 ? "" : "s"} per request`}
      controls={
        <>
          <div className="flex items-center gap-3 text-sm">
            <span id={id} className="shrink-0 font-medium">
              Backend calls
            </span>
            <Slider aria-labelledby={id} className="min-w-16 flex-1" min={1} max={200} step={1} value={calls} onValueChange={(v) => setCalls(singleValue(v))} />
            <span className="w-10 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
              {calls}
            </span>
          </div>
          <OptionPicker
            label="Each call is slow past the backend’s"
            options={[
              { value: "0.01", label: "p99 (1 in 100)" },
              { value: "0.001", label: "p99.9 (1 in 1000)" },
            ]}
            value={tail}
            onChange={setTail}
          />
        </>
      }
    >
      <div className="mt-3" aria-live="polite">
        <Bar
          className="grid-cols-[8.5rem_minmax(0,1fr)_3rem]"
          label="user requests slow"
          value={share}
          max={1}
          display={`${Math.round(share * 100)}%`}
          colour={share > 0.5 ? "var(--flow-failure)" : "var(--flow-side)"}
        />
      </div>
      <p className="mt-2 text-sm text-pretty">
        1 − {1 - Number(tail)}
        <sup>{calls}</sup> ≈ {Math.round(share * 100)}% of user requests wait on at least one slow call.
      </p>
    </SimFrame>
  );
}

/** A 1 s stall measured by a closed-loop load generator, and measured against the intended schedule. */
export function CoordinatedOmissionPanel() {
  const [mode, setMode] = useState("closed-loop");
  const corrected = mode === "corrected";
  const latencies = coordinatedOmission(corrected);
  const slow = latencies.filter((x) => x > 1).length;
  return (
    <SimFrame
      label="Benchmarking a 1 s stall"
      meta={`${latencies.length} samples`}
      controls={
        <OptionPicker
          label="Measured"
          options={[
            { value: "closed-loop", label: "As sent (closed loop)" },
            { value: "corrected", label: "Against the intended schedule" },
          ]}
          value={mode}
          onChange={setMode}
        />
      }
      footnote={`A request every ${CO_INTERVAL_MS} ms for 10 s; the server answers in 1 ms but stalls once for ${CO_STALL_MS / 1000} s.`}
    >
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center" aria-live="polite">
        {[
          { label: "slow samples", value: String(slow) },
          { label: "p99", value: fmtMs(percentile(latencies, 99)) },
          { label: "p99.9", value: fmtMs(percentile(latencies, 99.9)) },
        ].map((s) => (
          <div key={s.label} className="rounded-lg border p-2">
            <dt className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">{s.label}</dt>
            <dd className="font-mono text-sm tabular-nums">{s.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-sm text-pretty">
        {corrected
          ? "Each of the requests that should have gone out during the stall is charged the wait it would have seen: the tail appears."
          : "The generator blocked on the stalled request and never sent the 99 behind it, so the stall shows up as one sample and p99 looks perfect."}
      </p>
    </SimFrame>
  );
}
