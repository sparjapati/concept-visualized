import { cn } from "@/lib/utils";

export type LegendItem = {
  label: React.ReactNode;
  /** Any CSS colour, e.g. `var(--flow-failure)` or `entityColour(0)`. */
  colour: string;
  /** dot = filled circle, square = filled tile, ring = hollow circle. */
  shape?: "dot" | "square" | "ring";
};

/** A row of swatch + label pairs explaining a visual's colours and marks. */
export function Legend({ items, className }: { items: LegendItem[]; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground", className)}>
      {items.map((item, i) => {
        const shape = item.shape ?? "dot";
        return (
          <li key={i} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className={cn("size-2.5 shrink-0", shape === "square" ? "rounded-[3px]" : "rounded-full", shape === "ring" && "border-2")}
              style={shape === "ring" ? { borderColor: item.colour } : { backgroundColor: item.colour }}
            />
            {item.label}
          </li>
        );
      })}
    </ul>
  );
}
