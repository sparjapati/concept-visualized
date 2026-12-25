"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer } from "@/components/viz/step-player";
import { useFramePlayer } from "@/components/viz/use-frame-player";
import {
  NTPD_MAX_SLEW_PPM,
  NTPD_STEP_THRESHOLD_MS,
  SERVER_HOLD_MS,
  driftSeries,
  ntpCorrection,
  ntpEstimate,
  peakOffsetMs,
  type NtpEstimate,
} from "@/lib/sim/clock-sync";
import { cn } from "@/lib/utils";
import { SliderRow } from "./slider-row";
import { DELAY_OPTIONS, DRIFT_OPTIONS, LAST_FRAME, OFFSET_OPTIONS, POLL_OPTIONS, toParams, type ClockVariant } from "./state";
import { useClockSync } from "./store";

/** Signed, one decimal, with a real minus sign. */
function signed(n: number): string {
  const r = Math.round(n * 10) / 10;
  if (r === 0) return "0.0";
  return `${r > 0 ? "+" : "−"}${Math.abs(r).toFixed(1)}`;
}

/** Signed integer with a real minus sign, for slider readouts. */
const whole = (n: number) => (n === 0 ? "0" : `${n > 0 ? "+" : "−"}${Math.abs(n)}`);

const plain = (n: number) => (Math.round(n * 10) / 10).toFixed(1).replace("-", "−");
const ms = (n: number) => `${plain(n)} ms`;

/** One NTP exchange on two timelines, its θ and δ, the error uneven delays hide, and the drift until the next poll. */
export function ClockSyncSim() {
  const store = useClockSync();
  const { state, dispatch, simRef } = store;
  const v = state.variant;
  const player = useFramePlayer(store, LAST_FRAME, 1300);
  const frame = player.step;
  const p = toParams(v);
  const e = ntpEstimate(p);

  const set = (patch: Partial<ClockVariant>) => dispatch({ type: "setParams", variant: { ...v, ...patch } });

  return (
    <SimFrame
      ref={simRef}
      label="One NTP exchange"
      meta="illustrative ms"
      controls={
        <>
          <StepPlayer player={player} />
          <div className="space-y-2">
            <SliderRow label="Client offset" options={OFFSET_OPTIONS} value={v.offsetMs} onValue={(n) => set({ offsetMs: n })} format={(n) => `${whole(n)} ms`} />
            <SliderRow label="Delay out" options={DELAY_OPTIONS} value={v.outMs} onValue={(n) => set({ outMs: n })} format={(n) => `${n} ms`} />
            <SliderRow label="Delay back" options={DELAY_OPTIONS} value={v.backMs} onValue={(n) => set({ backMs: n })} format={(n) => `${n} ms`} />
            <SliderRow label="Client drift" options={DRIFT_OPTIONS} value={v.driftPpm} onValue={(n) => set({ driftPpm: n })} format={(n) => `${whole(n)} ppm`} />
          </div>
          <OptionPicker
            label="Poll interval (time between syncs)"
            options={POLL_OPTIONS.map((s) => ({ value: String(s), label: `${s} s` }))}
            value={String(v.pollSeconds)}
            onChange={(s) => set({ pollSeconds: Number(s) })}
          />
        </>
      }
      footnote={`Server = reference clock; it holds each request ${SERVER_HOLD_MS} ms. Offset is client minus server; θ is what NTP adds to the client. The drift panel corrects offset only (real daemons also learn the frequency).`}
    >
      <Timeline e={e} frame={frame} offsetMs={v.offsetMs} />
      <Caption e={e} frame={frame} v={v} />
      <Results e={e} v={v} />
      <DriftPanel v={v} />
    </SimFrame>
  );
}

const W = 360;
const H = 120;
const PAD_X = 22;
const SERVER_Y = 30;
const CLIENT_Y = 92;

function Timeline({ e, frame, offsetMs }: { e: NtpEstimate; frame: number; offsetMs: number }) {
  const { trueAt } = e;
  const span = trueAt.t4 - trueAt.t1;
  const x = (t: number) => PAD_X + ((t - trueAt.t1) / span) * (W - 2 * PAD_X);
  const mid = (trueAt.t1 + trueAt.t4) / 2;
  const serverMid = (trueAt.t2 + trueAt.t3) / 2;
  const shown = (f: number) => frame >= f;
  const fade = "transition-opacity duration-300 motion-reduce:transition-none";

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="img" aria-label={timelineLabel(e, frame)}>
      <defs>
        <marker id="cs-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0,0 L8,4 L0,8 z" fill="var(--flow-primary)" />
        </marker>
      </defs>
      <text x={4} y={SERVER_Y - 18} className="fill-muted-foreground text-[9px]">
        Server clock (reference)
      </text>
      <text x={4} y={CLIENT_Y + 26} className="fill-muted-foreground text-[9px]">
        Client clock ({signed(offsetMs)} ms off)
      </text>
      <line x1={4} x2={W - 4} y1={SERVER_Y} y2={SERVER_Y} stroke="var(--border)" strokeWidth={2} />
      <line x1={4} x2={W - 4} y1={CLIENT_Y} y2={CLIENT_Y} stroke="var(--border)" strokeWidth={2} />

      <g className={fade} opacity={shown(2) ? 1 : 0}>
        <line x1={x(trueAt.t1)} y1={CLIENT_Y} x2={x(trueAt.t2)} y2={SERVER_Y + 4} stroke="var(--flow-primary)" strokeWidth={1.5} markerEnd="url(#cs-arrow)" />
      </g>
      <g className={fade} opacity={shown(4) ? 1 : 0}>
        <line x1={x(trueAt.t3)} y1={SERVER_Y} x2={x(trueAt.t4)} y2={CLIENT_Y - 4} stroke="var(--flow-primary)" strokeWidth={1.5} markerEnd="url(#cs-arrow)" />
      </g>

      <g className={fade} opacity={shown(5) && Math.abs(e.error) > 0.05 ? 1 : 0}>
        <line x1={x(mid)} x2={x(serverMid)} y1={SERVER_Y - 7} y2={SERVER_Y - 7} stroke="var(--flow-failure)" strokeWidth={2} />
        <circle cx={x(mid)} cy={SERVER_Y} r={4} fill="var(--card)" stroke="var(--flow-failure)" strokeWidth={1.5} strokeDasharray="2 1.5" />
      </g>
      <g className={fade} opacity={shown(5) ? 1 : 0}>
        <line x1={x(mid)} x2={x(mid)} y1={SERVER_Y + 6} y2={CLIENT_Y} stroke="var(--flow-side)" strokeDasharray="3 3" />
        <text x={x(mid)} y={(SERVER_Y + CLIENT_Y) / 2 + 3} textAnchor={x(mid) > W / 2 ? "end" : "start"} dx={x(mid) > W / 2 ? -4 : 4} className="fill-flow-side text-[8.5px]">
          NTP assumes the server stamped here
        </text>
      </g>

      <Dot cx={x(trueAt.t1)} cy={CLIENT_Y} on={shown(1)} label={`t1 ${plain(e.t1)}`} below anchor="start" />
      <Dot cx={x(trueAt.t2)} cy={SERVER_Y} on={shown(2)} label={shown(3) ? `t2 ${plain(e.t2)} · t3 ${plain(e.t3)}` : `t2 ${plain(e.t2)}`} anchor="middle" />
      <Dot cx={x(trueAt.t3)} cy={SERVER_Y} on={shown(3)} />
      <Dot cx={x(trueAt.t4)} cy={CLIENT_Y} on={shown(4)} label={`t4 ${plain(e.t4)}`} below anchor="end" />
    </svg>
  );
}

function Dot({ cx, cy, on, label, below = false, anchor = "middle" }: { cx: number; cy: number; on: boolean; label?: string; below?: boolean; anchor?: "start" | "middle" | "end" }) {
  const lx = anchor === "middle" ? Math.min(Math.max(cx, 70), W - 70) : cx;
  return (
    <g className="transition-opacity duration-300 motion-reduce:transition-none" opacity={on ? 1 : 0}>
      <circle cx={cx} cy={cy} r={4} fill="var(--flow-primary)" />
      {label && (
        <text x={lx} y={below ? cy + 13 : cy - 9} textAnchor={anchor} className="fill-foreground font-mono text-[9px] tabular-nums">
          {label}
        </text>
      )}
    </g>
  );
}

function timelineLabel(e: NtpEstimate, frame: number): string {
  const parts = [`t1 ${plain(e.t1)}`, `t2 ${plain(e.t2)}`, `t3 ${plain(e.t3)}`, `t4 ${plain(e.t4)}`].slice(0, Math.min(frame, 4));
  return parts.length ? `Timestamps so far: ${parts.join(", ")}` : "The exchange has not started";
}

function Caption({ e, frame, v }: { e: NtpEstimate; frame: number; v: ClockVariant }) {
  const ahead = v.offsetMs === 0 ? "in step with the server" : `${plain(Math.abs(v.offsetMs))} ms ${v.offsetMs > 0 ? "ahead" : "behind"}`;
  const text = [
    "The client is about to ask the server for the time. Press Play, or step through.",
    `t1 = ${plain(e.t1)}: the client stamps the request with its own clock (${ahead}) and sends it. It takes ${v.outMs} ms to arrive.`,
    `t2 = ${plain(e.t2)}: the server stamps the arrival with its clock.`,
    `t3 = ${plain(e.t3)}: the server stamps its reply ${SERVER_HOLD_MS} ms later and sends it; the trip back takes ${v.backMs} ms.`,
    `t4 = ${plain(e.t4)}: the client stamps the reply’s arrival with its own clock again.`,
    Math.abs(e.error) < 0.05
      ? `The client sees only the round trip δ = ${ms(e.delta)}, not how it splits, so it assumes each way took δ/2. Here both ways really took the same time, so θ is exact.`
      : `The client sees only the round trip δ = ${ms(e.delta)}, not how it splits, so it assumes each way took δ/2. They took ${v.outMs} and ${v.backMs} ms, so θ is off by (${v.outMs} − ${v.backMs}) / 2 = ${ms(e.error)}.`,
  ][frame];
  return (
    <p className="mt-1 min-h-[3.75rem] rounded-lg border bg-muted/30 px-2.5 py-1.5 text-xs leading-5 text-pretty" aria-live="polite">
      {text}
    </p>
  );
}

function Results({ e, v }: { e: NtpEstimate; v: ClockVariant }) {
  const needed = -v.offsetMs;
  const c = ntpCorrection(e.theta);
  const exact = Math.abs(e.error) < 0.05;
  const action =
    c.kind === "none"
      ? "nothing to correct"
      : c.kind === "step"
        ? `step the clock by ${ms(e.theta)} (|θ| > ${NTPD_STEP_THRESHOLD_MS} ms)`
        : `slew ${ms(Math.abs(e.theta))} over ${Math.round(c.slewSeconds ?? 0)} s at ${NTPD_MAX_SLEW_PPM} ppm`;
  const row = "grid grid-cols-[3.75rem_minmax(0,1fr)] gap-x-2";
  return (
    <dl className="mt-2 space-y-0.5 text-xs leading-[1.1rem]">
      <div className={row}>
        <dt className="text-muted-foreground">offset θ</dt>
        <dd className="font-mono text-[11px]">
          (({plain(e.t2)} − {plain(e.t1)}) + ({plain(e.t3)} − {plain(e.t4)})) / 2 = <strong>{signed(e.theta)}</strong>
        </dd>
      </div>
      <div className={row}>
        <dt className="text-muted-foreground">delay δ</dt>
        <dd className="font-mono text-[11px]">
          ({plain(e.t4)} − {plain(e.t1)}) − ({plain(e.t3)} − {plain(e.t2)}) = <strong>{plain(e.delta)}</strong>
        </dd>
      </div>
      <div className={cn(row, "-mx-1 rounded-md px-1", exact ? "bg-flow-success/10" : "bg-flow-failure/10")}>
        <dt className="text-muted-foreground">error</dt>
        <dd>
          θ − needed ({signed(needed)}) = <strong className={cn("font-mono", exact ? "text-flow-success" : "text-flow-failure")}>{signed(e.error)} ms</strong>
          {" "}= (out − back) / 2, within ±δ/2 = ±{plain(e.bound)}
        </dd>
      </div>
      <div className={row}>
        <dt className="text-muted-foreground">ntpd</dt>
        <dd>{action}</dd>
      </div>
    </dl>
  );
}

const CW = 360;
const CH = 78;
const C_PAD_L = 40;
const C_PAD_B = 14;

function DriftPanel({ v }: { v: ClockVariant }) {
  const p = toParams(v);
  const opts = { driftPpm: v.driftPpm, pollSeconds: v.pollSeconds };
  const pts = driftSeries(p, { ...opts, polls: 3 });
  const peak = peakOffsetMs(p, opts);
  const maxAbs = Math.max(1, ...pts.map((q) => Math.abs(q.ms)));
  const total = 3 * v.pollSeconds;
  const x = (s: number) => C_PAD_L + (s / total) * (CW - C_PAD_L - 6);
  const y = (m: number) => 6 + ((maxAbs - m) / (2 * maxAbs)) * (CH - C_PAD_B - 6);
  const path = pts.map((q, i) => `${i ? "L" : "M"}${x(q.s).toFixed(1)},${y(q.ms).toFixed(1)}`).join(" ");

  return (
    <div className="mt-3 border-t pt-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
        <p className="font-medium">Offset between syncs</p>
        <p className="font-mono text-[11px] text-muted-foreground">
          worst <span className={cn("font-medium", Math.abs(peak) > NTPD_STEP_THRESHOLD_MS ? "text-flow-failure" : "text-foreground")}>{signed(peak)} ms</span>
        </p>
      </div>
      <svg viewBox={`0 0 ${CW} ${CH}`} className="mt-1 w-full" role="img" aria-label={`Offset over three ${v.pollSeconds}-second poll intervals; worst ${signed(peak)} ms just before a sync`}>
        <line x1={C_PAD_L} x2={CW - 6} y1={y(0)} y2={y(0)} stroke="var(--border)" />
        <text x={C_PAD_L - 4} y={y(maxAbs) + 3} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
          {signed(maxAbs)}
        </text>
        <text x={C_PAD_L - 4} y={y(0) + 3} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
          0 ms
        </text>
        <text x={C_PAD_L - 4} y={y(-maxAbs) + 3} textAnchor="end" className="fill-muted-foreground font-mono text-[8px]">
          {signed(-maxAbs)}
        </text>
        {[0, 1, 2, 3].map((i) => (
          <g key={i}>
            <line x1={x(i * v.pollSeconds)} x2={x(i * v.pollSeconds)} y1={4} y2={CH - C_PAD_B} stroke="var(--border)" strokeDasharray="2 3" />
            <text x={x(i * v.pollSeconds)} y={CH - 3} textAnchor={i === 3 ? "end" : "middle"} className="fill-muted-foreground font-mono text-[8px]">
              {i === 0 ? "sync" : `${i * v.pollSeconds} s`}
            </text>
          </g>
        ))}
        <path d={path} fill="none" stroke="var(--flow-primary)" strokeWidth={2} strokeLinejoin="round" />
      </svg>
    </div>
  );
}
