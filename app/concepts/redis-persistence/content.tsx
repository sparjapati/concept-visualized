/** Text and data for the Redis persistence page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const WHITEBOARD_ANALOGY: AnalogyItem[] = [
  { analogy: "a shop’s whiteboard of live stock levels", stands_for: "the dataset in RAM" },
  { analogy: "gets wiped if the cleaner comes in", stands_for: "a crash" },
  { analogy: "one protection: photograph the whiteboard every twenty minutes", stands_for: "an RDB snapshot" },
  { analogy: "restoring is quick: copy the latest photo back", stands_for: "loading dump.rdb" },
  { analogy: "but every change since that photo is gone", stands_for: "the loss window since the last snapshot" },
  { analogy: "the other: a clerk writes every change into a notebook as it happens", stands_for: "the AOF" },
  { analogy: "inking it every second, or the instant it’s made", stands_for: "appendfsync everysec, or always" },
  { analogy: "rebuilding means redoing every line from page one", stands_for: "replaying the AOF" },
  { analogy: "so now and then the clerk copies just the current totals onto a fresh page", stands_for: "an AOF rewrite" },
  { analogy: "the hybrid: a notebook with a photo stuck on page one, followed by the changes since", stands_for: "an RDB preamble plus an AOF tail" },
];

export const EXAMPLE = `t=0s   SET a 1     (both RDB & AOF eventually capture this)
t=10s  SET b 2
t=20s  RDB snapshot taken here
t=25s  SET c 3
t=30s  CRASH`;

export const WHICH: DataTableRow[] = [
  row("loss", "Data loss window", "Minutes (interval-based)", "~1 second (or none, with always)"),
  row("restart", "Restart speed", "Fast (single snapshot)", "Slower (replay the log), mitigated by rewriting"),
  row("size", "File size", "Compact", "Larger (mitigated by rewriting)"),
  row("best", "Best for", "Backups, disaster recovery, non-critical caches", "Systems where data loss must be minimal"),
];

export const NONE = "No persistence";
export const RDB = "RDB only";
export const AOF = "AOF (with RDB, or hybrid)";
export const DECIDE_OPTIONS = [NONE, RDB, AOF];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Can the data be rebuilt from somewhere else?",
    answers: { [NONE]: "Yes, entirely: Redis is only a cache", [RDB]: "Mostly, but a cold start is painful", [AOF]: "No: Redis is the source of truth" },
    examples: {
      [NONE]: "A read-through cache of user profiles in front of Postgres",
      [RDB]: "A product catalogue cache that takes 20 minutes to warm from the DB",
      [AOF]: "A job queue (Sidekiq, BullMQ) holding work nothing else records",
    },
  },
  {
    question: "How much loss after a crash is acceptable?",
    answers: { [NONE]: "Everything", [RDB]: "Minutes of writes", [AOF]: "A second, or none" },
    examples: {
      [NONE]: "Rendered page fragments",
      [RDB]: "A leaderboard recomputed nightly anyway",
      [AOF]: "A shopping cart, or rate-limit counters you’d rather not reset",
    },
  },
  {
    question: "How fast must a restart be?",
    answers: { [NONE]: "Instant: there’s nothing to load", [RDB]: "Fast: load one compact file", [AOF]: "Slower to replay; hybrid brings it close to RDB" },
    examples: {
      [NONE]: "A cache tier where every node can restart empty",
      [RDB]: "A 50 GB cache that must be warm within a minute of a restart",
      [AOF]: "A session store that can tolerate a slower restart",
    },
  },
  {
    question: "Is there memory headroom for a fork?",
    answers: { [NONE]: "Not needed: no fork", [RDB]: "Needed during each BGSAVE", [AOF]: "Needed during each BGREWRITEAOF" },
    examples: {
      [NONE]: "A box sized to exactly its dataset",
      [RDB]: "An instance kept at 50–60% memory or less, so snapshots can’t OOM it",
      [AOF]: "The same headroom, for rewrites rather than snapshots",
    },
  },
  {
    question: "Do you need backups you can copy off the box?",
    answers: { [NONE]: "No", [RDB]: "Yes: a dump.rdb is a ready-made backup", [AOF]: "Yes, by keeping RDB on as well" },
    examples: {
      [NONE]: "Nothing worth backing up",
      [RDB]: "Hourly dump.rdb copies shipped to object storage",
      [AOF]: "AOF for durability plus nightly RDB files for disaster recovery",
    },
  },
];

export const TAKEAWAYS = [
  <>
    <strong>RDB is a periodic photo:</strong> compact, fast to restart from, and you lose everything since the last one finished.
  </>,
  <>
    <strong>A snapshot only counts once it’s complete:</strong> the child writes a temp file and renames it, so a crash mid-save
    falls back to the previous <code>dump.rdb</code>.
  </>,
  <>
    <strong>AOF is a log of every write:</strong> <code>everysec</code> risks about a second, <code>always</code> nothing, at a
    throughput cost. It’s write-<em>behind</em>, so <code>everysec</code> can lose writes Redis already said OK to.
  </>,
  <>
    <strong>Rewriting keeps the AOF short:</strong> a thousand <code>INCR</code>s become one <code>SET</code>, with identical data.
  </>,
  <>
    <strong>Forks aren’t free:</strong> <code>BGSAVE</code> and <code>BGREWRITEAOF</code> both fork, and a write-heavy instance can
    need close to double its memory while they run.
  </>,
  <>
    <strong>In practice, run both:</strong> hybrid AOF gives AOF’s durability with close to RDB’s file size and restart speed.
  </>,
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Turning persistence off on a master that restarts automatically",
    consequence:
      "It comes back empty, its replicas sync from it, and they wipe their own copies: every node loses the data. Redis’s replication docs warn about exactly this, even with Sentinel, which can miss a fast restart. Keep persistence on the master, or disable automatic restarts.",
  },
  {
    mistake: "Counting replicas as durability",
    consequence:
      "Replication is asynchronous, so a write acknowledged by the master can be lost when it fails over before the replica received it. WAIT narrows that window, but Redis’s docs say it does not make Redis strongly consistent. Pick persistence settings for the loss you can accept, separately from replication.",
  },
  {
    mistake: "Leaving vm.overcommit_memory at its default",
    consequence:
      "Under the kernel’s default heuristic, the fork for BGSAVE or an AOF rewrite can fail on a box without enough free memory to cover a full copy, even though copy-on-write would never need it. Redis’s admin guide says to set vm.overcommit_memory = 1 (and to disable transparent huge pages).",
  },
  {
    mistake: "Turning off stop-writes-on-bgsave-error to make MISCONF errors go away",
    consequence:
      "With it on (the default), Redis refuses writes once a background save fails, which is how you find out the disk is full or the fork failed. Turning it off keeps writes flowing with nothing being saved. Fix the save, and alert on rdb_last_bgsave_status.",
  },
  {
    mistake: "Keeping dump.rdb only on the Redis server",
    consequence:
      "A lost disk or instance takes the backups with it. Copy RDB snapshots off the machine on a schedule, keep several generations, and test restoring one.",
  },
];
