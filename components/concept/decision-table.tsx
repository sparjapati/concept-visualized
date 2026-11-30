import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export type DecisionRow = {
  question: string;
  /** Keyed by option name: what the answer to `question` looks like when that option fits. */
  answers: Record<string, string>;
  /** Keyed by option name: a concrete real-life scenario for that answer. */
  examples: Record<string, string>;
};

/**
 * A "how to decide" checklist: one row per question, and for each option its answer plus a
 * real-life example. A table from `md` up; stacked cards on narrow screens.
 */
export function DecisionTable({ options, rows }: { options: string[]; rows: DecisionRow[] }) {
  return (
    <div>
      <div className="hidden overflow-hidden rounded-xl border md:block">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead className="w-[22%] whitespace-normal">Question to ask</TableHead>
              {options.map((option) => (
                <TableHead key={option} className="whitespace-normal">
                  → {option}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.question} className="hover:bg-transparent">
                <TableCell className="align-top font-medium whitespace-normal">{row.question}</TableCell>
                {options.map((option) => (
                  <TableCell key={option} className="align-top whitespace-normal">
                    <p>{row.answers[option]}</p>
                    <p className="mt-2 text-muted-foreground">
                      <span className="font-medium text-foreground/80">Real-life example: </span>
                      {row.examples[option]}
                    </p>
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <ol className="space-y-4 md:hidden">
        {rows.map((row) => (
          <li key={row.question} className="rounded-xl border p-4">
            <p className="font-medium">{row.question}</p>
            <dl className="mt-3 space-y-3 text-sm">
              {options.map((option) => (
                <div key={option} className="border-l-2 pl-3">
                  <dt className="font-mono text-xs tracking-wide text-muted-foreground uppercase">
                    → {option}
                  </dt>
                  <dd className="mt-1">{row.answers[option]}</dd>
                  <dd className="mt-1 text-muted-foreground">
                    <span className="font-medium text-foreground/80">Real-life example: </span>
                    {row.examples[option]}
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ol>
    </div>
  );
}
