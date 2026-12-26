"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { createSimStore } from "@/components/viz/sim-store";
import { capacity, defaults, simulate, tick, type Scaling } from "@/lib/sim/scaling";

const initial = { ...defaults, index: 4 };
type State = Scaling & { index: number };
const store = createSimStore("Scaling", (s: State, patch: Partial<State>) => ({ ...s, ...patch }), () => initial);
export const ScalingProvider = store.Provider;
export const ShowScaling = store.ShowMe;
const seconds = (values: number[]) => values.map(v => ({ value: String(v), label: v + "s" }));

export function ScalingSim() {
  const { state, dispatch, simRef } = store.useSim();
  const { frames, missed, instanceSeconds } = simulate(state);
  const f = frames[state.index];
  return (
    <SimFrame ref={simRef} label="Traffic replay" meta={<>t = {f.time}s</>}
      controls={<>
        <OptionPicker label="Scaling policy" value={state.policy}
          options={[{ value: "fixed", label: "Fixed" }, { value: "reactive", label: "Reactive" }, { value: "predictive", label: "Predictive" }] as const}
          onChange={policy => dispatch({ policy })} />
        <div className="flex flex-wrap gap-4">
          <OptionPicker label="Startup" value={String(state.startup)} options={seconds([0, 20, 40])}
            onChange={v => dispatch({ startup: Number(v) })} />
          <OptionPicker label="Scale-in delay" value={String(state.hold)} options={seconds([0, 30, 60])}
            onChange={v => dispatch({ hold: Number(v) })} />
        </div>
        <div className="space-y-2 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={state.surprise}
            onChange={e => dispatch({ surprise: e.target.checked })} />Unexpected spike at 60s</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={state.limit === 600}
            onChange={e => dispatch({ limit: e.target.checked ? 600 : 1600 })} />Limit database to 600 requests/s</label>
        </div>
        <Button variant="outline" size="sm" onClick={() => dispatch(initial)}>Reset</Button>
      </>}
      footnote="Illustrative 200s run. Each server handles 200 requests/s. Excess requests fail immediately. Instance time includes startup.">
      <div className="mt-3 space-y-3 text-sm">
        <div className="flex gap-4 text-xs">
          <span className="text-flow-primary">■ Served</span><span className="text-flow-failure">■ Missed</span><span>━ Capacity</span>
        </div>
        <div aria-hidden className="flex h-32 gap-1 border-b">
          {frames.map((row, i) => (
            <div key={row.time} className={"relative flex flex-1 flex-col justify-end " + (i === state.index ? "bg-muted ring-1 ring-foreground" : "")}>
              <div className="bg-flow-failure" style={{ height: (row.demand - row.served) / 16 + "%" }} />
              <div className="bg-flow-primary" style={{ height: row.served / 16 + "%" }} />
              <span className="absolute inset-x-0 h-0.5 bg-foreground" style={{ bottom: row.available / 16 + "%" }} />
            </div>
          ))}
        </div>
        <label className="block text-xs">Inspect interval · {f.time}–{f.time + tick}s
          <input type="range" min={0} max={frames.length - 1} value={state.index} className="mt-1 block w-full accent-flow-primary"
            onChange={e => dispatch({ index: Number(e.target.value) })} />
        </label>
        <div aria-live="polite" className="space-y-2">
          <div className="flex gap-1">
            {Array.from({ length: 8 }, (_, i) => <span aria-hidden key={i} className={"h-3 flex-1 rounded-sm " +
              (i < f.ready ? "bg-flow-success" : i < f.ready + f.pending ? "bg-flow-side" : "bg-muted")} />)}
          </div>
          <p>{f.ready} ready · {f.pending} starting · {f.target} target</p>
          <p>{f.served} of {f.demand}/s served · capacity {f.available}/s</p>
          <div className="rounded-lg bg-muted p-3">
            <p className="text-xs text-muted-foreground">Whole run</p>
            <strong>{missed.toLocaleString("en-US")} missed</strong> · {instanceSeconds.toLocaleString("en-US")} instance-seconds
          </div>
        </div>
      </div>
    </SimFrame>
  );
}

export function FleetSim() {
  const [hosts, setHosts] = useState(2);
  const [size, setSize] = useState(2);
  const [fail, setFail] = useState(false);
  const [limit, setLimit] = useState(false);
  const raw = capacity(hosts, size, Infinity, fail);
  const served = limit ? Math.min(raw, 600) : raw;
  return (
    <SimFrame label="Build a fleet" meta={hosts * size + " CPU units"}
      footnote="Illustrative CPU-bound service. One unit adds 200 requests/s, with ideal balancing and no coordination overhead.">
      <div className="mt-4 space-y-4 text-sm">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {Array.from({ length: hosts }, (_, i) => (
            <div key={i} className="rounded-lg border p-3 text-center">
              <p>Host {i + 1}</p>
              <div className="my-2 flex gap-1">
                {Array.from({ length: size }, (_, j) => <span key={j} className={"h-5 flex-1 rounded-sm " + (fail && !i ? "bg-flow-failure" : "bg-flow-primary")} />)}
              </div>
              <p>{fail && !i ? "Offline" : size * 200 + "/s"}</p>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-5">
          {[{ label: "Hosts", value: hosts, set: setHosts }, { label: "CPU units per host", value: size, set: setSize }].map(o =>
            <OptionPicker key={o.label} label={o.label} value={String(o.value)}
              options={["1", "2", "4"].map(value => ({ value, label: value }))}
              onChange={v => o.set(Number(v))} />)}
        </div>
        <label className="block"><input type="checkbox" checked={fail} onChange={e => setFail(e.target.checked)} /> Take host 1 offline</label>
        <label className="block"><input type="checkbox" checked={limit} onChange={e => setLimit(e.target.checked)} /> Cap storage at 600 requests/s</label>
        <p aria-live="polite"><strong>Usable capacity · {served}/s</strong> {served < raw && "· storage bottleneck"}</p>
      </div>
    </SimFrame>
  );
}
