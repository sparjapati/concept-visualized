"use client";

import { useRef } from "react";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { cn } from "@/lib/utils";

type BinMark = "cas" | "casFail" | "lock" | "read" | "tree" | "moved";
type Frame = {
  text: string;
  /** Keys per bin, 8 bins. */
  bins: string[][];
  marks: Partial<Record<number, BinMark>>;
  threads: { id: string; doing: string }[];
};

const B = (entries: Partial<Record<number, string[]>>): string[][] => Array.from({ length: 8 }, (_, i) => entries[i] ?? []);

const FRAMES: Frame[] = [
  {
    text: "A ConcurrentHashMap's table: an array of bins. No lock objects anywhere; the table itself is created lazily on the first insert.",
    bins: B({ 1: ["sun"], 5: ["sky"] }),
    marks: {},
    threads: [],
  },
  {
    text: "T1 puts cat, which hashes to empty bin 3. Inserting the first node of an empty bin is a single CAS (compare null, swap in the node): no lock. The source notes call this by far the most common case.",
    bins: B({ 1: ["sun"], 3: ["cat"], 5: ["sky"] }),
    marks: { 3: "cas" },
    threads: [{ id: "T1", doing: "CAS bin 3: null → cat ✓" }],
  },
  {
    text: "T2 also saw bin 3 empty and tried to CAS dog in. The compare fails (bin 3 isn't null any more), so T2 loops round and tries again.",
    bins: B({ 1: ["sun"], 3: ["cat"], 5: ["sky"] }),
    marks: { 3: "casFail" },
    threads: [
      { id: "T1", doing: "done" },
      { id: "T2", doing: "CAS bin 3: null → dog ✗ retry" },
    ],
  },
  {
    text: "Now bin 3 has a node, so T2 takes synchronized on that first node (cat) and appends dog. At the same moment T3 updates sky under bin 5's own head lock: different bins never wait for each other.",
    bins: B({ 1: ["sun"], 3: ["cat", "dog"], 5: ["sky"] }),
    marks: { 3: "lock", 5: "lock" },
    threads: [
      { id: "T2", doing: "synchronized(cat) { append dog }" },
      { id: "T3", doing: "synchronized(sky) { sky = 9 }" },
    ],
  },
  {
    text: "Meanwhile R calls get(dog): a volatile read of bin 3 and a walk down its list, with no lock, even while T2 holds the bin. It sees the latest completed update.",
    bins: B({ 1: ["sun"], 3: ["cat", "dog"], 5: ["sky"] }),
    marks: { 3: "read" },
    threads: [{ id: "R", doing: "get(dog) → reads, never locks" }],
  },
  {
    text: "Too many keys in one bin (more than 8, with a table of at least 64 bins) and it becomes a TreeBin: a red-black tree, so a bin search costs O(log n) instead of a long list walk.",
    bins: B({ 1: ["sun"], 3: ["cat", "dog", "… 9+"], 5: ["sky"] }),
    marks: { 3: "tree" },
    threads: [],
  },
  {
    text: "Resizing: bins move to a table twice the size, one by one, and each moved bin is left holding a forwarding node. Other threads that hit one help move bins, and reads follow it to the new table.",
    bins: B({ 1: ["sun"], 3: ["→ new"], 5: ["→ new"] }),
    marks: { 3: "moved", 5: "moved" },
    threads: [{ id: "T4", doing: "helps transfer a block of bins" }],
  },
];

const MARK: Record<BinMark, { tone: string; label: string }> = {
  cas: { tone: "border-flow-success bg-flow-success/15", label: "CAS" },
  casFail: { tone: "border-flow-side bg-flow-side/15", label: "CAS ✗" },
  lock: { tone: "border-flow-primary bg-flow-primary/15", label: "locked" },
  read: { tone: "border-flow-primary/60 border-dashed", label: "read" },
  tree: { tone: "border-flow-primary bg-flow-primary/10", label: "tree" },
  moved: { tone: "border-muted-foreground/60 bg-muted", label: "moved" },
};

/** Steps through how ConcurrentHashMap (Java 8+) handles an insert, a CAS race, bin locks and reads. */
export function ChmBinSteps() {
  const ref = useRef<HTMLDivElement>(null);
  const player = useStepPlayer(FRAMES.length - 1, { initialStep: 0, intervalMs: 2600, target: ref });
  const frame = FRAMES[player.step];
  return (
    <SimFrame ref={ref} label="Inside ConcurrentHashMap (Java 8+)" meta={`step ${player.step + 1} of ${FRAMES.length}`} controls={<StepPlayer player={player} />}>
      <ol className="mt-3 grid grid-cols-8 gap-1" aria-label="Eight bins">
        {frame.bins.map((keys, i) => {
          const mark = frame.marks[i];
          return (
            <li key={i} className={cn("min-h-16 min-w-0 rounded border px-0.5 py-0.5 text-center", keys.length === 0 && "border-dashed", mark && MARK[mark].tone)}>
              <span className="block font-mono text-[9px] text-muted-foreground">{i}</span>
              {keys.map((k) => (
                <span key={k} className="block truncate font-mono text-[10px] leading-4">
                  {k}
                </span>
              ))}
              {mark && <span className="block text-[9px] font-medium">{MARK[mark].label}</span>}
            </li>
          );
        })}
      </ol>
      <ul className="mt-2 flex min-h-7 flex-wrap gap-1.5">
        {frame.threads.map((t) => (
          <li key={t.id} className="rounded-md border px-2 py-0.5 font-mono text-[11px]">
            {t.id}: {t.doing}
          </li>
        ))}
      </ul>
      <p className="mt-2 min-h-[4.5rem] text-sm leading-6" aria-live="polite">
        {frame.text}
      </p>
    </SimFrame>
  );
}
