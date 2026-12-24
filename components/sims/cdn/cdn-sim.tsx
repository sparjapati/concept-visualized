"use client";

import { useRef } from "react";
import { Eraser, Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  HISTORY_S,
  OBJECT_COUNT,
  ORIGIN_BASE_MS,
  ORIGIN_CAPACITY_RPS,
  REGIONS,
  SETUPS,
  SPIKE_FACTOR,
  TTLS_S,
  requestsPerSecond,
  windowStats,
  type CdnConfig,
  type CdnModel,
  type SecondStats,
  type Setup,
  type WindowStats,
} from "@/lib/sim/cdn";
import { cn } from "@/lib/utils";
import { useCdn } from "./store";

const SETUP_LABELS: Record<Setup, string> = { none: "No CDN", cdn: "Edges", shield: "Edges + shield" };
const ttlLabel = (s: number) => (s < 60 ? `${s} s` : `${s / 60} min`);
const fmtInt = (n: number) => Math.round(n).toLocaleString("en-US");
const fmtMs = (ms: number | null) => (ms === null ? "–" : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);
const pct = (r: number) => `${Math.round(r * 100)}%`;

const ORIGIN_COLOUR = "var(--flow-side)";
const HIT_COLOUR = "var(--flow-success)";
const OVERLOAD_COLOUR = "var(--flow-failure)";

/** Users in four regions fetching from one origin, directly or through edge caches and an optional shield. */
export function CdnSim() {
  const { state, dispatch, simRef } = useCdn();
  const { model, running } = state;
  const { config } = model;
  const lastFrame = useRef<number | null>(null);

  useSimClock(
    (frameMs) => {
      const prev = lastFrame.current;
      lastFrame.current = frameMs;
      if (prev !== null) dispatch({ type: "tick", dtMs: frameMs - prev });
    },
    { running, target: simRef },
  );

  useStopOnLeave({
    running,
    stop: () => {
      lastFrame.current = null;
      dispatch({ type: "setRunning", on: false });
    },
    resume: () => dispatch({ type: "setRunning", on: true }),
  });

  const set = (patch: Partial<CdnConfig>) => dispatch({ type: "set", patch });
  const recent = windowStats(model, 5);
  const latest = model.history[model.history.length - 1];
  const noCdn = config.setup === "none";

  const controls = (
    <>
      <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
        <OptionPicker
          label="Setup"
          options={SETUPS.map((s) => ({ value: s, label: SETUP_LABELS[s] }))}
          value={config.setup}
          onChange={(setup) => set({ setup })}
        />
        <OptionPicker
          label="Edge TTL"
          options={TTLS_S.map((s) => ({ value: String(s), label: ttlLabel(s) }))}
          value={String(config.ttlS)}
          onChange={(v) => set({ ttlS: Number(v) })}
          disabled={noCdn}
        />
      </div>
      <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
        <OptionPicker
          label="Request collapsing"
          options={[
            { value: "on", label: "On" },
            { value: "off", label: "Off" },
          ]}
          value={config.collapsing ? "on" : "off"}
          onChange={(v) => set({ collapsing: v === "on" })}
          disabled={noCdn}
        />
        <OptionPicker
          label="Traffic"
          options={[
            { value: "normal", label: "Normal" },
            { value: "spike", label: `Spike ×${SPIKE_FACTOR}` },
          ]}
          value={config.spike ? "spike" : "normal"}
          onChange={(v) => set({ spike: v === "spike" })}
        />
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" size="sm" disabled={noCdn} onClick={() => dispatch({ type: "purge" })}>
          <Eraser aria-hidden />
          Purge all
        </Button>
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "setRunning", on: !running })}>
          {running ? <Pause aria-hidden /> : <Play aria-hidden />}
          {running ? "Pause" : "Play"}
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
      label="Users, edges and one origin"
      meta={`t = ${fmtInt(model.nowMs / 1000)} s`}
      controls={controls}
      footnote={`Illustrative: ${fmtInt(requestsPerSecond(false))} req/s over ${fmtInt(OBJECT_COUNT)} Zipf-popular objects; one round trip per request; the origin takes ${ORIGIN_BASE_MS} ms idle and saturates near ${fmtInt(ORIGIN_CAPACITY_RPS)} req/s. Unlimited cache sizes: only TTLs and purges cause misses.`}
    >
      <TopologyMap model={model} latest={latest} recent={recent} />
      <dl className="mt-2 grid grid-cols-2 gap-1.5 text-center min-[360px]:grid-cols-4">
        <Stat label="edge hits" value={noCdn ? "–" : pct(windowStats(model, 10).hitRatio)} tone={noCdn ? undefined : "success"} />
        <Stat label="origin req/s" value={latest ? fmtInt(latest.origin) : "0"} tone={recent.overloaded ? "failure" : "side"} />
        <Stat label="origin time" value={fmtMs(latest ? latest.originMs : ORIGIN_BASE_MS)} tone={recent.overloaded ? "failure" : undefined} />
        <Stat label="avg latency" value={fmtMs(recent.overallLatencyMs)} />
      </dl>
      <OriginChart model={model} />
      <Caption model={model} recent={recent} running={running} />
      <Legend
        className="mt-2"
        items={[
          { label: "all user requests", colour: "var(--muted-foreground)", shape: "square" },
          { label: "requests reaching the origin", colour: ORIGIN_COLOUR, shape: "square" },
          { label: "origin saturates", colour: OVERLOAD_COLOUR, shape: "square" },
          { label: "purge", colour: "var(--flow-primary)", shape: "square" },
        ]}
      />
    </SimFrame>
  );
}

const MW = 340;
const MH = 138;
const COL_X = REGIONS.map((_, i) => 44 + i * 84);
const EDGE_Y = 82;
const ORIGIN = { x: 112, y: 6, w: 116, h: 26 };
const SHIELD = { x: 112, y: 46, w: 116, h: 20 };

/** Width of a line carrying `rps` requests per second. */
const lineWidth = (rps: number) => (rps <= 0 ? 0 : Math.min(9, 0.6 + Math.sqrt(rps) / 4));

/** Regions along the bottom, their edges above them, and lines upstream as thick as the misses they carry. */
function TopologyMap({ model, latest, recent }: { model: CdnModel; latest: SecondStats | undefined; recent: WindowStats }) {
  const { setup } = model.config;
  const noCdn = setup === "none";
  const shield = setup === "shield";
  const upstreamY = shield ? SHIELD.y + SHIELD.h : ORIGIN.y + ORIGIN.h;
  const upstreamX = (i: number) => (shield ? SHIELD.x : ORIGIN.x) + 14 + i * 29;
  const overloaded = recent.overloaded;
  return (
    <svg
      viewBox={`0 0 ${MW} ${MH}`}
      className="mt-3 block w-full rounded-md bg-muted/40"
      role="img"
      aria-label={`${SETUP_LABELS[setup]}. ${REGIONS.map((r, i) => `${r.label}: average latency ${fmtMs(recent.avgLatencyMs[i])}`).join("; ")}. Origin receiving ${latest ? latest.origin : 0} requests per second.`}
    >
      {REGIONS.map((region, i) => {
        const misses = latest ? latest.regionMisses[i] : 0;
        const fromY = noCdn ? EDGE_Y + 30 : EDGE_Y;
        return (
          <line
            key={`l${region.id}`}
            x1={COL_X[i]}
            y1={fromY}
            x2={upstreamX(i)}
            y2={upstreamY}
            stroke={ORIGIN_COLOUR}
            strokeWidth={Math.max(lineWidth(misses), 0.5)}
            strokeOpacity={misses > 0 ? 0.85 : 0.25}
            strokeLinecap="round"
          />
        );
      })}
      {shield && (
        <line
          x1={ORIGIN.x + ORIGIN.w / 2}
          y1={ORIGIN.y + ORIGIN.h}
          x2={SHIELD.x + SHIELD.w / 2}
          y2={SHIELD.y}
          stroke={ORIGIN_COLOUR}
          strokeWidth={Math.max(lineWidth(latest ? latest.origin : 0), 0.5)}
          strokeLinecap="round"
        />
      )}
      <rect
        x={ORIGIN.x}
        y={ORIGIN.y}
        width={ORIGIN.w}
        height={ORIGIN.h}
        rx={4}
        className={cn(overloaded ? "fill-flow-failure/15 stroke-flow-failure" : "fill-card stroke-border")}
        strokeWidth={1}
      />
      <text x={ORIGIN.x + ORIGIN.w / 2} y={ORIGIN.y + 11} textAnchor="middle" className="fill-foreground font-mono text-[8px]">
        origin · N. America
      </text>
      <text
        x={ORIGIN.x + ORIGIN.w / 2}
        y={ORIGIN.y + 21}
        textAnchor="middle"
        className={cn("font-mono text-[7.5px]", overloaded ? "fill-flow-failure" : "fill-muted-foreground")}
      >
        {overloaded ? "saturated" : `${latest ? latest.origin : 0} req/s`}
      </text>
      {shield && (
        <g>
          <rect x={SHIELD.x} y={SHIELD.y} width={SHIELD.w} height={SHIELD.h} rx={4} className="fill-card stroke-border" strokeWidth={1} />
          <text x={SHIELD.x + SHIELD.w / 2} y={SHIELD.y + 13} textAnchor="middle" className="fill-foreground font-mono text-[7.5px]">
            shield · {latest ? latest.shieldHits : 0} answered/s
          </text>
        </g>
      )}
      {REGIONS.map((region, i) => {
        const x = COL_X[i];
        const requests = latest ? latest.latencyCount[i] : 0;
        const misses = latest ? latest.regionMisses[i] : 0;
        const hitShare = requests === 0 ? null : (requests - misses) / requests;
        return (
          <g key={region.id}>
            {!noCdn && (
              <g>
                <rect x={x - 36} y={EDGE_Y} width={72} height={22} rx={4} className="fill-card stroke-border" strokeWidth={1} />
                <rect
                  x={x - 36}
                  y={EDGE_Y + 18}
                  width={72 * (hitShare ?? 0)}
                  height={4}
                  rx={1}
                  fill={HIT_COLOUR}
                  opacity={0.8}
                />
                <text x={x} y={EDGE_Y + 12} textAnchor="middle" className="fill-foreground font-mono text-[7.5px]">
                  edge {hitShare === null ? "" : pct(hitShare)}
                </text>
              </g>
            )}
            <text x={x} y={EDGE_Y + 36} textAnchor="middle" className="fill-muted-foreground font-mono text-[7.5px]">
              {region.label}
            </text>
            <text x={x} y={EDGE_Y + 48} textAnchor="middle" className="fill-foreground font-mono text-[8.5px]">
              {fmtMs(recent.avgLatencyMs[i])}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const CW = 340;
const CH = 56;
const CL = 4;
const CR = 4;
const CT = 6;
const CB = 4;

/** The last minute: user requests per second (grey) and those that reached the origin (orange). */
function OriginChart({ model }: { model: CdnModel }) {
  const h = model.history;
  const yMax = Math.max(ORIGIN_CAPACITY_RPS, ...h.map((s) => s.requests)) * 1.1;
  const x = (i: number) => CL + (i / (HISTORY_S - 1)) * (CW - CL - CR);
  const y = (v: number) => CT + (1 - v / yMax) * (CH - CT - CB);
  const path = (f: (s: SecondStats) => number) => h.map((s, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(f(s)).toFixed(1)}`).join(" ");
  const first = h.length ? h[0].t : 0;
  return (
    <svg
      viewBox={`0 0 ${CW} ${CH}`}
      className="mt-2 block w-full rounded-md bg-muted/40"
      role="img"
      aria-label={`The last ${h.length} seconds of requests per second: users and the origin. The origin peaked at ${fmtInt(Math.max(0, ...h.map((s) => s.origin)))} requests per second.`}
    >
      <line x1={CL} x2={CW - CR} y1={y(ORIGIN_CAPACITY_RPS)} y2={y(ORIGIN_CAPACITY_RPS)} stroke={OVERLOAD_COLOUR} strokeWidth={0.6} strokeDasharray="3 2" />
      <text x={CW - CR - 2} y={y(ORIGIN_CAPACITY_RPS) - 2} textAnchor="end" className="fill-flow-failure font-mono text-[7px]">
        origin capacity
      </text>
      {model.purgedAt.map((p) => {
        const i = (p - first) / 1000;
        return <line key={p} x1={x(i)} x2={x(i)} y1={CT} y2={CH - CB} stroke="var(--flow-primary)" strokeWidth={1} strokeDasharray="2 2" />;
      })}
      {h.length > 1 && (
        <>
          <path d={path((s) => s.requests)} fill="none" stroke="var(--muted-foreground)" strokeWidth={1} strokeOpacity={0.6} />
          <path d={path((s) => s.origin)} fill="none" stroke={ORIGIN_COLOUR} strokeWidth={1.6} />
        </>
      )}
      {h.length === 0 && (
        <text x={CW / 2} y={CH / 2 + 3} textAnchor="middle" className="fill-muted-foreground font-mono text-[8px]">
          press Play: the last minute of traffic shows here
        </text>
      )}
    </svg>
  );
}

/** What the numbers mean right now, in words; announced politely. */
function Caption({ model, recent, running }: { model: CdnModel; recent: WindowStats; running: boolean }) {
  const { config, history, purgedAt, nowMs } = model;
  const latest = history[history.length - 1];
  const lastPurge = purgedAt[purgedAt.length - 1];
  const sincePurge = lastPurge === undefined ? null : (nowMs - lastPurge) / 1000;
  let text: React.ReactNode;
  if (!latest) {
    text = running ? "Starting…" : "Press Play: users in four regions start requesting objects.";
  } else if (config.setup === "none") {
    text = (
      <>
        Every request crosses the ocean to the origin, so latency is the distance to N. America plus the origin’s time, and the
        origin serves all {fmtInt(latest.requests)} req/s itself.{" "}
        {recent.overloaded ? (
          <strong className="text-flow-failure">The spike has saturated it: every user now waits seconds.</strong>
        ) : (
          <>A traffic spike lands on it in full.</>
        )}
      </>
    );
  } else if (sincePurge !== null && sincePurge <= 15) {
    const peak = Math.max(...history.filter((s) => s.t >= lastPurge).map((s) => s.origin));
    text = (
      <>
        Purged {fmtInt(sincePurge)} s ago: every cache is empty, so each PoP’s first request for each object goes upstream. The
        origin peaked at {fmtInt(peak)} req/s
        {recent.overloaded ? (
          <>
            {" "}
            and <strong className="text-flow-failure">saturated</strong>, slowing every miss.
          </>
        ) : (
          "."
        )}{" "}
        {config.setup === "shield"
          ? "The shield turns the four regions’ misses for one object into one origin request."
          : config.collapsing
            ? "Collapsing sends one fetch per object per PoP; a shield would merge the PoPs too."
            : "With collapsing off, every request for a hot object that arrives mid-fetch goes upstream as well."}
      </>
    );
  } else {
    text = (
      <>
        Edges answer {pct(windowStats(model, 10).hitRatio)} of requests from a copy fetched less than {ttlLabel(config.ttlS)} ago;
        the rest are long-tail objects nobody in that region asked for recently, or popular ones whose copy just expired.{" "}
        {config.setup === "shield"
          ? "The shield catches most edge misses before the origin."
          : "Each region’s edge misses on its own, so the origin can be asked for the same object four times."}
      </>
    );
  }
  return (
    <p className="mt-2 min-h-[6.5rem] rounded-lg bg-muted px-2.5 py-2 text-xs leading-5" aria-live="polite">
      {text}
    </p>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "failure" | "side" | "success" }) {
  return (
    <div className="rounded-lg border px-1 py-1">
      <dt className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">{label}</dt>
      <dd
        className={cn(
          "font-mono text-sm tabular-nums",
          tone === "failure" && "text-flow-failure",
          tone === "side" && "text-flow-side",
          tone === "success" && "text-flow-success",
        )}
      >
        {value}
      </dd>
    </div>
  );
}
