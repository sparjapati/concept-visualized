import { cn } from "@/lib/utils";

export type Term = { term: string; detail: React.ReactNode };

/** Short term → explanation pairs, e.g. systems that use a technique, or related ideas. */
export function TermList({ items, columns = 1 }: { items: Term[]; columns?: 1 | 2 }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-3", columns === 2 && "sm:grid-cols-2")}>
      {items.map((item) => (
        <div key={item.term} className="min-w-0 border-l-2 border-l-flow-primary/50 pl-3">
          <dt className="font-medium">{item.term}</dt>
          <dd className="text-sm text-muted-foreground">{item.detail}</dd>
        </div>
      ))}
    </dl>
  );
}
