"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { createSimStore } from "@/components/viz/sim-store";
import { budget, detect, evaluate, initial, promote, update } from "@/lib/sim/availability";

const store = createSimStore("Availability", update, () => initial);
export const AvailabilityProvider = store.Provider;
export const ShowAvailability = store.ShowMe;

function Range({ label, value, max, min = 0, step = 1, unit, change }: {
  label: string; value: number; max: number; min?: number; step?: number; unit: string; change: (v: number) => void;
}) {
  return (
    <label className="block text-xs font-medium">
      {label} <span className="float-right font-mono">{value}{unit}</span>
      <input type="range" min={min} max={max} step={step} value={value}
        className="mt-1 block w-full accent-flow-primary" onChange={e => change(Number(e.target.value))} />
    </label>
  );
}

export function AvailabilitySim() {
  const { state: s, dispatch, simRef } = store.useSim();
  const { nodes, served, reduced, lost } = evaluate(s);
  const single = s.mode === "single";
  const dbDown = s.fault === "database";
  const stage = dbDown ? "Database unavailable" : s.fault === "none" ? "Normal routing"
    : s.time < detect ? "Detecting failure" : single || nodes[1].down ? "No survivor"
    : s.mode === "passive" && s.time < detect + promote ? "Promoting B" : "Routed to B";

  return (
    <SimFrame label="Failover lab" ref={simRef} meta={stage}
      controls={<>
        <OptionPicker label="Topology" value={s.mode} onChange={mode => dispatch({ mode })}
          options={[{ value: "single", label: "Single" }, { value: "passive", label: "Active-passive" }, { value: "active", label: "Active-active" }] as const} />
        <OptionPicker label="Fault at 0s" value={s.fault} onChange={fault => dispatch({ fault, time: 0 })}
          options={[{ value: "none", label: "None" }, { value: "node", label: "Server A" }, { value: "zone", label: "Zone 1" }, { value: "database", label: "Database" }] as const} />
        <Range label="Time since start" value={s.time} max={30} unit="s" change={time => dispatch({ time })} />
        <Range label="Incoming requests" value={s.load} min={100} max={1200} step={100} unit="/s" change={load => dispatch({ load })} />
        <div className="space-y-2 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" disabled={single} checked={!single && s.split}
            onChange={e => dispatch({ split: e.target.checked })} />Place B in zone 2</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={s.degrade}
            onChange={e => dispatch({ degrade: e.target.checked })} />Skip recommendations under load</label>
        </div>
        <Button size="sm" variant="outline" onClick={() => dispatch({ preset: "healthy" })}>Reset</Button>
      </>}
      footnote="Illustrative replay from 0s. Detection takes 4s, promotion another 6s. Each server handles 500 requests/s or 800 without recommendations.">
      <div className="mt-3 space-y-2 text-sm">
        <div className="rounded-lg bg-muted p-2 text-center">Load balancer · {s.load}/s</div>
        <div className={single ? "" : "grid grid-cols-2 gap-2"}>
          {nodes.slice(0, single ? 1 : 2).map((n, i) => (
            <div key={i} className="text-center">
              <div className="py-1 font-mono text-xs">↓ {n.incoming}/s</div>
              <div className={n.down ? "rounded-lg border border-flow-failure p-2 text-flow-failure" : "rounded-lg border p-2"}>
                <strong>{i ? "B" : "A"} · Zone {i && s.split ? 2 : 1}</strong>
                <p className="text-xs">{n.down ? "Offline" : !n.incoming ? "Standby" : n.served + "/s served"}</p>
              </div>
            </div>
          ))}
        </div>
        <div className={dbDown ? "rounded-lg border border-flow-failure p-2 text-center text-flow-failure" : "rounded-lg bg-muted p-2 text-center"}>
          Shared database · {dbDown ? "offline" : "online"}
        </div>
        <div aria-live="polite" className="space-y-1 pt-1">
          <div className="flex flex-wrap justify-between gap-1">
            <strong className="text-flow-success">{served}/s served</strong>
            <span className={served < s.load ? "text-flow-failure" : ""}>{s.load - served}/s failed</span>
          </div>
          <div className="flex h-2 overflow-hidden rounded-full bg-flow-failure">
            <div className="bg-flow-success" style={{ width: (served - reduced) / s.load * 100 + "%" }} />
            <div className="bg-flow-side" style={{ width: reduced / s.load * 100 + "%" }} />
          </div>
          <p className="text-xs">{lost.toLocaleString("en-US")} failed since 0s · {reduced}/s with reduced features</p>
        </div>
      </div>
    </SimFrame>
  );
}

export function BudgetSim() {
  const [target, setTarget] = useState("99.99");
  const [duration, setDuration] = useState(600);
  const [share, setShare] = useState(50);
  const { allowed, equivalent, used } = budget(Number(target), share, duration);
  return (
    <SimFrame label="30-day error budget" footnote="One incident, constant traffic and no other failures. Adjust the failed share to reflect which responses count as good.">
      <div className="mt-4 space-y-4 text-sm">
        <OptionPicker label="Availability target" value={target} onChange={setTarget}
          options={["99.9", "99.95", "99.99", "99.999"].map(value => ({ value, label: value + "%" }))} />
        <Range label="Incident duration" value={duration} max={3600} unit="s" change={setDuration} />
        <Range label="Failed requests" value={share} max={100} unit="%" change={setShare} />
        <div aria-live="polite">
          <strong className={used > 100 ? "text-flow-failure" : "text-flow-primary"}>{used.toFixed(1)}% of budget used</strong>
          <div className="my-2 h-3 overflow-hidden rounded-full bg-muted">
            <div className={used > 100 ? "h-full bg-flow-failure" : "h-full bg-flow-primary"} style={{ width: Math.min(100, used) + "%" }} />
          </div>
          <p>Equivalent full outage · {equivalent.toFixed(2)}s of {allowed.toFixed(2)}s allowed</p>
        </div>
      </div>
    </SimFrame>
  );
}
