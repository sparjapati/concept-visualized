/** Height of the site header (`h-14`) in px: within this distance of the top it always shows. */
export const HEADER_HEIGHT = 56;
/** Scrolling less than this between two scroll events doesn't change anything, so a jittery trackpad doesn't flicker it. */
export const SCROLL_JITTER = 6;

/**
 * Whether the sticky header should be hidden after a scroll from `prevY` to `y`: it hides while the reader
 * scrolls down past the header's height and shows again as soon as they scroll up.
 */
export function nextHeaderHidden(hidden: boolean, prevY: number, y: number): boolean {
  if (y <= HEADER_HEIGHT) return false;
  const delta = y - prevY;
  if (Math.abs(delta) < SCROLL_JITTER) return hidden;
  return delta > 0;
}
