import { cn } from "@/lib/utils";

/** One labelled horizontal bar: a name, a fill out of `max`, and a value at the end. */
export function Bar({
  label,
  value,
  max,
  display,
  colour,
  base,
  className,
}: {
  label: React.ReactNode;
  value: number;
  max: number;
  display: React.ReactNode;
  /** Any CSS colour for the fill. */
  colour: string;
  /** An optional muted part drawn before the fill (e.g. load already there). */
  base?: number;
  className?: string;
}) {
  const pct = (v: number) => `${Math.max(0, Math.min(1, max > 0 ? v / max : 0)) * 100}%`;
  return (
    <div className={cn("grid grid-cols-[6.5rem_minmax(0,1fr)_3.5rem] items-center gap-2 text-sm", className)}>
      <span className="truncate">{label}</span>
      <span aria-hidden className="flex h-3 overflow-hidden rounded-full bg-muted">
        {base !== undefined && base > 0 && <span className="h-full bg-muted-foreground/35" style={{ width: pct(base) }} />}
        <span
          className="h-full transition-[width] duration-500 ease-out motion-reduce:transition-none"
          style={{ width: pct(value), backgroundColor: colour }}
        />
      </span>
      <span className="text-right font-mono text-xs tabular-nums">{display}</span>
    </div>
  );
}
