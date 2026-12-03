"use client";

import { useId } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { MODES, OPS, REWRITE_AT_S, REWRITE_WRITE_S, RUN_S, atRiskS, crashAt, type CrashResult, type Mode, type Op } from "@/lib/sim/redis-persistence";
import { cn } from "@/lib/utils";
import { useRedisCrash } from "./store";

export const MODE_LABELS: Record<Mode, string> = {
  rdb: "RDB",
  "aof-everysec": "AOF everysec",
  "aof-always": "AOF always",
  hybrid: "Hybrid",
};

/** The zoomed track shows the last few seconds before the crash, where everysec’s loss lives. */
const ZOOM_S = 3;

type Fate = "survived" | "lost" | "after";

const FATE: Record<Fate, string> = {
  survived: "bg-flow-success",
  lost: "bg-flow-failure",
  after: "bg-muted-foreground/25",
};

function fateOf(op: Op, r: CrashResult): Fate {
  if (r.survived.includes(op)) return "survived";
  if (r.acknowledged.includes(op)) return "lost";
  return "after";
}

const sec = (s: number) => `${+s.toFixed(1)} s`;

/** One minute of writes to Redis, a crash at a moment you pick, and what each persistence mode brings back. */
export function CrashSim() {
  const { state, dispatch, simRef } = useRedisCrash();
  const sliderId = useId();
  const r = crashAt(state.mode, state.crashAt);
  const risk = atRiskS(r, state.crashAt);
  const lostCarts = new Set(r.lost.filter((o) => o.key.startsWith("cart:")).map((o) => o.key));
  const lostViews = r.lost.filter((o) => o.key === "views").length;

  return (
    <SimFrame
      ref={simRef}
      label="A crash, and what comes back"
      meta={`crash at ${sec(state.crashAt)}`}
      controls={
        <>
          <OptionPicker
            label="Persistence"
            options={MODES.map((m) => ({ value: m, label: MODE_LABELS[m] }))}
            value={state.mode}
            onChange={(mode) => dispatch({ type: "set", mode })}
          />
          <div className="flex items-center gap-3 text-sm">
            <span id={sliderId} className="shrink-0 font-medium">
              Crash at
            </span>
            <Slider
              aria-labelledby={sliderId}
              className="min-w-16 flex-1"
              min={1}
              max={RUN_S}
              step={0.1}
              value={state.crashAt}
              onValueChange={(v) => dispatch({ type: "set", crashAt: singleValue(v) })}
            />
            <span className="w-12 shrink-0 font-mono text-xs tabular-nums" aria-hidden>
              {sec(state.crashAt)}
            </span>
          </div>
        </>
      }
      footnote="A write every 2 s: INCR views, and SET cart:n every fifth. Time is compressed: snapshots every 20 s stand in for a real save rule. Every write before the crash was told OK."
    >
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center" aria-live="polite">
        {[
          { label: "told OK", value: String(r.acknowledged.length) },
          { label: "lost", value: String(r.lost.length), bad: r.lost.length > 0 },
          { label: "at risk", value: risk === 0 ? "0 s" : sec(risk), bad: risk >= 1 },
        ].map((s) => (
          <div key={s.label} className="rounded-lg border px-1 py-1.5">
            <dt className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">{s.label}</dt>
            <dd className={cn("font-mono text-sm tabular-nums", s.bad && "text-flow-failure")}>{s.value}</dd>
          </div>
        ))}
      </dl>

      <Track from={0} to={RUN_S} result={r} crash={state.crashAt} mode={state.mode} label="The whole minute" />
      <Track
        from={Math.max(0, state.crashAt - ZOOM_S)}
        to={Math.max(ZOOM_S, state.crashAt)}
        result={r}
        crash={state.crashAt}
        mode={state.mode}
        label={`The last ${ZOOM_S} s before the crash`}
        fsyncTicks
      />

      <Legend
        className="mt-2"
        items={[
          { label: "survived", colour: "var(--flow-success)" },
          { label: "told OK, then lost", colour: "var(--flow-failure)" },
          { label: state.mode === "rdb" ? "snapshot being written" : state.mode === "hybrid" ? "fsync · rewrite" : state.mode === "aof-everysec" ? "fsync" : "fsync on every write", colour: "var(--flow-primary)", shape: "square" },
        ]}
      />

      <div className="mt-3 rounded-lg border p-2.5" aria-live="polite">
        <p className="text-sm font-medium">After the restart</p>
        <p className="mt-1 font-mono text-xs">
          views = {r.restored.views}
          {lostViews > 0 && <span className="text-flow-failure"> (was {r.restored.views + lostViews})</span>}
        </p>
        <ul className="mt-1 flex min-h-5 flex-wrap gap-1 font-mono text-[11px]">
          {OPS.filter((o) => o.key.startsWith("cart:") && o.at < state.crashAt).map((o) => (
            <li
              key={o.key}
              className={cn(
                "rounded border px-1",
                lostCarts.has(o.key) ? "border-flow-failure/60 text-flow-failure line-through" : "border-flow-success/50",
              )}
            >
              {o.key}
            </li>
          ))}
        </ul>
        <p className="mt-1.5 text-xs leading-5 text-muted-foreground text-pretty">
          {r.source.charAt(0).toUpperCase() + r.source.slice(1)}.
        </p>
      </div>
    </SimFrame>
  );
}

function Track({
  from,
  to,
  result,
  crash,
  mode,
  label,
  fsyncTicks = false,
}: {
  from: number;
  to: number;
  result: CrashResult;
  crash: number;
  mode: Mode;
  label: string;
  fsyncTicks?: boolean;
}) {
  const span = to - from;
  const pct = (t: number) => `${((Math.min(Math.max(t, from), to) - from) / span) * 100}%`;
  const width = (a: number, b: number) => `calc(${pct(b)} - ${pct(a)})`;
  const visible = (t: number) => t >= from && t <= to;
  const everyWrite = mode === "aof-always";

  return (
    <div className="mt-3">
      <p className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">{label}</p>
      <div className="relative mt-1 h-6 rounded-sm bg-muted/40" role="img" aria-label={`${label}: ${result.lost.length} acknowledged writes lost.`}>
        {result.snapshots
          .filter((s) => s.forkAt < to && s.doneAt > from)
          .map((s) => (
            <span
              key={s.forkAt}
              className={cn("absolute inset-y-0 rounded-sm", s.doneAt <= crash ? "bg-flow-primary/30" : "bg-flow-primary/15")}
              style={{ left: pct(s.forkAt), width: width(s.forkAt, Math.min(s.doneAt, crash)) }}
            />
          ))}
        {mode === "hybrid" && REWRITE_AT_S < crash && REWRITE_AT_S < to && REWRITE_AT_S + REWRITE_WRITE_S > from && (
          <span
            className="absolute inset-y-0 rounded-sm bg-flow-primary/20"
            style={{ left: pct(REWRITE_AT_S), width: width(REWRITE_AT_S, Math.min(REWRITE_AT_S + REWRITE_WRITE_S, crash)) }}
          />
        )}
        {fsyncTicks &&
          result.fsyncs.filter(visible).map((t) => <span key={t} className="absolute inset-y-0 w-px bg-flow-primary" style={{ left: pct(t) }} />)}
        {OPS.filter((o) => visible(o.at)).map((o) => {
          const fate = fateOf(o, result);
          const cart = o.key.startsWith("cart:");
          return (
            <span
              key={o.at}
              title={`${o.command} at ${sec(o.at)}: ${fate === "after" ? "after the crash" : fate}`}
              className={cn(
                "absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2",
                cart ? "rounded-[2px]" : "rounded-full",
                FATE[fate],
                everyWrite && fate === "survived" && "ring-2 ring-flow-primary/60",
              )}
              style={{ left: pct(o.at) }}
            />
          );
        })}
        <span className="absolute -inset-y-0.5 w-0.5 bg-flow-failure" style={{ left: pct(crash) }} aria-hidden />
      </div>
      <div className="mt-0.5 flex justify-between font-mono text-[9px] text-muted-foreground">
        <span>{sec(from)}</span>
        <span>{sec(to)}</span>
      </div>
    </div>
  );
}
