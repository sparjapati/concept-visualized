"use client";

import { useMemo, useState } from "react";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColourOf } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { remapOnRemoval } from "@/lib/sim/load-balancing";

const SERVERS = ["api-1", "api-2", "api-3", "api-4"];
const REMOVED = "api-4";
/** Keys drawn as tiles; the percentage is over the larger sample. */
const SHOWN = 48;
const SAMPLE = 2000;
const KEYS = Array.from({ length: SAMPLE }, (_, i) => `client-${i}`);

type Method = "mod-n" | "ring";

/** api-4 leaves: which clients now land on a different backend? */
export function RemapOnRemoval() {
  const [method, setMethod] = useState<Method>("ring");
  const remap = useMemo(() => remapOnRemoval(KEYS, SERVERS, REMOVED, method), [method]);
  const moved = new Set(remap.moved);
  const pct = Math.round((100 * remap.moved.length) / SAMPLE);

  return (
    <SimFrame
      label={`${REMOVED} leaves the fleet`}
      meta={`${pct}% of ${SAMPLE.toLocaleString("en-US")} clients move`}
      controls={
        <OptionPicker
          label="Hashing"
          options={[
            { value: "mod-n", label: "hash mod N" },
            { value: "ring", label: "Ring hash" },
          ]}
          value={method}
          onChange={setMethod}
        />
      }
      footnote={`Each tile is a client, coloured by the backend it lands on now; a ring marks one that moved. Only ${REMOVED}’s clients had to move.`}
    >
      <ul
        className="mt-3 grid grid-cols-12 gap-1"
        aria-label={`${remap.moved.length} of ${SAMPLE} clients moved, ${pct}%, using ${method === "ring" ? "ring hash" : "hash mod N"}`}
      >
        {KEYS.slice(0, SHOWN).map((key) => (
          <li
            key={key}
            title={`${key}: ${remap.before[key]} → ${remap.after[key]}`}
            className="aspect-square rounded-[3px] transition-colors duration-300 motion-reduce:transition-none"
            style={{
              backgroundColor: entityColourOf(SERVERS, remap.after[key]),
              outline: moved.has(key) ? "2px solid var(--foreground)" : undefined,
              outlineOffset: moved.has(key) ? "-2px" : undefined,
            }}
          />
        ))}
      </ul>
      <Legend
        className="mt-2"
        items={[
          ...SERVERS.slice(0, 3).map((s) => ({ label: s, colour: entityColourOf(SERVERS, s), shape: "square" as const })),
          { label: "moved", colour: "var(--foreground)", shape: "ring" as const },
        ]}
      />
    </SimFrame>
  );
}
