/**
 * Pure model of reflink / copy-on-write cloning. A file is a list of physical block numbers (its
 * extent map); the file system keeps a reference count per physical block. A full copy allocates
 * and writes new blocks, a reflink copies the list and bumps counts, and a write to a shared block
 * allocates a fresh one and repoints only the writing file. Time figures are illustrative.
 */

export const DISK_BLOCKS = 40;
export const SNAPSHOT_BLOCKS = 10;
export const SNAPSHOT = "snapshot";

export type Fs = {
  /** refs[p] = number of files whose extent map lists physical block p. */
  refs: number[];
  /** File name to its ordered physical blocks. */
  files: Record<string, number[]>;
};

export type OpResult = { fs: Fs; ok: boolean; message: string; seconds: number; blocksWritten: number; blocksFreed: number };

export function emptyFs(): Fs {
  return { refs: Array<number>(DISK_BLOCKS).fill(0), files: {} };
}

/** A disk holding one snapshot file of SNAPSHOT_BLOCKS blocks. */
export function initialFs(): Fs {
  const refs = Array<number>(DISK_BLOCKS).fill(0);
  const blocks = Array.from({ length: SNAPSHOT_BLOCKS }, (_, i) => i);
  for (const b of blocks) refs[b] = 1;
  return { refs, files: { [SNAPSHOT]: blocks } };
}

export const freeBlocks = (fs: Fs): number => fs.refs.filter((r) => r === 0).length;
export const physicalUsed = (fs: Fs): number => fs.refs.filter((r) => r > 0).length;
export const logicalSize = (fs: Fs): number => Object.values(fs.files).reduce((n, f) => n + f.length, 0);
export const sharedBlocks = (fs: Fs): number => fs.refs.filter((r) => r >= 2).length;

/** Lowest-numbered free blocks, or null if there aren't `n`. */
function allocate(refs: readonly number[], n: number): number[] | null {
  const out: number[] = [];
  for (let p = 0; p < refs.length && out.length < n; p++) if (refs[p] === 0) out.push(p);
  return out.length === n ? out : null;
}

const fail = (fs: Fs, message: string): OpResult => ({ fs, ok: false, message, seconds: 0, blocksWritten: 0, blocksFreed: 0 });

/** Throughput of a full copy, and the cost of a reflink's metadata work (illustrative). */
export const COPY_GB_PER_SEC = 0.5;
export const fullCopySeconds = (gb: number): number => gb / COPY_GB_PER_SEC;
export const reflinkSeconds = (gb: number): number => 0.01 + 0.0005 * gb;

export function fullCopy(fs: Fs, src: string, dst: string, gb: number): OpResult {
  const from = fs.files[src];
  if (!from) return fail(fs, `${src} does not exist`);
  if (fs.files[dst]) return fail(fs, `${dst} already exists`);
  const fresh = allocate(fs.refs, from.length);
  if (!fresh) return fail(fs, `No space left on device: a full copy needs ${from.length} free blocks, only ${freeBlocks(fs)} remain`);
  const refs = [...fs.refs];
  for (const p of fresh) refs[p] = 1;
  return {
    fs: { refs, files: { ...fs.files, [dst]: fresh } },
    ok: true,
    message: `Copied ${from.length} blocks into ${dst}: every block read and rewritten`,
    seconds: fullCopySeconds(gb),
    blocksWritten: from.length,
    blocksFreed: 0,
  };
}

export function reflink(fs: Fs, src: string, dst: string, gb: number): OpResult {
  const from = fs.files[src];
  if (!from) return fail(fs, `${src} does not exist`);
  if (fs.files[dst]) return fail(fs, `${dst} already exists`);
  const refs = [...fs.refs];
  for (const p of from) refs[p] += 1;
  return {
    fs: { refs, files: { ...fs.files, [dst]: [...from] } },
    ok: true,
    message: `${dst} now lists the same ${from.length} blocks as ${src}: no data read or written, counts incremented`,
    seconds: reflinkSeconds(gb),
    blocksWritten: 0,
    blocksFreed: 0,
  };
}

/** Write to logical block `index` of `name`: in place if unshared, copy-on-write if shared. */
export function writeBlock(fs: Fs, name: string, index: number): OpResult {
  const blocks = fs.files[name];
  if (!blocks || index < 0 || index >= blocks.length) return fail(fs, `${name} has no block ${index}`);
  const old = blocks[index];
  if (fs.refs[old] === 1) {
    return { fs, ok: true, message: `${name} block ${index}: only ${name} owns physical block ${old}, so it is overwritten in place`, seconds: 0, blocksWritten: 1, blocksFreed: 0 };
  }
  const fresh = allocate(fs.refs, 1);
  if (!fresh) return fail(fs, `No space left on device: copy-on-write needs one free block for ${name} block ${index}`);
  const refs = [...fs.refs];
  refs[old] -= 1;
  refs[fresh[0]] = 1;
  const next = [...blocks];
  next[index] = fresh[0];
  return {
    fs: { refs, files: { ...fs.files, [name]: next } },
    ok: true,
    message: `${name} block ${index}: physical ${old} was shared (count ${refs[old] + 1}), so the write went to new block ${fresh[0]}; only ${name} was repointed`,
    seconds: 0,
    blocksWritten: 1,
    blocksFreed: 0,
  };
}

export function removeFile(fs: Fs, name: string): OpResult {
  const blocks = fs.files[name];
  if (!blocks) return fail(fs, `${name} does not exist`);
  const refs = [...fs.refs];
  let freed = 0;
  for (const p of blocks) {
    refs[p] -= 1;
    if (refs[p] === 0) freed += 1;
  }
  const { [name]: _gone, ...rest } = fs.files;
  void _gone;
  return {
    fs: { refs, files: rest },
    ok: true,
    message: freed === 0 ? `Deleted ${name}: every block is still listed by another file, so no space came back` : `Deleted ${name}: ${freed} of its ${blocks.length} blocks reached count 0 and were freed`,
    seconds: 0,
    blocksWritten: 0,
    blocksFreed: freed,
  };
}

// ---- Seeding N devboxes from one snapshot -----------------------------------------------------

export type Seeding = { diskGB: number; seconds: number };

/**
 * Cost of seeding `boxes` environments from a `sizeGB` snapshot where each then rewrites
 * `divergence` (0-1) of its data. Full copies pay for the whole dataset every time; reflinks pay
 * once for the snapshot, then only for what diverges.
 */
export function seedingCost(sizeGB: number, boxes: number, divergence: number): { full: Seeding; reflink: Seeding } {
  return {
    full: { diskGB: sizeGB * (boxes + 1), seconds: boxes * fullCopySeconds(sizeGB) },
    reflink: { diskGB: sizeGB * (1 + boxes * divergence), seconds: boxes * reflinkSeconds(sizeGB) },
  };
}
