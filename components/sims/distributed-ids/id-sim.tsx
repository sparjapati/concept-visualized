"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { OptionPicker } from "@/components/viz/option-picker";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { createSimStore } from "@/components/viz/sim-store";
import { advance, start, sample, type Format } from "@/lib/sim/distributed-ids";

const store = createSimStore("DistributedIds", advance, () => start());
export const IdProvider = store.Provider;
export const ShowIds = store.ShowMe;

export function IdSim() {
  const { state: s, dispatch, simRef } = store.useSim();
  const fields = [
    { name: "Time", bits: 41, value: String(s.last) },
    { name: "Worker", bits: 10, value: s.rows.map(r => r.worker).join(" / ") },
    { name: "Sequence", bits: 12, value: String(s.seq) },
  ];
  const status = s.blocked === "rollback" ? "Clock behind by " + (s.last - s.ms) + " ms. Wait for it to catch up."
    : s.blocked ? "All 4,096 slots used. Advance one millisecond."
    : s.rows[1].duplicate ? "Collision. Both processes issued the same ID."
    : "Two distinct IDs issued.";
  return (
    <SimFrame ref={simRef} label="Snowflake generator" meta="63 bits"
      controls={<>
        <OptionPicker label="Worker assignment · restarts the run"
          options={[{ value: "normal", label: "Separate IDs" }, { value: "shared", label: "Same ID" }] as const}
          value={s.shared ? "shared" : "normal"} onChange={preset => dispatch({ preset })} />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => dispatch("issue")}>Issue pair</Button>
          <Button size="sm" variant="outline" onClick={() => dispatch("fill")}>Fill this ms</Button>
          <Button size="sm" variant="outline" onClick={() => dispatch("next")}>+1 ms & issue</Button>
          <Button size="sm" variant="outline" onClick={() => dispatch("back")}>−2 ms & issue</Button>
          <Button size="sm" variant="ghost" onClick={() => dispatch({ preset: "normal" })}>Reset</Button>
        </div>
      </>}
      footnote="Both processes get the same requests in lockstep. Fill issues every remaining pair and shows the last one. Time is measured from a custom epoch.">
      <div className="mt-4 space-y-4 text-sm">
        <p>Clock <code className="float-right">{s.ms} ms</code></p>
        <div>
          <p className="mb-2 text-xs text-muted-foreground">Last issued fields · A / B</p>
          <div className="flex h-3 gap-0.5 overflow-hidden rounded-full">
            {fields.map((field, i) => <div key={field.name} style={{ flex: field.bits, background: entityColour(i) }} />)}
          </div>
          <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs">
            {fields.map((field, i) => <div key={field.name}>
              <span style={{ color: entityColour(i) }}>● </span>{field.name} · {field.bits}
              <div className="mt-1 font-mono">{field.value}</div>
            </div>)}
          </div>
        </div>
        <div className="rounded-xl border p-3" aria-live="polite">
          {s.rows.map((row, i) => <div key={i} className="flex flex-wrap justify-between gap-1 py-1">
            <span>{i ? "B" : "A"} · worker {row.worker}</span>
            <code className="text-xs leading-5">{row.id ?? "Blocked"}</code>
          </div>)}
          <p className={s.blocked || s.rows[1].duplicate ? "mt-2 text-flow-failure" : "mt-2 text-flow-success"}>{status}</p>
        </div>
        <div>
          <p className="mb-1 text-xs">{s.ms < s.last ? "Waiting for clock recovery" : (4095 - s.seq).toLocaleString("en-US") + " slots left per process in this ms"}</p>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-flow-primary" style={{ width: ((s.seq + 1) / 4096 * 100) + "%" }} />
          </div>
        </div>
      </div>
    </SimFrame>
  );
}

const examples = [
  "93a18735fa103f56a1930cbaa1319958", "32f8963408761a6e9a783cbc91234156",
  "f6201324a411854fba372931e049cbac", "0ae1df9c8831943de197653bd24124a1",
  "be02fc8f0a2ca23fdc4e27982af449bd",
];

export function SortSim() {
  const [kind, setKind] = useState<Format>("v7");
  const [same, setSame] = useState(false);
  const [entropy, setEntropy] = useState(examples);
  const sorted = sample(kind, entropy, same).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const prefix = kind === "v7" ? 13 : kind === "ULID" ? 10 : 0;
  function shuffle() {
    setEntropy(examples.map(() => Array.from(crypto.getRandomValues(new Uint8Array(16)),
      byte => byte.toString(16).padStart(2, "0")).join("")));
  }
  return (
    <SimFrame label="Sort five IDs" footnote="Blue marks the timestamp. Each format uses the same sample bytes for randomness. UUIDv7 and ULID use random tails here.">
      <div className="mt-4 space-y-4">
        <div className="flex flex-wrap gap-4">
          <OptionPicker label="Format" options={[{ value: "v4", label: "UUIDv4" }, { value: "v7", label: "UUIDv7" }, { value: "ULID", label: "ULID" }] as const}
            value={kind} onChange={setKind} />
          <OptionPicker label="Creation times" options={[{ value: "apart", label: "1 ms apart" }, { value: "same", label: "Same ms" }]}
            value={same ? "same" : "apart"} onChange={v => setSame(v === "same")} />
        </div>
        <div aria-live="polite">
          <p className="text-sm">Creation order after sorting by ID</p>
          <p className="my-2 font-mono font-medium">{sorted.map(row => row.order).join(" → ")}</p>
          <ol className="divide-y rounded-lg border px-3">
            {sorted.map(row => <li key={row.order} className="flex items-baseline gap-3 py-2 font-mono text-xs sm:text-sm">
              <span className="text-muted-foreground">#{row.order}</span>
              <code className="break-all"><span className="text-flow-primary">{row.id.slice(0, prefix)}</span>{row.id.slice(prefix)}</code>
            </li>)}
          </ol>
        </div>
        <Button variant="outline" size="sm" onClick={shuffle}>Generate new samples</Button>
      </div>
    </SimFrame>
  );
}

export function SequenceSim() {
  const [events, setEvents] = useState<{ id: number; commit: boolean }[]>([]);
  const pending = [41, 42].filter(id => !events.some(e => e.id === id));
  const committed = events.filter(e => e.commit).map(e => e.id);
  return (
    <SimFrame label="Two open transactions" meta="Next ID · 43">
      <div className="mt-3 space-y-3 text-sm">
        {[41, 42].map(id => <div key={id} className="flex flex-wrap items-center gap-2">
          <strong className="mr-auto">Order {id}</strong>
          <Button size="sm" disabled={!pending.includes(id)} onClick={() => setEvents([...events, { id, commit: true }])}>Commit {id}</Button>
          <Button size="sm" variant="outline" disabled={!pending.includes(id)} onClick={() => setEvents([...events, { id, commit: false }])}>Roll back {id}</Button>
        </div>)}
        <div aria-live="polite" className="rounded-lg bg-muted p-3">
          <p>Commit order · {committed.join(" → ") || "No rows yet"}</p>
          <p>Unused IDs · {events.filter(e => !e.commit).map(e => e.id).join(", ") || "None"}</p>
        </div>
        <Button size="sm" variant="outline" onClick={() => setEvents([])}>Restart transactions</Button>
      </div>
    </SimFrame>
  );
}
