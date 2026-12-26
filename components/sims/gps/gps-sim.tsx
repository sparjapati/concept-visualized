"use client";

import { useId, useRef } from "react";
import { Shuffle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { Switch } from "@/components/ui/switch";
import { Toggle } from "@/components/ui/toggle";
import { Legend } from "@/components/viz/legend";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import {
  MAP_HEIGHT,
  MAP_WIDTH,
  SATELLITES,
  circleIntersections,
  dilutionOfPrecision,
  distance,
  gaussianNoise,
  pseudoranges,
  rangeErrorKm,
  solvePosition,
  type Dop,
  type Point,
  type Satellite,
  type Solution,
} from "@/lib/sim/gps";
import { cn } from "@/lib/utils";
import { BIAS_MAX_US, BIAS_MIN_US, NOISE_OPTIONS_KM, RECEIVER_MAX, RECEIVER_MIN, useGps } from "./store";

/** Above this HDOP the geometry is called poor in the caption (a common rule of thumb, illustrative). */
const POOR_DOP = 5;
/** Arrow-key step for the receiver, km; Shift moves five times as far. */
const KEY_STEP_KM = 1;
/** Smallest circle shift worth drawing as a second circle, km. */
const MIN_VISIBLE_SHIFT_KM = 0.05;

const minus = (s: string) => s.replace("-", "−");
const fixed = (n: number, d = 1) => minus((Math.abs(n) < 0.5 * 10 ** -d ? 0 : n).toFixed(d));
const signedUs = (n: number) => (Math.round(n) === 0 && Math.abs(n) < 0.05 ? "0 µs" : `${n > 0 ? "+" : "−"}${Math.abs(n).toFixed(1)} µs`);

function colourOf(id: string): string {
  return entityColour(SATELLITES.findIndex((s) => s.id === id));
}

/** The receiver among six satellites: range circles from its biased clock, and a least-squares fix of position and clock. */
export function GpsSim() {
  const { state, dispatch, simRef } = useGps();
  const sats = SATELLITES.filter((s) => state.visible.includes(s.id));
  const noise = gaussianNoise(SATELLITES.length, state.noiseKm, state.seed).filter((_, i) => state.visible.includes(SATELLITES[i].id));
  const rho = pseudoranges(sats, state.receiver, state.biasUs, noise);
  const solution = solvePosition(sats, rho);
  const dop = dilutionOfPrecision(sats, state.receiver);
  const viewId = useId();

  return (
    <SimFrame
      ref={simRef}
      label="A 2D GPS fix"
      meta="illustrative scale"
      controls={
        <>
          <div className="space-y-1.5">
            <p id={viewId} className="text-xs font-medium">
              Satellites in view
            </p>
            <div role="group" aria-labelledby={viewId} className="flex flex-wrap gap-1.5">
              {SATELLITES.map((s) => (
                <Toggle
                  key={s.id}
                  variant="outline"
                  size="sm"
                  pressed={state.visible.includes(s.id)}
                  onPressedChange={() => dispatch({ type: "toggle", id: s.id })}
                  aria-label={`Satellite ${s.id}`}
                  className="border-b-[3px] font-mono"
                  style={{ borderBottomColor: colourOf(s.id) }}
                >
                  {s.id}
                </Toggle>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <ControlRow label="Receiver clock" value={signedUs(state.biasUs).replace(".0", "")}>
              {(id) => (
                <Slider
                  aria-labelledby={id}
                  aria-valuetext={`${signedUs(state.biasUs)}, ${fixed(rangeErrorKm(state.biasUs))} km of range`}
                  className="min-w-16 flex-1"
                  min={BIAS_MIN_US}
                  max={BIAS_MAX_US}
                  step={1}
                  value={state.biasUs}
                  onValueChange={(v) => dispatch({ type: "set", patch: { biasUs: singleValue(v) } })}
                />
              )}
            </ControlRow>
            <ControlRow label="Range noise σ" value={state.noiseKm === 0 ? "none" : `${state.noiseKm} km`}>
              {(id) => (
                <>
                  <Slider
                    aria-labelledby={id}
                    aria-valuetext={state.noiseKm === 0 ? "no noise" : `${state.noiseKm} km`}
                    className="min-w-16 flex-1"
                    min={0}
                    max={NOISE_OPTIONS_KM.length - 1}
                    step={1}
                    value={Math.max(0, NOISE_OPTIONS_KM.indexOf(state.noiseKm as (typeof NOISE_OPTIONS_KM)[number]))}
                    onValueChange={(v) => dispatch({ type: "set", patch: { noiseKm: NOISE_OPTIONS_KM[singleValue(v)] } })}
                  />
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label="Draw new noise"
                    title="Draw new noise"
                    disabled={state.noiseKm === 0}
                    onClick={() => dispatch({ type: "reroll" })}
                  >
                    <Shuffle aria-hidden />
                  </Button>
                </>
              )}
            </ControlRow>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium">
            <Switch checked={state.correct} onCheckedChange={(correct) => dispatch({ type: "set", patch: { correct } })} />
            Shrink circles by the solved clock error
          </label>
        </>
      }
      footnote={
        <>
          <Legend
            className="mb-1.5"
            items={[
              { label: "true position", colour: "var(--foreground)" },
              { label: "solved fix", colour: "var(--flow-primary)", shape: "ring" },
              { label: "error", colour: "var(--flow-failure)", shape: "square" },
            ]}
          />
          Illustrative 100 × 80 km map (real satellites orbit about 20,200 km up) with the real speed of light: 1 µs ≈ 300 m. Drag the
          receiver, or focus it and use the arrow keys.
        </>
      }
    >
      <SkyMap sats={sats} rho={rho} solution={solution} />
      <Caption sats={sats} solution={solution} dop={dop} />
      <Readout sats={sats} solution={solution} dop={dop} />
    </SimFrame>
  );
}

/** A labelled control row: fixed-width label, the control(s), and the current value. */
function ControlRow({ label, value, children }: { label: string; value: string; children: (labelId: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div className="flex items-center gap-3 text-sm">
      <span id={id} className="w-24 shrink-0 text-xs font-medium">
        {label}
      </span>
      {children(id)}
      <span className="w-12 shrink-0 text-right font-mono text-xs whitespace-nowrap tabular-nums" aria-hidden>
        {value}
      </span>
    </div>
  );
}

function SkyMap({ sats, rho, solution }: { sats: Satellite[]; rho: number[]; solution: Solution }) {
  const { state, dispatch } = useGps();
  const svgRef = useRef<SVGSVGElement>(null);
  const dragging = useRef(false);
  const ok = solution.status === "ok" ? solution : null;
  const solvedOffset = ok && state.correct ? rangeErrorKm(ok.biasUs) : 0;
  /** Only draw the shrunk circles when they differ visibly from the measured ones. */
  const shrink = Math.abs(solvedOffset) > MIN_VISIBLE_SHIFT_KM ? solvedOffset : 0;
  const candidates = sats.length === 2 ? circleIntersections(sats[0], rho[0], sats[1], rho[1]) : [];
  const r = state.receiver;
  const clipId = useId();

  const toMap = (e: React.PointerEvent): Point | null => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };

  const onKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? KEY_STEP_KM * 5 : KEY_STEP_KM;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const m = moves[e.key];
    if (!m) return;
    e.preventDefault();
    dispatch({ type: "nudge", dx: m[0], dy: m[1] });
  };

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
      className="mt-3 w-full touch-none rounded-lg border bg-muted/20 select-none"
      role="group"
      aria-label={mapLabel(sats, rho, solution, r)}
      onPointerMove={(e) => {
        if (!dragging.current) return;
        const p = toMap(e);
        if (p) dispatch({ type: "move", to: p });
      }}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
    >
      <defs>
        <clipPath id={clipId}>
          <rect width={MAP_WIDTH} height={MAP_HEIGHT} />
        </clipPath>
      </defs>
      {Array.from({ length: 9 }, (_, i) => (i + 1) * 10).map((g) => (
        <g key={g} stroke="var(--border)" strokeWidth={0.2}>
          <line x1={g} x2={g} y1={0} y2={MAP_HEIGHT} />
          {g < MAP_HEIGHT && <line y1={g} y2={g} x1={0} x2={MAP_WIDTH} />}
        </g>
      ))}
      <text x={MAP_WIDTH - 1.5} y={MAP_HEIGHT - 1.5} textAnchor="end" className="fill-muted-foreground text-[2.6px]">
        grid 10 km
      </text>

      <g clipPath={`url(#${clipId})`} fill="none">
        {sats.map((s, i) => (
          <g key={s.id} stroke={colourOf(s.id)}>
            <circle cx={s.x} cy={s.y} r={Math.max(rho[i], 0)} strokeWidth={0.45} opacity={shrink ? 0.3 : 0.9} />
            {shrink !== 0 && <circle cx={s.x} cy={s.y} r={Math.max(rho[i] - shrink, 0)} strokeWidth={0.5} strokeDasharray="1.6 1" />}
          </g>
        ))}
      </g>

      {SATELLITES.map((s) => {
        const on = state.visible.includes(s.id);
        return (
          <g
            key={s.id}
            className="cursor-pointer"
            opacity={on ? 1 : 0.35}
            onClick={() => dispatch({ type: "toggle", id: s.id })}
          >
            <rect x={s.x - 2.2} y={s.y - 1.4} width={4.4} height={2.8} rx={0.5} fill={on ? colourOf(s.id) : "var(--card)"} stroke={colourOf(s.id)} strokeWidth={0.4} />
            <line x1={s.x - 4} x2={s.x + 4} y1={s.y} y2={s.y} stroke={colourOf(s.id)} strokeWidth={0.6} />
            <text x={s.x} y={s.y < 12 ? s.y + 5 : s.y - 2.6} textAnchor="middle" className="fill-foreground font-mono text-[2.8px]">
              {s.id}
            </text>
          </g>
        );
      })}

      {ok && distance(ok.position, r) > 0.3 && (
        <line x1={r.x} y1={r.y} x2={ok.position.x} y2={ok.position.y} stroke="var(--flow-failure)" strokeWidth={0.6} />
      )}
      {ok && (
        <g stroke="var(--flow-primary)" strokeWidth={0.5} fill="none">
          <circle cx={ok.position.x} cy={ok.position.y} r={2.2} />
          <line x1={ok.position.x - 3.4} x2={ok.position.x + 3.4} y1={ok.position.y} y2={ok.position.y} />
          <line y1={ok.position.y - 3.4} y2={ok.position.y + 3.4} x1={ok.position.x} x2={ok.position.x} />
        </g>
      )}

      <g
        role="slider"
        tabIndex={0}
        aria-label="Receiver position"
        aria-valuetext={`x ${fixed(r.x)} km, y ${fixed(r.y)} km`}
        aria-valuenow={r.x}
        aria-valuemin={RECEIVER_MIN.x}
        aria-valuemax={RECEIVER_MAX.x}
        className="cursor-grab outline-none focus-visible:[&>circle:first-child]:stroke-ring"
        onKeyDown={onKey}
        onPointerDown={(e) => {
          dragging.current = true;
          svgRef.current?.setPointerCapture(e.pointerId);
        }}
      >
        <circle cx={r.x} cy={r.y} r={4} fill="var(--foreground)" fillOpacity={0.08} stroke="transparent" strokeWidth={0.8} />
        <circle cx={r.x} cy={r.y} r={1.3} fill="var(--foreground)" />
      </g>
      {candidates.map((c, i) => (
        <g key={i}>
          <circle cx={c.x} cy={c.y} r={2.8} fill="none" stroke="var(--flow-side)" strokeWidth={0.6} />
          <text x={c.x + 3.2} y={c.y - 2.4} className="fill-flow-side text-[3.4px] font-semibold">
            ?
          </text>
        </g>
      ))}
    </svg>
  );
}

function mapLabel(sats: Satellite[], rho: number[], solution: Solution, r: Point): string {
  const ranges = sats.map((s, i) => `${s.id} ${fixed(rho[i])} km`).join(", ");
  const fix = solution.status === "ok" ? ` Solved fix x ${fixed(solution.position.x)}, y ${fixed(solution.position.y)}.` : "";
  return `Receiver at x ${fixed(r.x)}, y ${fixed(r.y)} km. Measured ranges: ${ranges || "none"}.${fix}`;
}

function Caption({ sats, solution, dop }: { sats: Satellite[]; solution: Solution; dop: Dop | null }) {
  const { state } = useGps();
  const offset = fixed(Math.abs(rangeErrorKm(state.biasUs)));
  let text: string;
  if (sats.length < 2) {
    text = "Pick satellites: one range only puts you somewhere on a circle around it.";
  } else if (solution.status === "underdetermined") {
    text =
      state.biasUs === 0 && state.noiseKm === 0
        ? "Two circles cross at two points (?): one is you, and nothing says which. The solver also has three unknowns (x, y, clock) and only two ranges, so it won’t run."
        : `Two ranges, three unknowns (x, y, clock): no solve. With the clock ${offset} km off, neither crossing (?) is even right.`;
  } else if (solution.status !== "ok") {
    text = "The solver can’t pin this down: the geometry gives no unique answer. Add a satellite from another direction.";
  } else if (!state.correct && state.biasUs !== 0) {
    text = `Every circle is ${offset} km too ${state.biasUs > 0 ? "big" : "small"} (c·Δt), so they don’t meet at one point. The solver still finds you: the clock error is just one more unknown.`;
  } else if (dop && dop.hdop > POOR_DOP) {
    text = `HDOP ${dop.hdop.toFixed(1)}: the satellites sit on one side, so each km of range noise moves the fix by about ${dop.hdop.toFixed(0)} km.`;
  } else if (sats.length === 3) {
    text = "Three ranges, three unknowns: an exact solve. Residuals are always zero here, even with noise, because nothing is left over to disagree.";
  } else {
    text = `${sats.length} ranges for three unknowns: least squares spreads the noise, and the residuals show how much the ranges disagree.`;
  }
  return (
    <p className="mt-2 min-h-[3.25rem] rounded-lg border bg-muted/30 px-2.5 py-1.5 text-xs leading-5 text-pretty" aria-live="polite">
      {text}
    </p>
  );
}

function Readout({ sats, solution, dop }: { sats: Satellite[]; solution: Solution; dop: Dop | null }) {
  const { state } = useGps();
  const ok = solution.status === "ok" ? solution : null;
  const err = ok ? distance(ok.position, state.receiver) : null;
  const row = "grid grid-cols-[4.75rem_minmax(0,1fr)] gap-x-2";
  return (
    <dl className="mt-2 space-y-0.5 text-xs leading-[1.1rem]">
      <div className={row}>
        <dt className="text-muted-foreground">fix</dt>
        <dd className="font-mono text-[11px] tabular-nums">
          {ok ? (
            <>
              ({fixed(ok.position.x)}, {fixed(ok.position.y)}) ·{" "}
              <strong className={cn(err! > 1 ? "text-flow-failure" : "text-flow-success")}>off {fixed(err!, err! < 10 ? 2 : 1)} km</strong>
              {ok.iterations > 1 && <span className="text-muted-foreground"> · {ok.iterations} iterations</span>}
            </>
          ) : (
            "—"
          )}
        </dd>
      </div>
      <div className={row}>
        <dt className="text-muted-foreground">clock Δt</dt>
        <dd className="font-mono text-[11px] tabular-nums">
          {ok ? (
            <>
              solved {signedUs(ok.biasUs)} vs true {signedUs(state.biasUs)}
            </>
          ) : (
            `true ${signedUs(state.biasUs)}`
          )}
        </dd>
      </div>
      <div className={row}>
        <dt className="text-muted-foreground">residuals</dt>
        <dd className="flex flex-wrap gap-x-2 font-mono text-[11px] tabular-nums">
          {ok
            ? sats.map((s, i) => (
                <span key={s.id}>
                  <span style={{ color: colourOf(s.id) }}>{s.id}</span> {fixed(ok.residuals[i], 2)}
                </span>
              ))
            : "—"}
        </dd>
      </div>
      <div className={row}>
        <dt className="text-muted-foreground">geometry</dt>
        <dd className="font-mono text-[11px] tabular-nums">
          {dop ? (
            <span className={cn(dop.hdop > POOR_DOP && "font-semibold text-flow-failure")}>
              HDOP {dop.hdop.toFixed(1)} · GDOP {dop.gdop.toFixed(1)}
            </span>
          ) : (
            "needs 3 satellites"
          )}
        </dd>
      </div>
    </dl>
  );
}
