"use client";

import { useRef } from "react";
import { ChevronLeft, ChevronRight, FastForward, Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { createSimStore } from "@/components/viz/sim-store";
import { entityColour } from "@/components/viz/palette";
import { useSimClock } from "@/hooks/use-sim-clock";
import { useStopOnLeave } from "@/hooks/use-stop-on-leave";
import {
  COPY_MB_PER_S,
  DEAD_AFTER_S,
  EC_POLICY,
  NODES,
  RACKS,
  TIME_SCALE,
  WRITER_NODE,
  dfsReducer,
  distance,
  initialState,
  rackOf,
  readPlan,
  run,
  storage,
  type BlockState,
  type Config,
  type NodeView,
  type UnitState,
} from "@/lib/sim/dfs";
import { cn } from "@/lib/utils";

const store = createSimStore("Dfs", dfsReducer, () => initialState);
export const DfsProvider = store.Provider;
export const ShowDfs = store.ShowMe;

const fmtTime = (s: number) => {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return m ? `${m} min ${sec.toString().padStart(2, "0")} s` : `${sec} s`;
};
const fmtMB = (mb: number) => (mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${Math.round(mb)} MB`);
const where = (reader: string | null, node: string) => ["same node", "", "same rack", "", "other rack"][distance(reader, node)] || "";

const MAX_CHIPS = 5;

const VIEW_TEXT: Record<NodeView, string> = { live: "", silent: "no heartbeat", stale: "stale", dead: "dead" };

function Chip({ unit, block, selected, ec }: { unit: UnitState; block: number; selected: boolean; ec: boolean }) {
  const gone = unit.status === "missing";
  const letter = ec ? (unit.role === "parity" ? "P" : "D") : "";
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-3.5 items-center justify-center rounded-[3px] font-mono text-[0.55rem] leading-none text-white",
        unit.status === "copying" && "animate-pulse motion-reduce:animate-none",
        (unit.status === "failed" || gone) && "opacity-30",
        selected && "ring-2 ring-foreground ring-offset-1 ring-offset-card",
      )}
      style={{ backgroundColor: entityColour(block) }}
    >
      {letter}
    </span>
  );
}

function NodeTile({ node, view, crashed, units, selected, ec, onKill }: {
  node: string;
  view: NodeView;
  crashed: boolean;
  units: { unit: UnitState; block: number }[];
  selected: number;
  ec: boolean;
  onKill: () => void;
}) {
  // Selected block first, then at most MAX_CHIPS squares and a count, so a busy node stays one row.
  const ordered = [...units.filter((u) => u.block === selected), ...units.filter((u) => u.block !== selected)];
  const shown = ordered.slice(0, MAX_CHIPS);
  const hidden = ordered.length - shown.length;
  return (
    <button
      type="button"
      onClick={onKill}
      disabled={crashed}
      aria-label={crashed ? `${node}: crashed, ${VIEW_TEXT[view] || "NameNode has not noticed yet"}` : `Crash ${node}, holding ${units.length} block copies`}
      className={cn(
        "flex min-h-10 w-full flex-col gap-0.5 rounded-lg border px-1.5 py-1 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        crashed ? "border-flow-failure/50 bg-flow-failure/10" : "bg-card hover:border-foreground/40",
      )}
    >
      <span className="flex items-baseline justify-between gap-1 font-mono text-[0.65rem]">
        <span className={cn(node === WRITER_NODE && "underline decoration-dotted")}>{node}</span>
        {crashed && <span className="text-flow-failure">{VIEW_TEXT[view] || "down"}</span>}
      </span>
      <span className="flex flex-wrap items-center gap-1">
        {shown.map(({ unit, block }, i) => (
          <Chip key={i} unit={unit} block={block} selected={block === selected} ec={ec} />
        ))}
        {hidden > 0 && <span className="font-mono text-[0.6rem] leading-none text-muted-foreground">+{hidden}</span>}
      </span>
    </button>
  );
}

function PathLine({ config, block, reader }: { config: Config; block: BlockState; reader: string | null }) {
  const { state } = store.useSim();
  const ec = config.mode === "ec";
  const name = ec ? `Group ${block.id + 1}` : `Block ${block.id + 1}`;
  if (state.view === "write") {
    const order = layout0(block);
    return (
      <p className="text-xs leading-4">
        <span className="font-medium">{name} write: </span>
        {ec ? (
          <>client adds {EC_POLICY.parity} parity per {EC_POLICY.data} data cells, streams to {order.length} nodes at once: <span className="font-mono">{order.join(" ")}</span></>
        ) : (
          <>client → <span className="font-mono">{order.join(" → ")}</span>; each node stores and forwards packets, acks flow back.</>
        )}
      </p>
    );
  }
  const plan = readPlan(config, block);
  if (!plan.ok) {
    return (
      <p className="text-xs leading-4 text-flow-failure">
        <span className="font-medium">{name} read fails: </span>
        {block.lost ? "the data is gone." : "every location the NameNode returned is down; retry after repair."}
      </p>
    );
  }
  return (
    <p className="text-xs leading-4">
      <span className="font-medium">{name} read: </span>
      locations from the NameNode, bytes straight from{" "}
      {ec ? (
        <><span className="font-mono">{plan.servedBy.join(" ")}</span>{plan.degraded ? <span className="text-flow-side"> (parity decoded: degraded read)</span> : null}</>
      ) : (
        <><span className="font-mono">{plan.servedBy[0]}</span> ({where(reader, plan.servedBy[0])})</>
      )}
      {plan.failedTries.length > 0 && <span className="text-flow-failure">; timed out on <span className="font-mono">{plan.failedTries.join(" ")}</span> first</span>}.
    </p>
  );
}

/** The pipeline order / stripe order the block was first written in. */
const layout0 = (block: BlockState) => block.units.filter((u) => !u.repaired).map((u) => u.node);

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "failure" | "side" | "success" }) {
  return (
    <div className="rounded-lg bg-muted/60 px-2 py-0.5">
      <dt className="text-[0.65rem] text-muted-foreground">{label}</dt>
      <dd className={cn("font-mono text-xs", tone && `text-flow-${tone}`)}>{value}</dd>
    </div>
  );
}

/** An HDFS-style cluster: write a file, crash DataNodes, and watch the NameNode notice and repair. */
export function DfsSim() {
  const { state, dispatch, simRef } = store.useSim();
  const { config, kills, now, running, selected } = state;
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
    stop: () => dispatch({ type: "run", on: false }),
    resume: () => dispatch({ type: "run", on: true }),
  });

  const ec = config.mode === "ec";
  const snap = run(config, kills, now);
  const info = storage(config);
  const reader = config.writer === "datanode" ? WRITER_NODE : null;
  const block = snap.blocks[Math.min(selected, snap.blocks.length - 1)];
  const unitsOn = (node: string) =>
    snap.blocks.flatMap((b) => b.units.filter((u) => u.node === node && !(u.status === "missing" && u.repaired)).map((unit) => ({ unit, block: b.id })));
  const noun = ec ? "group" : "block";
  const lastEvent = snap.events.at(-1);
  const anyKills = Object.keys(kills).length > 0;

  const controls = (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <OptionPicker
          dropdown
          label="Storage"
          value={config.mode}
          onChange={(mode) => dispatch({ type: "config", patch: { mode } })}
          options={[{ value: "replication", label: "3 replicas" }, { value: "ec", label: "RS-6-3" }] as const}
        />
        <OptionPicker
          dropdown
          label="Client"
          value={config.writer}
          onChange={(writer) => dispatch({ type: "config", patch: { writer } })}
          options={[{ value: "datanode", label: "On r1n1" }, { value: "outside", label: "Outside" }] as const}
        />
        <OptionPicker
          dropdown
          label="File size"
          value={String(config.fileMB)}
          onChange={(v) => dispatch({ type: "config", patch: { fileMB: Number(v) } })}
          options={[{ value: "1", label: "1 MB" }, { value: "500", label: "500 MB" }, { value: "1024", label: "1 GB" }]}
        />
        <OptionPicker
          dropdown
          label="Block size"
          value={String(config.blockMB)}
          onChange={(v) => dispatch({ type: "config", patch: { blockMB: Number(v) } })}
          options={["64", "128", "256"].map((value) => ({ value, label: `${value} MB` }))}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => dispatch({ type: "kill", nodes: NODES.filter((n) => rackOf(n) === 1) })} disabled={NODES.filter((n) => rackOf(n) === 1).every((n) => kills[n] !== undefined)}>
          Crash rack 2
        </Button>
        <Button size="sm" variant="outline" onClick={() => dispatch({ type: "killBlock" })}>
          {ec ? `Crash 4 of group ${block.id + 1}` : `Crash all of block ${block.id + 1}`}
        </Button>
        <span className="ml-auto flex gap-1">
          <Button size="icon-sm" variant="outline" aria-label={running ? "Pause" : "Play"} disabled={!anyKills} onClick={() => dispatch({ type: "run", on: !running })}>
            {running ? <Pause aria-hidden /> : <Play aria-hidden />}
          </Button>
          <Button size="icon-sm" variant="outline" aria-label="Skip ahead 5 minutes" disabled={!anyKills} onClick={() => dispatch({ type: "skip", seconds: 5 * 60 })}>
            <FastForward aria-hidden />
          </Button>
          <Button size="icon-sm" variant="ghost" aria-label="Reset failures" onClick={() => dispatch({ type: "reset" })}>
            <RotateCcw aria-hidden />
          </Button>
        </span>
      </div>
    </>
  );

  return (
    <SimFrame
      ref={simRef}
      label="HDFS cluster"
      meta={<>t = {fmtTime(snap.now)}</>}
      controls={controls}
      footnote={
        <>
          {TIME_SCALE}× real time; dead after {DEAD_AFTER_S / 60} min silent (HDFS defaults). Sizes, {COPY_MB_PER_S} MB/s copies and repair timing are illustrative.
        </>
      }
    >
      <div className="mt-2 rounded-lg border border-flow-primary/40 bg-flow-primary/5 px-2 py-1 text-xs leading-4">
        <span className="font-medium">NameNode</span> · <span className="font-mono">/logs/clicks.log</span> · {fmtMB(config.fileMB)} → {snap.blocks.length} {noun}
        {snap.blocks.length === 1 ? "" : "s"} · {info.namespaceObjects} objects
        <span className="block text-muted-foreground">
          {snap.underReplicated > 0
            ? `${snap.underReplicated} ${noun}${snap.underReplicated === 1 ? "" : "s"} under-replicated: repairing`
            : snap.atRisk > 0
              ? `Thinks all is well: waiting for heartbeats to time out`
              : "All copies accounted for"}
        </span>
      </div>

      <div className="mt-1.5 grid grid-cols-3 gap-1.5">
        {Array.from({ length: RACKS }, (_, rack) => (
          <div key={rack} className="space-y-1">
            <p className="text-center font-mono text-[0.65rem] leading-3 text-muted-foreground">Rack {rack + 1}</p>
            {NODES.filter((n) => rackOf(n) === rack).map((node) => (
              <NodeTile
                key={node}
                node={node}
                view={snap.nodes[node]}
                crashed={kills[node] !== undefined && kills[node] <= snap.now}
                units={unitsOn(node)}
                selected={block.id}
                ec={ec}
                onKill={() => dispatch({ type: "kill", nodes: [node] })}
              />
            ))}
          </div>
        ))}
      </div>

      <div className="mt-1.5 space-y-1">
        <div className="flex flex-wrap items-center gap-1">
          <span className="flex items-center gap-1" role="group" aria-label={`Pick a ${noun}`}>
            <Button size="icon-xs" variant="outline" aria-label={`Previous ${noun}`} disabled={block.id === 0} onClick={() => dispatch({ type: "select", id: block.id - 1 })}>
              <ChevronLeft aria-hidden />
            </Button>
            <span className={cn("flex items-center gap-1 font-mono text-xs", block.lost && "text-flow-failure line-through")}>
              <span aria-hidden className="size-2.5 rounded-[2px]" style={{ backgroundColor: entityColour(block.id) }} />
              {noun} {block.id + 1}/{snap.blocks.length}
            </span>
            <Button size="icon-xs" variant="outline" aria-label={`Next ${noun}`} disabled={block.id >= snap.blocks.length - 1} onClick={() => dispatch({ type: "select", id: block.id + 1 })}>
              <ChevronRight aria-hidden />
            </Button>
          </span>
          <span className="ml-auto flex gap-1" role="group" aria-label="Show path">
            {(["write", "read"] as const).map((view) => (
              <Button key={view} size="xs" variant={state.view === view ? "secondary" : "ghost"} aria-pressed={state.view === view} onClick={() => dispatch({ type: "view", view })}>
                {view === "write" ? "Write path" : "Read path"}
              </Button>
            ))}
          </span>
        </div>
        <div className="min-h-12" aria-live="polite">
          <PathLine config={config} block={block} reader={reader} />
        </div>
      </div>

      <dl className="mt-1.5 grid grid-cols-3 gap-1">
        <Stat label="Raw storage" value={`${fmtMB(info.rawMB)} · ${info.overhead.toFixed(2)}×`} />
        <Stat label="Survives" value={`${info.nodeFailures} nodes · ${info.rackFailures} rack`} />
        <Stat label="Repair reads" value={fmtMB(snap.repairMB)} tone={snap.repairMB ? "side" : undefined} />
        <Stat label="NameNode: short" value={snap.underReplicated} tone={snap.underReplicated ? "side" : undefined} />
        <Stat label="Actually short" value={snap.atRisk} tone={snap.atRisk ? "side" : undefined} />
        <Stat label={`Lost ${noun}s`} value={snap.lost} tone={snap.lost ? "failure" : "success"} />
      </dl>
      <p className="mt-1.5 truncate text-xs leading-4 text-muted-foreground" aria-live="polite">
        {lastEvent ? <><span className="font-mono">{fmtTime(lastEvent.t)}</span> · {lastEvent.text}</> : "Click a DataNode to crash it."}
      </p>
    </SimFrame>
  );
}
