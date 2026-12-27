import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

export const ANALOGY: AnalogyItem[] = [
  { analogy: "A writer photocopies the manuscript every evening and leaves the copy at a friend's flat", stands_for: "a nightly backup stored off-site" },
  { analogy: "The flat with the original burns down at 11 pm", stands_for: "the disaster: the primary site is lost" },
  { analogy: "Everything written since the evening copy is gone", stands_for: "data lost, measured against the RPO" },
  { analogy: "Renting a desk, fetching the copy and getting back to writing takes a day", stands_for: "downtime, measured against the RTO" },
  { analogy: "Keeping a second desk at the friend's, with a carbon copy made as each page is typed", stands_for: "a standby site with continuous replication: less loss and a faster restart, at a standing cost" },
  { analogy: "A spilled coffee ruins a page, and the carbon copy is just as ruined", stands_for: "corruption copied by replication; only an older copy (a point-in-time backup) helps" },
];

/** Typical ranges from AWS Well-Architected REL13-BP02. */
export const STRATEGY_RANGES: DataTableRow[] = [
  ["Backup & restore", "Hours (as low as 5 min with PITR in some cases)", "24 hours or less", "Backups only; rebuild infrastructure and restore data on failover"],
  ["Pilot light", "Minutes", "Tens of minutes", "Data replicated live; core infrastructure on; app servers off"],
  ["Warm standby", "Seconds", "Minutes", "A scaled-down but working copy; scale up on failover"],
  ["Multi-site active/active", "Near zero", "Potentially zero", "Every site serves traffic; lose one and the rest carry on"],
].map(cells => ({ key: cells[0], cells }));

export const BACKUP_VS_REPLICA: DataTableRow[] = [
  ["Region or data-centre loss", "Recovers, with loss up to the replication lag", "Recovers, with loss back to the last backup"],
  ["Someone runs DELETE without a WHERE", "The delete is replicated within seconds", "Restore to just before the statement"],
  ["A bug writes bad prices for an hour", "The bad rows are replicated", "Restore to the last clean point, then replay good writes"],
  ["Ransomware encrypts or deletes the database", "The damage is replicated", "Recovers if the backup is isolated or immutable"],
].map(cells => ({ key: cells[0], cells }));

export const OPTIONS = ["Backup & restore", "Pilot light", "Warm standby", "Active/active"];

export const DECISIONS: DecisionRow[] = [
  {
    question: "How long can the business be without this system (RTO)?",
    answers: {
      "Backup & restore": "Hours, up to a day.",
      "Pilot light": "Tens of minutes.",
      "Warm standby": "Minutes.",
      "Active/active": "Close to zero.",
    },
    examples: {
      "Backup & restore": "An internal reporting dashboard can wait until tomorrow morning.",
      "Pilot light": "A B2B invoicing portal can be down for half an hour on a Sunday.",
      "Warm standby": "An online shop's checkout loses orders every minute it is down.",
      "Active/active": "A card-payment authoriser declines every purchase while it is down.",
    },
  },
  {
    question: "How much recent data can you afford to lose (RPO)?",
    answers: {
      "Backup & restore": "Hours, or about 5 minutes with continuous log backups.",
      "Pilot light": "Minutes.",
      "Warm standby": "Seconds.",
      "Active/active": "Close to zero.",
    },
    examples: {
      "Backup & restore": "A company wiki: a few lost edits can be retyped.",
      "Pilot light": "A CRM: sales staff can re-enter the last few call notes.",
      "Warm standby": "A ticket booking site: a lost booking means a double-sold seat.",
      "Active/active": "A trading ledger: every lost trade is a regulatory incident.",
    },
  },
  {
    question: "What does an hour of downtime cost compared with running a second site?",
    answers: {
      "Backup & restore": "Far less than a second site.",
      "Pilot light": "More than storage and a small database replica.",
      "Warm standby": "More than a scaled-down copy running all year.",
      "Active/active": "More than a full second site and its engineering effort.",
    },
    examples: {
      "Backup & restore": "A payroll export that runs once a month.",
      "Pilot light": "A SaaS admin console that customers use during office hours.",
      "Warm standby": "A food delivery app at dinner time.",
      "Active/active": "A global streaming or messaging service.",
    },
  },
  {
    question: "Must the recovery site take traffic the moment it is chosen?",
    answers: {
      "Backup & restore": "No: it is built from code first.",
      "Pilot light": "No: servers are started and scaled first.",
      "Warm standby": "Yes, at reduced capacity, then it scales up.",
      "Active/active": "Yes, at full capacity: it already serves users.",
    },
    examples: {
      "Backup & restore": "A batch analytics cluster rebuilt overnight.",
      "Pilot light": "An HR system that can accept a short maintenance page.",
      "Warm standby": "A ride-hailing API that serves core trips first and adds capacity.",
      "Active/active": "A login service used by every other product in the company.",
    },
  },
  {
    question: "How much operational complexity can the team run?",
    answers: {
      "Backup & restore": "Infrastructure as code and tested restores.",
      "Pilot light": "Deploy every change to two regions.",
      "Warm standby": "Keep two running environments in step.",
      "Active/active": "Route users and resolve or avoid conflicting writes across regions.",
    },
    examples: {
      "Backup & restore": "A two-person team running an internal tool.",
      "Pilot light": "A product team with a mature deployment pipeline.",
      "Warm standby": "A platform team that already runs game days.",
      "Active/active": "A dedicated reliability team with partitioned or conflict-free data.",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  { mistake: "Treating a replica as a backup", consequence: "A bad migration, a mistaken delete or ransomware reaches the replica within seconds. Keep point-in-time backups as well as replicas." },
  { mistake: "Never restoring a backup", consequence: "The first restore happens during the disaster, and it fails or takes far longer than the RTO. Restore on a schedule and time it." },
  { mistake: "Keeping backups in the same account and region", consequence: "A regional outage or compromised credentials take the backups with production. Copy them to another region and account." },
  { mistake: "Backing up data but not the environment", consequence: "The data is safe but nobody can rebuild the servers, network or configuration. Keep infrastructure as code, images and configuration with the backups." },
  { mistake: "Counting only restore time as RTO", consequence: "Detection, the decision to fail over and DNS or traffic switching add up. Measure the whole sequence in a drill." },
  { mistake: "Never checking the recovery region's capacity", consequence: "Service quotas or capacity in the recovery region stop the scale-up. Check quotas and reserve capacity where needed." },
  { mistake: "One tight target for every system", consequence: "Paying for active/active on an internal wiki wastes money that a payment system needed. Set targets per workload from business impact." },
  { mistake: "No failback plan", consequence: "The team fails over and then cannot return safely because the old primary is out of date. Plan and rehearse resynchronising it." },
];

export const TAKEAWAYS = [
  "RPO is how much recent data you can lose; RTO is how long you can be down. Both come from the business impact of the outage.",
  "Backup & restore, pilot light, warm standby and active/active trade standing cost for lower RPO and RTO.",
  "Downtime is the sum of detection, decision, provisioning, data restore and traffic switching, not just the restore.",
  "Replication copies mistakes and attacks. Keep isolated, point-in-time backups for every strategy.",
  "A backup or failover path you have not exercised recently is a guess. Restore and fail over on a schedule.",
];

export const PG_ARCHIVE = `
# postgresql.conf (fragment): continuous WAL archiving
wal_level = replica          # the default; enough for archiving
archive_mode = on
archive_command = 'test ! -f /mnt/wal-archive/%f && cp %p /mnt/wal-archive/%f'
archive_timeout = 60         # switch segment at least every 60 s
`;

export const PG_RESTORE = `
# On the restored base backup (fragment); also create recovery.signal
restore_command = 'cp "/mnt/wal-archive/%f" "%p"'
recovery_target_time = '2026-12-27 22:59:00+00'   # just before the bad write
`;

export const RESTORE_DRILL = `
import java.time.Duration
import java.time.Instant
import kotlin.time.measureTime
import kotlin.time.toJavaDuration

// Illustrative scheduled drill: a backup counts only once it has been restored and checked.
fun restoreDrill(backups: BackupStore, scratch: ScratchDatabase, prod: Database, rpo: Duration, rto: Duration) {
    val latest = backups.latest()
    val age = Duration.between(latest.takenAt, Instant.now())
    check(age <= rpo) { "latest backup is $age old, RPO is $rpo" }

    val restoreTime = measureTime { scratch.restoreFrom(latest) }.toJavaDuration()
    check(restoreTime <= rto) { "restore alone took $restoreTime, RTO is $rto" }

    val expected = prod.countOrdersBefore(latest.takenAt)
    check(scratch.countOrdersBefore(latest.takenAt) == expected) { "restored order count differs from production" }
}
`;
