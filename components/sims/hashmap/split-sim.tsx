"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { indexFor, spread, splitBit, stringHash } from "@/lib/sim/hashmap";
import { cn } from "@/lib/utils";

const KEYS = ["apple", "plum", "pear", "cherry", "banana", "kiwi", "lemon", "fig"];
const CAPACITIES = ["16", "32", "64"] as const;
const SHOWN_BITS = 8;

/** One key's spread hash in binary: the bits the old table masks, and the one new bit a doubled table reads. */
export function SplitSim() {
  const [key, setKey] = useState("pear");
  const [cap, setCap] = useState<(typeof CAPACITIES)[number]>("16");
  const oldCap = Number(cap);
  const s = spread(stringHash(key));
  const oldIndex = indexFor(s, oldCap);
  const bit = splitBit(s, oldCap);
  const newIndex = indexFor(s, oldCap * 2);
  const testPos = Math.log2(oldCap);
  const bits = Array.from({ length: SHOWN_BITS }, (_, i) => SHOWN_BITS - 1 - i);

  return (
    <SimFrame
      label="Why doubling is cheap"
      meta={`${oldCap} → ${oldCap * 2} buckets`}
      controls={
        <>
          <OptionPicker label="Key" options={KEYS.map((k) => ({ value: k, label: k }))} value={key} onChange={setKey} />
          <OptionPicker label="Table size before the resize" options={CAPACITIES.map((c) => ({ value: c, label: `${c} buckets` }))} value={cap} onChange={setCap} />
        </>
      }
      footnote="Only the lowest 8 bits of the spread hash are shown; the buckets of tables this small never read more."
    >
      <div className="mt-3 flex gap-1" role="img" aria-label={`Lowest ${SHOWN_BITS} bits of the spread hash of ${key}`}>
        {bits.map((pos) => {
          const isIndex = pos < testPos;
          const isTest = pos === testPos;
          return (
            <div key={pos} className="flex-1 text-center">
              <div
                className={cn(
                  "rounded-md border py-1.5 font-mono text-sm",
                  isIndex && "border-flow-primary/50 bg-flow-primary/10",
                  isTest && "border-flow-side bg-flow-side/20 font-semibold",
                )}
              >
                {(s >>> pos) & 1}
              </div>
              <div className="mt-0.5 font-mono text-[9px] text-muted-foreground">{pos}</div>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        <span className="mr-1 inline-block size-2.5 rounded-[3px] bg-flow-primary/40 align-middle" aria-hidden /> the {testPos} bits the old mask keeps
        <span className="mr-1 ml-3 inline-block size-2.5 rounded-[3px] bg-flow-side/60 align-middle" aria-hidden /> the one new bit (spread &amp; {oldCap})
      </p>
      <p className="mt-3 min-h-[4.5rem] text-sm leading-5 text-pretty" aria-live="polite">
        “{key}” sits in bucket <strong>{oldIndex}</strong> of {oldCap}. The new bit is <strong>{bit}</strong>, so after doubling it is in bucket{" "}
        <strong>{newIndex}</strong>
        {bit === 0 ? ": it stays put (the lo list)." : `: it moves up by ${oldCap} (the hi list).`} No hash is recomputed, one bit decides.
      </p>
    </SimFrame>
  );
}
