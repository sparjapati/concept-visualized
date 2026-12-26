"use client";

import { Button } from "@/components/ui/button";
import { SimFrame } from "@/components/viz/sim-frame";
import { OptionPicker } from "@/components/viz/option-picker";
import { createSimStore } from "@/components/viz/sim-store";
import { initial, replay, type Discovery } from "@/lib/sim/discovery";

const store = createSimStore("Discovery", (s: Discovery, patch: Partial<Discovery>) => ({ ...s, ...patch }), () => initial);
export const DiscoveryProvider = store.Provider;
export const ShowDiscovery = store.ShowMe;

export function DiscoverySim() {
  const { state: s, dispatch, simRef } = store.useSim();
  const f = replay(s)[s.second];
  return (
    <SimFrame label="Endpoint changes" meta={<>t = {s.second}s</>} ref={simRef}
      controls={<>
        <label className="block text-sm">Inspect second {s.second}
          <input className="block w-full accent-flow-primary" type="range" min={0} max={30} value={s.second}
            onChange={e => dispatch({ second: Number(e.target.value) })} />
        </label>
        <OptionPicker label="Who receives updates?" value={s.strategy} onChange={strategy => dispatch({ strategy })}
          options={[{ value: "poll", label: "Client polls" }, { value: "watch", label: "Proxy watches" }] as const} />
        <div className="flex flex-wrap gap-4">
          <OptionPicker label="Lease expiry" value={String(s.lease)} onChange={v => dispatch({ lease: Number(v) })}
            options={["3", "6", "12"].map(value => ({ value, label: value + "s" }))} />
          <OptionPicker label="Poll interval" disabled={s.strategy === "watch"} value={String(s.poll)}
            onChange={v => dispatch({ poll: Number(v) })} options={["2", "5", "10"].map(value => ({ value, label: value + "s" }))} />
        </div>
        <label className="block text-sm"><input type="checkbox" checked={s.outage}
          onChange={e => dispatch({ outage: e.target.checked })} /> Block updates from 1s through 15s</label>
        <Button size="sm" variant="outline" onClick={() => dispatch(initial)}>Reset</Button>
      </>}
      footnote="Illustrative lease and refresh times. Twelve calls each second, split evenly across known endpoints. No retries or local health checks.">
      <div className="mt-3 space-y-3 text-sm">
        <p>B crashes at 1s. C joins at 4s.</p>
        {[f.live, f.registry, f.routes].map((ids, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="mr-auto">{["Live servers", "Registry", s.strategy === "poll" ? "Client cache" : "Proxy cache"][i]}</span>
            {["A", "B", "C"].map(id => (
              <span key={id} className={"rounded-lg border px-3 py-2 font-mono " +
                (!ids.includes(id) ? "text-muted-foreground" : f.live.includes(id) ? "border-flow-success text-flow-success" : "border-flow-failure text-flow-failure")}>
                {ids.includes(id) ? id : "–"}
              </span>
            ))}
          </div>
        ))}
        <div aria-live="polite" className="space-y-2 rounded-xl bg-muted p-3">
          <p>{f.isolated ? "Updates blocked" : "Updates connected"} · {f.routes.includes("B") && !f.live.includes("B") ? "B is stale" : "Routes reachable"}</p>
          <div className="flex gap-1" aria-hidden>{Array.from({ length: 12 }, (_, i) =>
            <span key={i} className={"h-4 flex-1 rounded-sm " + (i < f.errors ? "bg-flow-failure" : "bg-flow-success")} />)}</div>
          <strong>{f.errors} of 12 failed · {f.failed} total failures</strong>
        </div>
      </div>
    </SimFrame>
  );
}
