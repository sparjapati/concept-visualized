/**
 * The "Back to text" chip a "show me" button offers after it scrolled the page up to its visual (mostly on phones,
 * where the visual isn't beside the prose). It shows once the button has left the view, and goes away when used,
 * after a few seconds, when the reader scrolls back to the button themselves, or on leaving the page.
 */
export type BackToTextState<T> = { phase: "idle" } | { phase: "waiting" | "shown"; target: T };

export type BackToTextEvent<T> =
  /** A show-me button scrolled the page away from itself. */
  | { type: "offer"; target: T }
  | { type: "left-view"; target: T }
  | { type: "in-view"; target: T }
  /** The chip's time is up (or, while waiting, the button never left the view). */
  | { type: "expire" }
  | { type: "used" }
  | { type: "navigated" };

export const IDLE = { phase: "idle" } as const;

/** How long the chip stays up, and how long to wait for the page to scroll the button away before giving up. */
export const SHOWN_MILLIS = 6 * 1000;
export const WAIT_MILLIS = 2 * 1000;

export function backToTextReducer<T>(state: BackToTextState<T>, event: BackToTextEvent<T>): BackToTextState<T> {
  switch (event.type) {
    case "offer":
      return { phase: "waiting", target: event.target };
    case "left-view":
      return state.phase === "waiting" && state.target === event.target ? { phase: "shown", target: event.target } : state;
    case "in-view":
      // While waiting, the button is still on screen because the scroll has only just started.
      return state.phase === "shown" && state.target === event.target ? IDLE : state;
    case "expire":
    case "used":
    case "navigated":
      return IDLE;
  }
}
