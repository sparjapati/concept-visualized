import { cn } from "@/lib/utils";

const SPACING = {
  /** Short items, e.g. inside `ProsCons`. */
  tight: "mt-1 space-y-0.5",
  /** Sentence-length items in running prose. */
  relaxed: "space-y-1.5",
} as const;

/** A plain bulleted list of short points. */
export function BulletList({
  items,
  spacing = "tight",
}: {
  items: React.ReactNode[];
  spacing?: keyof typeof SPACING;
}) {
  return (
    <ul className={cn("list-disc pl-5", SPACING[spacing])}>
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}
