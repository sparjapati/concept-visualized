"use client";

import { useState } from "react";
import { Slider } from "@/components/ui/slider";
import { singleValue } from "@/components/ui/slider-value";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { fleetLoad, staleness } from "@/lib/sim/ride-hailing";

const INTERVALS = ["1", "2", "4", "8", "15"] as const;
type Interval = (typeof INTERVALS)[number];
const SPEEDS = ["15", "30", "60"] as const;
type Speed = (typeof SPEEDS)[number];
const UPDATE_BYTES = 100;

const compact = (n: number) =>
  n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)} k` : n.toFixed(0);

/** The trade between how often drivers report and how stale the index is. */
export function LocationLoadPanel() {
  const [drivers, setDrivers] = useState(1_000_000);
  const [interval, setReportEvery] = useState<Interval>("4");
  const [speed, setSpeed] = useState<Speed>("30");
  const r = Number(interval);
  const load = fleetLoad(drivers, r, UPDATE_BYTES);
  const st = staleness(r, Number(speed));
  const tiles = [
    { k: "Index writes", v: `${compact(load.writesPerSec)}/s` },
    { k: "Ingress", v: `${((load.writesPerSec * UPDATE_BYTES) / 1e6).toFixed(1)} MB/s` },
    { k: "Avg drift", v: `${Math.round(st.avgM)} m` },
    { k: "Max drift", v: `${Math.round(st.maxM)} m` },
  ];
  return (
    <SimFrame label="Report interval vs staleness"
      controls={<>
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span id="rh-drivers" className="font-medium">Online drivers</span>
            <span className="font-mono tabular-nums">{compact(drivers)}</span>
          </div>
          <Slider aria-labelledby="rh-drivers" min={100_000} max={3_000_000} step={100_000} value={drivers}
            onValueChange={(v) => setDrivers(singleValue(v))} />
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <OptionPicker label="Report every" value={interval} options={INTERVALS.map((v) => ({ value: v, label: `${v} s` }))} onChange={setReportEvery} />
          <OptionPicker label="Driving speed" value={speed} options={SPEEDS.map((v) => ({ value: v, label: `${v} km/h` }))} onChange={setSpeed} />
        </div>
      </>}
      footnote={<>
        writes/s = drivers ÷ interval; drift = speed × time since the last report (up to one interval, half on average).
        {" "}{UPDATE_BYTES} bytes per update is illustrative.
      </>}>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.k} className="rounded-lg bg-muted/60 px-2 py-1.5">
            <dt className="text-xs text-muted-foreground">{t.k}</dt>
            <dd className="font-mono text-sm tabular-nums">{t.v}</dd>
          </div>
        ))}
      </dl>
    </SimFrame>
  );
}
