"use client";

import { useId, useRef, useState } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Legend } from "@/components/viz/legend";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { dropRatio, sumRates } from "@/lib/sim/probabilistic-drop";
import { cn } from "@/lib/utils";

/** Requests/sec seen by each host's proxy, per zone. Zone A's hosts and all three zone totals are the worked example. */
const ZONES = [
  { name: "A", hosts: [120, 180, 100] },
  { name: "B", hosts: [250, 200, 250] },
  { name: "C", hosts: [100, 120, 80] },
];
const ZONE_TOTALS = ZONES.map((z) => sumRates(z.hosts));
const GLOBAL = sumRates(ZONE_TOTALS);
/** An illustrative configured limit, chosen so the policy comes out as “drop 15%”. */
const LIMIT = 1190;
const DROP = Math.round(dropRatio(GLOBAL, LIMIT) * 100);

const fmt = (n: number) => n.toLocaleString("en-US");

const METRIC_STEPS = [
  "Each proxy counts its own requests locally. Nothing travels upward per request.",
  `About every second, each proxy reports its rate to its zone’s aggregator: zone A’s hosts report ${ZONES[0].hosts.join(", ")} RPS.`,
  `Each aggregator sums its zone (${ZONES.map((z, i) => `${z.name}: ${fmt(ZONE_TOTALS[i])}`).join(", ")} RPS) and forwards that one number to the controller.`,
  `The controller sees ${fmt(GLOBAL)} RPS in total. Say the configured limit is ${fmt(LIMIT)} RPS: (${fmt(GLOBAL)} − ${fmt(LIMIT)}) / ${fmt(GLOBAL)} = ${DROP}%, so the policy is “drop ${DROP}%”.`,
  `The policy travels back down, through the aggregators, to every proxy, which applies it to its own requests until the next update.`,
];

const REQUEST_CAPTION =
  "A request from the application on host A1 passes through the proxy on the same host, which decides on the spot with the drop ratio it already holds. No aggregator, controller or Redis is asked: the decision needs no network hop.";

type Mode = "request" | "metrics";

const W = 360;
const H = 268;
const ZONE_W = W / ZONES.length;
const CTRL = { x: 105, y: 8, w: 150, h: 40 };
const AGG_Y = 98;
const AGG_H = 36;
const AGG_W = 96;
const PROXY_Y = 176;
const PROXY_H = 34;
const PROXY_W = 32;
const APP_Y = 232;
const APP_H = 22;

const zoneCx = (z: number) => z * ZONE_W + ZONE_W / 2;
const hostCx = (z: number, h: number) => z * ZONE_W + 20 + h * 40;

/**
 * Data plane vs control plane: proxies on every host, an aggregator per zone, one global
 * controller. Toggle between the request path (all local) and the metric/policy loop (stepped).
 */
export function ControlPlaneTopology() {
  const frameRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<Mode>("request");
  const player = useStepPlayer(METRIC_STEPS.length - 1, {
    sequence: mode,
    target: frameRef,
    initialStep: 0,
    intervalMs: 1600,
  });
  const step = mode === "metrics" ? player.step : -1;
  const markerId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const up = `${markerId}-up`;
  const down = `${markerId}-down`;
  const local = `${markerId}-local`;

  const reporting = step === 1;
  const forwarding = step === 2;
  const pushing = step === 4;
  const upper = mode === "request" ? "opacity-30" : "";
  const caption = mode === "request" ? REQUEST_CAPTION : METRIC_STEPS[step];

  return (
    <SimFrame
      ref={frameRef}
      label="Data plane and control plane"
      meta={`${ZONES.length} zones · ${ZONES.length * 3} hosts`}
      controls={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ToggleGroup
            aria-label="Which path to show"
            variant="outline"
            size="sm"
            value={[mode]}
            onValueChange={(value) => {
              const next = value[0] as Mode | undefined;
              if (next) setMode(next);
            }}
          >
            <ToggleGroupItem value="request">Request path</ToggleGroupItem>
            <ToggleGroupItem value="metrics">Metrics and policy</ToggleGroupItem>
          </ToggleGroup>
          {mode === "metrics" && <StepPlayer player={player} />}
        </div>
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto mt-3 block w-full max-w-xl" role="img" aria-label={caption}>
        <defs>
          <marker id={up} viewBox="0 0 8 8" refX={4} refY={4} markerWidth={6} markerHeight={6} orient="auto">
            <path d="M0 0 L8 4 L0 8 z" fill="var(--flow-primary)" />
          </marker>
          <marker id={down} viewBox="0 0 8 8" refX={4} refY={4} markerWidth={6} markerHeight={6} orient="auto">
            <path d="M0 0 L8 4 L0 8 z" fill="var(--flow-side)" />
          </marker>
          <marker id={local} viewBox="0 0 8 8" refX={4} refY={4} markerWidth={6} markerHeight={6} orient="auto">
            <path d="M0 0 L8 4 L0 8 z" fill="var(--flow-success)" />
          </marker>
        </defs>

        {/* control plane: controller and aggregators */}
        <g className={cn("transition-opacity motion-reduce:transition-none", upper)}>
          {ZONES.map((z, zi) => {
            const agg = { x: zoneCx(zi), y: AGG_Y };
            const ctrl = { x: W / 2, y: CTRL.y + CTRL.h };
            if (forwarding) return <Edge key={z.name} from={agg} to={ctrl} tone="up" marker={up} />;
            if (pushing) return <Edge key={z.name} from={ctrl} to={agg} tone="down" marker={down} />;
            return <Edge key={z.name} from={agg} to={ctrl} />;
          })}

          <Box
            x={CTRL.x}
            y={CTRL.y}
            w={CTRL.w}
            h={CTRL.h}
            title="Global controller"
            sub={step >= 3 ? `${fmt(GLOBAL)} RPS → drop ${DROP}%` : step === 2 ? "receiving zone totals" : "global rate limits"}
            highlight={step === 3 ? "primary" : null}
          />
          {ZONES.map((z, zi) => (
            <Box
              key={z.name}
              x={zoneCx(zi) - AGG_W / 2}
              y={AGG_Y}
              w={AGG_W}
              h={AGG_H}
              title={`Aggregator ${z.name}`}
              sub={step >= 4 ? `pass on drop ${DROP}%` : step >= 2 ? `${fmt(ZONE_TOTALS[zi])} RPS` : `zone ${z.name}`}
              highlight={step === 2 ? "primary" : step === 4 ? "side" : null}
            />
          ))}
        </g>

        {/* data plane: proxies and their applications */}
        {ZONES.map((z, zi) =>
          z.hosts.map((rps, hi) => {
            const cx = hostCx(zi, hi);
            const isA1 = zi === 0 && hi === 0;
            const dimmed = mode === "request" && !isA1;
            return (
              <g key={`${z.name}${hi}`}>
                <g className={cn("transition-opacity motion-reduce:transition-none", mode === "request" && "opacity-30")}>
                  {reporting ? (
                    <Edge from={{ x: cx, y: PROXY_Y }} to={{ x: zoneCx(zi), y: AGG_Y + AGG_H }} tone="up" marker={up} />
                  ) : pushing ? (
                    <Edge from={{ x: zoneCx(zi), y: AGG_Y + AGG_H }} to={{ x: cx, y: PROXY_Y }} tone="down" marker={down} />
                  ) : (
                    <Edge from={{ x: cx, y: PROXY_Y }} to={{ x: zoneCx(zi), y: AGG_Y + AGG_H }} />
                  )}
                </g>
                <g className={cn("transition-opacity motion-reduce:transition-none", dimmed && "opacity-30")}>
                  {mode === "request" && isA1 ? (
                    <Edge from={{ x: cx, y: APP_Y }} to={{ x: cx, y: PROXY_Y + PROXY_H }} tone="local" marker={local} />
                  ) : (
                    <Edge from={{ x: cx, y: APP_Y }} to={{ x: cx, y: PROXY_Y + PROXY_H }} solid />
                  )}
                  <Box
                    x={cx - PROXY_W / 2}
                    y={PROXY_Y}
                    w={PROXY_W}
                    h={PROXY_H}
                    title={`${z.name}${hi + 1}`}
                    sub={step >= 4 ? `${DROP}%` : step >= 1 ? String(rps) : "proxy"}
                    highlight={
                      mode === "request" && isA1 ? "success" : step === 1 ? "primary" : step === 4 ? "side" : null
                    }
                    small
                  />
                  <Box x={cx - PROXY_W / 2} y={APP_Y} w={PROXY_W} h={APP_H} title="app" small />
                </g>
              </g>
            );
          }),
        )}

        {mode === "request" && (
          <g>
            <rect x={70} y={146} width={150} height={20} rx={4} className="fill-card stroke-flow-success" />
            <text x={145} y={159} textAnchor="middle" className="fill-flow-success text-[10px] font-medium">
              local decision · no network hop
            </text>
          </g>
        )}

        <text x={W - 2} y={APP_Y + APP_H + 11} textAnchor="end" className="fill-muted-foreground text-[8px]">
          A1 = zone A, host 1
        </text>
      </svg>

      <p className="mt-2 min-h-16 rounded-lg bg-muted p-2.5 text-sm" aria-live="polite">
        {caption}
      </p>
      <Legend
        className="mt-3"
        items={[
          { label: "request path (data plane)", colour: "var(--flow-success)" },
          { label: "metrics, upward", colour: "var(--flow-primary)" },
          { label: "policy, downward", colour: "var(--flow-side)" },
        ]}
      />
    </SimFrame>
  );
}

type Point = { x: number; y: number };

const EDGE_TONES = {
  up: "stroke-flow-primary",
  down: "stroke-flow-side",
  local: "stroke-flow-success",
} as const;

/** A link between two boxes; an active one is coloured, with an arrowhead halfway along showing the direction. */
function Edge({
  from,
  to,
  tone,
  marker,
  solid = false,
}: {
  from: Point;
  to: Point;
  tone?: keyof typeof EDGE_TONES;
  marker?: string;
  solid?: boolean;
}) {
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const className = cn("stroke-[1.5]", tone ? EDGE_TONES[tone] : "stroke-border");
  if (!tone) {
    return <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} className={className} strokeDasharray={solid ? undefined : "3 3"} />;
  }
  return (
    <g>
      <line x1={from.x} y1={from.y} x2={mid.x} y2={mid.y} className={className} markerEnd={marker ? `url(#${marker})` : undefined} />
      <line x1={mid.x} y1={mid.y} x2={to.x} y2={to.y} className={className} />
    </g>
  );
}

const HIGHLIGHT = {
  primary: "fill-flow-primary/15 stroke-flow-primary",
  side: "fill-flow-side/15 stroke-flow-side",
  success: "fill-flow-success/15 stroke-flow-success",
} as const;

function Box({
  x,
  y,
  w,
  h,
  title,
  sub,
  highlight = null,
  small = false,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  sub?: string;
  highlight?: keyof typeof HIGHLIGHT | null;
  small?: boolean;
}) {
  const cx = x + w / 2;
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={small ? 4 : 6}
        className={cn("stroke-[1.5]", highlight ? HIGHLIGHT[highlight] : "fill-card stroke-border")}
      />
      <text
        x={cx}
        y={sub ? y + h / 2 - (small ? 2 : 3) : y + h / 2 + 3.5}
        textAnchor="middle"
        className={cn("fill-foreground font-medium", small ? "text-[9px]" : "text-[11px]")}
      >
        {title}
      </text>
      {sub && (
        <text
          x={cx}
          y={y + h / 2 + (small ? 9 : 11)}
          textAnchor="middle"
          className={cn("fill-muted-foreground font-mono", small ? "text-[8px]" : "text-[9px]")}
        >
          {sub}
        </text>
      )}
    </g>
  );
}
