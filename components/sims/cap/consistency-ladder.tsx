import { cn } from "@/lib/utils";

const RUNGS = [
  { name: "Linearizable", detail: "every read sees the latest committed write; one global order", note: "CAP’s C" },
  { name: "Sequential", detail: "one global order, not necessarily real-time" },
  {
    name: "Causal",
    detail: "causally-related operations are seen in order by everyone",
    note: "essentially the strongest that stays available",
  },
  { name: "Session guarantees", detail: "per-client promises: read-your-writes, monotonic reads, monotonic writes, writes-follow-reads" },
  { name: "Eventual", detail: "replicas converge, with no bound and no ordering promise" },
];

/** Consistency models from strongest to weakest, with causal marked as the most an available system can offer. */
export function ConsistencyLadder() {
  return (
    <figure className="rounded-2xl border bg-card p-4 sm:p-5">
      <figcaption className="flex justify-between font-mono text-xs font-medium tracking-widest text-muted-foreground uppercase">
        <span>Consistency ladder</span>
      </figcaption>
      <ol className="mt-3 space-y-1.5" aria-label="From strongest to weakest">
        {RUNGS.map((rung, i) => (
          <li key={rung.name}>
            {rung.name === "Causal" && (
              <p className="my-2 flex items-center gap-2 text-xs text-flow-side">
                <span aria-hidden className="h-px flex-1 border-t border-dashed border-flow-side" />
                above: can’t stay available during a partition · causal is essentially the ceiling
                <span aria-hidden className="h-px flex-1 border-t border-dashed border-flow-side" />
              </p>
            )}
            <div className="flex items-stretch gap-3">
              <span
                aria-hidden
                className="w-1.5 shrink-0 rounded-full bg-flow-primary"
                style={{ opacity: 1 - i * 0.18 }}
              />
              <div className={cn("flex-1 rounded-lg border px-3 py-1.5 text-sm", rung.name === "Causal" && "border-flow-side/50")}>
                <p className="font-medium">
                  {rung.name}
                  {rung.note && <span className="ml-2 font-mono text-[0.7rem] font-normal text-muted-foreground">{rung.note}</span>}
                </p>
                <p className="text-xs leading-5 text-muted-foreground">{rung.detail}</p>
              </div>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-2 flex justify-between font-mono text-[0.7rem] text-muted-foreground" aria-hidden>
        <span>↑ strongest</span>
        <span>weakest ↓</span>
      </p>
    </figure>
  );
}
