import { describe, expect, it } from "vitest";
import { backToTextReducer, IDLE, type BackToTextState } from "@/lib/back-to-text";

const A = { id: "a" };
const B = { id: "b" };

const run = (events: Parameters<typeof backToTextReducer<typeof A>>[1][], from: BackToTextState<typeof A> = IDLE) =>
  events.reduce(backToTextReducer<typeof A>, from);

describe("back to text chip", () => {
  it("waits for the button to scroll out of view before showing", () => {
    expect(run([{ type: "offer", target: A }])).toEqual({ phase: "waiting", target: A });
    expect(run([{ type: "offer", target: A }, { type: "left-view", target: A }])).toEqual({ phase: "shown", target: A });
  });

  it("ignores the button still being in view while the page starts scrolling", () => {
    expect(run([{ type: "offer", target: A }, { type: "in-view", target: A }])).toEqual({ phase: "waiting", target: A });
  });

  it("hides once the reader scrolls back to the button themselves", () => {
    expect(run([{ type: "offer", target: A }, { type: "left-view", target: A }, { type: "in-view", target: A }])).toBe(IDLE);
  });

  it("hides when used, when it times out, or on leaving the page", () => {
    const shown = run([{ type: "offer", target: A }, { type: "left-view", target: A }]);
    for (const type of ["used", "expire", "navigated"] as const) expect(run([{ type }], shown)).toBe(IDLE);
  });

  it("gives up if the button never left the view", () => {
    expect(run([{ type: "offer", target: A }, { type: "expire" }])).toBe(IDLE);
  });

  it("follows the latest button, ignoring reports about an older one", () => {
    const s = run([{ type: "offer", target: A }, { type: "left-view", target: A }, { type: "offer", target: B }]);
    expect(s).toEqual({ phase: "waiting", target: B });
    expect(run([{ type: "left-view", target: A }], s)).toEqual({ phase: "waiting", target: B });
    expect(run([{ type: "in-view", target: A }], { phase: "shown", target: B })).toEqual({ phase: "shown", target: B });
  });
});
