"use client";

import { useRef } from "react";
import { SimFrame } from "@/components/viz/sim-frame";
import { StepPlayer, useStepPlayer } from "@/components/viz/step-player";
import { cn } from "@/lib/utils";

type Frame = {
  /** StampedLock's version, bumped by each write lock. */
  version: number;
  mode: "free" | "write" | "read";
  point: { x: number; y: number };
  local: { x?: number; y?: number };
  stamp: string;
  code: string;
  text: string;
  tone?: "ok" | "bad";
};

const FRAMES: Frame[] = [
  { version: 256, mode: "free", point: { x: 3, y: 4 }, local: {}, stamp: "—", code: "val stamp = sl.tryOptimisticRead()", text: "The reader asks for a stamp. Nobody holds the write lock, so it gets a non-zero stamp that records the lock’s current version. It holds no lock: writers are not blocked at all." },
  { version: 256, mode: "free", point: { x: 3, y: 4 }, local: { x: 3 }, stamp: "256", code: "var cx = x", text: "It copies x into a local. Reads are plain field reads, nothing is locked." },
  { version: 384, mode: "write", point: { x: 10, y: 4 }, local: { x: 3 }, stamp: "256", code: "// writer: sl.writeLock(); x = 10; y = 20", text: "A writer takes the write lock (the version moves on) and starts moving the point. It isn’t blocked by the optimistic reader." },
  { version: 384, mode: "write", point: { x: 10, y: 20 }, local: { x: 3, y: 20 }, stamp: "256", code: "var cy = y", text: "The reader copies y: it now holds x = 3 from before the write and y = 20 from after it. (3, 20) is a point that never existed: a torn read. Nothing has gone wrong yet, because it hasn’t used the values." },
  { version: 384, mode: "free", point: { x: 10, y: 20 }, local: { x: 3, y: 20 }, stamp: "256", code: "if (!sl.validate(stamp)) …", text: "validate(stamp) asks: has the write lock been acquired since this stamp? It has, so validate returns false. The copied values must be thrown away.", tone: "bad" },
  { version: 384, mode: "read", point: { x: 10, y: 20 }, local: { x: 10, y: 20 }, stamp: "read stamp", code: "stamp = sl.readLock(); cx = x; cy = y", text: "The fallback: take a real read lock, which blocks writers, and read both fields again. Now (10, 20) is consistent." },
  { version: 384, mode: "free", point: { x: 10, y: 20 }, local: { x: 10, y: 20 }, stamp: "—", code: "sl.unlockRead(stamp); return hypot(cx, cy)", text: "Release the read lock and compute with the locals only. When no writer intervenes, which is most of the time in read-mostly data, the first validate succeeds and no lock is touched at all.", tone: "ok" },
];

/** StampedLock's optimistic read when a writer gets in between: stamp, read, validate fails, retry. */
export function OptimisticSteps() {
  const ref = useRef<HTMLDivElement>(null);
  const player = useStepPlayer(FRAMES.length - 1, { initialStep: 0, intervalMs: 2800, target: ref });
  const f = FRAMES[player.step];
  const val = (v?: number) => (v === undefined ? "·" : v);
  return (
    <SimFrame ref={ref} label="Optimistic read" meta={`step ${player.step + 1} of ${FRAMES.length}`} controls={<StepPlayer player={player} />}>
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Box label="StampedLock" tone={f.mode === "write" ? "border-flow-primary bg-flow-primary/10" : f.mode === "read" ? "border-flow-success/70 bg-flow-success/10" : undefined}>
          <span className="block">{f.mode === "free" ? "unlocked" : f.mode === "write" ? "write-locked" : "read-locked"}</span>
          <span className="block text-muted-foreground">version {f.version}</span>
        </Box>
        <Box label="Point fields">
          x = {f.point.x}, y = {f.point.y}
        </Box>
        <Box label="Reader’s locals" tone={f.tone === "bad" ? "border-flow-failure bg-flow-failure/10" : f.tone === "ok" ? "border-flow-success bg-flow-success/10" : undefined}>
          <span className="block">
            cx = {val(f.local.x)}, cy = {val(f.local.y)}
          </span>
          <span className="block text-muted-foreground">stamp {f.stamp}</span>
        </Box>
      </div>
      <pre className="mt-2 overflow-x-auto rounded-md bg-muted/50 px-2.5 py-1.5 font-mono text-[11px] leading-4">{f.code}</pre>
      <p className="mt-2 min-h-[6rem] text-sm leading-6 text-pretty" aria-live="polite">
        {f.text}
      </p>
      <p className="text-xs text-muted-foreground">Version numbers are illustrative; real stamps are opaque longs.</p>
    </SimFrame>
  );
}

function Box({ label, tone, children }: { label: string; tone?: string; children: React.ReactNode }) {
  return (
    <div className={cn("rounded-md border px-2.5 py-1.5 font-mono text-xs", tone)}>
      <p className="text-[10px] text-muted-foreground uppercase">{label}</p>
      {children}
    </div>
  );
}
