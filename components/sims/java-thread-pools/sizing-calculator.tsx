"use client";

import { useState } from "react";
import { SimFrame } from "@/components/viz/sim-frame";
import { SliderRow } from "@/components/sims/tomcat-threading/slider-row";
import { goetzThreads, littlesLaw } from "@/lib/sim/java-thread-pools";

const CPUS = [2, 4, 8, 16, 32] as const;
const UTIL = [0.5, 0.75, 1] as const;
const WAIT = [0, 10, 40, 90, 190, 490] as const;
const COMPUTE = [5, 10, 20, 50] as const;
const RATE = [20, 50, 100, 200, 500, 1000] as const;
const TIME = [10, 50, 100, 200, 500, 1000] as const;

const round = (n: number) => (n >= 10 ? Math.round(n).toString() : n.toFixed(1));

/** Goetz's sizing formula and Little's law, side by side, with illustrative inputs. */
export function SizingCalculator() {
  const [cpu, setCpu] = useState(2);
  const [util, setUtil] = useState(2);
  const [wait, setWait] = useState(3);
  const [compute, setCompute] = useState(1);
  const [rate, setRate] = useState(3);
  const [time, setTime] = useState(2);

  const threads = goetzThreads(CPUS[cpu], UTIL[util], WAIT[wait], COMPUTE[compute]);
  const inFlight = littlesLaw(RATE[rate], TIME[time] / 1000);

  return (
    <SimFrame label="Sizing calculator" footnote="Illustrative inputs. Measure W and C under real load (a profiler or per-call timings); the formula gives a starting point to load-test, not an answer.">
      <div className="mt-3 grid gap-5 md:grid-cols-2">
        <div className="space-y-2">
          <p className="text-sm font-medium">Goetz: threads to keep the CPUs busy</p>
          <SliderRow label="Cores" options={CPUS} index={cpu} onIndex={setCpu} format={String} />
          <SliderRow label="Target CPU" options={UTIL} index={util} onIndex={setUtil} format={(n) => `${n * 100}%`} />
          <SliderRow label="Wait (W)" options={WAIT} index={wait} onIndex={setWait} format={(n) => `${n} ms`} />
          <SliderRow label="Compute (C)" options={COMPUTE} index={compute} onIndex={setCompute} format={(n) => `${n} ms`} />
          <p className="rounded-lg bg-muted px-3 py-2 font-mono text-xs leading-5" aria-live="polite">
            {CPUS[cpu]} × {UTIL[util]} × (1 + {WAIT[wait]}/{COMPUTE[compute]}) ≈ <strong className="text-sm">{round(threads)}</strong> threads
          </p>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">Little’s law: tasks in flight</p>
          <SliderRow label="Arrivals" options={RATE} index={rate} onIndex={setRate} format={(n) => `${n} /s`} />
          <SliderRow label="Time each" options={TIME} index={time} onIndex={setTime} format={(n) => `${n} ms`} />
          <p className="rounded-lg bg-muted px-3 py-2 font-mono text-xs leading-5" aria-live="polite">
            L = {RATE[rate]}/s × {TIME[time] / 1000} s = <strong className="text-sm">{round(inFlight)}</strong> tasks at once
          </p>
          <p className="text-xs text-muted-foreground">
            Fewer threads than that and the rest wait in the queue; the queue then grows without limit if arrivals stay above what the
            threads can finish.
          </p>
        </div>
      </div>
    </SimFrame>
  );
}
