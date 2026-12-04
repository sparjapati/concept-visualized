import { describe, expect, it } from "vitest";
import { CHANNELS, FIRST_AT, OFFLINE_UNTIL, RESULT_AT, SECOND_AT, SITUATIONS, confirm, race } from "@/lib/sim/async-confirmation";

describe("confirm", () => {
  it("never lets polling or long polling miss the result", () => {
    for (const c of ["poll", "long-poll"] as const) for (const s of SITUATIONS) expect(confirm(c, s).learnedAt, `${c} ${s}`).not.toBeNull();
  });

  it("makes polling late by up to its interval, and long polling near-instant, with the app open", () => {
    expect(confirm("poll", "foreground").learnedAt).toBe(8.1);
    expect(confirm("long-poll", "foreground").learnedAt).toBeLessThan(RESULT_AT + 0.1);
    expect(confirm("long-poll", "foreground").requests).toBe(1);
  });

  it("loses the result on a WebSocket that was down when it fired", () => {
    expect(confirm("websocket", "foreground").learnedAt).toBeLessThan(RESULT_AT + 0.1);
    expect(confirm("websocket", "backgrounded")).toMatchObject({ learnedAt: null, tone: "failure" });
    expect(confirm("websocket", "reconnect")).toMatchObject({ learnedAt: null, tone: "failure" });
  });

  it("reaches a backgrounded user only by push", () => {
    expect(confirm("push", "backgrounded").learnedAt).toBeLessThan(RESULT_AT + 1);
    for (const c of ["poll", "long-poll"] as const) expect(confirm(c, "backgrounded").tone).toBe("warning");
  });

  it("gets the combination right in every situation", () => {
    for (const s of SITUATIONS) expect(confirm("combined", s).tone, s).toBe("success");
    expect(confirm("combined", "reconnect")).toMatchObject({ learnedAt: OFFLINE_UNTIL + 0.1, via: "the fetch after reconnecting" });
  });

  it("has a caption for every case", () => {
    for (const c of CHANNELS) for (const s of SITUATIONS) expect(confirm(c, s).caption.length).toBeGreaterThan(0);
  });
});

describe("race", () => {
  it("misses a result that lands between a fetch and a later subscribe", () => {
    const mid = (FIRST_AT + SECOND_AT) / 2;
    expect(race("fetch-first", mid).missed).toBe(true);
    expect(race("subscribe-first", mid).seenBy).toEqual(["fetch", "subscribe"]);
  });

  it("never misses when subscribing first", () => {
    for (let t = 0; t <= 1; t += 0.05) expect(race("subscribe-first", t).missed, String(t)).toBe(false);
  });
});
