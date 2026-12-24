import { SimFrame } from "@/components/viz/sim-frame";

const THREADS = [
  { name: "T1", cell: 0 },
  { name: "T2", cell: 1 },
  { name: "T3", cell: 2 },
  { name: "T4", cell: 3 },
  { name: "T5", cell: 1 },
];
const CELLS = [3, 5, 2, 4];
const BASE = 7;

/**
 * A static picture of LongAdder: threads hash (by their probe) to padded cells, base holds the
 * uncontended updates, and sum() adds base and every cell.
 */
export function AdderCells() {
  const sum = BASE + CELLS.reduce((a, b) => a + b, 0);
  return (
    <SimFrame label="Inside a LongAdder" footnote="Illustrative values. Cell is annotated @Contended, so HotSpot pads it (128 bytes by default) to keep neighbouring cells off one cache line. T2 and T5 hash to the same cell, and a failed CAS there makes one of them rehash or the table grow.">
      <div className="mt-3 space-y-2 font-mono text-xs">
        <div className="flex flex-wrap gap-1.5">
          {THREADS.map((t) => (
            <span key={t.name} className="rounded bg-muted px-1.5 py-0.5">
              {t.name} → cell {t.cell}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap items-stretch gap-1.5">
          <span className="flex flex-col items-center rounded-md border border-flow-side/60 bg-flow-side/10 px-2 py-1">
            <span className="text-[10px] text-muted-foreground">base</span>
            <span>{BASE}</span>
            <span className="text-[10px] text-muted-foreground">before contention</span>
          </span>
          {CELLS.map((v, i) => (
            <span key={i} className="flex flex-col items-center rounded-md border border-flow-primary/50 bg-flow-primary/10 px-2 py-1">
              <span className="text-[10px] text-muted-foreground">cell {i}</span>
              <span>{v}</span>
              <span className="text-[10px] text-muted-foreground">
                {THREADS.filter((t) => t.cell === i)
                  .map((t) => t.name)
                  .join(", ")}
              </span>
            </span>
          ))}
        </div>
        <p className="rounded-md bg-muted/50 px-2 py-1.5">
          sum() = {BASE} + {CELLS.join(" + ")} = {sum}
          <span className="block text-[11px] text-muted-foreground">read one by one while other threads keep adding: not a snapshot</span>
        </p>
      </div>
    </SimFrame>
  );
}
