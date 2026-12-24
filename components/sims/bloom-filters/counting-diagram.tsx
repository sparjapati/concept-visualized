import { cn } from "@/lib/utils";

/** Two keys share bits 1 and 6: A sets {1, 4, 6}, B sets {1, 3, 6}. Then A is deleted. */
const A = [1, 4, 6];
const B = [1, 3, 6];
const M = 8;

const counts = (keys: number[][]) => Array.from({ length: M }, (_, i) => keys.filter((k) => k.includes(i)).length);

type Row = { label: string; values: number[]; broken?: number[]; note: string };

const ROWS: Row[] = [
  { label: "Plain bits, A and B added", values: counts([A, B]).map((c) => (c > 0 ? 1 : 0)), note: "B reads maybe" },
  {
    label: "Plain bits, A “deleted”",
    values: counts([A, B]).map((c, i) => (A.includes(i) ? 0 : c > 0 ? 1 : 0)),
    broken: [1, 6],
    note: "B now reads definitely not: a false negative",
  },
  { label: "Counters, A and B added", values: counts([A, B]), note: "B reads maybe" },
  { label: "Counters, A deleted (−1 each)", values: counts([B]), note: "B still reads maybe" },
];

const CELL = 26;
const W = M * CELL;

/** Why a plain Bloom filter can't delete and how a counting one can: a static picture. */
export function CountingDiagram() {
  return (
    <figure className="space-y-3 rounded-xl border p-4">
      {ROWS.map((row) => (
        <div key={row.label} className="space-y-1">
          <p className="text-xs font-medium">{row.label}</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <svg viewBox={`0 0 ${W} ${CELL}`} className="block w-full max-w-[220px]" role="img" aria-label={`${row.label}: ${row.values.join(" ")}. ${row.note}.`}>
              {row.values.map((v, i) => {
                const isB = B.includes(i);
                const broken = row.broken?.includes(i);
                return (
                  <g key={i}>
                    <rect
                      x={i * CELL + 1.5}
                      y={1.5}
                      width={CELL - 3}
                      height={CELL - 3}
                      rx={3}
                      className={v > 0 ? "fill-foreground/75" : "fill-muted"}
                      stroke={broken ? "var(--flow-failure)" : isB ? "var(--flow-side)" : "none"}
                      strokeWidth={broken || isB ? 2 : 0}
                      strokeDasharray={broken ? "3 2" : undefined}
                    />
                    <text x={i * CELL + CELL / 2} y={CELL / 2 + 4} textAnchor="middle" className={cn("font-mono text-[11px]", v > 0 ? "fill-background" : "fill-muted-foreground")}>
                      {v}
                    </text>
                  </g>
                );
              })}
            </svg>
            <span className={cn("text-xs", row.broken ? "text-flow-failure" : "text-muted-foreground")}>{row.note}</span>
          </div>
        </div>
      ))}
      <figcaption className="text-xs text-muted-foreground">
        Orange rings: B’s three positions (1, 3, 6). A’s are 1, 4 and 6, so the two keys share bits 1 and 6.
      </figcaption>
    </figure>
  );
}
