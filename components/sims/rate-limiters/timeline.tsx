/** Shared geometry for the scrolling request timelines: `now` sits at the right edge. */
export const TIMELINE_W = 360;
const PAD = 6;
export const DOT_R = 2.6;
const DOT_STEP = 5.4;

/** x position of time `t` on a timeline showing the last `viewMs` up to `now`. */
export function timeX(t: number, now: number, viewMs: number): number {
  return PAD + ((t - (now - viewMs)) / viewMs) * (TIMELINE_W - 2 * PAD);
}

/** Simultaneous requests pile up in columns of this many dots, so a burst fits a short lane. */
const STACK_ROWS = 6;

/** y position of the `stack`-th of several simultaneous requests, piled up from the baseline. */
export function stackY(stack: number, height: number): number {
  return height - 5 - (stack % STACK_ROWS) * DOT_STEP;
}

/** x offset of the `stack`-th simultaneous request: each further column sits one dot to the right. */
export function stackDx(stack: number): number {
  return Math.floor(stack / STACK_ROWS) * DOT_STEP;
}

/** Times of multiples of `everyMs` that fall inside the visible part of the timeline. */
export function gridTimes(now: number, viewMs: number, everyMs: number): number[] {
  const times: number[] = [];
  for (let t = Math.ceil((now - viewMs) / everyMs) * everyMs; t <= now; t += everyMs) times.push(t);
  return times;
}

/** A dashed vertical line, e.g. a window boundary. */
export function Gridline({ x, height }: { x: number; height: number }) {
  return <line x1={x} x2={x} y1={0} y2={height} className="stroke-muted-foreground/50" strokeDasharray="2 3" />;
}
