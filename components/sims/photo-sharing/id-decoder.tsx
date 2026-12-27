"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { entityColour } from "@/components/viz/palette";
import { SimFrame } from "@/components/viz/sim-frame";
import { EPOCH_MS, LOGICAL_SHARDS, NOW_MS, decodeId, idFields, packId, shardOf } from "@/lib/sim/photo-sharing";

const SAMPLE = packId(NOW_MS, shardOf(31341), 7);

/** Splits a 64-bit post id into its time, logical shard and sequence fields with real bit math. */
export function IdDecoder() {
  const [text, setText] = useState(SAMPLE);
  const [userId, setUserId] = useState("31341");
  const [seq, setSeq] = useState(0);
  const inputId = useId();
  const userInputId = useId();
  const d = decodeId(text);
  const f = idFields(text);
  const uid = Number(userId);
  const validUser = /^\d+$/.test(userId) && Number.isSafeInteger(uid);

  function generate() {
    if (!validUser) return;
    // Wall-clock time is the point here (a fresh id), not sim timing.
    setText(packId(Date.now(), shardOf(uid), seq % 1024));
    setSeq((n) => n + 1);
  }

  const parts = f && [
    { name: "time (41 bits)", bits: f.time, colour: entityColour(0) },
    { name: "shard (13 bits)", bits: f.shard, colour: entityColour(1) },
    { name: "sequence (10 bits)", bits: f.seq, colour: entityColour(2) },
  ];

  return (
    <SimFrame label="Post id decoder" meta="64-bit, time-sortable"
      controls={
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1.5">
            <label htmlFor={userInputId} className="block text-xs font-medium">Author’s user id</label>
            <input id={userInputId} inputMode="numeric" value={userId} onChange={(e) => setUserId(e.target.value.trim())}
              className="h-8 w-32 rounded-lg border bg-background px-2.5 font-mono text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50" />
          </div>
          <Button size="sm" onClick={generate} disabled={!validUser}>Generate an id now</Button>
        </div>
      }
      footnote={<>Logical shard = user id mod {LOGICAL_SHARDS.toLocaleString("en-US")} (an illustrative count; 13 bits allow up to 8,192). Epoch {EPOCH_MS} ms is the one in Instagram’s 2012 next_id() function. The sequence would come from a per-shard Postgres sequence mod 1,024; here it is a local counter.</>}>
      <div className="mt-3 space-y-3 text-sm">
        <div className="space-y-1.5">
          <label htmlFor={inputId} className="block text-xs font-medium">Id (decimal)</label>
          <input id={inputId} inputMode="numeric" value={text} onChange={(e) => setText(e.target.value)}
            className="h-8 w-full rounded-lg border bg-background px-2.5 font-mono text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50" />
        </div>
        {!d.ok || !parts ? (
          <p className="text-xs text-flow-failure">{d.ok ? "Not a valid id" : d.error}</p>
        ) : (
          <>
            <p className="font-mono text-[11px] leading-5 break-all" aria-label="the id in binary, split into fields">
              <span className="text-muted-foreground" title="sign bit">0</span>
              {parts.map((p) => <span key={p.name} style={{ color: p.colour }}>{p.bits}</span>)}
            </p>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
              <dt className="flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-full" style={{ background: parts[0].colour }} />Created</dt>
              <dd className="font-mono break-words">{new Date(d.ms).toISOString()} (id ≫ 23 = {d.sinceEpochMs} ms after the epoch)</dd>
              <dt className="flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-full" style={{ background: parts[1].colour }} />Shard</dt>
              <dd className="font-mono">{d.shard} ((id ≫ 10) &amp; 8191)</dd>
              <dt className="flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-full" style={{ background: parts[2].colour }} />Sequence</dt>
              <dd className="font-mono">{d.seq} (id &amp; 1023)</dd>
            </dl>
          </>
        )}
      </div>
    </SimFrame>
  );
}
