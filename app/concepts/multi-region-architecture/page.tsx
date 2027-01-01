import { Analogy } from "@/components/concept/analogy";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { ConflictSim, MultiRegionProvider, MultiRegionSim, ShowMultiRegion } from "@/components/sims/multi-region/multi-region-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import {
  DECISIONS, DOMAINS, HEALTH_CHECK_JSON, KOTLIN_HOME_REGION, LATENCY_RECORD_JSON, PITFALLS, ROUTING, RTT_TABLE, TAKEAWAYS,
} from "./content";

const slug = "multi-region-architecture";
export const metadata = conceptMetadata(slug);
const link = "underline underline-offset-4 hover:text-flow-primary";

export default function MultiRegionPage() {
  return (
    <ConceptPage slug={slug}>
      <MultiRegionProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2"><StickySim><MultiRegionSim /></StickySim></div>
          <div className="space-y-14 lg:order-1">
            <Section id="why" title="What can one region with three zones not survive?">
              <p>
                The <ConceptLink slug="high-availability-and-fault-tolerance" className={link}>high availability</ConceptLink> page
                spreads replicas across Availability Zones: separate data-centre groups inside one region, with their own power
                and networking. That survives a crashed server and a lost zone. It cannot survive three things:
              </p>
              <DataTable columns={["Failure or need", "One region, multi-AZ", "Several regions"]} rows={DOMAINS} />
              <p>
                Regional services are the weak spot. A managed database, queue or DNS resolver in a region is built across its
                zones, so every zone depends on it. AWS’s post-event summaries include several region-wide service disruptions
                in US-EAST-1, for example Amazon S3 on 28 February 2017 and Amazon DynamoDB in October 2025
                (<a className={link} href="https://aws.amazon.com/premiumsupport/technology/pes/">AWS post-event summaries</a>).
                AWS’s own guidance: some applications need multiple regions “to tolerate the impairment of a regional AWS service”
                (<a className={link} href="https://docs.aws.amazon.com/whitepapers/latest/aws-fault-isolation-boundaries/regional-services.html">AWS Fault Isolation Boundaries</a>).
              </p>
              <p>
                The lab runs three regions and users in four cities. With everything healthy, each city reaches its nearest region.
                Reads are fast everywhere, but with one writable primary in us-east, a write from Mumbai still crosses to Virginia:
                10 ms to ap-south plus 185 ms to the primary.
              </p>
              <ShowMultiRegion action={{ preset: "healthy" }}>Show me the healthy baseline</ShowMultiRegion>
              <p>
                Multi-region costs something in return: an inter-region round trip on every write that must be safe, or a window
                of writes you can lose; conflict handling if several regions write; and running and testing capacity in each region.
              </p>
              <Analogy items={[
                { analogy: "A bank has branches in three cities, and each customer walks to the nearest one", stands_for: "regions and latency routing" },
                { analogy: "Only head office may change an account balance; branches phone it for every deposit", stands_for: "a single primary; writes forwarded across regions" },
                { analogy: "A courier carries a copy of the ledger to each branch every few minutes", stands_for: "asynchronous replication and its lag" },
                { analogy: "If head office burns down, deposits since the last courier run are gone", stands_for: "acknowledged writes lost on regional failover (RPO)" },
                { analogy: "Customers keep using an old phone directory entry for a while after the number changes", stands_for: "DNS TTL delaying failover" },
              ]} />
            </Section>

            <Section id="routing" title="How does traffic reach a region?">
              <p>
                Most multi-region systems pick the region with DNS: the name resolves to a different regional endpoint
                depending on who asks. Amazon Route 53’s routing policies are a representative set
                (<a className={link} href="https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-policy.html">Route 53 routing policies</a>).
                See <ConceptLink slug="dns" className={link}>DNS</ConceptLink> for how resolvers and caching work.
              </p>
              <DataTable columns={["Policy", "Who gets which region", "Good for"]} rows={ROUTING} />
              <p>
                Fail ap-south. With <strong>latency</strong> routing, Route 53 backs out to the next-best region, so Mumbai moves
                to eu-west (120 ms).
              </p>
              <ShowMultiRegion action={{ preset: "latencyFallback" }}>Fail ap-south with latency routing</ShowMultiRegion>
              <p>
                With <strong>geolocation</strong> routing, an unhealthy location record falls back to the next larger area and then
                to the Default record, not to the nearest region
                (<a className={link} href="https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/resource-record-sets-values-geo.html">geolocation record values</a>).
                Mumbai lands on the Default, us-east, at 190 ms.
              </p>
              <ShowMultiRegion action={{ preset: "geoFallback" }}>Fail ap-south with geolocation routing</ShowMultiRegion>
              <p>
                Now fail us-east, which is both New York’s record and the Default. If every applicable record is unhealthy,
                Route 53 answers with the most specific one anyway, so New York and São Paulo get an address that does not work.
              </p>
              <ShowMultiRegion action={{ preset: "geoNoDefault" }}>Fail the Default region under geolocation</ShowMultiRegion>
              <p>
                Latency data reflects network paths over time, so “a request routed to the Oregon Region this week might go to
                the Singapore Region next week”
                (<a className={link} href="https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-policy-latency.html">latency-based routing</a>).
                That is fine for speed and wrong for rules about where a user must land. <strong>Anycast</strong> avoids DNS
                caching altogether: one IP address is announced from many sites and the internet’s routing delivers packets to a
                nearby one, which is how a <ConceptLink slug="cdn" className={link}>CDN</ConceptLink> edge or a global accelerator
                can steer traffic away from a region without waiting for TTLs.
              </p>
            </Section>

            <Section id="replication" title="Synchronous or asynchronous replication?">
              <p>
                The lab’s illustrative round-trip times between regions are below. Light in fibre covers roughly 200 km per
                millisecond, so no protocol makes these numbers small.
              </p>
              <DataTable columns={["From \\ to", "us-east", "eu-west", "ap-south"]} rows={RTT_TABLE} />
              <p>
                <strong>Asynchronous</strong>: the writer commits locally, acknowledges, and ships the change afterwards. Writes
                stay fast; other regions trail by the <strong>replication lag</strong>. Aurora Global Database replicates “with
                latency typically under a second”
                (<a className={link} href="https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database.html">Aurora Global Database</a>)
                and DynamoDB global tables in their default eventual mode “typically within a second or less”
                (<a className={link} href="https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/global-tables-mrec.html">MREC</a>).
                Typical is not guaranteed: lag grows under load or network trouble.
              </p>
              <p>
                <strong>Synchronous</strong>: the write is acknowledged only after another region has it. Switch replication to
                Sync: New York’s write goes from 10 ms to 85 ms (the round trip to eu-west), Mumbai’s to 270 ms.
              </p>
              <ShowMultiRegion action={{ preset: "syncWrites" }}>Show me synchronous writes</ShowMultiRegion>
              <p>
                Then fail eu-west: us-east’s nearest peer is gone, so every write now waits 185 ms for ap-south. Google Cloud
                Spanner’s multi-region configurations work this way: a write quorum includes replicas in more than one region,
                writes cost “a small increase in write latency”, and Google lists 99.999% availability against 99.99% for
                regional ones (<a className={link} href="https://docs.cloud.google.com/spanner/docs/instance-configurations">Spanner instance configurations</a>).
                DynamoDB added a similar mode, multi-Region strong consistency, generally available since June 2025: a write
                reaches at least one other of three Regions before it succeeds
                (<a className={link} href="https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/V2globaltables_HowItWorks.html">global tables consistency modes</a>).
                The trade is the “else” half of PACELC on the <ConceptLink slug="cap-theorem" className={link}>CAP theorem</ConceptLink> page:
                latency against consistency, even when nothing is failing.
              </p>
            </Section>

            <Section id="active-active" title="Active-passive or active-active?">
              <p>
                <strong>Active-passive</strong> (Writable regions: One): one region takes writes, the others hold replicas and serve
                reads or stand by. There is one source of truth, so no write conflicts, but remote writes are slow and losing the
                primary means promoting a replica.
              </p>
              <p>
                <strong>Active-active</strong> (Writable regions: All): every region accepts writes locally. Mumbai’s writes drop to
                10 ms. Fail ap-south: only Mumbai is affected, no promotion is needed, and only ap-south’s unreplicated writes are
                at risk.
              </p>
              <ShowMultiRegion action={{ preset: "multiWriter" }}>Fail one region in active-active</ShowMultiRegion>
              <p>
                The price is conflicts. Two regions can change the same item before either sees the other’s change. DynamoDB’s
                eventual mode resolves this with <strong>last-writer-wins</strong> on the whole item, by the latest internal
                timestamp. Try it: move the two writes closer together than the lag.
              </p>
              <ConflictSim />
              <SubHeading>Ways to handle concurrent writes</SubHeading>
              <ul className="list-disc space-y-2 pl-5">
                <li><strong>Last-writer-wins</strong>: simple, convergent, and silently drops one update. Acceptable for a profile photo, not a balance.</li>
                <li><strong>CRDTs</strong> (conflict-free replicated data types): counters, sets and maps whose merge is defined so that replicas converge without losing either update. The <ConceptLink slug="cap-theorem" className={link}>CAP theorem</ConceptLink> page compares them with last-writer-wins.</li>
                <li><strong>A home region per record</strong>: each user, tenant or partition is written in exactly one region and read everywhere. Active-active overall, single-writer per record, so no conflicts. Moving a record’s home is a deliberate failover step.</li>
                <li><strong>Synchronous quorum</strong>: no conflicts and no lost writes, paid on every write in latency (the Sync option above).</li>
              </ul>
            </Section>

            <Section id="failover" title="How long does a regional failover take?">
              <p>
                DNS failover has three parts. Route 53 health checkers in several locations probe each endpoint every 30 seconds
                by default (10 seconds costs extra), and mark it unhealthy after a number of consecutive failures, 3 by default,
                configurable from 1 to 10
                (<a className={link} href="https://docs.aws.amazon.com/Route53/latest/APIReference/API_HealthCheckConfig.html">HealthCheckConfig</a>).
                Then resolvers keep the old answer until its TTL expires. Route 53 recommends a TTL of 60 seconds or less on records
                with health checks.
              </p>
              <Callout emphasis>Worst-case time to move readers ≈ check interval × failure threshold + DNS TTL. With one writer, add the time to promote a replica.</Callout>
              <p>
                The lab treats detection as exactly interval × threshold; in practice checkers in many locations are uncoordinated and
                Route 53 marks an endpoint unhealthy only when 18% or fewer of them report it healthy, so the real time varies. Fail us-east with one writer: 90 s to detect, 60 s of cached DNS,
                and an illustrative 60 s to promote eu-west. Every user’s writes fail for 210 s, even Mumbai, whose own region is fine.
              </p>
              <ShowMultiRegion action={{ preset: "primaryLoss" }}>Lose the primary region</ShowMultiRegion>
              <p>
                The 200 writes acknowledged in the last second exist only in us-east: that window is the data loss. Aurora says
                its cross-region failover RPO is “typically measured in seconds” and the new primary takes over “within a few
                minutes” (<a className={link} href="https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database-disaster-recovery.html">Aurora switchover and failover</a>).
                A lag spike to 10 s makes it 2,000 writes. Aurora PostgreSQL can cap this with <code>rds.global_db_rpo</code>, which
                pauses commits on the primary when every secondary falls behind.
              </p>
              <ShowMultiRegion action={{ preset: "lagSpike" }}>Fail during a 10-second lag spike</ShowMultiRegion>
              <p>Raise the TTL to 300 s and the same failure keeps users on a dead region for five extra minutes.</p>
              <ShowMultiRegion action={{ preset: "slowFailover" }}>Fail with a 300-second TTL</ShowMultiRegion>
              <SubHeading>Fencing, split brain and failing back</SubHeading>
              <p>
                A region that looks dead from outside may be partitioned and still running. If the old primary keeps accepting writes
                after a replica is promoted, two histories diverge. Aurora attempts “write fencing” through its storage layer, but
                documents it as best-effort and suggests a DNS cache TTL as low as 5 s for the global writer endpoint so clients move
                quickly. Use a fencing token or lease checked by storage (see <ConceptLink slug="distributed-locks" className={link}>distributed locks</ConceptLink>),
                not just a timeout.
              </p>
              <p>
                Failing back is a second failover. Aurora snapshots the old primary’s volume at the point of failure, so missing
                writes can be recovered by hand, then rebuilds it as a secondary from the new primary. Moving the primary back
                when everything is healthy is a <strong>switchover</strong>, which waits for full synchronisation and loses no data.
                For recovery objectives and strategies such as pilot light and warm standby, see
                {" "}<ConceptLink slug="disaster-recovery-rpo-rto" className={link}>disaster recovery (RPO and RTO)</ConceptLink>.
              </p>
            </Section>

            <Section id="residency" title="When must data stay in one place?">
              <p>
                <strong>Data residency</strong> means certain data must be stored or processed inside a jurisdiction, because of a law,
                a contract or a customer commitment. The EU GDPR, for example, does not require storage in the EU, but its Chapter V
                restricts transfers of personal data to countries outside the EEA unless an adequacy decision or safeguards cover them
                (<a className={link} href="https://eur-lex.europa.eu/eli/reg/2016/679/oj">Regulation (EU) 2016/679</a>). Many
                organisations simply commit to keeping EU customer data in EU regions.
              </p>
              <p>
                Tick <strong>EU data must stay in the EU</strong>. Frankfurt’s data now lives only in eu-west with its own writer, so
                its writes are local (25 ms) and replicating the whole database everywhere is no longer allowed. Fail eu-west:
                DNS still sends Frankfurt to the Default region, but the data is not there, so the request is refused.
              </p>
              <ShowMultiRegion action={{ preset: "residency" }}>Fail eu-west with residency on</ShowMultiRegion>
              <p>
                Two lessons. Residency is enforced where the data lives, not by DNS alone: routing gets users to the right region,
                and the data layer refuses the wrong one. And surviving a regional outage inside a jurisdiction needs two regions
                inside it, for example an EU primary with a standby in a second EU region.
              </p>
            </Section>
          </div>
        </div>
      </MultiRegionProvider>

      <div className="max-w-3xl space-y-14">
        <Section id="in-code" title="What it looks like in code and config" collapsible>
          <p>Route 53 health check configuration (the body passed to <code>aws route53 create-health-check --caller-reference … --health-check-config file://check.json</code>), with the defaults written out:</p>
          <CodeBlock language="json" caption="check.json" code={HEALTH_CHECK_JSON} />
          <p>A latency record for one region, tied to its health check (the change batch for <code>aws route53 change-resource-record-sets</code>); add one per region with the same name:</p>
          <CodeBlock language="json" caption="latency-record.json" code={LATENCY_RECORD_JSON} />
          <p>Choosing where a write commits when each account has a home region and some accounts are bound by residency:</p>
          <CodeBlock language="kotlin" caption="Home-region write routing" code={KOTLIN_HOME_REGION} />
        </Section>
      </div>
      <Section id="how-to-decide" title="How to decide: one region, active-passive or active-active">
        <DecisionTable options={["One region, multi-AZ", "Active-passive regions", "Active-active regions"]} rows={DECISIONS} />
      </Section>
      <div className="max-w-3xl space-y-14">
        <Section id="mistakes" title="Common mistakes"><PitfallList items={PITFALLS} /></Section>
        <Section id="key-takeaways" title="Key takeaways"><Takeaways items={TAKEAWAYS} /></Section>
      </div>
    </ConceptPage>
  );
}
