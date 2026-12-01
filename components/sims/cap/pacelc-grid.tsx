import { cn } from "@/lib/utils";

const CLASSES = [
  { p: "C", e: "C", name: "PC/EC", examples: "HBase, VoltDB, BigTable, MongoDB 5.0+ (default w: majority)", gist: "consistent always, latency is the price" },
  { p: "C", e: "L", name: "PC/EL", examples: "PNUTS (Yahoo)", gist: "rare" },
  { p: "A", e: "C", name: "PA/EC", examples: "Hazelcast IMDG, MongoDB before 5.0 (default w: 1)", gist: "waits for consistency normally, favours availability when split" },
  { p: "A", e: "L", name: "PA/EL", examples: "Cassandra, Riak, DynamoDB (default mode)", gist: "fast and available, eventually consistent" },
];

/** The four PACELC classes as a 2×2: rows are the partition choice, columns the healthy-network choice. */
export function PacelcGrid() {
  return (
    <div>
      <ul className="space-y-2 sm:hidden">
        {CLASSES.map((cls) => (
          <li
            key={cls.name}
            className={cn("rounded-lg border border-l-4 p-3 text-sm", cls.p === "C" ? "border-l-flow-primary" : "border-l-flow-side")}
          >
            <p className="font-mono font-semibold">{cls.name}</p>
            <p className="font-mono text-xs text-muted-foreground">
              partition → {cls.p === "C" ? "consistency" : "availability"} · else → {cls.e === "C" ? "consistency" : "latency"}
            </p>
            <p className="mt-1">{cls.examples}</p>
            <p className="text-xs text-muted-foreground">{cls.gist}</p>
          </li>
        ))}
      </ul>
      <table className="hidden w-full border-separate sm:table border-spacing-1.5 text-sm">
        <caption className="sr-only">The four PACELC classes</caption>
        <thead>
          <tr>
            <th className="w-28" />
            <th scope="col" className="font-mono text-xs font-medium text-muted-foreground">
              Else → Consistency (EC)
            </th>
            <th scope="col" className="font-mono text-xs font-medium text-muted-foreground">
              Else → Latency (EL)
            </th>
          </tr>
        </thead>
        <tbody>
          {(["C", "A"] as const).map((p) => (
            <tr key={p}>
              <th scope="row" className="text-left font-mono text-xs font-medium text-muted-foreground">
                Partition → {p === "C" ? "Consistency (PC)" : "Availability (PA)"}
              </th>
              {(["C", "L"] as const).map((e) => {
                const cls = CLASSES.find((c) => c.p === p && c.e === e)!;
                return (
                  <td
                    key={e}
                    className={cn(
                      "rounded-lg border p-3 align-top",
                      p === "C" ? "border-l-4 border-l-flow-primary" : "border-l-4 border-l-flow-side",
                    )}
                  >
                    <p className="font-mono font-semibold">{cls.name}</p>
                    <p className="mt-0.5">{cls.examples}</p>
                    <p className="text-xs text-muted-foreground">{cls.gist}</p>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
