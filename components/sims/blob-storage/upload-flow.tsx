"use client";

import { useRef, useState } from "react";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import {
  OVERSIZED_BYTES,
  PHOTO_BYTES,
  UPLOAD_RUNS,
  formatBytes,
  isVisible,
  uploadFrames,
  type Actor,
  type ObjectState,
  type RowState,
  type UploadRun,
  type UrlState,
} from "@/lib/sim/blob-storage";
import { cn } from "@/lib/utils";

export const UPLOAD_RUN_LABELS: Record<UploadRun, string> = {
  ok: "Happy path",
  abandoned: "Never uploads",
  unconfirmed: "Never says done",
  oversized: "Wrong size",
};

const ACTOR_LABELS: Record<Actor, string> = { client: "Phone", app: "App", storage: "Object storage", sweeper: "Sweeper", reader: "Reader" };

const ok = "border-flow-success/60 bg-flow-success/10 text-flow-success";
const waiting = "border-flow-side/60 bg-flow-side/10 text-flow-side";
const bad = "border-flow-failure/60 bg-flow-failure/10 text-flow-failure";
const empty = "border-dashed text-muted-foreground";
const gone = "border-border text-muted-foreground line-through";

const ROW: Record<RowState, { label: string; className: string }> = {
  none: { label: "no row", className: empty },
  pending: { label: "PENDING", className: waiting },
  ready: { label: "READY", className: ok },
  rejected: { label: "REJECTED", className: bad },
  deleted: { label: "deleted", className: gone },
};

const OBJECT: Record<ObjectState, { label: string; className: string }> = {
  none: { label: "no object", className: empty },
  stored: { label: formatBytes(PHOTO_BYTES), className: ok },
  oversized: { label: formatBytes(OVERSIZED_BYTES), className: bad },
  deleted: { label: "deleted", className: gone },
};

const URL_STATE: Record<UrlState, { label: string; className: string }> = {
  none: { label: "none yet", className: empty },
  valid: { label: "valid", className: ok },
  expired: { label: "expired", className: gone },
};

/** A pre-signed-URL, two-phase upload: the metadata row, the object and the URL, step by step, for each way it can go. */
export function UploadFlow() {
  const [run, setRun] = useState<UploadRun>("ok");
  const frameRef = useRef<HTMLDivElement>(null);
  const frames = uploadFrames(run);
  const player = useStepPlayer(frames.length - 1, { target: frameRef, sequence: run, initialStep: 0, intervalMs: 2800 });
  const f = frames[player.step];
  const visible = isVisible(f);

  const cells = [
    { heading: "Database row", ...ROW[f.row] },
    { heading: "Object", ...OBJECT[f.object] },
    { heading: "Signed URL", ...URL_STATE[f.url] },
  ];

  return (
    <SimFrame
      ref={frameRef}
      label="Two-phase upload"
      meta={visible ? "readers see it" : "hidden from readers"}
      controls={
        <>
          <OptionPicker
            label="Run"
            options={UPLOAD_RUNS.map((r) => ({ value: r, label: UPLOAD_RUN_LABELS[r] }))}
            value={run}
            onChange={setRun}
          />
          <StepPlayer player={player} />
        </>
      }
      footnote="Only a READY row is shown to readers. The sweeper runs on a schedule and acts on rows that have been PENDING for 24 hours."
    >
      <div className="mt-3 grid grid-cols-3 gap-2">
        {cells.map((c) => (
          <div key={c.heading} className="min-w-0">
            <p className="text-[10px] leading-3 text-muted-foreground">{c.heading}</p>
            <p className={cn("mt-1 truncate rounded-md border px-1.5 py-1 text-center font-mono text-xs transition-colors motion-reduce:transition-none", c.className)}>
              {c.label}
            </p>
          </div>
        ))}
      </div>

      <p className="mt-3 min-h-10 rounded-lg border bg-muted/40 px-2.5 py-1.5 font-mono text-xs">
        {f.from ? (
          <>
            <span className="font-medium">
              {ACTOR_LABELS[f.from]}
              {f.to && ` → ${ACTOR_LABELS[f.to]}`}
            </span>
            : {f.message}
          </>
        ) : (
          <span className="text-muted-foreground">Nothing sent yet.</span>
        )}
      </p>
      <p className="mt-2 min-h-[4.5rem] text-sm leading-5 text-pretty" aria-live="polite">
        {f.caption}
      </p>
    </SimFrame>
  );
}
