"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { cloneState, tokens } from "@/lib/sim/dev-random";
import { cn } from "@/lib/utils";

const SOURCE_STATE = 0x5eed;
const N = 3;

/** One VM image, cloned: do the two copies hand out the same "random" session tokens? */
export function CloneSim() {
  const [reseeded, setReseeded] = useState(false);
  const a = tokens(SOURCE_STATE, N);
  const b = tokens(cloneState(SOURCE_STATE, reseeded, 0xbeef), N);
  const same = a.every((t, i) => t === b[i]);
  return (
    <SimFrame
      label="Cloned VM, same RNG state"
      meta={same ? "tokens collide" : "tokens differ"}
      controls={
        <OptionPicker
          label="Clone reseeds its RNG on resume"
          options={[
            { value: "no", label: "No (old kernel or hypervisor)" },
            { value: "yes", label: "Yes (vmgenid, virtio-rng)" },
          ]}
          value={reseeded ? "yes" : "no"}
          onChange={(v) => setReseeded(v === "yes")}
        />
      }
      footnote="Snapshot a VM after it has seeded, restore it twice, and both copies resume from the same generator state."
    >
      <div className="mt-3 grid grid-cols-2 gap-3 font-mono text-xs">
        {[
          { name: "Original", list: a },
          { name: "Clone", list: b },
        ].map((vm) => (
          <div key={vm.name}>
            <p className="text-muted-foreground">{vm.name}: next session tokens</p>
            <ul className="mt-1 space-y-0.5">
              {vm.list.map((t, i) => (
                <li key={i} className={cn(a[i] === b[i] && "text-flow-failure")}>{t}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-3 text-sm text-pretty" aria-live="polite">
        {same ? "Two different users on two machines receive the same token. Anyone who sees one can use the other." : "Fresh entropy was mixed in on resume, so the streams diverge immediately."}
      </p>
    </SimFrame>
  );
}
