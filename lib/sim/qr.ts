/**
 * A small but real QR encoder and decoder (versions 1 to 3, byte mode, error-correction levels
 * L/M/Q/H): Reed-Solomon over GF(256), function patterns, zigzag placement, the 8 masks with
 * penalty scoring, and format information with its BCH code. The decoder runs the whole thing
 * backwards, including a Berlekamp-Massey Reed-Solomon decoder, so "damage the code" is a real
 * experiment rather than a percentage.
 */

export type Level = "L" | "M" | "Q" | "H";
export const LEVELS: readonly Level[] = ["L", "M", "Q", "H"];
export const MAX_VERSION = 3;

/** Bits stored in the format information for each level (not in alphabetical order, by design of the spec). */
const LEVEL_BITS: Record<Level, number> = { L: 1, M: 0, Q: 3, H: 2 };

/** Per version and level: data codewords per block, ECC codewords per block, and number of blocks. */
const BLOCKS: Record<number, Record<Level, { data: number; ecc: number; blocks: number }>> = {
  1: {
    L: { data: 19, ecc: 7, blocks: 1 },
    M: { data: 16, ecc: 10, blocks: 1 },
    Q: { data: 13, ecc: 13, blocks: 1 },
    H: { data: 9, ecc: 17, blocks: 1 },
  },
  2: {
    L: { data: 34, ecc: 10, blocks: 1 },
    M: { data: 28, ecc: 16, blocks: 1 },
    Q: { data: 22, ecc: 22, blocks: 1 },
    H: { data: 16, ecc: 28, blocks: 1 },
  },
  3: {
    L: { data: 55, ecc: 15, blocks: 1 },
    M: { data: 44, ecc: 26, blocks: 1 },
    Q: { data: 17, ecc: 18, blocks: 2 },
    H: { data: 13, ecc: 22, blocks: 2 },
  },
};

/** Modules left over after the codewords, filled with light modules. */
export const REMAINDER_BITS: Record<number, number> = { 1: 0, 2: 7, 3: 7 };

export function sizeOf(version: number): number {
  return 17 + 4 * version;
}

export type BlockInfo = { data: number; ecc: number; blocks: number; totalData: number; totalEcc: number; total: number; correctable: number };

export function blockInfo(version: number, level: Level): BlockInfo {
  const b = BLOCKS[version][level];
  return {
    ...b,
    totalData: b.data * b.blocks,
    totalEcc: b.ecc * b.blocks,
    total: (b.data + b.ecc) * b.blocks,
    correctable: Math.floor(b.ecc / 2),
  };
}

/** The most bytes a version can hold in byte mode: 4 mode bits and 8 count bits come off the top. */
export function capacityBytes(version: number, level: Level): number {
  return Math.floor((blockInfo(version, level).totalData * 8 - 12) / 8);
}

/** Smallest version (1 to 3) that holds `bytes`, or null when even version 3 is too small. */
export function chooseVersion(bytes: number, level: Level): number | null {
  for (let v = 1; v <= MAX_VERSION; v++) if (bytes <= capacityBytes(v, level)) return v;
  return null;
}

// ---------------------------------------------------------------------------------------------
// Reed-Solomon over GF(256), primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11D)
// ---------------------------------------------------------------------------------------------

const EXP = new Array<number>(512).fill(0);
const LOG = new Array<number>(256).fill(0);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

export function gfMul(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
}

function gfDiv(a: number, b: number): number {
  if (b === 0) throw new Error("division by zero in GF(256)");
  return a === 0 ? 0 : EXP[(LOG[a] + 255 - LOG[b]) % 255];
}

export function gfPow(exp: number): number {
  return EXP[((exp % 255) + 255) % 255];
}

/** The generator polynomial (x - a^0)(x - a^1)...(x - a^(degree-1)), highest power first, leading 1 dropped. */
export function rsGenerator(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly.slice(1);
}

/** The ECC codewords of one block: the remainder of data(x) * x^degree divided by the generator. */
export function rsEncode(data: readonly number[], degree: number): number[] {
  const gen = rsGenerator(degree);
  const rem = new Array<number>(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ rem.shift()!;
    rem.push(0);
    for (let i = 0; i < degree; i++) rem[i] ^= gfMul(gen[i], factor);
  }
  return rem;
}

export type RsResult = { ok: boolean; codeword: number[]; corrected: number[] };

/**
 * Corrects up to degree/2 wrong codewords at unknown positions (Berlekamp-Massey for the error
 * locator, Chien search for where, Forney for what). `corrected` lists the positions it fixed.
 */
export function rsDecode(received: readonly number[], degree: number): RsResult {
  const n = received.length;
  const word = [...received];
  const syndromes: number[] = [];
  for (let j = 0; j < degree; j++) {
    let s = 0;
    for (const c of word) s = gfMul(s, EXP[j]) ^ c;
    syndromes.push(s);
  }
  if (syndromes.every((s) => s === 0)) return { ok: true, codeword: word, corrected: [] };

  // Berlekamp-Massey: the shortest recurrence (locator polynomial, lowest power first) that makes every syndrome.
  const locator = [1];
  let previous = [1];
  let length = 0;
  let shift = 1;
  let lastDiscrepancy = 1;
  for (let i = 0; i < degree; i++) {
    let d = syndromes[i];
    for (let k = 1; k <= length; k++) d ^= gfMul(locator[k] ?? 0, syndromes[i - k]);
    if (d === 0) {
      shift++;
      continue;
    }
    const before = [...locator];
    const scale = gfDiv(d, lastDiscrepancy);
    while (locator.length < previous.length + shift) locator.push(0);
    for (let k = 0; k < previous.length; k++) locator[k + shift] ^= gfMul(scale, previous[k]);
    if (2 * length <= i) {
      length = i + 1 - length;
      previous = before;
      lastDiscrepancy = d;
      shift = 1;
    } else {
      shift++;
    }
  }
  if (length > Math.floor(degree / 2)) return { ok: false, codeword: word, corrected: [] };

  // Chien search: positions p (power of x) where locator(a^-p) = 0.
  const positions: number[] = [];
  for (let p = 0; p < n; p++) {
    let v = 0;
    for (let k = 0; k < locator.length; k++) v ^= gfMul(locator[k], gfPow(-p * k));
    if (v === 0) positions.push(p);
  }
  if (positions.length !== length) return { ok: false, codeword: word, corrected: [] };

  // Forney: error values from the evaluator omega = syndromes * locator mod x^degree.
  const omega = new Array<number>(degree).fill(0);
  for (let i = 0; i < degree; i++) for (let k = 0; k < locator.length && k <= i; k++) omega[i] ^= gfMul(syndromes[i - k], locator[k]);
  const corrected: number[] = [];
  for (const p of positions) {
    const xInv = gfPow(-p);
    let num = 0;
    for (let k = 0; k < omega.length; k++) num ^= gfMul(omega[k], gfPow(-p * k));
    let den = 0;
    for (let k = 1; k < locator.length; k += 2) den ^= gfMul(locator[k], gfPow(-p * (k - 1)));
    if (den === 0 || xInv === 0) return { ok: false, codeword: word, corrected: [] };
    const magnitude = gfMul(gfPow(p), gfDiv(num, den));
    word[n - 1 - p] ^= magnitude;
    corrected.push(n - 1 - p);
  }
  // A miscorrection (more errors than the budget) shows up as non-zero syndromes afterwards.
  for (let j = 0; j < degree; j++) {
    let s = 0;
    for (const c of word) s = gfMul(s, EXP[j]) ^ c;
    if (s !== 0) return { ok: false, codeword: [...received], corrected: [] };
  }
  return { ok: true, codeword: word, corrected: corrected.sort((a, b) => a - b) };
}

// ---------------------------------------------------------------------------------------------
// Data codewords
// ---------------------------------------------------------------------------------------------

export function utf8Bytes(text: string): number[] {
  return Array.from(new TextEncoder().encode(text));
}

export type DataCodewords = {
  codewords: number[];
  /** How many leading codewords carry message bits (mode, count, payload); the rest are terminator and padding. */
  usedCount: number;
};

/** Mode 0100 (byte), an 8-bit count, the bytes, a terminator, then 0xEC / 0x11 padding up to the data capacity. */
export function buildDataCodewords(bytes: readonly number[], version: number, level: Level): DataCodewords {
  const capacityBits = blockInfo(version, level).totalData * 8;
  const bits: number[] = [];
  const push = (value: number, count: number) => {
    for (let i = count - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, 8);
  for (const b of bytes) push(b, 8);
  if (bits.length > capacityBits) throw new Error("text does not fit this version");
  const usedCount = Math.ceil(bits.length / 8);
  push(0, Math.min(4, capacityBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) codewords.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  for (let pad = 0xec; codewords.length < capacityBits / 8; pad = pad === 0xec ? 0x11 : 0xec) codewords.push(pad);
  return { codewords, usedCount };
}

/** Splits into blocks, appends each block's ECC, and interleaves: data column by column, then ECC column by column. */
export function interleave(data: readonly number[], version: number, level: Level): { sequence: number[]; blockEcc: number[][] } {
  const info = blockInfo(version, level);
  const blocks: number[][] = [];
  for (let b = 0; b < info.blocks; b++) blocks.push(data.slice(b * info.data, (b + 1) * info.data));
  const blockEcc = blocks.map((block) => rsEncode(block, info.ecc));
  const sequence: number[] = [];
  for (let i = 0; i < info.data; i++) for (const block of blocks) sequence.push(block[i]);
  for (let i = 0; i < info.ecc; i++) for (const ecc of blockEcc) sequence.push(ecc[i]);
  return { sequence, blockEcc };
}

// ---------------------------------------------------------------------------------------------
// The grid: function patterns, format information, zigzag placement, masks
// ---------------------------------------------------------------------------------------------

export type Layer = "finder" | "separator" | "timing" | "alignment" | "format" | "dark" | "data" | "ecc" | "remainder";
export const LAYERS: readonly Layer[] = ["finder", "separator", "timing", "alignment", "format", "dark", "data", "ecc", "remainder"];

type Template = {
  size: number;
  isFunction: boolean[][];
  base: boolean[][];
  layers: Layer[][];
};

/** Coordinates (column x, row y) of the 15 format bits, for both copies; `bit` 0 is the least significant. */
export function formatPositions(size: number): { x: number; y: number; bit: number; copy: 0 | 1 }[] {
  const out: { x: number; y: number; bit: number; copy: 0 | 1 }[] = [];
  for (let i = 0; i <= 5; i++) out.push({ x: 8, y: i, bit: i, copy: 0 });
  out.push({ x: 8, y: 7, bit: 6, copy: 0 }, { x: 8, y: 8, bit: 7, copy: 0 }, { x: 7, y: 8, bit: 8, copy: 0 });
  for (let i = 9; i < 15; i++) out.push({ x: 14 - i, y: 8, bit: i, copy: 0 });
  for (let i = 0; i < 8; i++) out.push({ x: size - 1 - i, y: 8, bit: i, copy: 1 });
  for (let i = 8; i < 15; i++) out.push({ x: 8, y: size - 15 + i, bit: i, copy: 1 });
  return out;
}

/** The 15 format bits: 5 data bits (level, mask) plus a 10-bit BCH remainder, XORed with 101010000010010. */
export function formatBits(level: Level, mask: number): number {
  const data = (LEVEL_BITS[level] << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

const templates = new Map<number, Template>();

function buildTemplate(version: number): Template {
  const cached = templates.get(version);
  if (cached) return cached;
  const size = sizeOf(version);
  const base = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const isFunction = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const layers = Array.from({ length: size }, () => new Array<Layer>(size).fill("data"));
  const set = (x: number, y: number, dark: boolean, layer: Layer) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    base[y][x] = dark;
    isFunction[y][x] = true;
    layers[y][x] = layer;
  };
  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0, "timing");
    set(i, 6, i % 2 === 0, "timing");
  }
  for (const [cx, cy] of [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
  ]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, dist !== 2 && dist !== 4, dist === 4 ? "separator" : "finder");
      }
    }
  }
  if (version >= 2) {
    const c = size - 7;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(c + dx, c + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1, "alignment");
  }
  for (const p of formatPositions(size)) set(p.x, p.y, false, "format");
  set(8, size - 8, true, "dark");
  const template = { size, isFunction, base, layers };
  templates.set(version, template);
  return template;
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => ((((x + y) % 2) + ((x * y) % 3)) % 2) === 0,
];
export const MASK_COUNT = MASKS.length;

export const MASK_RULES = [
  "(x + y) mod 2 = 0",
  "y mod 2 = 0",
  "x mod 3 = 0",
  "(x + y) mod 3 = 0",
  "(x div 3 + y div 2) mod 2 = 0",
  "(x·y) mod 2 + (x·y) mod 3 = 0",
  "((x·y) mod 2 + (x·y) mod 3) mod 2 = 0",
  "((x + y) mod 2 + (x·y) mod 3) mod 2 = 0",
];

/** Walks the data modules in the zigzag order: two-column strips from the right, alternating up and down, skipping column 6. */
export function zigzag(size: number, isFunction: boolean[][]): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = upward ? size - 1 - vert : vert;
        if (!isFunction[y][x]) out.push({ x, y });
      }
    }
  }
  return out;
}

/**
 * Rule 3: dark-light-dark-dark-dark-light-dark (1:1:3:1:1, the look of a finder pattern) with four
 * light modules before or after it scores 40. Off the edge of the symbol counts as light.
 */
function finderLikePenalty(line: readonly boolean[]): number {
  const core = [true, false, true, true, true, false, true];
  const lightBetween = (from: number, to: number) => {
    for (let i = Math.max(from, 0); i < Math.min(to, line.length); i++) if (line[i]) return false;
    return true;
  };
  let score = 0;
  for (let i = 0; i + 7 <= line.length; ) {
    if (!core.every((c, k) => line[i + k] === c)) {
      i++;
      continue;
    }
    if (lightBetween(i - 4, i) || lightBetween(i + 7, i + 11)) {
      score += 40;
      i += 7;
    } else {
      i += 4;
    }
  }
  return score;
}

export type PenaltyScore = { total: number; runs: number; blocks: number; finderLike: number; balance: number };

export function penalty(modules: readonly (readonly boolean[])[]): PenaltyScore {
  const size = modules.length;
  let runs = 0;
  let blocks = 0;
  let finderLike = 0;
  let dark = 0;

  const lines: boolean[][] = [];
  for (let i = 0; i < size; i++) {
    lines.push([...modules[i]]);
    lines.push(modules.map((row) => row[i]));
  }
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && line[i] === line[i - 1]) run++;
      else {
        if (run >= 5) runs += 3 + (run - 5);
        run = 1;
      }
    }
    finderLike += finderLikePenalty(line);
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (modules[y][x]) dark++;
      if (x + 1 < size && y + 1 < size) {
        const v = modules[y][x];
        if (v === modules[y][x + 1] && v === modules[y + 1][x] && v === modules[y + 1][x + 1]) blocks += 3;
      }
    }
  }
  const total = size * size;
  const balance = Math.floor(Math.abs(dark * 20 - total * 10) / total) * 10;
  return { total: runs + blocks + finderLike + balance, runs, blocks, finderLike, balance };
}

export type QrCode = {
  text: string;
  bytes: number[];
  version: number;
  level: Level;
  size: number;
  mask: number;
  /** True when the mask was forced rather than picked by the lowest penalty. */
  maskForced: boolean;
  /** The finished symbol, row by row; true is dark. */
  modules: boolean[][];
  layers: Layer[][];
  /** For a data or ECC module, the index of its codeword in the interleaved sequence; -1 elsewhere. */
  codewordAt: number[][];
  /** Penalty score of each of the 8 masks. */
  penalties: number[];
  /** The four rule scores behind each mask's penalty. */
  penaltyDetail: PenaltyScore[];
  /** The interleaved codeword sequence as placed in the grid: data codewords, then ECC codewords. */
  codewords: number[];
  dataCodewords: number[];
  usedCount: number;
  info: BlockInfo;
};

export type EncodeResult = { ok: true; code: QrCode } | { ok: false; reason: string };

function maskedMatrix(template: Template, placed: boolean[][], mask: number, level: Level, withFormat = true): boolean[][] {
  const size = template.size;
  const m = placed.map((row) => [...row]);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!template.isFunction[y][x] && MASKS[mask](x, y)) m[y][x] = !m[y][x];
  if (!withFormat) return m;
  const bits = formatBits(level, mask);
  for (const p of formatPositions(size)) m[p.y][p.x] = ((bits >>> p.bit) & 1) === 1;
  return m;
}

/** Encodes `text` as UTF-8 bytes in the smallest version that fits. `forceMask` overrides the penalty-based choice. */
export function encode(text: string, level: Level, forceMask?: number): EncodeResult {
  const bytes = utf8Bytes(text);
  const version = chooseVersion(bytes.length, level);
  if (version === null) {
    return { ok: false, reason: `${bytes.length} bytes is too long: the largest code here (version ${MAX_VERSION}, level ${level}) holds ${capacityBytes(MAX_VERSION, level)}.` };
  }
  const template = buildTemplate(version);
  const { size } = template;
  const { codewords: dataCodewords, usedCount } = buildDataCodewords(bytes, version, level);
  const { sequence } = interleave(dataCodewords, version, level);
  const info = blockInfo(version, level);

  const placed = template.base.map((row) => [...row]);
  const layers = template.layers.map((row) => [...row]);
  const codewordAt = Array.from({ length: size }, () => new Array<number>(size).fill(-1));
  const cells = zigzag(size, template.isFunction);
  cells.forEach(({ x, y }, i) => {
    const cw = i >> 3;
    if (cw < sequence.length) {
      placed[y][x] = ((sequence[cw] >>> (7 - (i & 7))) & 1) === 1;
      codewordAt[y][x] = cw;
      layers[y][x] = cw < info.totalData ? "data" : "ecc";
    } else {
      layers[y][x] = "remainder";
    }
  });

  const candidates = MASKS.map((_, mask) => maskedMatrix(template, placed, mask, level));
  // As ISO 18004 section 7.8 has it, a mask is scored on the symbol before the format information is written.
  const penaltyDetail = MASKS.map((_, mask) => penalty(maskedMatrix(template, placed, mask, level, false)));
  const penalties = penaltyDetail.map((p) => p.total);
  const best = penalties.indexOf(Math.min(...penalties));
  const maskForced = forceMask !== undefined && forceMask >= 0 && forceMask < MASK_COUNT;
  const mask = maskForced ? forceMask : best;
  return {
    ok: true,
    code: {
      text,
      bytes,
      version,
      level,
      size,
      mask,
      maskForced,
      modules: candidates[mask],
      layers,
      codewordAt,
      penalties,
      penaltyDetail,
      codewords: sequence,
      dataCodewords,
      usedCount,
      info,
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Damage and decoding
// ---------------------------------------------------------------------------------------------

export type Damage = {
  /** Modules flipped by hand or by scuffing, as y * size + x. */
  flips: ReadonlySet<number>;
  /** Side, in modules, of a light square pasted over the centre (a logo); 0 for none. */
  logo: number;
};

export type DamagedGrid = {
  modules: boolean[][];
  /** Module indices (y * size + x) whose colour now differs from the original. */
  changed: Set<number>;
};

export function logoBounds(size: number, logo: number): { from: number; to: number } {
  const from = Math.floor((size - logo) / 2);
  return { from, to: from + logo };
}

export function applyDamage(code: QrCode, damage: Damage): DamagedGrid {
  const { size } = code;
  const modules = code.modules.map((row) => [...row]);
  for (const i of damage.flips) modules[Math.floor(i / size)][i % size] = !modules[Math.floor(i / size)][i % size];
  if (damage.logo > 0) {
    const { from, to } = logoBounds(size, damage.logo);
    for (let y = from; y < to; y++) for (let x = from; x < to; x++) modules[y][x] = false;
  }
  const changed = new Set<number>();
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (modules[y][x] !== code.modules[y][x]) changed.add(y * size + x);
  return { modules, changed };
}

/** Which codewords (interleaved index) contain at least one changed module. */
export function damagedCodewords(code: QrCode, changed: ReadonlySet<number>): number[] {
  const hit = new Set<number>();
  for (const i of changed) {
    const cw = code.codewordAt[Math.floor(i / code.size)][i % code.size];
    if (cw >= 0) hit.add(cw);
  }
  return [...hit].sort((a, b) => a - b);
}

/** Which block an interleaved codeword belongs to, and its position inside that block's data+ECC. */
export function blockOf(index: number, version: number, level: Level): { block: number; isEcc: boolean } {
  const info = blockInfo(version, level);
  return index < info.totalData
    ? { block: index % info.blocks, isEcc: false }
    : { block: (index - info.totalData) % info.blocks, isEcc: true };
}

/** Per block: how many of its codewords are damaged, against the budget of ecc/2. */
export function blockBudgets(code: QrCode, damaged: readonly number[]): { block: number; damaged: number; budget: number }[] {
  const counts = new Array<number>(code.info.blocks).fill(0);
  for (const cw of damaged) counts[blockOf(cw, code.version, code.level).block]++;
  return counts.map((n, block) => ({ block, damaged: n, budget: code.info.correctable }));
}

/**
 * A scanner finds a finder pattern by looking along a scanline for dark:light:dark:light:dark in
 * the ratio 1:1:3:1:1. Rows 2 to 4 and columns 2 to 4 of the 7×7 bullseye all show that ratio;
 * the code is located if each of the three finders still has one such line intact.
 */
export function findersLocatable(code: QrCode, modules: readonly (readonly boolean[])[]): boolean {
  const { size } = code;
  const origins = [
    [0, 0],
    [size - 7, 0],
    [0, size - 7],
  ];
  return origins.every(([ox, oy]) => {
    for (let k = 2; k <= 4; k++) {
      let rowOk = true;
      let colOk = true;
      for (let i = 0; i < 7; i++) {
        if (modules[oy + k][ox + i] !== code.modules[oy + k][ox + i]) rowOk = false;
        if (modules[oy + i][ox + k] !== code.modules[oy + i][ox + k]) colOk = false;
      }
      if (rowOk || colOk) return true;
    }
    return false;
  });
}

export type DecodeResult =
  | {
      ok: true;
      text: string;
      /** Codewords the Reed-Solomon decoder repaired (interleaved index). */
      repaired: number[];
      level: Level;
      mask: number;
    }
  | { ok: false; reason: string };

const VALID_FORMATS: { level: Level; mask: number; bits: number }[] = LEVELS.flatMap((level) =>
  Array.from({ length: 8 }, (_, mask) => ({ level, mask, bits: formatBits(level, mask) })),
);

function popcount(n: number): number {
  let c = 0;
  for (let v = n; v; v >>>= 1) c += v & 1;
  return c;
}

/** Reads a grid back into text: format info, unmask, un-zigzag, de-interleave, Reed-Solomon, parse. Versions 1 to 3 only. */
export function decode(modules: readonly (readonly boolean[])[]): DecodeResult {
  const size = modules.length;
  const version = (size - 17) / 4;
  if (!Number.isInteger(version) || version < 1 || version > MAX_VERSION) return { ok: false, reason: "unsupported size" };
  const template = buildTemplate(version);

  const read = [0, 0];
  for (const p of formatPositions(size)) if (modules[p.y][p.x]) read[p.copy] |= 1 << p.bit;
  let best: { level: Level; mask: number; distance: number } | null = null;
  for (const f of VALID_FORMATS) {
    const distance = Math.min(popcount(f.bits ^ read[0]), popcount(f.bits ^ read[1]));
    if (!best || distance < best.distance) best = { level: f.level, mask: f.mask, distance };
  }
  if (!best || best.distance > 3) return { ok: false, reason: "format information is unreadable: the scanner can't tell the error-correction level or the mask" };
  const { level, mask } = best;
  const info = blockInfo(version, level);

  const bits: number[] = [];
  for (const { x, y } of zigzag(size, template.isFunction)) bits.push(modules[y][x] !== MASKS[mask](x, y) ? 1 : 0);
  const sequence: number[] = [];
  for (let i = 0; i < info.total; i++) {
    let v = 0;
    for (let b = 0; b < 8; b++) v = (v << 1) | bits[i * 8 + b];
    sequence.push(v);
  }

  const data: number[] = [];
  const repaired: number[] = [];
  for (let b = 0; b < info.blocks; b++) {
    const word: number[] = [];
    for (let i = 0; i < info.data; i++) word.push(sequence[i * info.blocks + b]);
    for (let i = 0; i < info.ecc; i++) word.push(sequence[info.totalData + i * info.blocks + b]);
    const result = rsDecode(word, info.ecc);
    if (!result.ok) {
      return { ok: false, reason: `Reed-Solomon failed${info.blocks > 1 ? ` in block ${b + 1}` : ""}: more than ${info.correctable} damaged codewords` };
    }
    data.push(...result.codeword.slice(0, info.data));
    for (const pos of result.corrected) repaired.push(pos < info.data ? pos * info.blocks + b : info.totalData + (pos - info.data) * info.blocks + b);
  }

  const bitString = data.map((v) => v.toString(2).padStart(8, "0")).join("");
  if (bitString.slice(0, 4) !== "0100") return { ok: false, reason: "not byte mode" };
  const count = parseInt(bitString.slice(4, 12), 2);
  if (12 + count * 8 > bitString.length) return { ok: false, reason: "length field is corrupt" };
  const out: number[] = [];
  for (let i = 0; i < count; i++) out.push(parseInt(bitString.slice(12 + i * 8, 20 + i * 8), 2));
  return { ok: true, text: new TextDecoder().decode(new Uint8Array(out)), repaired: repaired.sort((a, b) => a - b), level, mask };
}

export type Scan =
  | { ok: true; text: string; repaired: number[]; intact: boolean }
  | { ok: false; reason: string };

/** What a phone would do with the damaged grid: find the three finders, then decode. */
export function scan(code: QrCode, grid: DamagedGrid): Scan {
  if (!findersLocatable(code, grid.modules)) return { ok: false, reason: "a finder pattern is damaged beyond recognition, so the scanner can't even locate the code" };
  const result = decode(grid.modules);
  if (!result.ok) return result;
  return { ok: true, text: result.text, repaired: result.repaired, intact: result.text === code.text };
}

// ---------------------------------------------------------------------------------------------
// Deterministic scuffing
// ---------------------------------------------------------------------------------------------

/** mulberry32: a tiny seeded generator so "scuff" gives the same marks for the same click count. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Picks `count` distinct data/ECC modules (never function patterns) to flip. */
export function scuffModules(code: QrCode, count: number, seed: number): number[] {
  const candidates: number[] = [];
  for (let y = 0; y < code.size; y++) for (let x = 0; x < code.size; x++) if (code.codewordAt[y][x] >= 0) candidates.push(y * code.size + x);
  const rand = seededRandom(seed);
  const picked: number[] = [];
  while (picked.length < Math.min(count, candidates.length)) {
    const i = Math.floor(rand() * candidates.length);
    picked.push(candidates.splice(i, 1)[0]);
  }
  return picked;
}

/** Every module (as y * size + x) that belongs to one codeword. */
export function modulesOfCodeword(code: QrCode, index: number): number[] {
  const out: number[] = [];
  for (let y = 0; y < code.size; y++) for (let x = 0; x < code.size; x++) if (code.codewordAt[y][x] === index) out.push(y * code.size + x);
  return out;
}

/** Side, in modules, of a centre logo covering `percent` of the code's width. */
export function logoSide(size: number, percent: number): number {
  return percent <= 0 ? 0 : Math.round((size * percent) / 100);
}

export const DEFAULT_TEXT = "https://example.com";
