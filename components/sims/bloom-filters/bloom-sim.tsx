"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Legend } from "@/components/viz/legend";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  K_OPTIONS,
  M_OPTIONS,
  PROBES,
  fillRatio,
  fpCurve,
  measuredFpRate,
  optimalK,
  predictedFpRate,
  type BloomFilter,
  type CurvePoint,
} from "@/lib/sim/bloom-filters";
import { cn } from "@/lib/utils";
import { BATCH, type LastOp } from "./state";
import { useBloom } from "./store";

/** Never-added keys per point on the chart (the headline number uses PROBES). */
const CURVE_PROBES = 400;

const pct = (r: number) => (r === 0 ? "0%" : r < 0.001 ? "<0.1%" : r < 0.1 ? `${(r * 100).toFixed(1)}%` : `${Math.round(r * 100)}%`);

/** A real Bloom filter: add keys, query keys never added, and watch the false-positive rate. */
export function BloomSim() {
  const { state, dispatch, simRef } = useBloom();
  const { filter, lastOp, tally, filling } = state;
  const [text, setText] = useState("");
  const inputId = useId();
  const lastFrame = useRef<number | null>(null);

  useSimClock(
    (frameMs) => {
      const prev = lastFrame.current;
      lastFrame.current = frameMs;
      if (prev !== null) dispatch({ type: "tick", dtMs: frameMs - prev });
    },
    { running: filling, target: simRef },
  );

  useStopOnLeave({
    running: filling,
    stop: () => dispatch({ type: "setFilling", on: false }),
    resume: () => dispatch({ type: "setFilling", on: true }),
  });

  const n = filter.keys.length;
  const measured = useMemo(() => measuredFpRate(filter, PROBES), [filter]);
  const curve = useMemo(() => fpCurve(filter.keys, filter.m, filter.k, 24, CURVE_PROBES), [filter.keys, filter.m, filter.k]);
  const fill = fillRatio(filter);
  const predicted = predictedFpRate(filter.m, n, filter.k);

  const controls = (
    <>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          dispatch({ type: "add", key: text });
        }}
      >
        <div className="min-w-32 flex-1 space-y-1">
          <label htmlFor={inputId} className="block text-xs font-medium">
            Key
          </label>
          <input
            id={inputId}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g. alice"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            className="w-full rounded-md border bg-background px-2 py-1.5 font-mono text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>
        <Button type="submit" size="sm" disabled={!text.trim()}>
          Add
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={!text.trim()} onClick={() => dispatch({ type: "query", key: text })}>
          Query
        </Button>
      </form>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => dispatch({ type: "addBatch" })}>
          +{BATCH} keys
        </Button>
        <Button size="sm" variant="outline" onClick={() => dispatch({ type: "queryFresh" })}>
          Query never-added
        </Button>
        <Button size="sm" variant="outline" disabled={n === 0} onClick={() => dispatch({ type: "naiveDelete" })}>
          Try a delete
        </Button>
      </div>
      <BitSlider label="Bits (m)" options={M_OPTIONS} value={filter.m} onChange={(m) => dispatch({ type: "setM", m })} format={(v) => `${v}`} />
      <BitSlider label="Hashes (k)" options={K_OPTIONS} value={filter.k} onChange={(k) => dispatch({ type: "setK", k })} format={(v) => `${v}`} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={!filling && n >= state.fillTo}
          onClick={() => dispatch(filling ? { type: "setFilling", on: false } : { type: "startFill" })}
        >
          {filling ? <Pause aria-hidden /> : <Play aria-hidden />}
          {filling ? "Pause filling" : `Fill to ${state.fillTo} keys`}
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
      label="A real Bloom filter"
      meta={`m = ${filter.m} · k = ${filter.k} · n = ${n}`}
      controls={controls}
      footnote={`Real FNV-1a and Murmur3 hashes, combined as h1 + i·h2 mod m; illustrative sizes. “Measured” queries ${PROBES} never-added keys (guest:0, guest:1, …). Changing m or k rebuilds from the key list, which a real filter doesn’t keep.`}
    >
      <BitGrid filter={filter} lastOp={lastOp} />
      <Status op={lastOp} filter={filter} />
      <dl className="mt-2 grid grid-cols-3 gap-1.5 text-center sm:grid-cols-6">
        <Stat label="keys" value={String(n)} />
        <Stat label="bits set" value={pct(fill)} />
        <Stat label="best k" value={n === 0 ? "–" : optimalK(filter.m, n).toFixed(1)} tone={n > 0 && Math.abs(optimalK(filter.m, n) - filter.k) > 1.5 ? "side" : undefined} />
        <Stat label="formula" value={pct(predicted)} />
        <Stat label="fill^k" value={pct(fill ** filter.k)} />
        <Stat label="measured" value={pct(measured.rate)} tone={measured.rate > 0.1 ? "failure" : undefined} />
      </dl>
      <Chart curve={curve} n={n} m={filter.m} k={filter.k} />
      <p className="mt-1 text-xs text-muted-foreground">
        Your queries: <span className="text-flow-success">{tally.tn} definitely not</span> ·{" "}
        <span className="text-flow-failure">{tally.fp} false positive</span> · {tally.tp} true positive
      </p>
    </SimFrame>
  );
}

// ---------------------------------------------------------------------------------------------

function BitSlider<T extends number>({
  label,
  options,
  value,
  onChange,
  format,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  format: (v: T) => string;
}) {
  const id = useId();
  const index = Math.max(0, options.indexOf(value));
  return (
    <div className="flex items-center gap-3 text-sm">
      <span id={id} className="w-20 shrink-0 text-xs font-medium">
        {label}
      </span>
      <Slider
        aria-labelledby={id}
        aria-valuetext={format(value)}
        className="min-w-16 flex-1"
        min={0}
        max={options.length - 1}
        step={1}
        value={index}
        onValueChange={(v) => onChange(options[singleValue(v)])}
      />
      <span className="w-8 shrink-0 text-right font-mono text-xs tabular-nums" aria-hidden>
        {format(value)}
      </span>
    </div>
  );
}

const GW = 340;

type Mark = "probe-set" | "probe-unset" | "added" | "cleared";

function marksFor(op: LastOp | null): Map<number, Mark> {
  const marks = new Map<number, Mark>();
  if (!op) return marks;
  if (op.kind === "add") op.positions.forEach((p) => marks.set(p, "added"));
  if (op.kind === "query") op.positions.forEach((p, i) => marks.set(p, op.set[i] ? "probe-set" : "probe-unset"));
  if (op.kind === "delete") op.cleared.forEach((p) => marks.set(p, "cleared"));
  return marks;
}

const MARK_STROKE: Record<Mark, string> = {
  added: "var(--flow-primary)",
  "probe-set": "var(--flow-side)",
  "probe-unset": "var(--flow-success)",
  cleared: "var(--flow-failure)",
};

/** The m bits, with the last operation's k positions ringed. */
function BitGrid({ filter, lastOp }: { filter: BloomFilter; lastOp: LastOp | null }) {
  const cols = filter.m <= 64 ? 16 : 32;
  const rows = Math.ceil(filter.m / cols);
  const cell = GW / cols;
  const pad = cell > 14 ? 2 : 1;
  const marks = marksFor(lastOp);
  const setCount = filter.bits.reduce((s, b) => s + b, 0);
  return (
    <div className="mt-3">
      <svg
        viewBox={`-1 -1 ${GW + 2} ${rows * cell + 2}`}
        className="block w-full"
        role="img"
        aria-label={`Bit array of ${filter.m} bits, ${setCount} set to 1.`}
      >
        {filter.bits.map((b, i) => {
          const x = (i % cols) * cell;
          const y = Math.floor(i / cols) * cell;
          const mark = marks.get(i);
          return (
            <g key={i}>
              <title>{`bit ${i}: ${b}`}</title>
              <rect
                x={x + pad}
                y={y + pad}
                width={cell - pad * 2}
                height={cell - pad * 2}
                rx={cell > 14 ? 3 : 1.5}
                className={b ? "fill-foreground/75" : "fill-muted"}
                stroke={mark ? MARK_STROKE[mark] : "none"}
                strokeWidth={mark ? (cell > 14 ? 2.5 : 2) : 0}
                strokeDasharray={mark === "cleared" ? "3 2" : undefined}
              />
              {cell > 14 && (
                <text x={x + cell / 2} y={y + cell / 2 + 3} textAnchor="middle" className={cn("font-mono text-[8px]", b ? "fill-background" : "fill-muted-foreground")}>
                  {i}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <Legend
        className="mt-1.5"
        items={[
          { label: "bit = 1", colour: "color-mix(in oklab, var(--foreground) 75%, transparent)", shape: "square" },
          { label: "set by add", colour: MARK_STROKE.added, shape: "ring" },
          { label: "checked: 0", colour: MARK_STROKE["probe-unset"], shape: "ring" },
          { label: "checked: 1", colour: MARK_STROKE["probe-set"], shape: "ring" },
        ]}
      />
    </div>
  );
}

const bitsList = (ps: number[]) => ps.join(", ");

/** What the last operation did, in words. */
function Status({ op, filter }: { op: LastOp | null; filter: BloomFilter }) {
  let text: React.ReactNode;
  if (!op) {
    text = "Add a key: its k hashes pick k bits and set them to 1. Then query keys you never added.";
  } else if (op.kind === "add") {
    text = (
      <>
        Added <code>{op.key}</code>: bits {bitsList(op.positions)}.{" "}
        {op.alreadyMaybe
          ? "All were already 1, so before this add the filter would have said “maybe” for it."
          : `${op.newlySet} of them went from 0 to 1.`}
      </>
    );
  } else if (op.kind === "query") {
    const zeros = op.positions.filter((_, i) => !op.set[i]);
    if (op.verdict === "definitely-not") {
      text = (
        <>
          <strong className="text-flow-success">Definitely not</strong>: <code>{op.key}</code> checks bits {bitsList(op.positions)}, and bit
          {zeros.length > 1 ? "s" : ""} {bitsList(zeros)} {zeros.length > 1 ? "are" : "is"} 0. An added key would have set it, so it was never added.
        </>
      );
    } else if (op.verdict === "false-positive") {
      text = (
        <>
          <strong className="text-flow-failure">False positive</strong>: <code>{op.key}</code> was never added, but bits {bitsList(op.positions)} were all set by
          other keys, so the filter says “maybe”.
        </>
      );
    } else {
      text = (
        <>
          <strong>Maybe (true positive)</strong>: <code>{op.key}</code> was added, so its bits {bitsList(op.positions)} are all 1. The filter can’t tell this
          apart from a false positive.
        </>
      );
    }
  } else if (op.kind === "delete") {
    text = (
      <>
        <strong className="text-flow-failure">Naive delete</strong> of <code>{op.key}</code> cleared bits {bitsList(op.cleared)}.{" "}
        {op.falseNegatives.length > 0 ? (
          <>
            {op.falseNegatives.length} other key{op.falseNegatives.length > 1 ? "s" : ""} shared them and now read “definitely not” though still added:{" "}
            <code>{op.falseNegatives.slice(0, 3).join(", ")}</code>
            {op.falseNegatives.length > 3 ? "…" : ""}. False negatives.
          </>
        ) : (
          "No other key happened to share those bits this time, but nothing guaranteed that."
        )}
      </>
    );
  } else if (op.kind === "rebuild") {
    text = `Rebuilt with m = ${op.m}, k = ${op.k} from the ${filter.keys.length} keys. A real filter can’t do this: it would have to re-read every key from the source data.`;
  } else {
    text = `Filled to ${op.n} keys, one per bit. Almost every bit is 1, so nearly any key reads “maybe”: the filter has stopped filtering.`;
  }
  return (
    <p className="mt-2 min-h-[4.5rem] rounded-lg bg-muted px-2.5 py-2 text-xs leading-5 [overflow-wrap:anywhere]" aria-live="polite">
      {text}
    </p>
  );
}

const CW = 340;
const CH = 104;
const L = 26;
const R = 6;
const T = 6;
const B = 16;

/** False-positive rate against keys added: the formula's curve and the measured points. */
function Chart({ curve, n, m, k }: { curve: CurvePoint[]; n: number; m: number; k: number }) {
  const nMax = Math.max(10, n);
  const x = (v: number) => L + (v / nMax) * (CW - L - R);
  const y = (r: number) => T + (1 - r) * (CH - T - B);
  const steps = 60;
  const line = Array.from({ length: steps + 1 }, (_, i) => {
    const v = (i / steps) * nMax;
    return `${x(v)},${y(predictedFpRate(m, v, k))}`;
  });
  return (
    <div className="mt-2">
      <svg viewBox={`0 0 ${CW} ${CH}`} className="block w-full" role="img" aria-label={`False-positive rate as keys are added, ${n} keys so far.`}>
        {[0, 0.5, 1].map((r) => (
          <g key={r}>
            <line x1={L} x2={CW - R} y1={y(r)} y2={y(r)} className="stroke-border" strokeWidth={0.6} />
            <text x={L - 3} y={y(r) + 3} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
              {r * 100}%
            </text>
          </g>
        ))}
        <text x={L} y={CH - 4} className="fill-muted-foreground font-mono text-[8px]">
          0
        </text>
        <text x={CW - R} y={CH - 4} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
          {nMax} keys
        </text>
        <text x={(L + CW) / 2} y={CH - 4} textAnchor="middle" className="font-mono text-[8px]">
          <tspan className="fill-muted-foreground">false positives: </tspan>
          <tspan fill="var(--flow-primary)">— formula</tspan>
          <tspan fill="var(--flow-failure)"> ● measured</tspan>
        </text>
        <polyline points={line.join(" ")} fill="none" stroke="var(--flow-primary)" strokeWidth={1.5} />
        {n > 0 && <line x1={x(n)} x2={x(n)} y1={T} y2={CH - B} className="stroke-muted-foreground" strokeWidth={0.6} strokeDasharray="2 2" />}
        {curve.map((p) => (
          <circle key={p.n} cx={x(p.n)} cy={y(p.measured)} r={2.2} fill="var(--flow-failure)" />
        ))}
      </svg>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "failure" | "side" }) {
  return (
    <div className="rounded-lg border px-1 py-0.5">
      <dt className="font-mono text-[10px] text-muted-foreground uppercase">{label}</dt>
      <dd className={cn("font-mono text-sm tabular-nums", tone === "failure" && "text-flow-failure", tone === "side" && "text-flow-side")}>{value}</dd>
    </div>
  );
}
