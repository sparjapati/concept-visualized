"use client";

import { useMemo } from "react";
import { compareLocks } from "@/lib/sim/java-locks";
import { cn } from "@/lib/utils";
import { useLocks } from "./store";

const TICKS = 4000;

/**
 * Runs the main sim's current workload (readers, writers, write rate, read length, timeout mode)
 * for 4 s of illustrative time under every lock, with the same seed, and lists the results.
 */
export function CompareTable() {
  const { state } = useLocks();
  const { config, seed } = state.sim;
  const rows = useMemo(() => compareLocks(config, seed, TICKS), [config, seed]);
  const best = Math.max(...rows.map((r) => r.readsPerSec + r.writesPerSec));
  return (
    <figure className="rounded-xl border p-3 sm:p-4">
      <figcaption className="mb-2 text-xs text-muted-foreground text-pretty">
        Same workload as the sim above it ({config.readers} readers, {config.writers} writers, writes{" "}
        {config.mix === "read-heavy" ? "rare" : config.mix === "balanced" ? "some" : "constant"}, {config.reads} reads
        {config.timeout ? ", tryLock(timeout)" : ""}), seed {seed}, 4 s of illustrative time per lock. Change the sim’s settings and this
        table follows.
      </figcaption>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-muted-foreground">
            <tr className="border-b">
              <th className="py-1 pr-2 font-medium">Lock</th>
              <th className="py-1 pr-2 text-right font-medium">reads/s</th>
              <th className="py-1 pr-2 text-right font-medium">writes/s</th>
              <th className="py-1 pr-2 text-right font-medium">worst read</th>
              <th className="py-1 text-right font-medium">worst write</th>
            </tr>
          </thead>
          <tbody className="font-mono tabular-nums">
            {rows.map((r) => (
              <tr key={r.variant} className="border-b last:border-0">
                <td className={cn("py-1 pr-2 font-sans", r.readsPerSec + r.writesPerSec === best && "font-semibold text-flow-success")}>
                  {r.label}
                </td>
                <td className="py-1 pr-2 text-right">{Math.round(r.readsPerSec)}</td>
                <td className="py-1 pr-2 text-right">{Math.round(r.writesPerSec)}</td>
                <td className="py-1 pr-2 text-right">{r.worstRead} ms</td>
                <td className="py-1 text-right">{r.worstWrite} ms</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
