/**
 * A real ZIP writer and reader at the byte level: local file headers, file data, the central
 * directory, the end-of-central-directory record (EOCD), CRC-32, and a DEFLATE encoder made of
 * an LZ77 matcher and the fixed Huffman code. The bytes it produces are a valid .zip file.
 */

// ---------------------------------------------------------------------------------------------
// CRC-32 (IEEE 802.3, reflected polynomial 0xEDB88320)
// ---------------------------------------------------------------------------------------------

const CRC_TABLE: number[] = (() => {
  const table: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table.push(c >>> 0);
  }
  return table;
})();

export function crc32(bytes: ArrayLike<number>): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);
export const hex = (n: number, width = 2): string => n.toString(16).toUpperCase().padStart(width, "0");
export const crcHex = (n: number): string => hex(n, 8);

// ---------------------------------------------------------------------------------------------
// LZ77: find repeats, replace them with (distance, length)
// ---------------------------------------------------------------------------------------------

export const WINDOW = 32768;
export const MIN_MATCH = 3;
export const MAX_MATCH = 258;

export type Token =
  | { kind: "literal"; byte: number; at: number }
  | {
      kind: "match";
      /** How far back the copy starts. */
      distance: number;
      length: number;
      /** Where in the input this token starts. */
      at: number;
    };

/**
 * Greedy LZ77: at each position take the longest earlier match (nearest wins a tie). A match may
 * run past its own start, so "go back 1, copy 20" turns one byte into twenty.
 */
export function lz77(input: ArrayLike<number>): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    let bestLength = 0;
    let bestDistance = 0;
    const limit = Math.min(MAX_MATCH, input.length - i);
    for (let j = i - 1; j >= Math.max(0, i - WINDOW); j--) {
      let l = 0;
      while (l < limit && input[j + l] === input[i + l]) l++;
      if (l > bestLength) {
        bestLength = l;
        bestDistance = i - j;
        if (l === limit) break;
      }
    }
    if (bestLength >= MIN_MATCH) {
      tokens.push({ kind: "match", distance: bestDistance, length: bestLength, at: i });
      i += bestLength;
    } else {
      tokens.push({ kind: "literal", byte: input[i], at: i });
      i++;
    }
  }
  return tokens;
}

/** Rebuilds the bytes from tokens: what a decompressor does, byte by byte, copying from its own output. */
export function expand(tokens: readonly Token[]): number[] {
  const out: number[] = [];
  for (const t of tokens) {
    if (t.kind === "literal") out.push(t.byte);
    else for (let k = 0; k < t.length; k++) out.push(out[out.length - t.distance]);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// DEFLATE with the fixed Huffman code (RFC 1951, BTYPE = 01)
// ---------------------------------------------------------------------------------------------

const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];

class BitWriter {
  bytes: number[] = [];
  private acc = 0;
  private count = 0;
  /** Writes `n` bits of `value`, least significant bit first (how DEFLATE packs extra bits and header bits). */
  bits(value: number, n: number) {
    for (let i = 0; i < n; i++) {
      this.acc |= ((value >>> i) & 1) << this.count;
      if (++this.count === 8) this.flushByte();
    }
  }
  /** Writes a Huffman code, most significant bit first. */
  code(value: number, n: number) {
    for (let i = n - 1; i >= 0; i--) this.bits((value >>> i) & 1, 1);
  }
  private flushByte() {
    this.bytes.push(this.acc);
    this.acc = 0;
    this.count = 0;
  }
  finish(): number[] {
    if (this.count > 0) this.flushByte();
    return this.bytes;
  }
}

function writeSymbol(w: BitWriter, sym: number) {
  if (sym <= 143) w.code(0x30 + sym, 8);
  else if (sym <= 255) w.code(0x190 + (sym - 144), 9);
  else if (sym <= 279) w.code(sym - 256, 7);
  else w.code(0xc0 + (sym - 280), 8);
}

function lengthCode(length: number): number {
  let i = LENGTH_BASE.length - 1;
  while (LENGTH_BASE[i] > length) i--;
  return i;
}

function distanceCode(distance: number): number {
  let i = DIST_BASE.length - 1;
  while (DIST_BASE[i] > distance) i--;
  return i;
}

/** One final block with the fixed code: 3 header bits, then each token, then the end-of-block symbol 256. */
export function deflateTokens(tokens: readonly Token[]): number[] {
  const w = new BitWriter();
  w.bits(1, 1); // BFINAL
  w.bits(1, 2); // BTYPE = 01, fixed Huffman
  for (const t of tokens) {
    if (t.kind === "literal") {
      writeSymbol(w, t.byte);
    } else {
      const lc = lengthCode(t.length);
      writeSymbol(w, 257 + lc);
      w.bits(t.length - LENGTH_BASE[lc], LENGTH_EXTRA[lc]);
      const dc = distanceCode(t.distance);
      w.code(dc, 5);
      w.bits(t.distance - DIST_BASE[dc], DIST_EXTRA[dc]);
    }
  }
  writeSymbol(w, 256);
  return w.finish();
}

export type Deflated = { tokens: Token[]; data: number[]; ratio: number };

export function deflate(input: ArrayLike<number>): Deflated {
  const tokens = lz77(input);
  const data = deflateTokens(tokens);
  return { tokens, data, ratio: input.length === 0 ? 1 : data.length / input.length };
}

/** Inflates what this module's `deflate` (and any stored or fixed-Huffman stream) produces. */
export function inflate(data: ArrayLike<number>): number[] {
  let pos = 0;
  let bit = 0;
  const readBit = (): number => {
    if (pos >= data.length) throw new Error("compressed data ends early");
    const b = (data[pos] >>> bit) & 1;
    if (++bit === 8) {
      bit = 0;
      pos++;
    }
    return b;
  };
  const readBits = (n: number): number => {
    let v = 0;
    for (let i = 0; i < n; i++) v |= readBit() << i;
    return v;
  };
  const out: number[] = [];
  for (let final = 0; !final; ) {
    final = readBit();
    const type = readBits(2);
    if (type === 0) {
      if (bit !== 0) {
        bit = 0;
        pos++;
      }
      const len = data[pos] | (data[pos + 1] << 8);
      pos += 4;
      for (let i = 0; i < len; i++) out.push(data[pos++]);
    } else if (type === 1) {
      for (;;) {
        let code = 0;
        let sym = -1;
        for (let len = 1; len <= 9 && sym < 0; len++) {
          code = (code << 1) | readBit();
          if (len === 7 && code <= 0b0010111) sym = 256 + code;
          else if (len === 8 && code >= 0x30 && code <= 0xbf) sym = code - 0x30;
          else if (len === 8 && code >= 0xc0 && code <= 0xc7) sym = 280 + (code - 0xc0);
          else if (len === 9 && code >= 0x190) sym = 144 + (code - 0x190);
        }
        if (sym < 0) throw new Error("bad Huffman code");
        if (sym === 256) break;
        if (sym < 256) {
          out.push(sym);
          continue;
        }
        const lc = sym - 257;
        const length = LENGTH_BASE[lc] + readBits(LENGTH_EXTRA[lc]);
        let dc = 0;
        for (let i = 0; i < 5; i++) dc = (dc << 1) | readBit();
        const distance = DIST_BASE[dc] + readBits(DIST_EXTRA[dc]);
        if (distance > out.length) throw new Error("copy reaches before the start of the data");
        for (let k = 0; k < length; k++) out.push(out[out.length - distance]);
      }
    } else {
      throw new Error("this demo only inflates stored and fixed-Huffman blocks");
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// The container
// ---------------------------------------------------------------------------------------------

export type Method = 0 | 8;
export const METHOD_NAME: Record<number, string> = { 0: "stored", 8: "deflate" };

export type ZipEntry = {
  name: string;
  content: Uint8Array;
  method: Method;
  /** The bytes as stored in the archive: the content itself for method 0, a DEFLATE stream for method 8. */
  stored: number[];
  crc: number;
};

/** DEFLATE the content, but fall back to storing it when compression doesn't help, as real tools do. */
export function makeEntry(name: string, text: string): ZipEntry {
  const content = utf8(text);
  const packed = deflate(content).data;
  const useDeflate = packed.length < content.length;
  return { name, content, method: useDeflate ? 8 : 0, stored: useDeflate ? packed : Array.from(content), crc: crc32(content) };
}

export const SIG_LOCAL = 0x04034b50;
export const SIG_CENTRAL = 0x02014b50;
export const SIG_EOCD = 0x06054b50;
export const LOCAL_HEADER_SIZE = 30;
export const CENTRAL_HEADER_SIZE = 46;
export const EOCD_SIZE = 22;

/** 2025-01-01 12:00:00 in MS-DOS format, so the archive is the same every time. */
const DOS_DATE = ((2025 - 1980) << 9) | (1 << 5) | 1;
const DOS_TIME = 12 << 11;

class ByteWriter {
  bytes: number[] = [];
  u16(v: number) {
    this.bytes.push(v & 0xff, (v >>> 8) & 0xff);
  }
  u32(v: number) {
    this.bytes.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
  }
  raw(b: ArrayLike<number>) {
    for (let i = 0; i < b.length; i++) this.bytes.push(b[i]);
  }
}

function localRecord(entry: ZipEntry): number[] {
  const name = utf8(entry.name);
  const w = new ByteWriter();
  w.u32(SIG_LOCAL);
  w.u16(20);
  w.u16(0);
  w.u16(entry.method);
  w.u16(DOS_TIME);
  w.u16(DOS_DATE);
  w.u32(entry.crc);
  w.u32(entry.stored.length);
  w.u32(entry.content.length);
  w.u16(name.length);
  w.u16(0);
  w.raw(name);
  w.raw(entry.stored);
  return w.bytes;
}

function centralRecord(entry: ZipEntry, localOffset: number): number[] {
  const name = utf8(entry.name);
  const w = new ByteWriter();
  w.u32(SIG_CENTRAL);
  w.u16(20);
  w.u16(20);
  w.u16(0);
  w.u16(entry.method);
  w.u16(DOS_TIME);
  w.u16(DOS_DATE);
  w.u32(entry.crc);
  w.u32(entry.stored.length);
  w.u32(entry.content.length);
  w.u16(name.length);
  w.u16(0);
  w.u16(0);
  w.u16(0);
  w.u16(0);
  w.u32(0);
  w.u32(localOffset);
  w.raw(name);
  return w.bytes;
}

function eocdRecord(count: number, cdSize: number, cdOffset: number, comment: Uint8Array): number[] {
  const w = new ByteWriter();
  w.u32(SIG_EOCD);
  w.u16(0);
  w.u16(0);
  w.u16(count);
  w.u16(count);
  w.u32(cdSize);
  w.u32(cdOffset);
  w.u16(comment.length);
  w.raw(comment);
  return w.bytes;
}

/** Writes local header + data for each entry, then the central directory, then the EOCD. */
export function buildZip(entries: readonly ZipEntry[], comment = ""): Uint8Array {
  const out: number[] = [];
  const offsets: number[] = [];
  for (const e of entries) {
    offsets.push(out.length);
    out.push(...localRecord(e));
  }
  const cdOffset = out.length;
  entries.forEach((e, i) => out.push(...centralRecord(e, offsets[i])));
  out.push(...eocdRecord(entries.length, out.length - cdOffset, cdOffset, utf8(comment)));
  return Uint8Array.from(out);
}

// ---------------------------------------------------------------------------------------------
// Reading: start at the end
// ---------------------------------------------------------------------------------------------

const u16 = (b: ArrayLike<number>, at: number) => b[at] | (b[at + 1] << 8);
const u32 = (b: ArrayLike<number>, at: number) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0;

export type Eocd = { offset: number; entries: number; cdSize: number; cdOffset: number; commentLength: number; scanned: number };

/**
 * Looks backwards from the end of the file for the EOCD signature. The record is 22 bytes plus a
 * comment of up to 65,535, so the signature can sit that far from the end; a candidate counts only if
 * its own comment length reaches exactly the end of the file.
 */
export function findEocd(bytes: ArrayLike<number>): Eocd | null {
  const lowest = Math.max(0, bytes.length - EOCD_SIZE - 0xffff);
  for (let at = bytes.length - EOCD_SIZE; at >= lowest; at--) {
    if (u32(bytes, at) !== SIG_EOCD) continue;
    const commentLength = u16(bytes, at + 20);
    if (at + EOCD_SIZE + commentLength !== bytes.length) continue;
    return {
      offset: at,
      entries: u16(bytes, at + 10),
      cdSize: u32(bytes, at + 12),
      cdOffset: u32(bytes, at + 16),
      commentLength,
      scanned: bytes.length - at,
    };
  }
  return null;
}

export type DirEntry = {
  name: string;
  method: number;
  crc: number;
  compressedSize: number;
  size: number;
  localOffset: number;
  /** Where this record starts in the central directory. */
  at: number;
  length: number;
};

export function readDirectory(bytes: ArrayLike<number>, eocd: Eocd): DirEntry[] | null {
  const entries: DirEntry[] = [];
  let at = eocd.cdOffset;
  for (let i = 0; i < eocd.entries; i++) {
    if (at + CENTRAL_HEADER_SIZE > bytes.length || u32(bytes, at) !== SIG_CENTRAL) return null;
    const nameLength = u16(bytes, at + 28);
    const extraLength = u16(bytes, at + 30);
    const commentLength = u16(bytes, at + 32);
    const length = CENTRAL_HEADER_SIZE + nameLength + extraLength + commentLength;
    entries.push({
      name: new TextDecoder().decode(Uint8Array.from({ length: nameLength }, (_, k) => bytes[at + CENTRAL_HEADER_SIZE + k])),
      method: u16(bytes, at + 10),
      crc: u32(bytes, at + 16),
      compressedSize: u32(bytes, at + 20),
      size: u32(bytes, at + 24),
      localOffset: u32(bytes, at + 42),
      at,
      length,
    });
    at += length;
  }
  return entries;
}

export type ReadStep = { label: string; start: number; end: number };

export type ReadResult =
  | {
      ok: true;
      eocd: Eocd;
      entries: DirEntry[];
      steps: ReadStep[];
      /** Bytes the reader had to look at, out of the whole file. */
      touched: number;
      extracted?: { name: string; text: string; crcOk: boolean; crcStored: number; crcActual: number };
      error?: string;
    }
  | { ok: false; error: string; steps: ReadStep[]; touched: number };

const sumSteps = (steps: ReadStep[]) => steps.reduce((n, s) => n + (s.end - s.start), 0);

/**
 * What an unzip tool does to pull out one file: find the EOCD from the end, read the central
 * directory, jump to that entry's local header, inflate its data, and check the CRC-32.
 * With no `index` it stops after reading the directory (what "list the contents" costs).
 */
export function readZip(bytes: ArrayLike<number>, index?: number): ReadResult {
  const steps: ReadStep[] = [];
  const eocd = findEocd(bytes);
  if (!eocd) {
    const scannedStart = Math.max(0, bytes.length - EOCD_SIZE - 0xffff);
    steps.push({ label: "scan backwards for PK 05 06", start: scannedStart, end: bytes.length });
    return { ok: false, error: "no end-of-central-directory record found: not a ZIP file, or its last bytes are damaged", steps, touched: sumSteps(steps) };
  }
  steps.push({ label: "end-of-central-directory record", start: eocd.offset, end: bytes.length });
  const entries = readDirectory(bytes, eocd);
  if (!entries) {
    return { ok: false, error: "the central directory is damaged: an entry doesn't start with PK 01 02", steps, touched: sumSteps(steps) };
  }
  steps.push({ label: "central directory", start: eocd.cdOffset, end: eocd.cdOffset + eocd.cdSize });
  if (index === undefined) return { ok: true, eocd, entries, steps, touched: sumSteps(steps) };

  const entry = entries[index];
  const at = entry.localOffset;
  if (u32(bytes, at) !== SIG_LOCAL) {
    return { ok: false, error: `no local file header at offset ${at} for "${entry.name}"`, steps, touched: sumSteps(steps) };
  }
  const nameLength = u16(bytes, at + 26);
  const extraLength = u16(bytes, at + 28);
  const dataStart = at + LOCAL_HEADER_SIZE + nameLength + extraLength;
  steps.push({ label: `local header of ${entry.name}`, start: at, end: dataStart });
  steps.push({ label: `data of ${entry.name}`, start: dataStart, end: dataStart + entry.compressedSize });
  const raw = Array.from({ length: entry.compressedSize }, (_, k) => bytes[dataStart + k]);
  let content: number[];
  try {
    content = entry.method === 0 ? raw : inflate(raw);
  } catch (e) {
    return { ok: true, eocd, entries, steps, touched: sumSteps(steps), error: `can't decompress "${entry.name}": ${(e as Error).message}` };
  }
  const crcActual = crc32(content);
  return {
    ok: true,
    eocd,
    entries,
    steps,
    touched: sumSteps(steps),
    extracted: { name: entry.name, text: new TextDecoder().decode(Uint8Array.from(content)), crcOk: crcActual === entry.crc, crcStored: entry.crc, crcActual },
  };
}

// ---------------------------------------------------------------------------------------------
// Appending and deleting
// ---------------------------------------------------------------------------------------------

export type Rewrite = { bytes: Uint8Array; keptPrefix: number; rewritten: number };

/**
 * Adds a file the way zip tools do: the old central directory is overwritten by the new local
 * header and data, and a fresh directory and EOCD are written after them. Nothing before the old
 * directory moves, and the old directory records are reused unchanged.
 */
export function appendEntry(zip: Uint8Array, entry: ZipEntry): Rewrite | null {
  const eocd = findEocd(zip);
  if (!eocd) return null;
  const old = Array.from(zip.slice(eocd.cdOffset, eocd.cdOffset + eocd.cdSize));
  const out = Array.from(zip.slice(0, eocd.cdOffset));
  const newOffset = out.length;
  out.push(...localRecord(entry));
  const cdOffset = out.length;
  out.push(...old, ...centralRecord(entry, newOffset));
  out.push(...eocdRecord(eocd.entries + 1, out.length - cdOffset, cdOffset, new Uint8Array(0)));
  return { bytes: Uint8Array.from(out), keptPrefix: eocd.cdOffset, rewritten: out.length - eocd.cdOffset };
}

/** Deletes by dropping the directory record: the entry's bytes stay in the file as dead space. */
export function deleteEntry(zip: Uint8Array, index: number): Rewrite | null {
  const eocd = findEocd(zip);
  if (!eocd) return null;
  const entries = readDirectory(zip, eocd);
  if (!entries) return null;
  const kept = entries.filter((_, i) => i !== index);
  const out = Array.from(zip.slice(0, eocd.cdOffset));
  const cdOffset = out.length;
  for (const e of kept) out.push(...zip.slice(e.at, e.at + e.length));
  out.push(...eocdRecord(kept.length, out.length - cdOffset, cdOffset, new Uint8Array(0)));
  return { bytes: Uint8Array.from(out), keptPrefix: eocd.cdOffset, rewritten: out.length - eocd.cdOffset };
}

// ---------------------------------------------------------------------------------------------
// Describing the bytes: regions and their fields
// ---------------------------------------------------------------------------------------------

export type RegionKind = "local-header" | "name" | "data" | "central-record" | "eocd" | "dead";

export type Field = {
  name: string;
  /** Absolute byte offset in the file. */
  offset: number;
  size: number;
  /** Little-endian value, for fields up to 4 bytes. */
  raw: number;
  /** A human reading of the value. */
  meaning: string;
};

export type Region = {
  id: number;
  kind: RegionKind;
  label: string;
  start: number;
  end: number;
  /** The directory index this region belongs to, when it belongs to one. */
  entry: number | null;
  fields: Field[];
};

type FieldSpec = { name: string; size: number; show: (v: number, ctx: { bytes: ArrayLike<number>; at: number }) => string };

const dec = (v: number) => String(v);
const decAndHex = (v: number) => `${v} (0x${hex(v, 4)})`;
const sig = (v: number) => `PK ${hex(v & 0xff)} ${hex((v >>> 8) & 0xff)} (0x${hex(v, 8)})`;
const method = (v: number) => `${v}: ${METHOD_NAME[v] ?? "other"}`;
const dosTime = (v: number) => `${String(v >>> 11).padStart(2, "0")}:${String((v >>> 5) & 63).padStart(2, "0")}:${String((v & 31) * 2).padStart(2, "0")}`;
const dosDate = (v: number) => `${1980 + (v >>> 9)}-${String((v >>> 5) & 15).padStart(2, "0")}-${String(v & 31).padStart(2, "0")}`;
const offsetOf = (v: number) => `${v} (0x${hex(v, 4)})`;

const LOCAL_SPEC: FieldSpec[] = [
  { name: "signature", size: 4, show: (v) => `${sig(v)}: a local file header starts here` },
  { name: "version needed", size: 2, show: (v) => `${v / 10}: ZIP 2.0 features (DEFLATE, folders)` },
  { name: "flags", size: 2, show: (v) => (v === 0 ? "0: none set (sizes and CRC are in this header)" : `0x${hex(v, 4)}`) },
  { name: "method", size: 2, show: method },
  { name: "mod time", size: 2, show: dosTime },
  { name: "mod date", size: 2, show: dosDate },
  { name: "crc-32", size: 4, show: (v) => `0x${crcHex(v)}: checksum of the uncompressed bytes` },
  { name: "compressed size", size: 4, show: (v) => `${v} bytes of data follow the name` },
  { name: "uncompressed size", size: 4, show: (v) => `${v} bytes once extracted` },
  { name: "name length", size: 2, show: dec },
  { name: "extra length", size: 2, show: dec },
];

const CENTRAL_SPEC: FieldSpec[] = [
  { name: "signature", size: 4, show: (v) => `${sig(v)}: a central directory record` },
  { name: "version made by", size: 2, show: (v) => `${v & 0xff}` },
  { name: "version needed", size: 2, show: (v) => `${v / 10}` },
  { name: "flags", size: 2, show: decAndHex },
  { name: "method", size: 2, show: method },
  { name: "mod time", size: 2, show: dosTime },
  { name: "mod date", size: 2, show: dosDate },
  { name: "crc-32", size: 4, show: (v) => `0x${crcHex(v)}` },
  { name: "compressed size", size: 4, show: dec },
  { name: "uncompressed size", size: 4, show: dec },
  { name: "name length", size: 2, show: dec },
  { name: "extra length", size: 2, show: dec },
  { name: "comment length", size: 2, show: dec },
  { name: "disk number", size: 2, show: dec },
  { name: "internal attributes", size: 2, show: dec },
  { name: "external attributes", size: 4, show: dec },
  { name: "local header offset", size: 4, show: (v) => `${offsetOf(v)}: where this file's local header starts` },
];

const EOCD_SPEC: FieldSpec[] = [
  { name: "signature", size: 4, show: (v) => `${sig(v)}: the end-of-central-directory record, the reader's entry point` },
  { name: "this disk", size: 2, show: dec },
  { name: "directory's disk", size: 2, show: dec },
  { name: "entries on this disk", size: 2, show: dec },
  { name: "total entries", size: 2, show: (v) => `${v} files in the archive` },
  { name: "directory size", size: 4, show: (v) => `${v} bytes` },
  { name: "directory offset", size: 4, show: (v) => `${offsetOf(v)}: where the central directory starts` },
  { name: "comment length", size: 2, show: dec },
];

function fieldsOf(bytes: ArrayLike<number>, start: number, spec: FieldSpec[]): Field[] {
  const out: Field[] = [];
  let at = start;
  for (const f of spec) {
    const raw = f.size === 2 ? u16(bytes, at) : u32(bytes, at);
    out.push({ name: f.name, offset: at, size: f.size, raw, meaning: f.show(raw, { bytes, at }) });
    at += f.size;
  }
  return out;
}

/**
 * Walks a well-formed archive from its end, as a reader would, and returns every region of bytes:
 * each file's local header, name and data, each directory record, the EOCD, and any bytes nothing
 * points to (the leftovers of a deleted file).
 */
export function describe(bytes: ArrayLike<number>): Region[] {
  const eocd = findEocd(bytes);
  if (!eocd) return [];
  const entries = readDirectory(bytes, eocd);
  if (!entries) return [];
  const regions: Omit<Region, "id">[] = [];
  entries.forEach((e, i) => {
    const at = e.localOffset;
    const nameLength = u16(bytes, at + 26);
    const extraLength = u16(bytes, at + 28);
    const dataStart = at + LOCAL_HEADER_SIZE + nameLength + extraLength;
    regions.push({ kind: "local-header", label: `Local header: ${e.name}`, start: at, end: at + LOCAL_HEADER_SIZE, entry: i, fields: fieldsOf(bytes, at, LOCAL_SPEC) });
    regions.push({ kind: "name", label: `File name: ${e.name}`, start: at + LOCAL_HEADER_SIZE, end: at + LOCAL_HEADER_SIZE + nameLength, entry: i, fields: [] });
    regions.push({ kind: "data", label: `Data: ${e.name}`, start: dataStart, end: dataStart + e.compressedSize, entry: i, fields: [] });
    regions.push({
      kind: "central-record",
      label: `Directory record: ${e.name}`,
      start: e.at,
      end: e.at + e.length,
      entry: i,
      fields: fieldsOf(bytes, e.at, CENTRAL_SPEC),
    });
  });
  regions.push({ kind: "eocd", label: "End of central directory", start: eocd.offset, end: bytes.length, entry: null, fields: fieldsOf(bytes, eocd.offset, EOCD_SPEC) });
  regions.sort((a, b) => a.start - b.start);

  // Fill the gaps (a deleted file's old bytes) with "dead" regions.
  const filled: Omit<Region, "id">[] = [];
  let cursor = 0;
  for (const r of regions) {
    if (r.start > cursor) filled.push({ kind: "dead", label: "Unreferenced bytes", start: cursor, end: r.start, entry: null, fields: [] });
    filled.push(r);
    cursor = Math.max(cursor, r.end);
  }
  return filled.map((r, id) => ({ ...r, id }));
}

/** The region each byte belongs to, by byte index. */
export function regionIndex(regions: readonly Region[], length: number): number[] {
  const map = new Array<number>(length).fill(-1);
  for (const r of regions) for (let i = r.start; i < r.end && i < length; i++) map[i] = r.id;
  return map;
}

// ---------------------------------------------------------------------------------------------
// The sample archive
// ---------------------------------------------------------------------------------------------

export const SAMPLE_FILES: { name: string; text: string }[] = [
  { name: "readme.txt", text: "Hello, ZIP! Hello, ZIP! Hello, ZIP! Hello, ZIP!\n" },
  { name: "logs/app.log", text: "GET /a 200\nGET /b 200\nGET /c 404\nGET /a 200\nGET /b 200\n" },
  { name: "tiny.txt", text: "ok" },
];

export const EXTRA_FILE = { name: "notes.txt", text: "buy milk, buy bread, buy butter, buy jam\n" };

export function sampleEntries(): ZipEntry[] {
  return SAMPLE_FILES.map((f) => makeEntry(f.name, f.text));
}

export function sampleZip(): Uint8Array {
  return buildZip(sampleEntries());
}

export type SampleVariant = "original" | "appended" | "deleted";

/** The sample archive as written, after appending `notes.txt`, or after deleting `logs/app.log` from its directory. */
export function sampleVariant(variant: SampleVariant): Uint8Array {
  const base = sampleZip();
  if (variant === "appended") return appendEntry(base, makeEntry(EXTRA_FILE.name, EXTRA_FILE.text))!.bytes;
  if (variant === "deleted") return deleteEntry(base, 1)!.bytes;
  return base;
}
