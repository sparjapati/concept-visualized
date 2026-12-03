import { Bar } from "@/components/sims/load-balancing/bar";
import { SimFrame } from "@/components/viz/sim-frame";
import { REBALANCE_KEYS, rebalance } from "@/lib/sim/db-scaling";

const LABELS = {
  "mod-n": "hash mod N",
  "fixed-partitions": "1024 fixed partitions",
  "consistent-hashing": "consistent hashing",
} as const;

/** How much data moves when a fifth node joins four, under each routing scheme. */
export function RebalanceBars() {
  const results = rebalance();
  return (
    <SimFrame label="Adding a fifth node to four" meta={`${REBALANCE_KEYS.toLocaleString("en")} keys`}>
      <div className="mt-3 space-y-2">
        {results.map((r) => (
          <Bar
            key={r.method}
            className="grid-cols-[9.5rem_minmax(0,1fr)_3rem]"
            label={LABELS[r.method]}
            value={r.moved}
            max={1}
            display={`${Math.round(r.moved * 100)}%`}
            colour={r.method === "mod-n" ? "var(--flow-failure)" : "var(--flow-success)"}
          />
        ))}
      </div>
      <p className="mt-3 text-xs text-muted-foreground text-pretty">
        Share of keys whose node changes. The ideal is a fifth: only what the new node should take.
      </p>
    </SimFrame>
  );
}
