import { expect, it } from "vitest";
import { start, advance, pack, encode, sample } from "@/lib/sim/distributed-ids";

it("preserves the full 63-bit payload and rejects overflowing fields", () => {
  expect(pack(2 ** 41 - 1, 1023, 4095)).toBe("9223372036854775807");
  expect(() => pack(2 ** 41, 0, 0)).toThrow();
  expect(() => pack(0, 1024, 0)).toThrow();
  expect(() => pack(0, 0, 4096)).toThrow();
});

it("separates workers and catches duplicate assignments", () => {
  expect(start().rows[0].id).not.toEqual(start().rows[1].id);
  expect(start("shared").rows[1].duplicate).toBe(true);
  expect(advance(start(), "issue").rows[0].seq).toBe(1);
});

it("blocks on exhaustion until the next millisecond", () => {
  const full = advance(start(), "fill");
  expect(full.rows[0].seq).toBe(4095);
  expect(advance(full, "issue").rows[0].id).toBeNull();
  expect(advance(full, "next").rows[0].seq).toBe(0);
});

it("retains the high water mark through a rollback", () => {
  const back = advance(start(), "back");
  expect(back.rows[0].id).toBeNull();
  expect(advance(back, "next").rows[0].id).toBeNull();
  expect(advance(advance(back, "next"), "next").rows[0].seq).toBe(1);
});

it("formats the UUID version and variant, and encodes ULID in Crockford base32", () => {
  const bits = "f".repeat(32);
  expect(encode("v4", 0, bits)).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
  expect(encode("v7", 1, bits)).toBe("00000000-0001-7fff-bfff-ffffffffffff");
  expect(encode("ULID", 2 ** 48 - 1, bits)).toBe("7" + "Z".repeat(25));
});

it("orders distinct milliseconds but allows same-time inversions", () => {
  const entropy = ["f", "0"].map(x => x.repeat(32));
  for (const kind of ["v7", "ULID"] as const) {
    const ordered = sample(kind, entropy, false);
    expect(ordered[0].id < ordered[1].id).toBe(true);
    const tied = sample(kind, entropy, true);
    expect(tied[0].id > tied[1].id).toBe(true);
  }
});
