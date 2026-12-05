import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  EXTRA_FILE,
  appendEntry,
  buildZip,
  crc32,
  crcHex,
  deflate,
  deleteEntry,
  describe as describeZip,
  expand,
  findEocd,
  inflate,
  lz77,
  makeEntry,
  readDirectory,
  readZip,
  regionIndex,
  sampleEntries,
  sampleVariant,
  sampleZip,
  utf8,
} from "@/lib/sim/zip";

const fromHex = (h: string) => Uint8Array.from(h.match(/../g)!.map((b) => parseInt(b, 16)));

describe("CRC-32", () => {
  it("matches the published check values", () => {
    expect(crcHex(crc32(utf8("123456789")))).toBe("CBF43926");
    expect(crc32([])).toBe(0);
    expect(crcHex(crc32(utf8("a")))).toBe("E8B7BE43");
    expect(crcHex(crc32(utf8("The quick brown fox jumps over the lazy dog")))).toBe("414FA339");
  });

  it("changes completely when one bit flips", () => {
    const a = utf8("hello world");
    const b = Uint8Array.from(a);
    b[3] ^= 1;
    expect(crc32(a)).not.toBe(crc32(b));
  });
});

describe("LZ77", () => {
  it("replaces a repeat with a (distance, length) pair", () => {
    const tokens = lz77(utf8("abcabcabc"));
    expect(tokens.map((t) => (t.kind === "literal" ? String.fromCharCode(t.byte) : `(${t.distance},${t.length})`))).toEqual(["a", "b", "c", "(3,6)"]);
  });

  it("lets a match overlap itself: one byte becomes twenty", () => {
    const tokens = lz77(utf8("a".repeat(21)));
    expect(tokens).toEqual([
      { kind: "literal", byte: 97, at: 0 },
      { kind: "match", distance: 1, length: 20, at: 1 },
    ]);
  });

  it("reproduces any input when expanded", () => {
    for (const text of ["", "x", "to be or not to be, that is the question", "aaaaabaaaaabaaaaab", "0123456789".repeat(40)]) {
      const bytes = utf8(text);
      expect(Uint8Array.from(expand(lz77(bytes)))).toEqual(bytes);
    }
  });

  it("caps matches at 258 bytes", () => {
    const tokens = lz77(utf8("z".repeat(600)));
    for (const t of tokens) if (t.kind === "match") expect(t.length).toBeLessThanOrEqual(258);
  });
});

describe("DEFLATE (fixed Huffman)", () => {
  it("is decoded by a real inflater, whatever the input", () => {
    for (const text of ["", "a", "Hello, ZIP! Hello, ZIP!", "abc".repeat(300), "the quick brown fox ".repeat(30) + "é€", "x".repeat(70000)]) {
      const bytes = utf8(text);
      const { data } = deflate(bytes);
      expect(Uint8Array.from(inflateRawSync(Buffer.from(data))), text.slice(0, 20)).toEqual(bytes);
    }
  });

  it("reads a stream written by zlib itself", () => {
    expect(new TextDecoder().decode(Uint8Array.from(inflate(fromHex("cb48cdc9c957c84027b900"))))).toBe("hello hello hello hello\n");
  });

  it("round-trips through its own inflater", () => {
    const bytes = utf8("to be or not to be, that is the question; to be or not");
    expect(Uint8Array.from(inflate(deflate(bytes).data))).toEqual(bytes);
  });

  it("shrinks repetitive text a lot and doesn't shrink short unique text", () => {
    expect(deflate(utf8("abc".repeat(100))).ratio).toBeLessThan(0.1);
    expect(deflate(utf8("xqz")).ratio).toBeGreaterThan(1);
  });
});

describe("the archive layout", () => {
  const zip = sampleZip();
  const entries = sampleEntries();

  it("starts with PK 03 04 and ends with an EOCD that points at the central directory", () => {
    expect([...zip.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const eocd = findEocd(zip)!;
    expect(eocd.offset).toBe(zip.length - 22);
    expect(eocd.entries).toBe(3);
    expect(eocd.cdOffset + eocd.cdSize).toBe(eocd.offset);
    expect([...zip.slice(eocd.cdOffset, eocd.cdOffset + 4)]).toEqual([0x50, 0x4b, 0x01, 0x02]);
  });

  it("stores each file in the order given, and the directory offsets point at the local headers", () => {
    const dir = readDirectory(zip, findEocd(zip)!)!;
    expect(dir.map((e) => e.name)).toEqual(["readme.txt", "logs/app.log", "tiny.txt"]);
    expect(dir[0].localOffset).toBe(0);
    for (const e of dir) expect([...zip.slice(e.localOffset, e.localOffset + 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    expect(dir[1].localOffset).toBe(30 + "readme.txt".length + entries[0].stored.length);
  });

  it("deflates what shrinks and stores what doesn't", () => {
    expect(entries.map((e) => e.method)).toEqual([8, 8, 0]);
    expect(entries[2].stored.length).toBe(2);
  });

  it("extracts every file with a matching CRC", () => {
    entries.forEach((e, i) => {
      const r = readZip(zip, i);
      expect(r.ok && r.extracted).toMatchObject({ name: e.name, crcOk: true });
      expect(r.ok && r.extracted?.text).toBe(new TextDecoder().decode(e.content));
    });
  });

  it("reads one file without touching the others", () => {
    const r = readZip(zip, 1);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.touched).toBeLessThan(zip.length);
    const readme = readZip(zip, 0);
    const entry0 = entries[0];
    // the first file's bytes are never read when extracting the second
    expect(r.steps.every((s) => s.start >= 30 + entry0.name.length + entry0.stored.length)).toBe(true);
    expect(readme.ok).toBe(true);
  });

  it("reads an archive written by Python's zipfile", () => {
    const golden = fromHex(
      "504b03041400000000000060215a0088590b180000001800000005000000612e74787468656c6c6f2068656c6c6f2068656c6c6f2068656c6c6f0a504b03041400000000000060215a17b8a3281400000014000000090000006469722f622e7478747879787978797879787978797879787978797879504b010214031400000000000060215a0088590b1800000018000000050000000000000000000000800100000000612e747874504b010214031400000000000060215a17b8a328140000001400000009000000000000000000000080013b0000006469722f622e747874504b050600000000020002006a000000760000000000",
    );
    const r = readZip(golden, 1);
    expect(r.ok && r.entries.map((e) => e.name)).toEqual(["a.txt", "dir/b.txt"]);
    expect(r.ok && r.extracted).toMatchObject({ name: "dir/b.txt", text: "xyxyxyxyxyxyxyxyxyxy", crcOk: true });
    expect(findEocd(golden)).toMatchObject({ entries: 2, cdSize: 0x6a, cdOffset: 0x76 });
  });

  it("finds the EOCD behind a trailing comment, scanning back from the end", () => {
    const withComment = buildZip(entries, "made by a test");
    const eocd = findEocd(withComment)!;
    expect(eocd.commentLength).toBe(14);
    expect(eocd.scanned).toBe(22 + 14);
    expect(readZip(withComment, 0).ok).toBe(true);
  });

  it("describes every byte exactly once, with the fields of each header", () => {
    const regions = describeZip(zip);
    const index = regionIndex(regions, zip.length);
    expect(index.every((r) => r >= 0)).toBe(true);
    expect(regions.reduce((n, r) => n + (r.end - r.start), 0)).toBe(zip.length);
    const local = regions.find((r) => r.kind === "local-header")!;
    expect(local.fields.map((f) => f.name)).toEqual(["signature", "version needed", "flags", "method", "mod time", "mod date", "crc-32", "compressed size", "uncompressed size", "name length", "extra length"]);
    expect(local.fields.find((f) => f.name === "crc-32")!.raw).toBe(entries[0].crc);
    const central = regions.find((r) => r.kind === "central-record")!;
    expect(central.fields.find((f) => f.name === "local header offset")!.raw).toBe(0);
    const eocd = regions.find((r) => r.kind === "eocd")!;
    expect(eocd.fields.find((f) => f.name === "total entries")!.raw).toBe(3);
  });
});

describe("appending, deleting and damage", () => {
  const zip = sampleZip();
  const extra = makeEntry(EXTRA_FILE.name, EXTRA_FILE.text);

  it("append leaves everything before the old directory untouched", () => {
    const r = appendEntry(zip, extra)!;
    const oldCd = findEocd(zip)!.cdOffset;
    expect(r.keptPrefix).toBe(oldCd);
    expect(r.bytes.slice(0, oldCd)).toEqual(zip.slice(0, oldCd));
    const read = readZip(r.bytes, 3);
    expect(read.ok && read.entries).toHaveLength(4);
    expect(read.ok && read.extracted).toMatchObject({ name: "notes.txt", crcOk: true });
    for (let i = 0; i < 3; i++) expect((readZip(r.bytes, i) as { extracted: { crcOk: boolean } }).extracted.crcOk).toBe(true);
  });

  it("delete only edits the directory: the file's bytes remain as unreferenced space", () => {
    const r = deleteEntry(zip, 1)!;
    const dir = readDirectory(r.bytes, findEocd(r.bytes)!)!;
    expect(dir.map((e) => e.name)).toEqual(["readme.txt", "tiny.txt"]);
    const dead = describeZip(r.bytes).filter((x) => x.kind === "dead");
    expect(dead).toHaveLength(1);
    expect(dead[0].end - dead[0].start).toBe(30 + "logs/app.log".length + makeEntry("logs/app.log", "GET /a 200\nGET /b 200\nGET /c 404\nGET /a 200\nGET /b 200\n").stored.length);
  });

  it("a flipped data byte is caught by the CRC (or the inflater), not silently accepted", () => {
    const entries = sampleEntries();
    const dataAt = 30 + entries[0].name.length + 3; // inside readme.txt's compressed data
    const bad = Uint8Array.from(zip);
    bad[dataAt] ^= 0x10;
    const r = readZip(bad, 0);
    expect(r.ok && (r.error !== undefined || r.extracted?.crcOk === false)).toBe(true);
  });

  it("a damaged EOCD signature makes the whole archive unreadable, even though every file is intact", () => {
    const bad = Uint8Array.from(zip);
    bad[bad.length - 22] ^= 0xff;
    const r = readZip(bad, 0);
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.error).toMatch(/end-of-central-directory/);
  });

  it("a damaged directory record fails the directory, not the data", () => {
    const bad = Uint8Array.from(zip);
    bad[findEocd(zip)!.cdOffset] ^= 0xff;
    expect(readZip(bad).ok).toBe(false);
  });
});

describe("sample variants", () => {
  it("describes a local header for the appended file and a dead region for the deleted one", () => {
    expect(describeZip(sampleVariant("appended")).some((r) => r.kind === "local-header" && r.entry === 3)).toBe(true);
    expect(describeZip(sampleVariant("deleted")).filter((r) => r.kind === "dead")).toHaveLength(1);
    expect(describeZip(sampleVariant("original")).filter((r) => r.kind === "dead")).toHaveLength(0);
  });
});
