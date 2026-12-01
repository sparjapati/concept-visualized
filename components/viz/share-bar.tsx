export type ShareSegment = { id: string; value: number; colour: string };

/** A thin stacked bar showing how a total splits across entities; widths animate on change. */
export function ShareBar({ segments, total }: { segments: ShareSegment[]; total: number }) {
  return (
    <div className="flex h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
      {segments.map((s) => (
        <div
          key={s.id}
          className="h-full transition-[width] duration-500 ease-out motion-reduce:transition-none"
          style={{ width: `${total > 0 ? (s.value / total) * 100 : 0}%`, backgroundColor: s.colour }}
        />
      ))}
    </div>
  );
}
