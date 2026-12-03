"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { quorum } from "@/lib/sim/db-scaling";
import { cn } from "@/lib/utils";

const options = (max: number) => Array.from({ length: max }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));

/** N replicas, a write acknowledged by W of them and a read asking R: do they have to overlap? */
export function QuorumPicker() {
  const [n, setN] = useState(3);
  const [w, setW] = useState(2);
  const [r, setR] = useState(2);
  const W = Math.min(w, n);
  const R = Math.min(r, n);
  const q = quorum(n, W, R);

  return (
    <SimFrame
      label="Leaderless quorums"
      meta={`N=${n}, W=${W}, R=${R}`}
      controls={
        <>
          <OptionPicker label="N: replicas" options={[3, 4, 5].map((v) => ({ value: String(v), label: String(v) }))} value={String(n)} onChange={(v) => setN(Number(v))} />
          <OptionPicker label="W: write acks needed" options={options(n)} value={String(W)} onChange={(v) => setW(Number(v))} />
          <OptionPicker label="R: read responses needed" options={options(n)} value={String(R)} onChange={(v) => setR(Number(v))} />
        </>
      }
      footnote="The worst case: the write reached one end of the replicas and the read asked the other."
    >
      <ul className="mt-3 flex gap-2" aria-label="Replicas">
        {Array.from({ length: n }, (_, i) => {
          const wrote = q.written.includes(i);
          const asked = q.read.includes(i);
          return (
            <li
              key={i}
              className={cn(
                "flex-1 rounded-lg border p-2 text-center text-xs",
                wrote && asked && "border-2 border-flow-success bg-flow-success/10",
                wrote && !asked && "border-flow-primary/60 bg-flow-primary/10",
              )}
            >
              <p className="font-medium">r{i + 1}</p>
              <p className="font-mono text-[11px]">{wrote ? "v2" : "v1"}</p>
              <p className="text-[10px] text-muted-foreground">{asked ? "read asks" : " "}</p>
            </li>
          );
        })}
      </ul>
      <p
        className={cn(
          "mt-3 rounded-lg border px-2.5 py-2 text-sm text-pretty",
          q.guaranteed ? "border-flow-success/50 bg-flow-success/10" : "border-flow-failure/50 bg-flow-failure/10",
        )}
        aria-live="polite"
      >
        {q.guaranteed
          ? `W + R = ${W + R} > ${n}: at least ${q.overlap.length} replica${q.overlap.length === 1 ? "" : "s"} the read asks ${q.overlap.length === 1 ? "has" : "have"} v2, so it sees the latest acknowledged write.`
          : `W + R = ${W + R} ≤ ${n}: the read can miss every replica that has v2 and return v1.`}{" "}
        Writes survive {q.writesSurvive} replica{q.writesSurvive === 1 ? "" : "s"} down; reads survive {q.readsSurvive}.
      </p>
    </SimFrame>
  );
}
