/** Text and data for the data-cloning page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const FULL_COPY_COST: DataTableRow[] = [
  row("time", <strong key="s">Time</strong>, "Restoring a few hundred GB takes tens of minutes to hours", "An engineer asking for “fresh data” loses half a day"),
  row("space", <strong key="s">Space</strong>, "20 devboxes × 300 GB = 6 TB", "The volume fills up long before the team does"),
];

export const BINDER_ANALOGY: AnalogyItem[] = [
  { analogy: "a library keeps one master reference binder", stands_for: "the shared snapshot on disk" },
  { analogy: "each reader gets an index card saying “your binder is the master binder”", stands_for: "the reflink: a new file whose extents point at the same blocks" },
  { analogy: "reading costs nothing extra", stands_for: "no data is copied at clone time" },
  { analogy: "when a reader scribbles on page 42, the library photocopies only page 42 and staples it into that reader’s card", stands_for: "copy-on-write of just the modified blocks" },
  { analogy: "every other page is still the master’s", stands_for: "the untouched shared extents" },
  { analogy: "nobody else sees the scribble and the master is never altered", stands_for: "writes diverge privately" },
];

export const PALLET_ANALOGY: AnalogyItem[] = [
  { analogy: "a pallet in a warehouse", stands_for: "a physical block" },
  { analogy: "the tally card on its rack counting how many order forms claim it", stands_for: "its entry in the refcount btree" },
  { analogy: "the snapshot’s order form and the devbox’s form both list pallet 7", stands_for: "both inodes’ extent maps hold the same block address" },
  { analogy: "shredding the snapshot’s form only ticks the tally from 2 to 1", stands_for: "deleting the snapshot file decrements the count; the blocks stay allocated" },
  { analogy: "the pallet is cleared out only when the tally reaches 0", stands_for: "the blocks return to the free-space tree" },
  { analogy: "the devbox’s form says “pallet 7”, not “whatever the other form says”", stands_for: "a physical address, not a reference to the other file" },
];

export const REFCOUNT_RULES: DataTableRow[] = [
  row("link", "Reflink a range", "Increment its count"),
  row("write", "Write to a range whose count is above 1", <>Allocate a fresh block, write there, repoint <strong>only the writing inode</strong>, decrement the old range (this is copy-on-write)</>),
  row("delete", "Delete an inode", "Decrement every range it lists; a range returns to the free-space tree only at 0"),
];

export const LINK_KINDS: DataTableRow[] = [
  row("sym", "Symlink", "the path", "Breaks: dangling link"),
  row("hard", "Hard link", "the inode", "Fine, but it’s literally the same file: a write through one is visible through the other"),
  row("ref", <strong key="s">Reflink</strong>, "the blocks, refcounted", <>Fine, <strong>and</strong> the files stay independent: a write through one is invisible to the other</>),
];

export const INODE_CODE = `path   /snapshot/mysql/wallet.ibd
  |      directory entry: name -> inode number
  v
inode  4211
  |      extent map: "logical blocks 0-255 live at physical blocks 90000-90255"
  v
physical blocks  [90000 ... 90255]

# cp --reflink makes a NEW inode and copies only the extent map:
inode 4211 (snapshot) --+
                        +--> blocks 90000-90255
inode 9877 (devbox)   --+`;

export const CLONE_CODE = `cp -a --reflink=always /snapshot/mysql /dbdata/mysql   # fail loudly if unsupported
cp -a --reflink=auto   /snapshot/mysql /dbdata/mysql   # silently FALL BACK to a full copy
cp -c -R snapshot devbox                               # macOS APFS clonefile

filefrag -v /dbdata/mysql/wallet.ibd    # extents flagged 'shared'
xfs_bmap -v /dbdata/mysql/wallet.ibd    # physical ranges identical to the snapshot's`;

export const FS_SUPPORT: DataTableRow[] = [
  row("xfs", "XFS", "Yes", <>Needs <code>reflink=1</code> (the default in modern <code>mkfs.xfs</code>)</>),
  row("btrfs", "Btrfs", "Yes", "CoW by design; also subvolume snapshots"),
  row("bcachefs", "bcachefs", "Yes", "Out of the mainline kernel since 6.18; now an out-of-tree module"),
  row("zfs", "ZFS (OpenZFS)", "Partial", <>File-level block cloning since 2.2, disabled by default in some releases after an early corruption bug. <code>zfs snapshot</code> + <code>zfs clone</code> always shared blocks and is the usual route</>),
  row("ext4", "ext4", "No", <><code>--reflink=always</code> fails; <code>auto</code> does a full copy</>),
  row("apfs", "macOS APFS", "Yes", <><code>cp -c</code>, Finder duplicate</>),
  row("refs", "Windows ReFS", "Yes", "Block cloning (Dev Drive, Hyper-V). NTFS has none"),
  row("nfs", "NFS 4.2", "If the server FS supports it", "Server-side clone"),
];

export const REFLINK = "Reflink clone";
export const RESTORE = "Dump & restore";
export const SHARED = "One shared DB";
export const SYNTH = "Synthetic data";
export const OPTIONS = [REFLINK, RESTORE, SHARED, SYNTH];

export const ROWS: DecisionRow[] = [
  {
    question: "How often is the data reset, and how long can a reset take?",
    answers: { [REFLINK]: "Often, and it must be minutes", [RESTORE]: "Rarely: hours are tolerable", [SHARED]: "Never reset individually", [SYNTH]: "Every test run rebuilds it in seconds" },
    examples: {
      [REFLINK]: "A devbox fleet where engineers re-clone several times a week",
      [RESTORE]: "A single UAT box refreshed once per release",
      [SHARED]: "A shared QA database a whole team points at",
      [SYNTH]: "CI spinning up a container and running Flyway + seed scripts",
    },
  },
  {
    question: "How many independent copies do you need at once?",
    answers: { [REFLINK]: "Many, none seeing each other’s writes", [RESTORE]: "A handful: storage cost is linear", [SHARED]: "Exactly one", [SYNTH]: "Unlimited: each is tiny" },
    examples: {
      [REFLINK]: "20 devboxes + 8 staging + 4 UAT off one snapshot",
      [RESTORE]: "Two long-lived pre-prod environments",
      [SHARED]: "A read-mostly integration environment",
      [SYNTH]: "Parallel CI jobs with Testcontainers",
    },
  },
  {
    question: "Does the test need production-shaped data (volume, skew, legacy rows)?",
    answers: { [REFLINK]: "Yes: real cardinality and edge-case rows", [RESTORE]: "Yes, at full price per copy", [SHARED]: "Yes, but one tester’s write corrupts another’s scenario", [SYNTH]: "No: a few hand-built rows are clearer" },
    examples: {
      [REFLINK]: "Reproducing a slow query that only misbehaves at production row counts",
      [RESTORE]: "A performance-test environment loaded once and left alone",
      [SHARED]: "A demo environment",
      [SYNTH]: "Integration tests asserting exact outputs",
    },
  },
  {
    question: "What is the storage and file-system situation?",
    answers: {
      [REFLINK]: "Source and destination on one reflink-capable file system",
      [RESTORE]: "Anything: works on ext4, across hosts and clouds",
      [SHARED]: "Anything: there’s one copy",
      [SYNTH]: "Anything",
    },
    examples: {
      [REFLINK]: "Snapshot and live data dirs on the same XFS volume",
      [RESTORE]: "Restoring a mysqldump onto a laptop",
      [SHARED]: "A managed RDS instance",
      [SYNTH]: "An in-memory H2 or SQLite in tests",
    },
  },
  {
    question: "Who is allowed to see the data?",
    answers: {
      [REFLINK]: "Masked once, centrally, before the snapshot is published",
      [RESTORE]: "Masking must be re-applied per restore, which people forget",
      [SHARED]: "One masked copy, tightly access-controlled",
      [SYNTH]: "No real data at all: safest by construction",
    },
    examples: {
      [REFLINK]: "PII scrubbed in the snapshot-building job",
      [RESTORE]: "An ad-hoc dump someone took “just to debug”",
      [SHARED]: "A locked-down analytics replica",
      [SYNTH]: "An open-source project’s demo dataset",
    },
  },
];

export const MISTAKES = [
  <>
    <strong>Ignoring fragmentation on write-heavy files.</strong> A busy InnoDB file on a CoW file system scatters as every write allocates
    elsewhere; a long-lived clone can read slower than a plain copy. Re-clone rather than letting a devbox age forever.
  </>,
  <>
    <strong>Assuming the clone is a backup.</strong> It shares blocks with the snapshot on the same volume; lose the volume and you lose both.
  </>,
  <>
    <strong>Cloning across file systems.</strong> <code>--reflink=auto</code> silently does a full copy: the job “works” but takes an hour and
    fills the disk.
  </>,
  <>
    <strong>Deleting live data before validating the source.</strong> Validate first, swap after.
  </>,
  <>
    <strong>Trusting the job’s exit status.</strong> Check that the database starts and a known table has rows.
  </>,
  <>
    <strong>Forgetting masking is a property of the snapshot, not the clone.</strong> If the snapshot job stops masking, every environment
    downstream quietly gains real PII.
  </>,
  <>
    <strong>Expecting <code>rm</code> on the snapshot to free space.</strong> With 20 clones it drops counts from 21 to 20 and <code>df</code> barely moves.
  </>,
];

export const TAKEAWAYS = [
  <>
    <strong>A file is a list of block pointers.</strong> A reflink copies the list, not the data, so it costs seconds whatever the size.
  </>,
  <>
    <strong>Blocks are shared, files are independent.</strong> A refcount per block lets a write allocate a new block and repoint only the writer.
  </>,
  <>
    <strong>Disk use grows with divergence,</strong> not with the number of clones: a week of tests costs a fraction of a full copy.
  </>,
  <>
    <strong>Deleting the snapshot frees nothing</strong> while clones still list its blocks; the count only reaches 0 when the last one lets go.
  </>,
  <>
    <strong>Source and destination must share one reflink-capable file system.</strong> Elsewhere, <code>--reflink=auto</code> silently falls back to a full copy.
  </>,
  <>
    <strong>A clone is not a backup,</strong> and masking belongs in the snapshot, not the clone.
  </>,
];
