"use client";

import { useMemo } from "react";
import { DataTable } from "@/components/concept/data-table";
import { FAN_OUTS, fanOutSweep } from "@/lib/sim/music-recognition";
import { useMusic } from "./store";

const fmt = (n: number) => n.toLocaleString("en-US");

/** Index size, clip hashes and scores for each fan-out, under the sim's current clip and noise. */
export function FanOutTable() {
  const { state } = useMusic();
  const rows = useMemo(() => fanOutSweep(state, FAN_OUTS), [state]);
  return (
    <DataTable
      caption="Fan-out trade-off, computed from the sim"
      columns={["F", "Index entries (bytes)", "Clip hashes", "True song score", "Best wrong score", "Result"]}
      rows={rows.map((r) => ({
        key: String(r.fanOut),
        cells: [
          r.fanOut === state.fanOut ? <strong key="f">{r.fanOut} (sim)</strong> : String(r.fanOut),
          `${fmt(r.indexEntries)} (${fmt(r.indexBytes)} B)`,
          fmt(r.clipHashes),
          String(r.trueScore),
          String(r.bestWrong),
          r.correct ? <span key="r" className="text-flow-success">match</span> : <span key="r" className="text-flow-failure">no match</span>,
        ],
      }))}
    />
  );
}
