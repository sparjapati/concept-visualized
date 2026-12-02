"use client";

import { useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { connectionLoads } from "@/lib/sim/load-balancing";
import { Bar } from "./bar";

/** Eight long-lived connections: one busy client (a gRPC channel, a chatty WebSocket) and seven quiet ones. */
const RATES = [40, 2, 2, 2, 2, 2, 2, 2];
const BACKENDS = 4;
type Mode = "per-connection" | "per-request";

/** Long-lived connections balanced per connection (they then stay put) or per request. */
export function ConnectionBalance() {
  const [mode, setMode] = useState<Mode>("per-connection");
  const loads = connectionLoads(RATES, BACKENDS, mode);
  const max = Math.max(...connectionLoads(RATES, BACKENDS, "per-connection"));

  return (
    <SimFrame
      label="8 long-lived connections, 4 backends"
      meta="requests/s per backend"
      controls={
        <OptionPicker
          label="Balance"
          options={[
            { value: "per-connection", label: "Per connection" },
            { value: "per-request", label: "Per request" },
          ]}
          value={mode}
          onChange={setMode}
        />
      }
      footnote={`One connection carries ${RATES[0]} requests/s, the other seven ${RATES[1]} each. Per connection, every backend holds two connections, perfectly “balanced”.`}
    >
      <div className="mt-3 space-y-2" aria-live="polite">
        {loads.map((load, i) => (
          <Bar key={i} label={`api-${i + 1}`} value={load} max={max} display={`${load}/s`} colour={entityColour(i)} />
        ))}
      </div>
    </SimFrame>
  );
}
