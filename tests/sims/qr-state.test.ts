import { describe, expect, it } from "vitest";
import { qrReducer, type QrState } from "@/components/sims/qr/store";
import { logoSide } from "@/lib/sim/qr";

const start: QrState = { text: "Hello", level: "M", view: "layers", flips: [], logo: 0, mask: null, scuffs: 0 };

describe("qrReducer", () => {
  it("clears the damage when the text or level changes, but not when only the view does", () => {
    const damaged = qrReducer(start, { type: "scuff", indices: [3, 9] });
    expect(damaged.flips).toEqual([3, 9]);
    expect(damaged.scuffs).toBe(1);
    expect(qrReducer(damaged, { type: "set", patch: { view: "scan" } }).flips).toEqual([3, 9]);
    expect(qrReducer(damaged, { type: "set", patch: { level: "H" } }).flips).toEqual([]);
    expect(qrReducer(damaged, { type: "set", patch: { text: "Hello!" } }).flips).toEqual([]);
  });

  it("toggles a module off again, and repairs everything including the logo", () => {
    const once = qrReducer(start, { type: "toggle", indices: [5] });
    expect(once.flips).toEqual([5]);
    expect(qrReducer(once, { type: "toggle", indices: [5] }).flips).toEqual([]);
    const messy = qrReducer({ ...once, logo: 30 }, { type: "clear" });
    expect(messy).toMatchObject({ flips: [], logo: 0 });
  });
});

describe("logoSide", () => {
  it("is zero for no logo and a share of the width otherwise", () => {
    expect(logoSide(25, 0)).toBe(0);
    expect(logoSide(25, 20)).toBe(5);
    expect(logoSide(29, 30)).toBe(9);
  });
});
