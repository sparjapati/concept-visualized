import { describe, expect, it } from "vitest";
import {
  LEVELS,
  REMAINDER_BITS,
  MASK_COUNT,
  applyDamage,
  blockBudgets,
  blockInfo,
  buildDataCodewords,
  capacityBytes,
  chooseVersion,
  damagedCodewords,
  decode,
  encode,
  formatBits,
  gfMul,
  interleave,
  rsDecode,
  rsEncode,
  rsGenerator,
  scan,
  scuffModules,
  utf8Bytes,
  type Level,
  type QrCode,
} from "@/lib/sim/qr";
import { GOLDEN } from "./qr-golden";

function must(text: string, level: Level, mask?: number): QrCode {
  const r = encode(text, level, mask);
  if (!r.ok) throw new Error(r.reason);
  return r.code;
}

const toRows = (m: boolean[][]) => m.map((row) => row.map((d) => (d ? "1" : "0")).join(""));

describe("Reed-Solomon over GF(256)", () => {
  it("multiplies with the 0x11D reduction", () => {
    expect(gfMul(2, 128)).toBe(0x1d);
    expect(gfMul(0, 77)).toBe(0);
    expect(gfMul(1, 77)).toBe(77);
  });

  it("builds the published generator polynomial for 7 ECC codewords", () => {
    // x^7 + a^87 x^6 + a^229 x^5 + a^146 x^4 + a^149 x^3 + a^238 x^2 + a^102 x + a^21, as integers
    expect(rsGenerator(7)).toEqual([127, 122, 154, 164, 11, 68, 117]);
  });

  it("matches the well-known HELLO WORLD 1-M ECC bytes", () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    expect(rsEncode(data, 10)).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });

  it("corrects up to ecc/2 wrong codewords and reports where", () => {
    const data = Array.from({ length: 16 }, (_, i) => (i * 37 + 11) & 0xff);
    const word = [...data, ...rsEncode(data, 10)];
    const damaged = [...word];
    for (const i of [0, 7, 15, 19, 25]) damaged[i] ^= 0x5a + i;
    const r = rsDecode(damaged, 10);
    expect(r.ok).toBe(true);
    expect(r.codeword).toEqual(word);
    expect(r.corrected).toEqual([0, 7, 15, 19, 25]);
  });

  it("gives up beyond the budget instead of returning wrong data silently", () => {
    const data = Array.from({ length: 16 }, (_, i) => (i * 37 + 11) & 0xff);
    const word = [...data, ...rsEncode(data, 10)];
    let failures = 0;
    for (let seed = 0; seed < 20; seed++) {
      const damaged = [...word];
      for (let k = 0; k < 6; k++) damaged[(seed * 3 + k * 4) % word.length] ^= 1 + ((seed + k * 29) % 254);
      const r = rsDecode(damaged, 10);
      if (!r.ok) failures++;
      else expect(r.codeword).not.toEqual(damaged);
    }
    expect(failures).toBeGreaterThan(10);
  });
});

describe("capacity and block structure", () => {
  it("has the published byte-mode capacities for versions 1 to 3", () => {
    const cap = (v: number) => LEVELS.map((l) => capacityBytes(v, l));
    expect(cap(1)).toEqual([17, 14, 11, 7]);
    expect(cap(2)).toEqual([32, 26, 20, 14]);
    expect(cap(3)).toEqual([53, 42, 32, 24]);
  });

  it("splits version 3 Q and H into two blocks, and every other case into one", () => {
    expect(blockInfo(3, "Q")).toMatchObject({ blocks: 2, data: 17, ecc: 18, correctable: 9 });
    expect(blockInfo(3, "H").blocks).toBe(2);
    expect(blockInfo(3, "M").blocks).toBe(1);
    for (const v of [1, 2, 3]) for (const l of LEVELS) expect(blockInfo(v, l).total).toBe([26, 44, 70][v - 1]);
  });

  it("picks the smallest version that fits, and refuses beyond version 3", () => {
    expect(chooseVersion(17, "L")).toBe(1);
    expect(chooseVersion(18, "L")).toBe(2);
    expect(chooseVersion(25, "H")).toBeNull();
    const r = encode("x".repeat(25), "H");
    expect(r.ok).toBe(false);
  });
});

describe("data codewords", () => {
  it("starts with the byte-mode indicator and length, then pads with EC 11", () => {
    const { codewords, usedCount } = buildDataCodewords(utf8Bytes("Hi"), 1, "L");
    expect(codewords).toHaveLength(19);
    expect(codewords[0]).toBe(0b01000000 | 0); // 0100 then the high nibble of length 2 (0000)
    expect(codewords.slice(0, 4)).toEqual([0x40, 0x24, 0x86, 0x90]);
    expect(codewords.slice(4, 8)).toEqual([0xec, 0x11, 0xec, 0x11]);
    expect(usedCount).toBe(4);
  });

  it("interleaves two blocks column by column, data first then ECC", () => {
    const data = Array.from({ length: 34 }, (_, i) => i);
    const { sequence } = interleave(data, 3, "Q");
    expect(sequence).toHaveLength(70);
    expect(sequence.slice(0, 4)).toEqual([0, 17, 1, 18]);
  });
});

describe("format information", () => {
  it("has the known values for M mask 0 and L mask 0", () => {
    expect(formatBits("M", 0).toString(2).padStart(15, "0")).toBe("101010000010010");
    expect(formatBits("L", 0).toString(2).padStart(15, "0")).toBe("111011111000100");
  });

  it("is a codeword at Hamming distance at least 7 from every other", () => {
    const all = LEVELS.flatMap((l) => Array.from({ length: 8 }, (_, m) => formatBits(l, m)));
    expect(new Set(all).size).toBe(32);
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        let d = 0;
        for (let v = all[i] ^ all[j]; v; v >>>= 1) d += v & 1;
        expect(d).toBeGreaterThanOrEqual(7);
      }
    }
  });
});

describe("the finished symbol", () => {
  it("matches an independent encoder module for module, for every golden case", () => {
    for (const g of GOLDEN) {
      const code = must(g.text, g.level, g.forced ? g.mask : undefined);
      expect(code.version, g.text).toBe(g.version);
      expect(code.mask, `${g.text} ${g.level}`).toBe(g.mask);
      expect(toRows(code.modules), `${g.text} ${g.level} mask ${g.mask}`).toEqual(g.rows);
    }
  });

  it("has finders in three corners, timing lines, and the dark module", () => {
    const c = must("Hello", "M");
    expect(c.size).toBe(21);
    const m = c.modules;
    for (const [ox, oy] of [[0, 0], [14, 0], [0, 14]]) {
      expect(m[oy][ox] && m[oy + 6][ox + 6] && m[oy + 3][ox + 3]).toBe(true);
      expect(m[oy + 1][ox + 1]).toBe(false);
    }
    expect([8, 9, 10, 11, 12].map((i) => m[6][i])).toEqual([true, false, true, false, true]);
    expect(m[13][8]).toBe(true);
    expect(c.layers[6][10]).toBe("timing");
  });

  it("puts an alignment pattern in version 2 and up only", () => {
    expect(must("x".repeat(18), "L").layers[18][18]).toBe("alignment");
    expect(must("Hello", "L").layers.flat()).not.toContain("alignment");
  });

  it("uses every module exactly once: function patterns, codewords and remainder", () => {
    for (const [text, level] of [["Hello", "L"], ["x".repeat(30), "M"], ["x".repeat(24), "H"]] as const) {
      const c = must(text, level);
      const count = (layer: string) => c.layers.flat().filter((l) => l === layer).length;
      expect(count("data")).toBe(c.info.totalData * 8);
      expect(count("ecc")).toBe(c.info.totalEcc * 8);
      expect(count("remainder")).toBe(REMAINDER_BITS[c.version]);
      expect(count("format")).toBe(30);
      expect(count("dark")).toBe(1);
    }
  });

  it("scores all 8 masks and picks the lowest penalty", () => {
    const c = must("https://example.com", "M");
    expect(c.penalties).toHaveLength(MASK_COUNT);
    expect(c.penalties[c.mask]).toBe(Math.min(...c.penalties));
    expect(c.maskForced).toBe(false);
    const forced = must("https://example.com", "M", 5);
    expect(forced.mask).toBe(5);
    expect(forced.maskForced).toBe(true);
  });
});

describe("decoding and damage", () => {
  it("round-trips every level and version, with every mask", () => {
    for (const level of LEVELS) {
      for (const text of ["Hi", "https://example.com/a", "héllo wörld ✓"]) {
        for (let mask = 0; mask < MASK_COUNT; mask++) {
          const c = encode(text, level, mask);
          if (!c.ok) continue;
          const d = decode(c.code.modules);
          expect(d.ok && d.text, `${text} ${level} ${mask}`).toBe(text);
        }
      }
    }
  });

  it("recovers from damage inside the budget and fails beyond it", () => {
    const code = must("https://example.com", "M"); // version 2-M: 16 ECC codewords, budget 8
    const total = code.info.total;
    // damage one module in each of the first n codewords
    const flipsFor = (n: number) => {
      const flips = new Set<number>();
      for (let cw = 0; cw < n; cw++) {
        outer: for (let y = 0; y < code.size; y++) for (let x = 0; x < code.size; x++) if (code.codewordAt[y][x] === cw) { flips.add(y * code.size + x); break outer; }
      }
      return flips;
    };
    expect(total).toBe(44);
    const within = applyDamage(code, { flips: flipsFor(8), logo: 0 });
    const w = scan(code, within);
    expect(w).toMatchObject({ ok: true, intact: true });
    expect(damagedCodewords(code, within.changed)).toHaveLength(8);
    const beyond = applyDamage(code, { flips: flipsFor(9), logo: 0 });
    expect(scan(code, beyond).ok).toBe(false);
  });

  it("counts damaged codewords per block against ecc/2", () => {
    const code = must("x".repeat(30), "Q"); // version 3-Q, two blocks of 18 ECC, budget 9 each
    const b = blockBudgets(code, [0, 2, 4, 1]);
    expect(b).toEqual([
      { block: 0, damaged: 3, budget: 9 },
      { block: 1, damaged: 1, budget: 9 },
    ]);
  });

  it("many flips inside one codeword cost only one codeword", () => {
    const code = must("Hello", "L");
    const flips = new Set<number>();
    for (let y = 0; y < code.size; y++) for (let x = 0; x < code.size; x++) if (code.codewordAt[y][x] === 3) flips.add(y * code.size + x);
    const g = applyDamage(code, { flips, logo: 0 });
    expect(g.changed.size).toBe(8);
    expect(damagedCodewords(code, g.changed)).toEqual([3]);
    expect(scan(code, g)).toMatchObject({ ok: true, intact: true });
  });

  it("survives a centre logo at H but not the same logo at L", () => {
    const text = "https://example.com";
    const h = must(text, "H"); // version 3
    const small = applyDamage(h, { flips: new Set(), logo: 7 });
    expect(scan(h, small)).toMatchObject({ ok: true, intact: true });
    const l = must(text, "L");
    const same = applyDamage(l, { flips: new Set(), logo: 9 });
    expect(scan(l, same).ok).toBe(false);
  });

  it("can't locate the code when a finder pattern is wrecked, whatever the ECC", () => {
    const code = must("Hello", "H");
    const flips = new Set<number>();
    for (let y = 2; y <= 4; y++) flips.add(y * code.size + 3);
    for (let x = 2; x <= 4; x++) flips.add(3 * code.size + x);
    const r = scan(code, applyDamage(code, { flips, logo: 0 }));
    expect(r.ok).toBe(false);
  });

  it("survives damage to one copy of the format information", () => {
    const code = must("Hello", "M");
    const flips = new Set<number>([8 * code.size + 0, 8 * code.size + 1, 8 * code.size + 2, 8 * code.size + 3]);
    // row 8, columns 0 to 3 are part of the first format copy (x = column, y = 8)
    const g = applyDamage(code, { flips, logo: 0 });
    expect(scan(code, g)).toMatchObject({ ok: true, intact: true });
  });

  it("scuffs deterministically and only touches codeword modules", () => {
    const code = must("Hello", "M");
    const a = scuffModules(code, 12, 1);
    expect(a).toEqual(scuffModules(code, 12, 1));
    expect(new Set(a).size).toBe(12);
    expect(a).not.toEqual(scuffModules(code, 12, 2));
    for (const i of a) expect(code.codewordAt[Math.floor(i / code.size)][i % code.size]).toBeGreaterThanOrEqual(0);
  });
});
