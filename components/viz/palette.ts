/** Number of categorical identity colours defined as `--entity-1…n` in app/globals.css. */
export const ENTITY_COLOUR_COUNT = 6;

/** CSS colour for the i-th entity (0-based), cycling past the palette size. */
export function entityColour(index: number): string {
  return `var(--entity-${(index % ENTITY_COLOUR_COUNT) + 1})`;
}

/** Colour for a named entity, by its position in a fixed list of names; muted when unknown or null. */
export function entityColourOf(names: readonly string[], name: string | null | undefined): string {
  const index = name ? names.indexOf(name) : -1;
  return index >= 0 ? entityColour(index) : "var(--muted-foreground)";
}
