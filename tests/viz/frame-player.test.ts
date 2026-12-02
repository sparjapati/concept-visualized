import { describe, expect, it } from "vitest";
import { framePlayerReducer, initialFramePlayer, type FramePlayerAction, type FramePlayerState } from "@/components/viz/frame-player";

type V = "short" | "long";
const reducer = framePlayerReducer<V>((v) => (v === "short" ? 2 : 5));
const run = (s: FramePlayerState<V>, ...actions: FramePlayerAction<V>[]) => actions.reduce(reducer, s);

describe("framePlayerReducer", () => {
  it("starts on step 0 of its variant, stopped", () => {
    expect(initialFramePlayer<V>("long")).toEqual({ variant: "long", step: 0, playing: false });
  });

  it("advance moves one step and stops playing on the last one", () => {
    const s = run(initialFramePlayer<V>("short"), { type: "togglePlaying" }, { type: "advance" });
    expect(s).toMatchObject({ step: 1, playing: true });
    const e = run(s, { type: "advance" });
    expect(e).toMatchObject({ step: 2, playing: false });
    expect(run(e, { type: "advance" })).toBe(e);
  });

  it("setStep clamps to [0, total] and stops playing", () => {
    const s = run(initialFramePlayer<V>("short"), { type: "togglePlaying" }, { type: "setStep", step: 9 });
    expect(s).toMatchObject({ step: 2, playing: false });
    expect(run(s, { type: "setStep", step: -3 }).step).toBe(0);
  });

  it("togglePlaying at the end starts over from step 0", () => {
    const s = run(initialFramePlayer<V>("short"), { type: "setStep", step: 2 }, { type: "togglePlaying" });
    expect(s).toMatchObject({ step: 0, playing: true });
    expect(run(s, { type: "togglePlaying" }).playing).toBe(false);
  });

  it("setVariant starts the new variant from step 0, playing only when asked", () => {
    const s = run(initialFramePlayer<V>("short"), { type: "setStep", step: 2 }, { type: "setVariant", variant: "long" });
    expect(s).toEqual({ variant: "long", step: 0, playing: false });
    expect(run(s, { type: "setVariant", variant: "short", play: true })).toEqual({ variant: "short", step: 0, playing: true });
  });

  it("setPlaying can stop, and can resume only before the end", () => {
    const s = run(initialFramePlayer<V>("short"), { type: "togglePlaying" }, { type: "setPlaying", on: false });
    expect(s.playing).toBe(false);
    expect(run(s, { type: "setPlaying", on: true }).playing).toBe(true);
    const e = run(s, { type: "setStep", step: 2 }, { type: "setPlaying", on: true });
    expect(e.playing).toBe(false);
  });
});
