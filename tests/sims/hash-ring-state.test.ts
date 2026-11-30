import { describe, expect, it } from "vitest";
import { assignKeys, createRing, movedKeys } from "@/lib/sim/hash-ring";
import {
  KEYS,
  SERVER_NAMES,
  initialRingState,
  movesByRoute,
  ringReducer,
  type RingState,
} from "@/components/sims/hash-ring/state";

const four = ["N1", "N2", "N3", "N4"];

describe("ringReducer", () => {
  it("reports exactly movedKeys for a change", () => {
    const start = initialRingState();
    const next = ringReducer(start, { type: "add" });
    const expected = movedKeys(assignKeys(start.ring, KEYS), assignKeys(next.ring, KEYS));
    expect(next.change?.moved).toEqual(expected);
    expect(next.change?.label).toBe("Added N5");
    expect(next.assignment).toEqual(assignKeys(next.ring, KEYS));
  });

  it("ignores removing the last server and adding past the maximum", () => {
    let state: RingState = ringReducer(initialRingState(), {
      type: "scenario",
      servers: ["N1", "N2"],
      vnodes: 1,
      then: { type: "remove", server: "N2" },
    });
    expect(ringReducer(state, { type: "remove", server: "N1" })).toBe(state);

    for (let i = 0; i < SERVER_NAMES.length; i++) state = ringReducer(state, { type: "add" });
    expect(state.ring.servers).toHaveLength(SERVER_NAMES.length);
    expect(ringReducer(state, { type: "add" })).toBe(state);
  });

  it("scenario starts from the exact ring described, then applies the op", () => {
    const state = ringReducer(initialRingState(), {
      type: "scenario",
      servers: four,
      vnodes: 16,
      then: { type: "remove", server: "N2" },
    });
    const before = assignKeys(createRing(four, 16), KEYS);
    expect(state.change?.before).toEqual(before);
    expect(state.ring.servers).toEqual(["N1", "N3", "N4"]);
    expect(state.ring.vnodesPerServer).toBe(16);
  });

  it("with 1 vnode a removed server's keys all go to one successor; with 16 they spread", () => {
    const remove = (vnodes: number) => {
      const state = ringReducer(initialRingState(), {
        type: "scenario",
        servers: four,
        vnodes,
        then: { type: "remove", server: "N2" },
      });
      return movesByRoute(state.change!, state.assignment);
    };
    expect(remove(1)).toHaveLength(1);
    expect(remove(16).length).toBeGreaterThan(1);
  });

  it("clamps vnodes to the slider range and ignores no-op changes", () => {
    const start = initialRingState();
    expect(ringReducer(start, { type: "setVnodes", n: 999 }).ring.vnodesPerServer).toBe(50);
    expect(ringReducer(start, { type: "setVnodes", n: 1 })).toBe(start);
  });
});
