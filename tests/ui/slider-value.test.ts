import { describe, expect, it } from "vitest";
import { singleValue, thumbValues } from "@/components/ui/slider-value";

describe("thumbValues", () => {
  it("gives one thumb for a scalar value", () => {
    expect(thumbValues(5, undefined, 0, 100)).toEqual([5]);
  });
  it("gives one thumb for a scalar defaultValue", () => {
    expect(thumbValues(undefined, 7, 0, 100)).toEqual([7]);
  });
  it("keeps array values as they are", () => {
    expect(thumbValues([1, 2], undefined, 0, 100)).toEqual([1, 2]);
    expect(thumbValues(undefined, [3, 4, 5], 0, 100)).toEqual([3, 4, 5]);
  });
  it("prefers value over defaultValue", () => {
    expect(thumbValues(9, [1, 2], 0, 100)).toEqual([9]);
  });
  it("falls back to [min, max] when neither is given", () => {
    expect(thumbValues(undefined, undefined, 10, 20)).toEqual([10, 20]);
  });
});

describe("singleValue", () => {
  it("reads a scalar or the first array element", () => {
    expect(singleValue(4)).toBe(4);
    expect(singleValue([6])).toBe(6);
  });
});
