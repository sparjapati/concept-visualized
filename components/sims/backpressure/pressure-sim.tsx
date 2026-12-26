"use client";

import { Button } from "@/components/ui/button";
import { SimFrame } from "@/components/viz/sim-frame";
import { OptionPicker } from "@/components/viz/option-picker";
import { createSimStore } from "@/components/viz/sim-store";
import { initial, simulate, type Pressure } from "@/lib/sim/backpressure";

const store = createSimStore("Pressure", (s: Pressure, patch: Partial<Pressure>) => ({ ...s, ...patch }), () => initial);
export const PressureProvider = store.Provider;
export const ShowPressure = store.ShowMe;

export function PressureSim() {
  const { state: s, dispatch, simRef } = store.useSim();
  const frames = simulate(s);
  const f = frames[s.second];
  return (
    <SimFrame ref={simRef} label="Burst replay" meta={<>t = {s.second}s</>}
      controls={<>
        <label className="block text-sm">Inspect second {s.second}
          <input className="block w-full accent-flow-primary" type="range" min={0} max={40} value={s.second}
            onChange={e => dispatch({ second: Number(e.target.value) })} />
        </label>
        <OptionPicker label="When demand exceeds capacity" value={s.policy} onChange={policy => dispatch({ policy })}
          options={[{ value: "buffer", label: "Queue all" }, { value: "pause", label: "Pause source" }, { value: "shed", label: "Reject excess" }] as const} />
        <OptionPicker label="Waiting slots" value={String(s.slots)} disabled={s.policy === "buffer"}
          onChange={v => dispatch({ slots: Number(v) })} options={["0", "40", "100"].map(value => ({ value, label: value }))} />
        <label className="block text-sm"><input type="checkbox" checked={s.slow} onChange={e => dispatch({ slow: e.target.checked })} /> Halve consumer speed from 5s to 15s</label>
        <Button size="sm" variant="outline" onClick={() => dispatch(initial)}>Reset</Button>
      </>}
      footnote="One-second batches, oldest first. Bars show waiting jobs after each batch. The source can retain all paused jobs in this example.">
      <div className="mt-4 space-y-3 text-sm">
        <div className="flex gap-3 text-xs"><span className="text-flow-primary">■ Queue</span><span className="text-flow-side">■ Upstream</span></div>
        <div className="flex h-28 gap-px border-b" aria-hidden>
          {frames.map((r, i) => <div key={i} className={"flex flex-1 flex-col justify-end " + (i === s.second ? "ring-1 ring-foreground" : "")}>
            <div className="bg-flow-side" style={{ height: r.upstream / 3.5 + "%" }} />
            <div className="bg-flow-primary" style={{ height: r.queue / 3.5 + "%" }} />
          </div>)}
        </div>
        <div aria-live="polite" className="space-y-2">
          <p>{f.offered} new · {f.admitted} admitted · {f.processed} completed</p>
          <div className="rounded-xl bg-muted p-3">
            <p>{f.queue} queued · {f.upstream} upstream</p>
            <p>Queue drain time at current speed · {f.queue / f.rate}s</p>
            <p className={f.rejected ? "text-flow-failure" : ""}>{f.rejected} rejected this second</p>
          </div>
          <p>So far · {f.totalProcessed} completed · {f.totalRejected} rejected</p>
        </div>
      </div>
    </SimFrame>
  );
}
