"use client";

import { useId, useRef, useState } from "react";
import { Check, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Legend } from "@/components/viz/legend";
import { clockwiseSweep } from "@/components/viz/polar";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { clockwiseNodes, createRing, hash, preferenceWalk, type VirtualNode } from "@/lib/sim/hash-ring";
import { VIEW, angleOf, arcPath, colourOf, point } from "./geometry";
import { RingArcs } from "./ring-arcs";

const RING = createRing(["N1", "N2", "N3", "N4"], 4);
const REPLICAS = 3;
/** Keys whose clockwise walk passes several vnodes of one machine, plus one that doesn't. */
const SAMPLE_KEYS = ["user:7", "cart:19", "user:42"];

const RING_R = 140;
const WALK_R = 112;

/** Walks clockwise from a key to pick R replicas, with and without skipping vnodes of machines already chosen. */
export function ReplicaWalk() {
  const [sampleKey, setSampleKey] = useState(SAMPLE_KEYS[0]);
  const [dedupe, setDedupe] = useState(true);
  const frameRef = useRef<HTMLDivElement>(null);
  const switchId = useId();

  const visited = dedupe
    ? preferenceWalk(RING, sampleKey, REPLICAS).visited
    : clockwiseNodes(RING, sampleKey, REPLICAS);
  const player = useStepPlayer(visited.length, { sequence: `${sampleKey}|${dedupe}`, target: frameRef });
  const shown = visited.slice(0, player.step);

  // A vnode holds a copy the first time its machine is reached (every vnode, without dedupe).
  const copyNumber = new Map<VirtualNode, number>();
  const seen = new Set<string>();
  for (const node of visited) {
    if (!dedupe || !seen.has(node.server)) copyNumber.set(node, copyNumber.size + 1);
    seen.add(node.server);
  }
  const copies = visited.filter((n) => copyNumber.has(n)).map((n) => n.server);
  const machines = new Set(copies).size;

  const keyAngle = angleOf(hash(sampleKey));
  const sweep = shown.length > 0 ? clockwiseSweep(keyAngle, angleOf(shown[shown.length - 1].position)) : 0;
  const [kx, ky] = point(WALK_R, keyAngle);
  const [lx, ly] = point(WALK_R - 24, keyAngle);

  const controls = (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Key to replicate">
          {SAMPLE_KEYS.map((k) => (
            <Button
              key={k}
              size="sm"
              variant={k === sampleKey ? "secondary" : "ghost"}
              aria-pressed={k === sampleKey}
              onClick={() => setSampleKey(k)}
              className="font-mono"
            >
              {k}
            </Button>
          ))}
        </div>
        <label htmlFor={switchId} className="flex items-center gap-2 text-sm">
          <Switch id={switchId} checked={dedupe} onCheckedChange={setDedupe} />
          Skip machines already chosen
        </label>
      </div>
      <StepPlayer player={player} />
    </>
  );

  return (
    <SimFrame
      ref={frameRef}
      label="Preference list"
      meta={`R = ${REPLICAS}`}
      controls={controls}
      footnote="4 machines × 4 vnodes, walking clockwise from the key."
    >
      <div className="mt-2 grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,16rem)]">
        <svg
          viewBox={`0 0 ${VIEW} ${VIEW}`}
          className="mx-auto block w-full max-w-[340px]"
          role="img"
          aria-label={`Walking clockwise from ${sampleKey} to pick ${REPLICAS} replicas: ${copies.join(", ")}.`}
        >
          <RingArcs ring={RING} radius={RING_R} strokeWidth={8} opacity={0.3} />

          {sweep > 0.001 && (
            <path
              d={arcPath(WALK_R, keyAngle, keyAngle + sweep)}
              fill="none"
              className="stroke-foreground"
              strokeWidth={2}
              strokeDasharray="4 4"
            />
          )}
          <circle cx={kx} cy={ky} r={6} className="fill-foreground" />
          <text
            x={lx}
            y={ly}
            textAnchor="middle"
            dominantBaseline="central"
            className="fill-foreground font-mono text-[14px] font-semibold"
          >
            key
          </text>

          {RING.nodes.map((node) => {
            const [x, y] = point(RING_R, angleOf(node.position));
            const reached = shown.includes(node);
            const copy = reached && copyNumber.has(node);
            return (
              <g key={`node-${node.server}-${node.replica}`}>
                {reached && !copy ? (
                  <circle cx={x} cy={y} r={8} className="fill-card" stroke={colourOf(node.server)} strokeWidth={2.5} />
                ) : (
                  <circle
                    cx={x}
                    cy={y}
                    r={copy ? 10 : 7}
                    fill={colourOf(node.server)}
                    className="stroke-card"
                    strokeWidth={2}
                    opacity={copy ? 1 : 0.55}
                  />
                )}
                {copy && <circle cx={x} cy={y} r={15} fill="none" className="stroke-foreground" strokeWidth={1.5} />}
              </g>
            );
          })}
        </svg>

        <div className="space-y-3 text-sm">
          <ol className="space-y-1.5" aria-label="Clockwise walk">
            {visited.map((node, i) => (
              <WalkStep key={`${node.server}-${node.replica}`} node={node} index={i} copy={copyNumber.get(node)} reached={i < player.step} />
            ))}
          </ol>
          <WalkVerdict done={player.step === player.total} copies={copies} machines={machines} />
          <Legend
            items={[
              { label: "the key", colour: "var(--foreground)" },
              { label: "holds a copy", colour: "var(--foreground)", shape: "ring" },
              { label: "skipped vnode", colour: "var(--muted-foreground)", shape: "ring" },
            ]}
          />
        </div>
      </div>
    </SimFrame>
  );
}

function WalkStep({
  node,
  index,
  copy,
  reached,
}: {
  node: VirtualNode;
  index: number;
  copy: number | undefined;
  reached: boolean;
}) {
  return (
    <li className={`flex items-center gap-2 transition-opacity motion-reduce:transition-none ${reached ? "" : "opacity-30"}`}>
      <span className="w-12 text-muted-foreground">Step {index + 1}</span>
      <span
        aria-hidden
        className="size-2.5 rounded-full border-2"
        style={{ borderColor: colourOf(node.server), backgroundColor: copy ? colourOf(node.server) : "transparent" }}
      />
      <span className="font-mono font-medium">{node.server}</span>
      <span className={copy ? "text-foreground" : "text-muted-foreground"}>
        {copy ? `copy ${copy}` : "skip, already has a copy"}
      </span>
    </li>
  );
}

function WalkVerdict({ done, copies, machines }: { done: boolean; copies: string[]; machines: number }) {
  if (!done) {
    return <p className="rounded-lg bg-muted p-2.5 text-muted-foreground">Keep stepping to finish the walk.</p>;
  }
  if (machines === REPLICAS) {
    return (
      <p className="flex gap-2 rounded-lg bg-flow-success/10 p-2.5 text-flow-success">
        <Check aria-hidden className="mt-0.5 size-4 shrink-0" />
        {REPLICAS} copies on {machines} different machines.
      </p>
    );
  }
  return (
    <p className="flex gap-2 rounded-lg bg-flow-failure/10 p-2.5 text-flow-failure">
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      {machines === 1
        ? `All ${REPLICAS} copies on ${copies[0]}: lose that one machine and every copy is gone.`
        : `${REPLICAS} copies on only ${machines} machines: losing the wrong one takes out several copies at once.`}
    </p>
  );
}
