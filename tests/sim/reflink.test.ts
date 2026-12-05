import { describe, expect, it } from "vitest";
import {
  DISK_BLOCKS,
  SNAPSHOT,
  SNAPSHOT_BLOCKS,
  fullCopy,
  fullCopySeconds,
  initialFs,
  logicalSize,
  physicalUsed,
  reflink,
  reflinkSeconds,
  removeFile,
  seedingCost,
  sharedBlocks,
  writeBlock,
} from "@/lib/sim/reflink";

describe("reflink", () => {
  it("copies only the extent map and bumps refcounts", () => {
    const r = reflink(initialFs(), SNAPSHOT, "a", 100);
    expect(r.fs.files.a).toEqual(r.fs.files[SNAPSHOT]);
    expect(physicalUsed(r.fs)).toBe(SNAPSHOT_BLOCKS);
    expect(logicalSize(r.fs)).toBe(2 * SNAPSHOT_BLOCKS);
    expect(r.fs.refs.slice(0, SNAPSHOT_BLOCKS).every((c) => c === 2)).toBe(true);
    expect(r.blocksWritten).toBe(0);
  });

  it("is orders of magnitude faster than a full copy, and size barely matters", () => {
    expect(fullCopySeconds(300)).toBe(600);
    expect(reflinkSeconds(300)).toBeLessThan(0.2);
    expect(fullCopySeconds(300) / reflinkSeconds(300)).toBeGreaterThan(1000);
  });
});

describe("full copy", () => {
  it("allocates distinct blocks and doubles physical use", () => {
    const r = fullCopy(initialFs(), SNAPSHOT, "a", 100);
    expect(physicalUsed(r.fs)).toBe(2 * SNAPSHOT_BLOCKS);
    expect(sharedBlocks(r.fs)).toBe(0);
    expect(r.blocksWritten).toBe(SNAPSHOT_BLOCKS);
  });

  it("fails with no space once the disk is full, where a reflink still succeeds", () => {
    let fs = initialFs();
    for (const n of ["a", "b", "c"]) fs = fullCopy(fs, SNAPSHOT, n, 1).fs;
    expect(physicalUsed(fs)).toBe(DISK_BLOCKS);
    const failed = fullCopy(fs, SNAPSHOT, "d", 1);
    expect(failed.ok).toBe(false);
    expect(failed.message).toMatch(/No space/);
    expect(reflink(fs, SNAPSHOT, "d", 1).ok).toBe(true);
  });
});

describe("copy-on-write", () => {
  it("writes a shared block to a new one and repoints only the writer", () => {
    const cloned = reflink(initialFs(), SNAPSHOT, "a", 1).fs;
    const w = writeBlock(cloned, "a", 3);
    expect(w.fs.files.a[3]).toBe(SNAPSHOT_BLOCKS);
    expect(w.fs.files[SNAPSHOT][3]).toBe(3);
    expect(w.fs.refs[3]).toBe(1);
    expect(w.fs.refs[SNAPSHOT_BLOCKS]).toBe(1);
    expect(physicalUsed(w.fs)).toBe(SNAPSHOT_BLOCKS + 1);
  });

  it("overwrites an unshared block in place", () => {
    const w = writeBlock(initialFs(), SNAPSHOT, 2);
    expect(w.fs).toEqual(initialFs());
  });

  it("has the second write to the same block stay in place", () => {
    let fs = reflink(initialFs(), SNAPSHOT, "a", 1).fs;
    fs = writeBlock(fs, "a", 0).fs;
    const again = writeBlock(fs, "a", 0);
    expect(again.fs).toEqual(fs);
  });
});

describe("delete", () => {
  it("frees nothing while a clone still lists the blocks", () => {
    const fs = reflink(initialFs(), SNAPSHOT, "a", 1).fs;
    const r = removeFile(fs, SNAPSHOT);
    expect(r.blocksFreed).toBe(0);
    expect(physicalUsed(r.fs)).toBe(SNAPSHOT_BLOCKS);
    expect(r.fs.refs[0]).toBe(1);
  });

  it("frees only the blocks no one else lists", () => {
    let fs = reflink(initialFs(), SNAPSHOT, "a", 1).fs;
    fs = writeBlock(fs, "a", 0).fs;
    const r = removeFile(fs, "a");
    expect(r.blocksFreed).toBe(1);
    expect(physicalUsed(r.fs)).toBe(SNAPSHOT_BLOCKS);
  });
});

describe("seedingCost", () => {
  it("20 devboxes of 300 GB: 6.3 TB of copies against 300 GB plus the divergence", () => {
    const c = seedingCost(300, 20, 0.05);
    expect(c.full.diskGB).toBe(6300);
    expect(c.reflink.diskGB).toBe(600);
    expect(c.full.seconds).toBe(20 * 600);
    expect(c.reflink.seconds).toBeLessThan(5);
  });
});
