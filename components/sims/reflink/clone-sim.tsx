"use client";

import { Button } from "@/components/ui/button";
import { Legend } from "@/components/viz/legend";
import { OptionPicker } from "@/components/viz/option-picker";
import { SimFrame } from "@/components/viz/sim-frame";
import { DISK_BLOCKS, SNAPSHOT, logicalSize, physicalUsed, sharedBlocks } from "@/lib/sim/reflink";
import { cn } from "@/lib/utils";
import { useReflink } from "./store";

const SIZES = [10, 100, 300];
const MAX_FILES = 6;

export const fmtSeconds = (s: number) => (s >= 120 ? `${(s / 60).toFixed(1)} min` : s >= 1 ? `${s.toFixed(1)} s` : s === 0 ? "0 s" : `${Math.round(s * 1000)} ms`);

/** A file is its list of physical blocks. Copy it two ways, then write to a clone and watch what is shared. */
export function CloneSim() {
  const { state, dispatch, simRef } = useReflink();
  const { fs, gb } = state;
  const names = Object.keys(fs.files);
  const used = physicalUsed(fs);
  const logical = logicalSize(fs);
  const full = used >= DISK_BLOCKS;
  const tooMany = names.length >= MAX_FILES;
  const hasSnapshot = SNAPSHOT in fs.files;

  return (
    <SimFrame
      ref={simRef}
      label="Copy a file two ways"
      meta={`${used} / ${DISK_BLOCKS} blocks used`}
      controls={
        <>
          <OptionPicker label="Dataset size the 10 blocks stand for" options={SIZES.map((s) => ({ value: String(s), label: `${s} GB` }))} value={String(gb)} onChange={(v) => dispatch({ type: "size", gb: Number(v) })} />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={tooMany || !hasSnapshot} onClick={() => dispatch({ type: "copy", mode: "full" })}>
              Full copy
            </Button>
            <Button variant="outline" size="sm" disabled={tooMany || !hasSnapshot} onClick={() => dispatch({ type: "copy", mode: "reflink" })}>
              Reflink
            </Button>
            <Button variant="outline" size="sm" disabled={!hasSnapshot} onClick={() => dispatch({ type: "delete", file: SNAPSHOT })}>
              Delete snapshot
            </Button>
            <Button variant="ghost" size="sm" onClick={() => dispatch({ type: "reset" })}>
              Reset
            </Button>
          </div>
        </>
      }
      footnote="Click any block of a devbox to write to it. Each cell shows its physical block number."
    >
      <ul className="mt-3 space-y-1.5">
        {names.map((name) => (
          <li key={name} className="flex items-center gap-2">
            <span className="w-16 shrink-0 truncate font-mono text-[10px] text-muted-foreground">{name}</span>
            <div className="grid flex-1 grid-cols-10 gap-0.5">
              {fs.files[name].map((p, i) => {
                const shared = fs.refs[p] >= 2;
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => dispatch({ type: "write", file: name, index: i })}
                    aria-label={`Write to ${name} logical block ${i}, physical block ${p}, ${shared ? `shared by ${fs.refs[p]} files` : "owned by this file only"}`}
                    className={cn(
                      "h-6 rounded-sm font-mono text-[10px] transition-colors motion-reduce:transition-none",
                      shared ? "bg-flow-side/50 hover:bg-flow-side/70" : "bg-flow-primary/50 hover:bg-flow-primary/70",
                    )}
                  >
                    {p}
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ul>

      <p className="mt-3 text-[10px] leading-3 tracking-wider text-muted-foreground uppercase">The disk: reference count per physical block</p>
      <div className="mt-1 grid grid-cols-20 gap-0.5" role="img" aria-label={`Disk of ${DISK_BLOCKS} blocks, ${used} in use, ${sharedBlocks(fs)} shared`}>
        {fs.refs.map((c, p) => (
          <span
            key={p}
            className={cn("flex h-5 items-center justify-center rounded-sm font-mono text-[9px]", c === 0 ? "bg-muted/40" : c === 1 ? "bg-flow-primary/50" : "bg-flow-side/50")}
          >
            {c > 0 ? c : ""}
          </span>
        ))}
      </div>
      <Legend
        className="mt-2"
        items={[
          { label: "owned by one file", colour: "var(--flow-primary)", shape: "square" },
          { label: "shared (count 2+)", colour: "var(--flow-side)", shape: "square" },
        ]}
      />

      <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
        <div>
          <dt className="text-muted-foreground">Files see</dt>
          <dd className="font-mono tabular-nums">{Math.round((logical / 10) * gb)} GB</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Disk holds</dt>
          <dd className="font-mono tabular-nums">{Math.round((used / 10) * gb)} GB</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Last op took</dt>
          <dd className="font-mono tabular-nums">{state.last ? fmtSeconds(state.last.seconds) : "n/a"}</dd>
        </div>
      </dl>
      <p className={cn("mt-2 min-h-[3.5rem] text-sm leading-5 text-pretty", state.last && !state.last.ok && "text-flow-failure")} aria-live="polite">
        {state.last ? state.last.message : full ? "The disk is full." : "Ten blocks of snapshot data. Copy it, then write to the copy."}
      </p>
    </SimFrame>
  );
}
