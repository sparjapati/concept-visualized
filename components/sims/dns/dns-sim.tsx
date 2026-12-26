"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { createSimStore } from "@/components/viz/sim-store";
import { addresses, destination, dnsReducer, initialDns, remainingOld } from "@/lib/sim/dns";

const store = createSimStore("Dns", dnsReducer, initialDns);
export const DnsProvider = store.Provider;
export const ShowDns = store.ShowMe;

const servers = [
  ["Root", "Ask the .com servers"],
  [".com", "Ask the example.com servers"],
  ["example.com", "Return the A record"],
];

export function DnsSim() {
  const { state: s, dispatch, simRef } = store.useSim();
  const entry = s.cache[s.region]!;
  const left = entry.expires - s.now;
  const failed = s.usDown && s.answer === "US";
  const hit = !s.hops.length;

  return (
    <SimFrame ref={simRef} label="DNS lookup" meta={<>t = {s.now}s</>}
      controls={<>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => dispatch({ type: "query", after: 0 })}>Query again</Button>
          <Button size="sm" variant="outline" onClick={() => dispatch({ type: "query", after: 10 })}>+10s & query</Button>
          <Button size="sm" variant="outline" onClick={() => dispatch({ type: "query", after: left })}>Skip to expiry</Button>
        </div>
        <div className="flex flex-wrap gap-4">
          <OptionPicker label="Resolver region" value={s.region}
            options={[{ value: "US", label: "US" }, { value: "EU", label: "EU" }] as const}
            onChange={region => dispatch({ type: "region", region })} />
          <OptionPicker label="TTL on next fill" value={String(s.ttl)}
            options={["10", "60", "300"].map(value => ({ value, label: value + "s" }))}
            onChange={value => dispatch({ type: "ttl", ttl: Number(value) })} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => dispatch({ type: "toggle" })}>
            {s.usDown ? "Restore US" : "Take US offline"} & query
          </Button>
          <Button size="sm" variant="ghost" onClick={() => dispatch({ type: "preset", name: "cold" })}>Reset</Button>
        </div>
      </>}
      footnote="Illustrative timings. Each resolver caches referrals for 600s. Region changes and expiry trigger a lookup. Health detection is instant here.">
      <div className="mt-4 space-y-3 text-sm" aria-live="polite">
        <div className="flex flex-wrap justify-between gap-1">
          <code>api.example.com A</code>
          <span className="font-medium text-flow-primary">{s.region} resolver · {hit ? "hit" : "miss"}</span>
        </div>
        <ol className="space-y-1 border-l pl-3">
          {servers.map(([name, detail]) => {
            const index = s.hops.indexOf(name);
            return <li key={name} className={index < 0 ? "text-muted-foreground" : "text-flow-primary"}>
              <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2">
                <div><strong>{name}</strong><p className="text-xs">{detail}</p></div>
                <span className="font-mono text-xs">{index < 0 ? "Skipped" : "Query " + (index + 1)}</span>
              </div>
            </li>;
          })}
        </ol>
        <div className="rounded-xl border p-3">
          <div className="flex flex-wrap justify-between gap-1 font-mono">
            <strong>{addresses[s.answer]} · {s.answer}</strong><span>{left}s left</span>
          </div>
          <div className="my-2 h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-flow-primary" style={{ width: (100 * left / entry.ttl) + "%" }} />
          </div>
          <p className={failed ? "text-flow-failure" : "text-flow-success"}>
            {failed ? "DNS succeeded. The US connection fails." : "Connection succeeds."}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">US {s.usDown ? "offline" : "online"} · A fresh answer would point to {destination(s)}.</p>
        </div>
      </div>
    </SimFrame>
  );
}

export function FailoverSim() {
  const [elapsed, setElapsed] = useState(30);
  const [delay, setDelay] = useState(10);
  return (
    <SimFrame label="Traffic after a US outage" meta={<>+{elapsed}s</>}>
      <div className="mt-4 space-y-4 text-sm">
        <OptionPicker label="Health check detection time" value={String(delay)}
          options={["0", "10", "60"].map(value => ({ value, label: value + "s" }))}
          onChange={value => setDelay(Number(value))} />
        <label className="block">Seconds since failure · {elapsed}
          <input className="mt-2 block w-full accent-flow-primary" type="range" min={0} max={360}
            value={elapsed} onChange={e => setElapsed(Number(e.target.value))} />
        </label>
        {[30, 60, 300].map(ttl => {
          const old = remainingOld(ttl, elapsed, delay);
          return <div key={ttl}>
            <div className="flex flex-wrap justify-between gap-1"><strong>TTL {ttl}s</strong><span>{old}% US · {100 - old}% EU</span></div>
            <div className="mt-1 h-3 overflow-hidden rounded-full bg-flow-success">
              <div className="h-full bg-flow-failure" style={{ width: old + "%" }} />
            </div>
          </div>;
        })}
        <p className="text-xs text-muted-foreground">Red goes to the failed US endpoint. Green reaches Europe. Each resolver gets equal traffic and refreshes on expiry. Refresh times are evenly spread across each TTL. Percentages are rounded.</p>
      </div>
    </SimFrame>
  );
}
