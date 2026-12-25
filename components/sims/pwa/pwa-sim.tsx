"use client";

import { useEffect, useRef } from "react";
import { CloudUpload, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  CACHE_MS,
  NETWORKS,
  NETWORK_MS,
  OFFLINE_FAIL_MS,
  RESOURCES,
  RESOURCE_INFO,
  STRATEGIES,
  type Network,
  type Outcome,
  type PwaWorld,
  type StrategyId,
} from "@/lib/sim/pwa";
import { cn } from "@/lib/utils";
import { LOG_SIZE, timeline, type TimedHop } from "./state";
import { usePwa } from "./store";

const NETWORK_LABELS: Record<Network, string> = { online: "Online", slow: "Slow (lie-fi)", offline: "Offline" };

const STRATEGY_NOTES: Record<StrategyId, string> = {
  "cache-first": "Cache first: answer from the cache if it has a copy; only a miss goes to the network (and is stored).",
  "network-first": "Network first: try the network and store what comes back; use the cached copy only if the fetch fails.",
  swr: "Stale-while-revalidate: answer from the cache at once, then fetch in the background so the next request is fresher.",
  "network-only": "Network only: the service worker passes the request through; nothing is cached.",
  "cache-only": "Cache only: answer from the cache or fail; the network is never asked.",
};

const shortLabel = (id: StrategyId) => STRATEGIES.find((s) => s.id === id)?.short ?? id;
const fmtMs = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

const FG = "var(--flow-primary)";
const BG = "var(--flow-side)";
const FAIL = "var(--flow-failure)";
const OK = "var(--flow-success)";

/** A page's requests going through a service worker to Cache Storage and the network, with a strategy you pick. */
export function PwaSim() {
  const { state, dispatch, simRef } = usePwa();
  const { world, strategy, network, log, anim } = state;
  const reducedMotion = useReducedMotion();
  const lastFrame = useRef<number | null>(null);
  const running = anim !== null;

  useEffect(() => {
    if (reducedMotion && anim) dispatch({ type: "settle" });
  }, [reducedMotion, anim, dispatch]);

  useSimClock(
    (frameMs) => {
      const prev = lastFrame.current;
      lastFrame.current = frameMs;
      if (prev !== null) dispatch({ type: "tick", dtMs: frameMs - prev });
    },
    { running, target: simRef },
  );

  useEffect(() => {
    if (!running) lastFrame.current = null;
  }, [running]);

  // A one-shot animation with no Play control: leaving jumps it to its end.
  useStopOnLeave({
    running,
    stop: () => dispatch({ type: "settle" }),
    resume: () => {},
    settle: () => dispatch({ type: "settle" }),
  });

  const latest = log[0];
  const timed = anim ? timeline(anim.outcome) : [];
  const foregroundEnd = timed.filter((t) => !t.hop.background).reduce((end, t) => Math.max(end, t.end), 0);
  const waiting = anim !== null && anim.elapsedMs < foregroundEnd;

  const controls = (
    <>
      <OptionPicker
        label="Service worker strategy"
        options={STRATEGIES.map((s) => ({ value: s.id, label: s.id === "swr" ? "SWR" : s.label }))}
        value={strategy}
        onChange={(s) => dispatch({ type: "strategy", strategy: s })}
      />
      <OptionPicker
        label="Network"
        options={NETWORKS.map((n) => ({ value: n, label: NETWORK_LABELS[n] }))}
        value={network}
        onChange={(n) => dispatch({ type: "network", network: n })}
      />
      <div className="space-y-1.5">
        <p className="text-xs font-medium">Request</p>
        <div className="flex flex-wrap gap-2">
          {RESOURCES.map((r) => (
            <Button key={r} size="sm" onClick={() => dispatch({ type: "request", resource: r })}>
              {RESOURCE_INFO[r].label}
            </Button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "deploy" })}>
          <CloudUpload aria-hidden />
          Deploy new version
        </Button>
        <Button variant="outline" size="sm" onClick={() => dispatch({ type: "clear" })}>
          <Trash2 aria-hidden />
          Clear cache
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
      label="A service worker in the middle"
      meta={`server on v${world.server.page}`}
      controls={controls}
      footnote={`Illustrative: cache read ${CACHE_MS} ms; network ${NETWORK_MS.online} ms online, ${fmtMs(NETWORK_MS.slow)} slow; offline, fetch() fails in ${OFFLINE_FAIL_MS} ms. Animation slowed down. A deploy bumps every file; real builds give hashed assets new URLs.`}
    >
      <Diagram world={world} strategy={strategy} network={network} timed={timed} elapsed={anim?.elapsedMs ?? null} />
      <Result outcome={latest} waiting={waiting} />
      <RequestLog log={log} />
      <p className="mt-2 min-h-[3rem] text-xs leading-4 text-muted-foreground text-pretty">{STRATEGY_NOTES[strategy]}</p>
      <Legend
        className="mt-1"
        items={[
          { label: "response path", colour: FG },
          { label: "background refresh", colour: BG },
          { label: "miss / failed", colour: FAIL },
        ]}
      />
    </SimFrame>
  );
}

const W = 340;
const H = 176;
const PAGE = { x: 4, y: 64, w: 70, h: 48 };
const SW = { x: 112, y: 60, w: 96, h: 56 };
const NET = { x: 252, y: 4, w: 84, h: 68 };
const CACHE = { x: 252, y: 104, w: 84, h: 68 };
const SW_NET = { x1: SW.x + SW.w, y1: SW.y + 12, x2: NET.x, y2: NET.y + NET.h / 2 };
const SW_CACHE = { x1: SW.x + SW.w, y1: SW.y + SW.h - 12, x2: CACHE.x, y2: CACHE.y + CACHE.h / 2 };

/** Where the moving dot is for the hop playing at `elapsed`, if any. */
function dot(timed: TimedHop[], elapsed: number | null) {
  if (elapsed === null) return null;
  const current = timed.find((t) => elapsed >= t.start && elapsed < t.end);
  if (!current) return null;
  const { hop } = current;
  const p = (elapsed - current.start) / (current.end - current.start);
  const line = hop.to === "network" ? SW_NET : SW_CACHE;
  // A write goes one way; a read or fetch goes out and comes back.
  const out = hop.kind === "write" ? p : p < 0.5 ? p * 2 : 2 - p * 2;
  const returning = hop.kind !== "write" && p >= 0.5;
  const colour = returning && !hop.ok ? FAIL : hop.background ? BG : FG;
  return { x: line.x1 + (line.x2 - line.x1) * out, y: line.y1 + (line.y2 - line.y1) * out, colour, hop };
}

function Diagram({
  world,
  strategy,
  network,
  timed,
  elapsed,
}: {
  world: PwaWorld;
  strategy: StrategyId;
  network: Network;
  timed: TimedHop[];
  elapsed: number | null;
}) {
  const d = dot(timed, elapsed);
  const netStroke = network === "offline" ? FAIL : network === "slow" ? BG : "var(--muted-foreground)";
  const active = (to: "network" | "cache") => d?.hop.to === to;
  const cachedSummary = RESOURCES.map((r) => `${RESOURCE_INFO[r].label} ${world.cache[r] === null ? "not cached" : `v${world.cache[r]}`}`).join(", ");
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="mt-3 block w-full rounded-md bg-muted/40"
      role="img"
      aria-label={`Page, service worker using ${STRATEGIES.find((s) => s.id === strategy)?.label}, network ${network}, server on version ${world.server.page}. Cache holds: ${cachedSummary}.`}
    >
      {/* page ↔ service worker */}
      <line x1={PAGE.x + PAGE.w} y1={88} x2={SW.x} y2={88} stroke="var(--muted-foreground)" strokeWidth={1.5} />
      {/* service worker ↔ network */}
      <line
        {...SW_NET}
        stroke={active("network") ? d!.colour : netStroke}
        strokeWidth={active("network") ? 2.5 : 1.5}
        strokeDasharray={network === "online" ? undefined : "4 3"}
      />
      {network === "offline" && (
        <text
          x={(SW_NET.x1 + SW_NET.x2) / 2}
          y={(SW_NET.y1 + SW_NET.y2) / 2 + 4}
          textAnchor="middle"
          className="fill-flow-failure font-mono text-[12px] font-bold"
        >
          ✕
        </text>
      )}
      {/* service worker ↔ cache */}
      <line {...SW_CACHE} stroke={active("cache") ? d!.colour : "var(--muted-foreground)"} strokeWidth={active("cache") ? 2.5 : 1.5} />

      <Box {...PAGE} title="page" sub="in a tab" />
      <Box {...SW} title="service worker" sub={`fetch → ${shortLabel(strategy)}`} highlight />

      <g>
        <rect x={NET.x} y={NET.y} width={NET.w} height={NET.h} rx={4} className="fill-card stroke-border" strokeWidth={1} />
        <text x={NET.x + NET.w / 2} y={NET.y + 12} textAnchor="middle" className="fill-foreground font-mono text-[8px]">
          network · server
        </text>
        {RESOURCES.map((r, i) => (
          <text key={r} x={NET.x + 8} y={NET.y + 28 + i * 13} className="fill-muted-foreground font-mono text-[7.5px]">
            {RESOURCE_INFO[r].url}
            <tspan x={NET.x + NET.w - 8} textAnchor="end" className="fill-foreground">
              v{world.server[r]}
            </tspan>
          </text>
        ))}
      </g>

      <g>
        <rect x={CACHE.x} y={CACHE.y} width={CACHE.w} height={CACHE.h} rx={4} className="fill-card stroke-border" strokeWidth={1} />
        <text x={CACHE.x + CACHE.w / 2} y={CACHE.y + 12} textAnchor="middle" className="fill-foreground font-mono text-[8px]">
          Cache Storage
        </text>
        {RESOURCES.map((r, i) => {
          const v = world.cache[r];
          const stale = v !== null && v < world.server[r];
          return (
            <text key={r} x={CACHE.x + 8} y={CACHE.y + 28 + i * 13} className="fill-muted-foreground font-mono text-[7.5px]">
              {RESOURCE_INFO[r].url}
              <tspan
                x={CACHE.x + CACHE.w - 8}
                textAnchor="end"
                style={{ fill: v === null ? "var(--muted-foreground)" : stale ? BG : OK }}
              >
                {v === null ? "–" : `v${v}`}
              </tspan>
            </text>
          );
        })}
      </g>

      {d && <circle cx={d.x} cy={d.y} r={4.5} style={{ fill: d.colour }} />}
    </svg>
  );
}

function Box({ x, y, w, h, title, sub, highlight }: { x: number; y: number; w: number; h: number; title: string; sub: string; highlight?: boolean }) {
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={5}
        className={cn(highlight ? "fill-flow-primary/10 stroke-flow-primary" : "fill-card stroke-border")}
        strokeWidth={1}
      />
      <text x={x + w / 2} y={y + h / 2 - 2} textAnchor="middle" className="fill-foreground font-mono text-[8.5px]">
        {title}
      </text>
      <text x={x + w / 2} y={y + h / 2 + 10} textAnchor="middle" className="fill-muted-foreground font-mono text-[7.5px]">
        {sub}
      </text>
    </g>
  );
}

function describe(o: Outcome): { text: string; tone: "success" | "side" | "failure" } {
  const what = RESOURCE_INFO[o.resource].label;
  if (o.failed) {
    const why =
      o.strategy === "network-only" ? "offline, and network only never uses the cache" : o.strategy === "cache-only" ? "not in the cache" : "offline and not in the cache";
    return { text: `${what}: failed after ${fmtMs(o.latencyMs)} (${why}).`, tone: "failure" };
  }
  const from = o.source === "cache" ? "the cache" : "the network";
  const age = o.stale ? `v${o.version}, stale` : `v${o.version}, latest`;
  const bg = o.background ? " Refreshed in the background for next time." : "";
  return { text: `${what}: from ${from} in ${fmtMs(o.latencyMs)} (${age}).${bg}`, tone: o.stale ? "side" : "success" };
}

const TONE_CLASS = {
  success: "border-l-flow-success",
  side: "border-l-flow-side",
  failure: "border-l-flow-failure",
} as const;

function Result({ outcome, waiting }: { outcome: Outcome | undefined; waiting: boolean }) {
  const d = outcome && !waiting ? describe(outcome) : null;
  return (
    <p
      aria-live="polite"
      className={cn(
        "mt-2 min-h-[2.75rem] rounded-md border border-l-4 px-3 py-1.5 text-sm leading-5",
        d ? TONE_CLASS[d.tone] : "border-l-border text-muted-foreground",
      )}
    >
      {d ? d.text : waiting ? "Waiting for the response…" : "Fire a request to see where its response comes from."}
    </p>
  );
}

function RequestLog({ log }: { log: Outcome[] }) {
  return (
    <table className="mt-2 w-full table-fixed text-xs">
      <caption className="sr-only">Recent requests</caption>
      <thead className="text-left text-muted-foreground">
        <tr>
          <th className="w-[26%] py-0.5 font-medium">Request</th>
          <th className="w-[22%] py-0.5 font-medium">Strategy</th>
          <th className="w-[20%] py-0.5 font-medium">From</th>
          <th className="w-[16%] py-0.5 font-medium">Time</th>
          <th className="py-0.5 font-medium">Copy</th>
        </tr>
      </thead>
      <tbody className="font-mono">
        {Array.from({ length: LOG_SIZE }, (_, i) => {
          const o = log[i];
          return (
            <tr key={i} className="h-5 border-t">
              {o ? (
                <>
                  <td className="truncate">{RESOURCE_INFO[o.resource].label}</td>
                  <td className="truncate">{shortLabel(o.strategy)}</td>
                  <td className={cn(o.failed && "text-flow-failure")}>{o.failed ? "failed" : o.source}</td>
                  <td>{fmtMs(o.latencyMs)}</td>
                  <td className={cn(o.stale ? "text-flow-side" : o.failed ? "" : "text-flow-success")}>
                    {o.version === null ? "–" : `v${o.version}${o.stale ? " old" : ""}`}
                  </td>
                </>
              ) : (
                <td colSpan={5} />
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
