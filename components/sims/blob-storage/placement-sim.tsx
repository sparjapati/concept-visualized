"use client";

import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { OPS, PLACES, formatBytes, formatDuration, runOp, type Fit, type Hop, type Node, type Op, type Place } from "@/lib/sim/blob-storage";
import { cn } from "@/lib/utils";
import { useBlob } from "./store";

export const PLACE_LABELS: Record<Place, string> = { row: "BLOB in the row", object: "Object storage + key" };
export const OP_LABELS: Record<Op, string> = {
  list: "List page",
  upload: "Upload a photo",
  download: "1,000 views",
  backup: "Nightly backup",
};

const NODE_LABELS: Record<Node, string> = {
  client: "Client",
  app: "App",
  db: "Database",
  replicas: "Replicas",
  backup: "Backup",
  storage: "Object storage",
  cdn: "CDN",
};

const FIT: Record<Fit, { label: string; className: string }> = {
  fits: { label: "fits", className: "border-flow-success/60 text-flow-success" },
  costly: { label: "works, at a cost", className: "border-flow-side/60 text-flow-side" },
};

/** A log axis from 100 B to 1 TB, so a 200-byte row and a 200 GB backup fit on one bar. */
const AXIS_MIN = 100;
const AXIS_MAX = 1e12;
const logPct = (bytes: number) => `${(Math.log(Math.max(bytes, AXIS_MIN) / AXIS_MIN) / Math.log(AXIS_MAX / AXIS_MIN)) * 100}%`;

/** Your own servers: the app, the database, its replicas and its backup. */
const OURS: Node[] = ["app", "db", "replicas", "backup"];
const onOurs = (h: Hop) => OURS.includes(h.from) || OURS.includes(h.to);

/** A photo-sharing app’s photos held as BLOBs or in object storage, and which components each operation’s bytes cross. */
export function PlacementSim() {
  const { state, dispatch, simRef } = useBlob();
  const r = runOp(state.place, state.op);
  const tiles = [
    { label: "Database traffic", value: formatBytes(r.dbBytes) },
    { label: "App servers, in + out", value: formatBytes(r.appBytes) },
    ...(r.restoreSeconds === undefined ? [] : [{ label: "Restore", value: formatDuration(r.restoreSeconds) }]),
  ];

  return (
    <SimFrame
      ref={simRef}
      label="Where the bytes go"
      meta={`${formatBytes(r.dbBytes)} through the database`}
      controls={
        <>
          <OptionPicker
            label="Photos kept as"
            options={PLACES.map((p) => ({ value: p, label: PLACE_LABELS[p] }))}
            value={state.place}
            onChange={(place) => dispatch({ type: "set", place })}
          />
          <OptionPicker
            label="Operation"
            options={OPS.map((o) => ({ value: o, label: OP_LABELS[o] }))}
            value={state.op}
            onChange={(op) => dispatch({ type: "set", op })}
          />
        </>
      }
      footnote="Orange legs cross your app or database; green ones bypass them. 2 MB photos, 200-byte rows, 100,000 photos, 2 read replicas, restores at an assumed 100 MB/s. Bars are log scale."
    >
      <pre className="mt-3 overflow-x-auto rounded-lg border bg-muted/40 p-2 font-mono text-[11px] leading-4">{r.request}</pre>

      <div className={cn("mt-3 grid gap-2", tiles.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
        {tiles.map((t) => (
          <div key={t.label} className="rounded-lg border px-2 py-1.5">
            <p className="text-[10px] leading-3 text-muted-foreground">{t.label}</p>
            <p className="mt-0.5 font-mono text-base tabular-nums">{t.value}</p>
          </div>
        ))}
      </div>

      <p className="mt-3 font-mono text-[10px] tracking-wider text-muted-foreground uppercase">Every leg the bytes travel</p>
      <ul className="mt-1 space-y-1.5">
        {r.hops.map((h) => (
          <li key={`${h.from}-${h.to}`}>
            <div className="flex justify-between gap-2 text-xs">
              <span className="min-w-0">
                <span className="font-medium">
                  {NODE_LABELS[h.from]} → {NODE_LABELS[h.to]}
                </span>
                <span className="text-muted-foreground">: {h.what}</span>
              </span>
              <span className="shrink-0 font-mono tabular-nums">{formatBytes(h.bytes)}</span>
            </div>
            <div className="relative mt-0.5 h-2.5 rounded-sm bg-muted/40" aria-hidden>
              <span
                className={cn("absolute inset-y-0 left-0 rounded-sm transition-[width] motion-reduce:transition-none", onOurs(h) ? "bg-flow-side/70" : "bg-flow-success/70")}
                style={{ width: logPct(h.bytes) }}
              />
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-3 min-h-[7rem] space-y-1.5 text-sm leading-5 text-pretty" aria-live="polite">
        <span className={cn("inline-block rounded-full border px-2 py-0.5 font-mono text-[10px]", FIT[r.fit].className)}>{FIT[r.fit].label}</span>
        <p>{r.caption}</p>
      </div>
    </SimFrame>
  );
}
