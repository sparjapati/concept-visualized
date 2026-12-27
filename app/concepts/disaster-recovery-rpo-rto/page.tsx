import { Analogy } from "@/components/concept/analogy";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { Takeaways } from "@/components/concept/takeaways";
import { RecoveryProvider, RecoverySim, ShowRecovery } from "@/components/sims/disaster-recovery/recovery-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import {
  ANALOGY,
  BACKUP_VS_REPLICA,
  DECISIONS,
  OPTIONS,
  PG_ARCHIVE,
  PG_RESTORE,
  PITFALLS,
  RESTORE_DRILL,
  STRATEGY_RANGES,
  TAKEAWAYS,
} from "./content";

const slug = "disaster-recovery-rpo-rto";
export const metadata = conceptMetadata(slug);
const link = "underline underline-offset-4 hover:text-flow-primary";

export default function DisasterRecoveryPage() {
  return (
    <ConceptPage slug={slug}>
      <RecoveryProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2"><StickySim><RecoverySim /></StickySim></div>
          <div className="space-y-14 lg:order-1">
            <Section id="rpo-rto" title="What are RPO and RTO?">
              <p>
                A shop backs up its database every night at midnight. At 23:00 the region it runs in goes dark.
                Two questions decide whether the business survives the night: how much data is gone, and how long
                until customers can order again?
              </p>
              <p>
                The <strong>recovery point objective (RPO)</strong> is the maximum acceptable time between the last
                recovery point and the interruption: how much recent data the business accepts losing. The{" "}
                <strong>recovery time objective (RTO)</strong> is the maximum acceptable delay between the interruption
                and restored service. Both are targets the organisation sets; what a design actually achieves is
                measured against them.
              </p>
              <ShowRecovery action={{ preset: "nightly" }}>Lose the region at 23:00 with nightly backups</ShowRecovery>
              <p>
                The red band on the timeline is the data lost: 23 hours of orders written since the midnight backup.
                The orange band is downtime, the sum of every recovery step listed under it. Drag the disaster time and
                watch the loss grow through the day while the downtime stays the same.
              </p>
              <Analogy items={ANALOGY} />
            </Section>

            <Section id="dr-vs-ha" title="How is disaster recovery different from high availability?">
              <p>
                <ConceptLink slug="high-availability-and-fault-tolerance" className={link}>High availability</ConceptLink>{" "}
                keeps a service running through the failures you expect every week: a server, a disk, one zone. It works
                by keeping redundant copies live and routing around the broken one. Disaster recovery covers the rarer
                events those copies share: a whole region lost, or the data itself destroyed.
              </p>
              <p>
                The second case surprises people. A replica applies every write it receives, including a{" "}
                <code>DELETE</code> without a <code>WHERE</code>, a bad migration or ransomware encrypting rows. Replicas
                protect against losing a machine, not against losing the data.
              </p>
              <ShowRecovery action={{ preset: "corrupt-active" }}>Corrupt the data under active/active</ShowRecovery>
              <p>
                Even with a second live region, recovery has to come from the nightly backup. The writes made between the
                corruption and its discovery are rolled back too and have to be checked and replayed by hand.
              </p>
            </Section>

            <Section id="backup-restore" title="Backup and restore: cheap, but slow and lossy">
              <p>
                The simplest strategy keeps only backups, copied to another region. At failover the team deploys the
                infrastructure from code, restores the data and switches traffic. The standing cost is little more than
                storage.
              </p>
              <p>
                Its first limit is the <strong>backup interval</strong>: a nightly snapshot means up to a day of lost data.
                Continuous backups shrink it. Amazon RDS uploads transaction logs every five minutes, so its latest
                restorable time is usually a few minutes behind. PostgreSQL does the same with a base backup plus its
                archived <ConceptLink slug="write-ahead-log" className={link}>write-ahead log</ConceptLink>, replayed up to
                any moment you choose.
              </p>
              <ShowRecovery action={{ preset: "pitr" }}>Switch to point-in-time recovery</ShowRecovery>
              <p>
                The data loss drops to two minutes, but the downtime does not move. Rebuilding the environment and copying
                hundreds of gigabytes back takes hours, and it all happens after the disaster. Change the data size to
                see restore time dominate. That second limit, rebuilding everything at the worst possible moment, is what
                the next strategy removes.
              </p>
            </Section>

            <Section id="pilot-light" title="Pilot light: keep the data live, the servers off">
              <p>
                A <strong>pilot light</strong> keeps the core of the workload running in the recovery region all the time:
                the databases receive continuous asynchronous replication, and networking and storage exist. Application
                servers are defined in code but not running. Like the small flame in a gas boiler, it costs little and
                lights the rest quickly.
              </p>
              <ShowRecovery action={{ preset: "pilot" }}>Fail over to a pilot light</ShowRecovery>
              <p>
                The restore step is gone and the data loss is only the replication lag. Downtime falls to tens of minutes.
                What remains is starting and scaling servers that have never taken traffic, then promoting the replica.
                Until that finishes the recovery region cannot answer a single request, and a quota or capacity shortfall
                in that region shows up only now.
              </p>
            </Section>

            <Section id="warm-standby" title="Warm standby: a smaller copy that already works">
              <p>
                A <strong>warm standby</strong> runs a scaled-down but fully functional copy of production in the recovery
                region. It can serve some traffic immediately; failover only scales it up. Because it always runs, it can
                be tested continuously. Scaled to full production size it becomes a <strong>hot standby</strong>.
              </p>
              <ShowRecovery action={{ preset: "warm" }}>Fail over to a warm standby</ShowRecovery>
              <p>
                Downtime drops to minutes and is mostly detection, scaling and switching traffic. With{" "}
                <ConceptLink slug="dns" className={link}>DNS</ConceptLink> failover, resolvers keep the old answer until its
                TTL expires. The standby region still does nothing useful for users on a normal day, and somebody still
                has to decide to fail over.
              </p>
            </Section>

            <Section id="active-active" title="Multi-site active/active: no failover at all">
              <p>
                In <strong>active/active</strong> every region serves users all the time. When one is lost, health checks
                route traffic to the rest. There is nothing to start or promote, so recovery time can be close to zero.
                The cost is a full second site, plus the hardest part: writes arriving in several regions must be routed
                to one writer, partitioned by key or reconciled. The{" "}
                <ConceptLink slug="multi-region-architecture" className={link}>multi-region architecture</ConceptLink> page
                covers those choices.
              </p>
              <ShowRecovery action={{ preset: "active" }}>Lose one of two active regions</ShowRecovery>
              <p>
                It still needs backups. Corruption replicates to every active region, so the recovery point is the last
                clean backup. With continuous log archiving you can restore to the moment before the bad write.
              </p>
              <ShowRecovery action={{ preset: "corrupt-pitr" }}>Recover corrupted data with point-in-time restore</ShowRecovery>
            </Section>
          </div>
        </div>
      </RecoveryProvider>

      <div className="max-w-3xl space-y-14">
        <Section id="strategies" title="The four strategies side by side">
          <p>
            Each step down the list adds standing cost and complexity and lowers RPO and RTO. The ranges are the typical
            ones in the{" "}
            <a className={link} href="https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/rel_planning_for_recovery_disaster_recovery.html">AWS Well-Architected reliability pillar</a>;
            Google Cloud&apos;s <a className={link} href="https://docs.cloud.google.com/architecture/dr-scenarios-planning-guide">DR planning guide</a>{" "}
            makes the same point that smaller RTO and RPO values cost more and add complexity.
          </p>
          <DataTable columns={["Strategy", "Typical RPO", "Typical RTO", "What runs in the recovery site"]} rows={STRATEGY_RANGES} />
          <p>
            The lab&apos;s step times are illustrative, chosen to land inside these ranges. Your own numbers come from a drill.
          </p>
        </Section>

        <Section id="backups-vs-replication" title="Backups versus replication">
          <p>
            Replication answers “the site is gone”; backups answer “the data is wrong”. A recovery plan needs both, because
            each fails where the other works.
          </p>
          <DataTable columns={["Disaster", "Replica", "Point-in-time backup"]} rows={BACKUP_VS_REPLICA} />
          <p>
            Keep backups where the incident cannot reach them: in another region, and in another account so stolen
            production credentials cannot delete them. Write-once (immutable) storage goes further: with{" "}
            <a className={link} href="https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html">S3 Object Lock</a>{" "}
            in compliance mode, no user, not even the account&apos;s root user, can delete or overwrite a locked backup
            before its retention period ends. CISA&apos;s{" "}
            <a className={link} href="https://www.cisa.gov/back-business-data">3-2-1 rule</a> is a good baseline: three
            copies, on two different types of storage, one of them off-site.
          </p>
          <p>
            The same idea shows up in smaller systems:{" "}
            <ConceptLink slug="redis-persistence" className={link}>Redis persistence</ConceptLink> trades snapshot interval
            against append-only logging, and{" "}
            <ConceptLink slug="database-scaling" className={link}>database replicas</ConceptLink> trade replication lag
            against write latency.
          </p>
        </Section>

        <Section id="pitr" title="Getting RPO down to minutes with log archiving">
          <p>
            Point-in-time recovery combines a periodic full backup with a continuous archive of the database&apos;s log.
            Restore the full backup, then replay the log up to a chosen time. PostgreSQL archives a WAL segment (16 MB by
            default) only once it is full, so a quiet database could leave recent writes unarchived for a long time.{" "}
            <code>archive_timeout</code> forces a switch; the PostgreSQL docs suggest a minute or so.
          </p>
          <CodeBlock language="ini" caption="Archive WAL continuously (illustrative paths)" code={PG_ARCHIVE} />
          <CodeBlock language="ini" caption="Restore to just before the mistake" code={PG_RESTORE} />
          <p>
            See the PostgreSQL docs on{" "}
            <a className={link} href="https://www.postgresql.org/docs/current/continuous-archiving.html">continuous archiving and PITR</a>{" "}
            and the Amazon RDS guide to{" "}
            <a className={link} href="https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_PIT.html">restoring to a point in time</a>.
          </p>
        </Section>

        <Section id="drills" title="Drills, runbooks and failback">
          <Callout emphasis>A backup you have never restored, and a failover you have never run, are hopes rather than plans.</Callout>
          <p>
            AWS puts it bluntly in its{" "}
            <a className={link} href="https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/testing-disaster-recovery.html">DR whitepaper</a>:
            the only error recovery that works is the path you test frequently. Recovery paths that rarely run drift: the
            standby is too small for today&apos;s load, a service quota in the recovery region is too low, or an image is out of
            date.
          </p>
          <ol className="list-decimal space-y-3 pl-5">
            <li><strong>Restore tests.</strong> Restore the latest backup into a scratch environment on a schedule, check the data and record how long it took.</li>
            <li><strong>Game days.</strong> Fail a whole region over in a planned exercise, with the people who would be on call, and time every step against the RTO.</li>
            <li><strong>Runbooks.</strong> Write each failover and failback step down, automate as much as possible so that starting a failover is one button, and keep the runbook where the team can reach it during the outage.</li>
            <li><strong>Failback.</strong> After the disaster, the recovery region holds the newest data. Re-sync the old primary from it as a replica before moving traffic back, or make the recovery region the new primary.</li>
          </ol>
          <CodeBlock language="kotlin" caption="Scheduled restore drill (illustrative types)" code={RESTORE_DRILL} />
        </Section>
      </div>

      <Section id="how-to-decide" title="How to choose a recovery strategy">
        <p className="max-w-3xl">
          Start from business impact, not technology: what an hour of downtime costs, and what an hour of lost data costs.
          If a strategy costs more than the loss it prevents, it is not worth running unless a regulator requires it.
          Different workloads in the same company usually get different answers.
        </p>
        <DecisionTable options={OPTIONS} rows={DECISIONS} />
      </Section>
      <div className="max-w-3xl space-y-14">
        <Section id="mistakes" title="Common mistakes"><PitfallList items={PITFALLS} /></Section>
        <Section id="key-takeaways" title="Key takeaways"><Takeaways items={TAKEAWAYS} /></Section>
      </div>
    </ConceptPage>
  );
}
