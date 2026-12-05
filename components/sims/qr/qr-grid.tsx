import type { Layer } from "@/lib/sim/qr";
import { entityColour } from "@/components/viz/palette";

/** Layer colours: the same family for "how to find and read it", orange for the format bits, green for the safety net. */
export const LAYER_COLOUR: Record<Layer, string> = {
  finder: "var(--flow-primary)",
  separator: "var(--flow-primary)",
  timing: entityColour(2),
  alignment: entityColour(4),
  format: "var(--flow-side)",
  dark: "var(--flow-side)",
  data: "var(--foreground)",
  ecc: "var(--flow-success)",
  remainder: "var(--muted-foreground)",
};

export const LAYER_LABEL: Record<Layer, string> = {
  finder: "Finder patterns",
  separator: "Separators",
  timing: "Timing lines",
  alignment: "Alignment pattern",
  format: "Format information",
  dark: "Dark module",
  data: "Data codewords",
  ecc: "Error-correction codewords",
  remainder: "Remainder bits",
};

/** Paths for the dark modules of a grid (one path, so a thumbnail is a single element). */
export function darkPath(modules: readonly (readonly boolean[])[]): string {
  let d = "";
  modules.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) d += `M${x} ${y}h1v1h-1z`;
    }),
  );
  return d;
}
