"use client";

import { useMemo, useRef } from "react";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import {
  BLOOM_BITS,
  BLOOM_HASHES,
  COMPACT_AT,
  MEMTABLE_LIMIT,
  bloomPositions,
  entryLabel,
  lsmFrames,
  writeAmplification,
  type LsmEntry,
  type SSTable,
} from "@/lib/sim/database-indexing";
import { cn } from "@/lib/utils";

/** Steps an LSM-tree through a fixed script of writes, flushes, reads and one compaction. */
export function LsmStepper() {
  const frames = useMemo(() => lsmFrames(), []);
  const ref = useRef<HTMLDivElement>(null);
  const player = useStepPlayer(frames.length - 1, { initialStep: 0, intervalMs: 1600, target: ref });
  const f = frames[player.step];
  const readKey = f.read?.key;

  return (
    <SimFrame
      ref={ref}
      label="An LSM-tree, step by step"
      meta={`write amp. ${writeAmplification(f).toFixed(2)}×`}
      controls={<StepPlayer player={player} />}
      footnote={`Illustrative sizes: the memtable flushes at ${MEMTABLE_LIMIT} entries, ${COMPACT_AT} SSTables trigger a size-tiered merge, and each Bloom filter has ${BLOOM_BITS} bits and ${BLOOM_HASHES} simple hash functions. Real memtables are tens of MB (RocksDB’s default write buffer is 64 MB) and filters use about 10 bits per key. ✝ = tombstone. Write amplification counts entries written to disk (WAL + flushes + compaction) per entry the user wrote.`}
    >
      <div className="mt-3 space-y-3" aria-live="polite">
        <div>
          <p className="font-medium">{f.title}</p>
          <p className="min-h-[3rem] text-sm text-muted-foreground text-pretty">{f.detail}</p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Box title="Memtable (memory, sorted)" tone="primary">
            <Entries entries={f.memtable} empty="empty" highlight={readKey} />
          </Box>
          <Box title="WAL (disk, append-only)">
            <Entries entries={f.wal} empty="empty" />
          </Box>
        </div>

        <Box title="SSTables on disk (immutable, sorted), newest first">
          {f.sstables.length === 0 ? (
            <p className="text-xs text-muted-foreground">none yet</p>
          ) : (
            <ul className="space-y-2">
              {[...f.sstables].reverse().map((t) => (
                <SSTableRow key={t.id} table={t} fresh={f.fresh.includes(t.id)} readStep={f.read?.steps.find((s) => s.where === `SSTable ${t.id}`)} readKey={readKey} />
              ))}
            </ul>
          )}
        </Box>

        {f.read && (
          <ol className="space-y-1 text-sm">
            {f.read.steps.map((s) => (
              <li key={s.where} className="flex flex-wrap gap-x-2">
                <span className="font-mono text-xs">{s.where}</span>
                <span className="text-muted-foreground">
                  {s.bloom === "no"
                    ? "Bloom filter: definitely not here → skipped, no disk read"
                    : s.bloom === "maybe"
                      ? `Bloom filter: maybe → read it: ${s.found ? `found ${entryLabel(s.found)}` : "not there (a false positive)"}`
                      : s.found
                        ? `found ${entryLabel(s.found)}`
                        : "not here"}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </SimFrame>
  );
}

function Box({ title, tone, children }: { title: string; tone?: "primary"; children: React.ReactNode }) {
  return (
    <div className={cn("rounded-lg border p-2", tone === "primary" && "border-flow-primary/50")}>
      <p className="mb-1.5 text-xs font-medium text-muted-foreground">{title}</p>
      {children}
    </div>
  );
}

function Entries({ entries, empty, highlight }: { entries: LsmEntry[]; empty: string; highlight?: number }) {
  if (entries.length === 0) return <p className="text-xs text-muted-foreground">{empty}</p>;
  return (
    <ul className="flex flex-wrap gap-1">
      {entries.map((e, i) => (
        <li
          key={`${e.key}-${i}`}
          className={cn(
            "rounded border px-1.5 py-0.5 font-mono text-xs",
            e.value === null && "border-flow-failure/60 text-flow-failure",
            highlight === e.key && "bg-flow-primary/15",
          )}
        >
          {entryLabel(e)}
        </li>
      ))}
    </ul>
  );
}

function SSTableRow({
  table,
  fresh,
  readStep,
  readKey,
}: {
  table: SSTable;
  fresh: boolean;
  readStep?: { bloom?: "no" | "maybe"; read: boolean; found?: LsmEntry };
  readKey?: number;
}) {
  const probe = readKey === undefined ? [] : bloomPositions(readKey);
  return (
    <li className={cn("rounded-md border p-1.5", fresh && "border-flow-side bg-flow-side/5", readStep?.bloom === "no" && "opacity-60")}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs font-medium">SSTable {table.id}</span>
        <Entries entries={table.entries} empty="(empty)" highlight={readStep?.found ? readKey : undefined} />
      </div>
      <div className="mt-1 flex items-center gap-2">
        <span className="text-[0.7rem] text-muted-foreground">Bloom</span>
        <svg viewBox={`0 0 ${BLOOM_BITS * 9} 10`} className="h-2.5 w-36" role="img" aria-label={`Bloom filter bits: ${table.bloom.map((b) => (b ? 1 : 0)).join("")}`}>
          {table.bloom.map((bit, i) => (
            <rect
              key={i}
              x={i * 9 + 0.5}
              y={0.5}
              width={8}
              height={9}
              rx={1}
              strokeWidth={probe.includes(i) ? 1.4 : 0.5}
              className={cn(
                bit ? "fill-foreground/70" : "fill-muted",
                probe.includes(i) ? (bit ? "stroke-flow-success" : "stroke-flow-failure") : "stroke-muted-foreground/40",
              )}
            />
          ))}
        </svg>
      </div>
    </li>
  );
}
