"use client";

import { useMemo, useRef, useState } from "react";
import { Pause, Play, Plus, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { createSimStore } from "@/components/viz/sim-store";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  DETECT_S, HISTORY, MAX_NODES, MAX_SPLITS, NODE_IDS, NODE_QPS_LIMIT, QPS, STEP_S, BUCKET_STEPS,
  cacheReducer, imbalance, initialCache, keyShares, loadShares, topologyOf,
  type Config, type HotFix, type NodeState, type Placement,
} from "@/lib/sim/distributed-cache";
import { cn } from "@/lib/utils";

const store = createSimStore("CacheCluster", cacheReducer, initialCache);
export const CacheClusterProvider = store.Provider;
export const ShowCache = store.ShowMe;

const PLACEMENTS = [
  { value: "modulo", label: "hash mod N" },
  { value: "ring", label: "Ring + vnodes" },
  { value: "slots", label: "16384 slots" },
] as const;
const FIXES = [
  { value: "none", label: "No fix" },
  { value: "near", label: "Near-cache" },
  { value: "split", label: "Split copies" },
] as const;

const pct = (x: number) => `${Math.round(x * 100)}%`;
const kqps = (x: number) => (x >= 1000 ? `${(x / 1000).toFixed(x >= 10_000 ? 0 : 1)}k` : `${Math.round(x)}`);
const colourOf = (id: string) => entityColour(NODE_IDS.indexOf(id as (typeof NODE_IDS)[number]));

/** A slider that previews while dragging and only rebuilds the cluster when released. */
function ConfigSlider({ id, label, value, min, max, step, format, onCommit }: {
  id: string; label: string; value: number; min: number; max: number; step: number;
  format: (v: number) => string; onCommit: (v: number) => void;
}) {
  const [drag, setDrag] = useState<number | null>(null);
  const shown = drag ?? value;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span id={id} className="font-medium">{label}</span>
        <span className="font-mono tabular-nums">{format(shown)}</span>
      </div>
      <Slider aria-labelledby={id} min={min} max={max} step={step} value={shown}
        onValueChange={(v) => setDrag(singleValue(v))}
        onValueCommitted={(v) => { setDrag(null); onCommit(singleValue(v)); }} />
    </div>
  );
}

function statusOf(n: NodeState, member: boolean): { text: string; tone: string } {
  if (!n.alive && n.hasReplica) return { text: "replica serves", tone: "text-flow-side" };
  if (!n.alive && member) return { text: "timing out", tone: "text-flow-failure" };
  if (!n.alive) return { text: "removed", tone: "text-flow-failure" };
  if (n.promoted) return { text: "promoted", tone: "text-flow-side" };
  return { text: n.hasReplica ? "up + replica" : "up", tone: "text-muted-foreground" };
}

function Bar({ value, tone }: { value: number; tone: string }) {
  return (
    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <span className={cn("block h-full rounded-full", tone)} style={{ width: `${Math.min(100, value * 100)}%` }} />
    </span>
  );
}

function HitChart({ points, events, now }: {
  points: { t: number; hitRatio: number }[]; events: { t: number; label: string }[]; now: number;
}) {
  const W = 300;
  const H = 48;
  const span = HISTORY * BUCKET_STEPS * STEP_S;
  const t0 = Math.max(0, now - span);
  const x = (t: number) => ((t - t0) / span) * W;
  const y = (r: number) => H - r * H;
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.hitRatio).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H + 12}`} className="h-auto w-full" role="img"
      aria-label={`Hit ratio over the last ${span} simulated seconds`}>
      {[0.5, 1].map((r) => (
        <g key={r}>
          <line x1={0} x2={W} y1={y(r)} y2={y(r)} className="stroke-border" strokeDasharray="2 3" />
          <text x={W - 2} y={y(r) + 9} textAnchor="end" className="fill-muted-foreground text-[8px]">{pct(r)}</text>
        </g>
      ))}
      {events.filter((e) => e.t >= t0).map((e, i) => (
        <g key={`${e.t}-${i}`}>
          <line x1={x(e.t)} x2={x(e.t)} y1={0} y2={H} className="stroke-flow-side" strokeDasharray="3 2" />
          <text x={Math.min(x(e.t) + 2, W - 40)} y={H + 10} className="fill-flow-side text-[8px]">{e.label}</text>
        </g>
      ))}
      {points.length > 1 && <path d={line} fill="none" className="stroke-flow-primary" strokeWidth={1.75} />}
      {points.length === 0 && (
        <text x={W / 2} y={H / 2} textAnchor="middle" className="fill-muted-foreground text-[9px]">press Play or kill a node</text>
      )}
    </svg>
  );
}

/** N cache nodes in front of a database: placement, LRU, replicas, node loss and hot keys. */
export function CacheClusterSim() {
  const { state: s, dispatch, simRef } = store.useSim();
  const lastFrame = useRef<number | null>(null);

  useSimClock((frameMs) => {
    const prev = lastFrame.current;
    lastFrame.current = frameMs;
    if (prev !== null) dispatch({ type: "tick", dtMs: frameMs - prev });
  }, { running: s.running, target: simRef });

  useStopOnLeave({
    running: s.running,
    stop: () => { lastFrame.current = null; dispatch({ type: "run", on: false }); },
    resume: () => dispatch({ type: "run", on: true }),
  });

  const c = s.config;
  const set = (patch: Partial<Config>) => { lastFrame.current = null; dispatch({ type: "config", patch }); };
  const { members, slotOwner } = s;
  // placement maths only changes with the topology or settings, not on every animation frame
  const { shares, load } = useMemo(() => {
    const topo = topologyOf({ config: c, members, slotOwner });
    return { shares: keyShares(topo), load: loadShares(topo, c) };
  }, [c, members, slotOwner]);
  const loads = Object.values(load.perNode);
  const last = s.last;
  const canAdd = s.nodes.length < MAX_NODES;

  return (
    <SimFrame ref={simRef} label="Cache cluster"
      meta={`${PLACEMENTS.find((p) => p.value === c.placement)!.label} · ${s.members.length} nodes · ${kqps(QPS)} reads/s (illustrative)`}
      controls={<>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => { lastFrame.current = null; dispatch({ type: "run", on: !s.running }); }}>
            {s.running ? <Pause aria-hidden /> : <Play aria-hidden />}{s.running ? "Pause" : "Play"}
          </Button>
          <Button size="sm" variant="outline" disabled={!canAdd} onClick={() => dispatch({ type: "add" })}>
            <Plus aria-hidden />{canAdd ? "Add node" : `Max ${MAX_NODES}`}
          </Button>
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => { lastFrame.current = null; dispatch({ type: "reset" }); }}>
            <RotateCcw aria-hidden />Reset
          </Button>
        </div>
        <OptionPicker label="Placement" value={c.placement} options={PLACEMENTS}
          onChange={(placement: Placement) => set({ placement })} />
        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          <OptionPicker label="Replica per node" value={String(c.replicas) as "1" | "2"}
            options={[{ value: "1", label: "None" }, { value: "2", label: "One" }] as const}
            onChange={(v) => set({ replicas: v === "2" ? 2 : 1 })} />
          <ConfigSlider id="dc-capacity" label="Keys per node" value={c.capacity} min={50} max={1000} step={50}
            format={String} onCommit={(capacity) => set({ capacity })} />
          {c.placement === "ring" && (
            <ConfigSlider id="dc-vnodes" label="Vnodes per node" value={c.vnodes} min={1} max={200} step={1}
              format={String} onCommit={(vnodes) => set({ vnodes })} />
          )}
          <ConfigSlider id="dc-skew" label="Zipf skew" value={c.skew} min={0} max={1.4} step={0.1}
            format={(v) => v.toFixed(1)} onCommit={(skew) => set({ skew })} />
          <ConfigSlider id="dc-hot" label="Hot key k0, extra" value={c.hotShare} min={0} max={0.6} step={0.05}
            format={pct} onCommit={(hotShare) => set({ hotShare })} />
          {c.hotShare > 0 && c.hotFix === "split" && (
            <ConfigSlider id="dc-splits" label="Copies of k0" value={c.splits} min={2} max={MAX_SPLITS} step={1}
              format={String} onCommit={(splits) => set({ splits })} />
          )}
        </div>
        {c.hotShare > 0 && (
          <OptionPicker label="Hot-key fix" value={c.hotFix} options={FIXES} onChange={(hotFix: HotFix) => set({ hotFix })} />
        )}
      </>}
      footnote={<>
        Click a node to kill or revive it. Real hashing, LRU and Zipf traffic; rates, sizes and the {DETECT_S} s
        detection are illustrative, and time runs slowed. A setting change starts a fresh, warm cluster.
      </>}>
      <div className="mt-3 space-y-3 text-sm">
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Cache nodes">
          {s.nodes.map((n) => {
            const member = s.members.includes(n.id);
            const st = statusOf(n, member);
            const nodeQps = (load.perNode[n.id] ?? 0) * QPS;
            const over = nodeQps > NODE_QPS_LIMIT;
            const used = (s.caches[n.id]?.size ?? 0) / c.capacity;
            return (
              <li key={n.id}>
                <button type="button"
                  disabled={n.alive && s.nodes.filter((x) => x.alive).length <= 1}
                  onClick={() => dispatch({ type: n.alive ? "kill" : "revive", id: n.id })}
                  aria-label={n.alive ? `Kill ${n.id}` : `Bring ${n.id} back, empty`}
                  className={cn(
                    "w-full space-y-1 rounded-lg border p-1.5 text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                    !n.alive ? "border-dashed border-flow-failure/50 bg-flow-failure/5" : "bg-card hover:border-foreground/40",
                    over && n.alive && "border-flow-failure",
                  )}>
                  <span className="flex flex-wrap items-center justify-between gap-x-1 text-xs">
                    <span className="flex items-center gap-1.5 font-mono font-medium">
                      <span aria-hidden className="size-2 rounded-full" style={{ background: colourOf(n.id) }} />{n.id}
                    </span>
                    <span className={cn("text-[0.65rem]", st.tone)}>{st.text}</span>
                  </span>
                  <span className="block text-[0.65rem] text-muted-foreground">
                    {s.caches[n.id]?.size ?? 0}/{c.capacity} keys{member ? ` · owns ${pct(shares[n.id] ?? 0)}` : ""}
                  </span>
                  <Bar value={used} tone="bg-flow-primary/70" />
                  {member && (
                    <>
                      <span className={cn("block font-mono text-[0.65rem]", over ? "text-flow-failure" : "text-muted-foreground")}>
                        {kqps(nodeQps)} req/s{over ? " · overloaded" : ""}
                      </span>
                      <Bar value={nodeQps / NODE_QPS_LIMIT} tone={over ? "bg-flow-failure" : "bg-flow-success/70"} />
                    </>
                  )}
                </button>
              </li>
            );
          })}
        </ul>

        <dl className="grid grid-cols-4 gap-1.5 text-center">
          {[
            { k: "Hit ratio", v: last ? pct(last.hitRatio) : "–" },
            { k: "DB reads/s", v: last ? kqps(last.dbQps) : "–", bad: !!last && last.dbQps > 0.4 * QPS },
            { k: "Timeouts/s", v: last ? kqps(last.timeouts) : "–", bad: !!last && last.timeouts > 0 },
            { k: "Load max/mean", v: `${imbalance(loads).toFixed(2)}×`, bad: imbalance(loads) > 1.5 },
          ].map((m) => (
            <div key={m.k} className="rounded-lg bg-muted/60 px-1 py-1">
              <dt className="text-[0.6rem] leading-tight text-muted-foreground">{m.k}</dt>
              <dd className={cn("font-mono text-xs", m.bad && "text-flow-failure")}>{m.v}</dd>
            </div>
          ))}
        </dl>

        <HitChart points={s.history} events={s.events} now={s.now} />

        <p className="min-h-10 text-xs" aria-live="polite">
          {s.change ? (
            <>
              <span className="font-medium">{s.change.label}:</span>{" "}
              {pct(s.change.remapped)} of keys changed owner
              {s.change.expected !== null && <> (expected ≈ {pct(s.change.expected)} for {c.placement === "modulo" ? "mod N" : "this placement"})</>}.
              {s.change.remapped > 0 && " Each moved key is a miss until traffic refills it."}
            </>
          ) : load.absorbed > 0 ? (
            <>The client near-cache answers {pct(load.absorbed)} of reads (k0) before they reach a node.</>
          ) : (
            <span className="text-muted-foreground">Kill a node or add one to see how many keys move and how fast the hit ratio recovers.</span>
          )}
        </p>
      </div>
    </SimFrame>
  );
}
