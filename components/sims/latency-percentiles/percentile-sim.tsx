"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { SAMPLE_SIZES, SLOW_MS, TAIL_SHARES, expand, summarise, workload } from "@/lib/sim/latency-percentiles";
import { cn } from "@/lib/utils";
import { useSample } from "./store";

const W = 340;
const H = 150;
const PAD = { l: 10, r: 10, t: 34, b: 22 };
const MIN_MS = 10;
const MAX_MS = 10_000;
/** Log scale: latency spans three orders of magnitude. */
const x = (ms: number) => PAD.l + (Math.log10(ms / MIN_MS) / Math.log10(MAX_MS / MIN_MS)) * (W - PAD.l - PAD.r);

export const fmtMs = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(ms % 1000 === 0 ? 0 : 1)} s` : `${Math.round(ms)} ms`);
const ordinal = (n: number) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n.toLocaleString("en")}${s}`;
};

/** A sample of request latencies, its mean and its percentiles, with the rank each percentile read. */
export function PercentileSim() {
  const { state, dispatch, simRef } = useSample();
  const groups = workload(state.n, state.tailShare);
  const sorted = expand(groups);
  // Whole requests only: at small samples the chosen share can round to none, or to more than it says.
  const slowCount = groups.find((g) => g.ms === SLOW_MS)?.count ?? 0;
  const s = summarise(sorted);
  const maxCount = Math.max(...groups.map((g) => g.count));
  const barH = (c: number) => (c === 0 ? 0 : 4 + Math.sqrt(c / maxCount) * (H - PAD.t - PAD.b - 4));

  // Percentiles that land on the same value share one label.
  const byValue = new Map<number, string[]>();
  for (const p of s.percentiles) byValue.set(p.ms, [...(byValue.get(p.ms) ?? []), `p${p.p}`]);

  return (
    <SimFrame
      ref={simRef}
      label="Request latencies"
      meta={`${s.n.toLocaleString("en")} requests`}
      controls={
        <>
          <OptionPicker
            label={`Requests taking ${fmtMs(SLOW_MS)}: ${slowCount} of ${state.n.toLocaleString("en")} in this sample`}
            options={TAIL_SHARES.map((t) => ({ value: String(t), label: `${t * 100}%` }))}
            value={String(state.tailShare)}
            onChange={(v) => dispatch({ type: "set", tailShare: Number(v) })}
          />
          <OptionPicker
            label="Sample size"
            options={SAMPLE_SIZES.map((n) => ({ value: String(n), label: n.toLocaleString("en") }))}
            value={String(state.n)}
            onChange={(v) => dispatch({ type: "set", n: Number(v) })}
          />
        </>
      }
      footnote="Most requests take 20 ms and 18% take 300 ms; the chosen share take 8 s, rounded to whole requests (2% of 10 is none). Bar heights are scaled so a handful of requests still shows. Percentiles use the nearest-rank method."
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-3 block w-full"
        role="img"
        aria-label={`Mean ${fmtMs(s.mean)}; ${s.percentiles.map((p) => `p${p.p} ${fmtMs(p.ms)}`).join(", ")}.`}
      >
        <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} className="stroke-muted-foreground" strokeWidth={0.75} />
        {groups.map((g) =>
          g.count > 0 ? (
            <rect key={g.ms} x={x(g.ms) - 5} y={H - PAD.b - barH(g.count)} width={10} height={barH(g.count)} className="fill-flow-primary/70" />
          ) : null,
        )}
        {[...byValue].map(([ms, labels]) => (
          <g key={ms}>
            <line x1={x(ms)} x2={x(ms)} y1={PAD.t - 6} y2={H - PAD.b} className="stroke-foreground" strokeWidth={0.75} />
            <text x={x(ms)} y={PAD.t - 9} textAnchor={ms >= 5000 ? "end" : "middle"} className="fill-foreground font-mono text-[8px]">
              {labels.join(" ")}
            </text>
          </g>
        ))}
        <line x1={x(s.mean)} x2={x(s.mean)} y1={12} y2={H - PAD.b} strokeDasharray="3 2" className="stroke-flow-failure" strokeWidth={1.25} />
        <text x={x(s.mean)} y={9} textAnchor="middle" className="fill-flow-failure font-mono text-[8px]">
          mean {fmtMs(s.mean)}
        </text>
        {[10, 100, 1000, 10000].map((ms, i, all) => (
          <text
            key={ms}
            x={x(ms)}
            y={H - 6}
            textAnchor={i === 0 ? "start" : i === all.length - 1 ? "end" : "middle"}
            className="fill-muted-foreground font-mono text-[8px]"
          >
            {fmtMs(ms)}
          </text>
        ))}
      </svg>

      <table className="mt-3 w-full text-sm">
        <tbody className="divide-y">
          <tr>
            <th scope="row" className="py-1 text-left font-medium text-flow-failure">
              mean
            </th>
            <td className="py-1 text-right font-mono tabular-nums">{fmtMs(s.mean)}</td>
            <td className="py-1 pl-3 text-right text-xs text-muted-foreground">{s.meanDescribesNobody ? "no request took this long" : ""}</td>
          </tr>
          {s.percentiles.map((p) => (
            <tr key={p.p}>
              <th scope="row" className="py-1 text-left font-medium">
                p{p.p}
              </th>
              <td className="py-1 text-right font-mono tabular-nums">{fmtMs(p.ms)}</td>
              <td className={cn("py-1 pl-3 text-right text-xs", p.rank === s.n ? "text-flow-side" : "text-muted-foreground")}>
                {ordinal(p.rank)} of {s.n.toLocaleString("en")}
                {p.rank === s.n && ": the max"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </SimFrame>
  );
}
