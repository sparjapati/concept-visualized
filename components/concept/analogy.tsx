export type AnalogyItem = { analogy: string; stands_for: string };

/**
 * A real-life analogy where every element is labelled, inline, with the technical thing it
 * stands for: "analogy (**stands_for**)".
 */
export function Analogy({ items, intro }: { items: AnalogyItem[]; intro?: string }) {
  return (
    <figure className="rounded-xl border border-l-4 border-l-flow-side bg-card p-5 sm:p-6">
      <figcaption className="mb-3 font-mono text-xs font-medium tracking-widest text-flow-side uppercase">
        Real-life analogy
      </figcaption>
      {intro && <p className="mb-4 text-pretty">{intro}</p>}
      <ol className="space-y-3">
        {items.map((item, i) => (
          <li key={item.stands_for} className="flex gap-3 leading-7">
            <span
              aria-hidden
              className="mt-1 flex size-5 shrink-0 items-center justify-center rounded-full bg-flow-side/15 font-mono text-[0.7rem] text-flow-side"
            >
              {i + 1}
            </span>
            <span className="text-pretty">
              {item.analogy} (<strong className="font-semibold [overflow-wrap:anywhere]">{item.stands_for}</strong>)
            </span>
          </li>
        ))}
      </ol>
    </figure>
  );
}
