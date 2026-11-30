/**
 * Polar helpers for circular SVG visuals. Angles are radians, 0 at 12 o'clock when you pass
 * `fractionToAngle`, increasing clockwise (SVG's y axis points down).
 */

/** Fraction of a full turn (0…1) → angle with 0 at 12 o'clock. */
export function fractionToAngle(fraction: number): number {
  return fraction * 2 * Math.PI - Math.PI / 2;
}

/** Rounded to 0.01 so server and browser render identical attributes (their Math.cos can differ in the last bits). */
export function polarPoint(cx: number, cy: number, radius: number, angle: number): [number, number] {
  const round = (n: number) => Math.round(n * 100) / 100;
  return [round(cx + radius * Math.cos(angle)), round(cy + radius * Math.sin(angle))];
}

/** Clockwise arc path from `from` to `to` (`to` >= `from`); a sweep of a full turn draws a whole circle. */
export function arcPath(cx: number, cy: number, radius: number, from: number, to: number): string {
  const sweep = to - from;
  const [x0, y0] = polarPoint(cx, cy, radius, from);
  if (sweep >= 2 * Math.PI - 1e-6) {
    const [x1, y1] = polarPoint(cx, cy, radius, from + Math.PI);
    return `M ${x0} ${y0} A ${radius} ${radius} 0 1 1 ${x1} ${y1} A ${radius} ${radius} 0 1 1 ${x0} ${y0}`;
  }
  const [x1, y1] = polarPoint(cx, cy, radius, to);
  return `M ${x0} ${y0} A ${radius} ${radius} 0 ${sweep > Math.PI ? 1 : 0} 1 ${x1} ${y1}`;
}

/** Clockwise distance from angle `from` to angle `to`, in [0, 2π). */
export function clockwiseSweep(from: number, to: number): number {
  const turn = 2 * Math.PI;
  return (((to - from) % turn) + turn) % turn;
}
