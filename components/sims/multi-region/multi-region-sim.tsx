"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColourOf } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { createSimStore } from "@/components/viz/sim-store";
import { evaluate, initial, lww, REGIONS, update, WRITES_PER_USER, type Region, type UserResult } from "@/lib/sim/multi-region";

const store = createSimStore("MultiRegion", update, () => initial);
export const MultiRegionProvider = store.Provider;
export const ShowMultiRegion = store.ShowMe;

const fmt = (n: number) => n.toLocaleString("en-US");

function RegionTag({ region }: { region: Region | null }) {
  if (!region) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="inline-flex items-center gap-1 font-mono text-xs">
      <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: entityColourOf(REGIONS, region) }} />
      {region}
    </span>
  );
}

const STATUS: Record<UserResult["status"], string> = {
  ok: "",
  rerouted: "text-flow-side",
  down: "text-flow-failure",
  blocked: "text-flow-failure",
};

function statusText(u: UserResult) {
  if (u.status === "down") return "No healthy DNS answer";
  if (u.status === "blocked") return "Blocked: EU data only in eu-west";
  if (u.status === "rerouted") return `Errors for ${u.outageS}s, then moved`;
  if (u.writeOutageS) return `Writes fail for ${u.writeOutageS}s`;
  return null;
}

export function MultiRegionSim() {
  const { state: s, dispatch, simRef } = store.useSim();
  const r = evaluate(s);
  const failed = s.failed !== "none";
  const { detectS, ttlS, promoteS } = r.timing;
  const total = detectS + ttlS + promoteS;
  const meta = !failed ? "All regions healthy" : `${s.failed} down`;

  return (
    <SimFrame label="Multi-region lab" ref={simRef} meta={meta}
      controls={<>
        <div className="grid grid-cols-2 gap-3">
          <OptionPicker label="DNS routing" value={s.routing} onChange={routing => dispatch({ routing })}
            options={[{ value: "latency", label: "Latency" }, { value: "geo", label: "Geo" }] as const} />
          <OptionPicker label="Writable regions" value={s.writers} onChange={writers => dispatch({ writers })}
            options={[{ value: "single", label: "One" }, { value: "multi", label: "All" }] as const} />
          <OptionPicker label="Cross-region replication" value={s.replication} onChange={replication => dispatch({ replication })}
            options={[{ value: "async", label: "Async" }, { value: "sync", label: "Sync" }] as const} />
          <OptionPicker label="Async lag" value={String(s.lagS)} disabled={s.replication === "sync"}
            onChange={v => dispatch({ lagS: Number(v) })} options={[{ value: "1", label: "1 s" }, { value: "10", label: "10 s" }]} />
        </div>
        <OptionPicker label="Fail a region" value={s.failed} onChange={f => dispatch({ failed: f })}
          options={[{ value: "none", label: "None" }, ...REGIONS.map(value => ({ value, label: value }))] as const} />
        {failed && (
          <div className="grid grid-cols-3 gap-2">
            <OptionPicker dropdown label="Check every" value={String(s.intervalS)} onChange={v => dispatch({ intervalS: Number(v) })}
              options={["10", "30"].map(value => ({ value, label: value + " s" }))} />
            <OptionPicker dropdown label="Failures" value={String(s.threshold)} onChange={v => dispatch({ threshold: Number(v) })}
              options={["1", "3", "5", "10"].map(value => ({ value, label: value }))} />
            <OptionPicker dropdown label="DNS TTL" value={String(s.ttlS)} onChange={v => dispatch({ ttlS: Number(v) })}
              options={["5", "60", "300"].map(value => ({ value, label: value + " s" }))} />
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={s.residency} onChange={e => dispatch({ residency: e.target.checked })} />
            EU data must stay in the EU
          </label>
          <Button size="sm" variant="outline" onClick={() => dispatch({ preset: "healthy" })}>Reset</Button>
        </div>
      </>}
      footnote={<>Illustrative RTTs, {WRITES_PER_USER} writes/s per city, 60 s promotion. Geo records: North America, Europe, Asia; Default → us-east.</>}>
      <div className="mt-3 space-y-3 text-sm">
        <div className="grid grid-cols-3 gap-2">
          {r.regions.map(g => (
            <div key={g.region} className={"rounded-lg border-2 p-1.5 text-center " + (g.down ? "border-dashed opacity-60" : "")}
              style={{ borderColor: entityColourOf(REGIONS, g.region) }}>
              <p className="font-mono text-xs font-medium">{g.region}</p>
              <p className={"text-xs " + (g.down ? "text-flow-failure" : "text-muted-foreground")}>
                {g.down ? "offline" : g.role}
              </p>
            </div>
          ))}
        </div>

        <div className="rounded-lg border">
          <div className="grid grid-cols-[minmax(0,1fr)_auto_3.5rem_3.5rem] gap-x-2 border-b px-2 py-1 text-xs text-muted-foreground">
            <span>User</span><span>Served by</span><span className="text-right">Read</span><span className="text-right">Write</span>
          </div>
          <ul aria-live="polite">
            {r.users.map(u => {
              const note = statusText(u);
              return (
                <li key={u.id} className="border-b px-2 py-0.5 last:border-b-0">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto_3.5rem_3.5rem] items-center gap-x-2">
                    <span className="font-medium">{u.name}</span>
                    <RegionTag region={u.status === "down" ? null : u.after} />
                    <span className="text-right font-mono text-xs">{u.readMs === null ? "—" : u.readMs + " ms"}</span>
                    <span className="text-right font-mono text-xs">{u.writeMs === null ? "—" : u.writeMs + " ms"}</span>
                  </div>
                  {note && <p className={"text-xs " + (STATUS[u.status] || "text-flow-side")}>{note}</p>}
                </li>
              );
            })}
          </ul>
        </div>

        {failed ? (
          <div className="space-y-1.5 rounded-lg bg-muted p-2">
            <div className="flex h-3 overflow-hidden rounded-full" aria-hidden>
              <div className="bg-flow-failure" style={{ width: detectS / total * 100 + "%" }} />
              <div className="bg-flow-side" style={{ width: ttlS / total * 100 + "%" }} />
              <div className="bg-flow-primary" style={{ width: promoteS / total * 100 + "%" }} />
            </div>
            <p className="text-xs">
              <span className="text-flow-failure">Detect {s.intervalS}×{s.threshold} = {detectS}s</span>
              {" · "}<span className="text-flow-side">TTL {ttlS}s</span>
              {promoteS > 0 && <>{" · "}<span className="text-flow-primary">promote {promoteS}s</span></>}
            </p>
            <p className={r.atRiskWrites ? "font-medium text-flow-failure" : "font-medium text-flow-success"}>
              {fmt(r.atRiskWrites)} acknowledged writes missing from survivors
            </p>
            <p className="text-xs">{fmt(r.rejectedWrites)} writes rejected during failover (clients saw errors)</p>
          </div>
        ) : (
          <p className="rounded-lg bg-muted p-2 text-xs">
            {s.replication === "async"
              ? `Replicas trail the writer by about ${s.lagS}s: a write is acknowledged before any other region has it.`
              : "Each write waits for a copy in a second region before it is acknowledged."}
            {" "}EU data is stored in {r.euDataRegions.length === 3 ? "every region" : r.euDataRegions.join(", ") + " only"}.
          </p>
        )}
      </div>
    </SimFrame>
  );
}

function Range({ label, value, change }: { label: string; value: number; change: (v: number) => void }) {
  return (
    <label className="block text-xs font-medium">
      {label} <span className="float-right font-mono">t = {value.toFixed(1)}s</span>
      <input type="range" min={0} max={5} step={0.1} value={value}
        className="mt-1 block w-full accent-flow-primary" onChange={e => change(Number(e.target.value))} />
    </label>
  );
}

/** Two regions write the same item; last-writer-wins decides what survives. */
export function ConflictSim() {
  const [tUs, setTUs] = useState(1);
  const [tEu, setTEu] = useState(1.6);
  const [lag, setLag] = useState("1");
  const result = lww(tUs, tEu, Number(lag));
  const label = (region: Region) => region === "us-east" ? "price = 20 (us-east)" : "price = 25 (eu-west)";
  return (
    <SimFrame label="Concurrent writes, last writer wins"
      footnote="Each region accepts its write locally and replicates it after the lag. DynamoDB global tables (multi-Region eventual consistency) resolve concurrent updates by the latest internal timestamp, for the whole item.">
      <div className="mt-4 space-y-4 text-sm">
        <Range label="us-east writes price = 20 at" value={tUs} change={setTUs} />
        <Range label="eu-west writes price = 25 at" value={tEu} change={setTEu} />
        <OptionPicker label="Replication lag" value={lag} onChange={setLag}
          options={["0.5", "1", "3"].map(value => ({ value, label: value + " s" }))} />
        <div aria-live="polite" className="rounded-lg bg-muted p-3">
          {result.winner === null ? (
            <p className="text-flow-side">Same timestamp: the system&apos;s own tie-break rule decides.</p>
          ) : result.conflict ? (
            <>
              <p className="font-medium text-flow-failure">Conflict: neither region saw the other&apos;s write</p>
              <p>Both converge to {label(result.winner)}. The write {label(result.overwritten!)} is silently overwritten.</p>
            </>
          ) : (
            <>
              <p className="font-medium text-flow-success">No conflict</p>
              <p>The first write replicated before the second, so the later writer saw it. Final {label(result.winner)}.</p>
            </>
          )}
        </div>
      </div>
    </SimFrame>
  );
}
