import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { ProsCons } from "@/components/concept/pros-cons";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { DistributedLocksSim } from "@/components/sims/distributed-locks/distributed-locks-sim";
import type { LockSettings } from "@/components/sims/distributed-locks/state";
import { LockProvider, ShowMeLock } from "@/components/sims/distributed-locks/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import {
  ALTERNATIVES,
  CURATOR_KOTLIN,
  DB_LOCK_SQL,
  DEBATE_ROWS,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  ETCD_SHELL,
  FENCED_KOTLIN,
  FENCING_SQL,
  IN_PROCESS_KOTLIN,
  INTERVIEW_ROWS,
  MEETING_ROOM_ANALOGY,
  NEED_ROWS,
  PARTITION_ROWS,
  PAUSE_CAUSES,
  PAUSE_STEPS,
  PITFALLS,
  PRACTICAL,
  REDISSON_KOTLIN,
  REDIS_LOCK_REDIS,
  REDLOCK_STEPS,
  TAKEAWAYS,
  TOKEN_SOURCES,
  WATCHDOG_LUA,
  ZK_RECIPE,
} from "./content";

const SLUG = "distributed-locks";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

function Show({ patch, children }: { patch: LockSettings; children: React.ReactNode }) {
  return <ShowMeLock action={{ type: "demo", patch }}>{children}</ShowMeLock>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

function P({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={link}>
      {children}
    </Link>
  );
}

function Soon({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <ConceptLink slug={slug} className={link}>
      {children}
    </ConceptLink>
  );
}

export default function DistributedLocksPage() {
  return (
    <ConceptPage slug={SLUG}>
      <LockProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <DistributedLocksSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="the-problem" title="The problem: one job, many machines">
              <p>
                Ten instances of a service each run the same scheduler, and the nightly report must be generated once. Three workers
                consume jobs that each rewrite one file in object storage. A leader must be the only node accepting writes for a shard. In
                every case, processes on <em>different machines</em> must agree that only one of them acts at a time. A{" "}
                <strong>distributed lock</strong> is that agreement, kept by a service all of them can reach.
              </p>
              <p>
                The hard part isn’t taking the lock; it’s that a machine can’t be sure it still holds it. Processes pause, packets are
                delayed, lock servers fail over. The sim on the right runs three workers against one lock and one storage service: pick a
                lock style, inject a fault on worker A, and watch whether storage ends up with a write from a worker that no longer held the
                lock.
              </p>
              <Analogy items={MEETING_ROOM_ANALOGY} />
            </Section>

            <Section id="do-you-need-one" title="First: do you need one?">
              <p>
                Martin Kleppmann’s 2016 essay splits locks by what a failure costs. The answer decides everything else on this page:
              </p>
              <DataTable columns={["Kind", "If two workers run at once", "What you need"]} rows={NEED_ROWS} />
              <p>
                Often the best lock is none. If the resource can decide the race itself, it is atomic, durable and already there:
              </p>
              <DataTable columns={["Instead of a lock", "How it removes the race", "Example"]} rows={ALTERNATIVES} />
              <p>
                These are covered in depth on <P href="/concepts/idempotency/">idempotency</P> (unique keys, dedup tables) and{" "}
                <P href="/concepts/contention-and-locking/">contention and locking</P> (conditional updates, optimistic versions). Reach for
                a lock service when the work spans systems that can’t do a conditional write, or when the point is to avoid starting the
                work twice at all.
              </p>
            </Section>

            <Section id="in-process" title="Step 0: an in-process lock covers one JVM">
              <p>
                Inside one process, <code>synchronized</code> or a <code>ReentrantLock</code> makes threads take turns (see{" "}
                <P href="/concepts/java-locks/">Java locks</P>):
              </p>
              <CodeBlock language="kotlin" caption="Correct for one instance, useless for two" code={IN_PROCESS_KOTLIN} />
              <p>
                The limitation: the lock lives in that JVM’s memory. The moment you run a second instance (for availability, or behind a
                load balancer), each has its own lock object and neither knows about the other. The lock must move somewhere every instance
                can see.
              </p>
            </Section>

            <Section id="database-lock" title="Step 1: a database lock covers everyone who shares that database">
              <p>
                If every worker already talks to one relational database, it can be the lock service. Lock a row that stands for the job (
                <code>SELECT … FOR UPDATE</code>, whose rules are on{" "}
                <P href="/concepts/contention-and-locking/">contention and locking</P>), or use PostgreSQL’s <strong>advisory locks</strong>
                , locks on a number your application chooses, with no table needed:
              </p>
              <CodeBlock language="sql" caption="A row lock, and PostgreSQL advisory locks" code={DB_LOCK_SQL} />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    A <strong>session-level</strong> advisory lock is held until you unlock it or the session ends, and, unlike ordinary
                    locks, ignores transactions: a rollback doesn’t release it. A <strong>transaction-level</strong> one (
                    <code>pg_advisory_xact_lock</code>) is released at commit or rollback.
                  </>,
                  <>
                    They stack: a session that already holds lock 42 gets it again at once, and must unlock as many times as it locked.
                  </>,
                  <>
                    A dead client’s connection closes and its locks are released, so there is no TTL to tune. And when the protected data
                    is in the same database and written in the same transaction, this is as safe as locking gets: the lock and the write
                    commit or fail together.
                  </>,
                ]}
              />
              <p>
                The limitations: the lock is tied to a connection, so each held or awaited lock pins one, and session-level advisory locks
                don’t work through a pooler in transaction mode (PgBouncer’s feature table lists them as never supported there). It covers
                only processes that share that database, adds load to your most precious server, and protects nothing outside it: a file
                in object storage or a call to another service isn’t rolled back with the transaction. For a lock that any service can
                take, cheaply and often, teams reach for Redis.
              </p>
            </Section>

            <Section id="redis-lock" title="Step 2: a Redis lock with a TTL">
              <p>
                The single-instance recipe on redis.io is one command to acquire and a compare-and-delete to release. The TTL matters: a
                holder that crashes never releases, so the key must expire on its own.
              </p>
              <CodeBlock language="redis" caption="Acquire, and release only your own lock" code={REDIS_LOCK_REDIS} />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>NX and PX in one command</strong> (options of <code>SET</code> since Redis 2.6.12). The older{" "}
                    <code>SETNX</code> then <code>EXPIRE</code> can crash in between and leave a lock that never expires.
                  </>,
                  <>
                    <strong>A random value per acquisition</strong> (redis.io suggests 20 bytes from <code>/dev/urandom</code>), so that
                    release can check the key is still yours. A plain <code>DEL</code> from a holder whose lease ran out deletes the next
                    holder’s lock.
                  </>,
                  <>
                    <strong>Release atomically</strong>: <code>DELEX key IFEQ value</code> since Redis 8.4, or the Lua script on older
                    versions. A separate GET then DEL can interleave with someone else’s SET.
                  </>,
                ]}
              />
              <p>In the JVM you rarely write this by hand. Redisson implements it, with reentrancy and a renewal watchdog:</p>
              <CodeBlock language="kotlin" caption="Redisson’s RLock" code={REDISSON_KOTLIN} />
              <Row>
                <Show patch={{ style: "ttl", fault: "none" }}>Show me: three workers, no faults</Show>
              </Row>
              <p>
                With no faults it works: A, then B, then C, each write from the current holder. Notice B and C poll (<code>SET NX</code>{" "}
                every second), so a released lock sits idle until the next retry. The limitation is the TTL itself: it is a guess at how
                long the work will take, and the lock server enforces it whether or not the holder is finished.
              </p>
            </Section>

            <Section id="ttl-unsafe" title="Why a TTL alone is unsafe">
              <p>
                Kleppmann’s example: a client takes the lock, then stops for longer than the lease, and nothing tells it so.
              </p>
              <FlowChain steps={PAUSE_STEPS} label="A GC pause longer than the lease" />
              <Row>
                <Show patch={{ style: "ttl", fault: "gc-pause" }}>Show me: GC pause, no fencing</Show>
                <Show patch={{ style: "ttl", fault: "slow-write" }}>A delayed write</Show>
              </Row>
              <p>
                In the sim, A’s lane turns red: it <em>thinks</em> it holds the lock while the lock server has given it to B, then C. When A
                wakes, its write lands on top of C’s and storage accepts it. Checking the lease right before writing doesn’t help (A did,
                with 8 s left): the pause can come after the check. The delayed write is the same bug without any pause: A’s request timed
                out, A released, and the packet arrived later anyway. And the cause needn’t be the JVM:
              </p>
              <TermList items={PAUSE_CAUSES} />
              <p>
                Redis adds one more way to get two holders. Replication is asynchronous, so a lock written to the primary can be lost if it
                fails over before the replica has the key, as redis.io’s own page spells out:
              </p>
              <Row>
                <Show patch={{ style: "ttl", fault: "failover" }}>Show me: Redis failover</Show>
              </Row>
              <p>
                The limitation, in one sentence: the holder can’t know in time that its lock has ended. So the check has to move to the one
                place that sees every write in order: the resource itself.
              </p>
            </Section>

            <Section id="fencing" title="Step 3: fencing tokens, checked by the storage">
              <p>
                Every time the lock is granted, the lock service hands out a number that is higher than any before it: the{" "}
                <strong>fencing token</strong>. The holder sends it with every write, and the storage remembers the highest token it has
                accepted and <strong>rejects any write with a lower one</strong>. In Kleppmann’s example client 1 gets token 33, pauses,
                client 2 gets 34 and writes, and client 1’s late write with 33 is refused.
              </p>
              <CodeBlock language="sql" caption="The check, in the storage’s own write" code={FENCING_SQL} />
              <CodeBlock language="kotlin" caption="A fenced lock and a fenced write" code={FENCED_KOTLIN} />
              <Row>
                <Show patch={{ style: "fenced", fault: "gc-pause" }}>Show me: GC pause, fenced</Show>
                <Show patch={{ style: "fenced", fault: "slow-write" }}>Delayed write, fenced</Show>
              </Row>
              <p>
                Watch the “max holders” tile: it still reaches 2. Fencing doesn’t stop A believing it holds the lock; it makes that belief
                harmless where it matters. The same idea is on the <P href="/concepts/zookeeper/#fencing">ZooKeeper</P> page and, for work
                claimed from a database table, on <P href="/concepts/distributed-transactions/#fencing-tokens">distributed transactions</P>.
              </p>
              <SubHeading>Where tokens come from</SubHeading>
              <DataTable columns={["Lock service", "Token", "Why it only grows"]} rows={TOKEN_SOURCES} />
              <Row>
                <Show patch={{ style: "fenced", fault: "failover" }}>Show me: Redis failover, fenced</Show>
              </Row>
              <p>
                That last button is the catch: Redisson’s <code>RFencedLock</code> takes its token from an <code>INCR</code> in the same
                Redis. If the primary fails over before replicating it, the promoted replica issues token 1 a second time, equal tokens pass
                the check, and both writes land. Redisson narrows the window by waiting for replicas to acknowledge lock writes (
                <code>checkLockSyncedSlaves</code>, on by default, using Redis <code>WAIT</code>), but Redis’s docs are clear that{" "}
                <code>WAIT</code> doesn’t make Redis strongly consistent. A token is only as good as the durability of its counter.
              </p>
              <p>
                The limitations: the resource has to cooperate. A database or a storage service you write can check a token; an email
                provider, a payment gateway or a third-party API can’t, and a stale holder can still call them twice (why leases can’t give
                exactly-once side effects is on{" "}
                <P href="/concepts/distributed-transactions/#leases-not-exactly-once">distributed transactions</P>). And the tokens need a
                source that never goes backwards, which is what consensus systems provide.
              </p>
            </Section>

            <Section id="consensus" title="Step 4: a consensus-based lock service">
              <p>
                ZooKeeper and etcd replicate every write to a majority before acknowledging it (ZAB and Raft), so a lock, once granted,
                survives the loss of any minority of servers, and the numbers they assign only grow. ZooKeeper’s lock recipe:
              </p>
              <BulletList spacing="relaxed" items={ZK_RECIPE} />
              <CodeBlock language="kotlin" caption="Curator’s InterProcessMutex, with the czxid as the token" code={CURATOR_KOTLIN} />
              <Row>
                <Show patch={{ style: "session", fault: "none" }}>Show me: ZooKeeper, no faults</Show>
                <Show patch={{ style: "session", fault: "failover" }}>Leader crash</Show>
                <Show patch={{ style: "session", fault: "gc-pause" }}>GC pause</Show>
              </Row>
              <p>
                Three things to see in the sim. Hand-offs are faster: B is notified when A’s node is deleted instead of polling. A leader
                crash changes nothing: the new leader has A’s node, because it was committed on a quorum. But the GC pause still expires
                A’s session: ZooKeeper can only decide that a silent client is gone, it can’t stop the client acting when it wakes. What
                saves the data is the token (here the node’s sequence number), checked by storage. ZooKeeper isn’t safer than a lease;
                it gives you a lease that survives failover and a token that never repeats.
              </p>
              <SubHeading>etcd: leases and revisions</SubHeading>
              <p>
                etcd builds the same thing from a <strong>lease</strong> (a TTL kept alive by the client; keys attached to it are deleted
                when it expires) and the concurrency API’s <code>Lock</code>, which returns a key that exists as long as you hold the lock.
                etcd’s own docs are blunt: the lock APIs “cannot be used as mutual exclusion mechanism by themselves”, and the lease
                “doesn’t guarantee mutual exclusion”. They name the revision as the fencing token, and recommend guarding writes to etcd
                with a transaction that checks the lock key still exists.
              </p>
              <CodeBlock language="bash" caption="etcd leases and the lock command" code={ETCD_SHELL} />
              <p>
                The limitations: it is another cluster to run (three or five servers, a quorum of each), every acquisition is a quorum write,
                and it is CP: the minority side of a partition stops granting locks. Use it to decide things occasionally (who leads,
                who runs the job), not on every request. How the ensemble itself elects a leader is on{" "}
                <Soon slug="raft-leader-election">Raft and leader election</Soon>, and how session timeouts detect failure on{" "}
                <Soon slug="gossip-heartbeats-clocks">gossip, heartbeats and clocks</Soon>.
              </p>
            </Section>

            <Section id="redlock" title="Redlock, and the Kleppmann vs antirez debate">
              <p>
                Redlock is antirez’s answer to Redis failover without consensus: lock a majority of independent Redis masters.
              </p>
              <BulletList spacing="relaxed" items={REDLOCK_STEPS} />
              <p>
                It fixes the failover problem of Step 2: losing one node no longer loses the lock. redis.io adds that a crashed node must
                stay down for at least the longest TTL before rejoining (or use <code>appendfsync always</code>), or it could help grant a
                lock that is still held. In 2016 Kleppmann argued it is unsafe; antirez replied the same week. Both sides, fairly:
              </p>
              <DataTable columns={["Point", "Kleppmann (“How to do distributed locking”)", "antirez (“Is Redlock safe?”)"]} rows={DEBATE_ROWS} />
              <p>
                Where things stand now: redis.io still documents Redlock, but its “Disclaimer about consistency” tells you to implement
                fencing tokens if you care about correctness, and warns that Redis doesn’t use a monotonic clock for expiry. Redisson has
                deprecated its <code>RedLock</code> object in favour of <code>RLock</code> and <code>RFencedLock</code>. Both sides agree
                on the pause problem; they disagree on whether a lock without fencing is good enough. In an interview, say exactly that,
                and say which kind of lock you need.
              </p>
            </Section>

            <Section id="lease-renewal" title="Lease renewal: the watchdog">
              <p>
                A short lease frees the lock quickly after a crash; a long one survives slow work. Renewal gets both: take a short lease
                and extend it while you are still working. Redisson’s <strong>lock watchdog</strong> does this when you don’t pass a lease
                time: the key gets <code>lockWatchdogTimeout</code> (30 s by default) and a background task resets it every third of that
                (10 s) while the client runs. Pass a lease time and the watchdog is off. ZooKeeper sessions and etcd leases renew the same
                way, by heartbeat.
              </p>
              <CodeBlock language="lua" caption="Extend only a lock that is still yours" code={WATCHDOG_LUA} />
              <p>
                Since Redis 8.4 the same renewal is one command: <code>SET lock:report &lt;token&gt; IFEQ &lt;token&gt; PX 30000</code>{" "}
                sets the value and a new expiry only if the current value equals your token.
              </p>
              <Callout tone="side">
                Renewal shrinks the window, it doesn’t close it. A GC pause stops the watchdog’s thread along with everything else, so the
                lease runs out exactly as in the sim. Renewal protects slow work; only fencing protects against pauses.
              </Callout>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="practicalities" title="Granularity, timeouts, reentrancy, fairness and deadlocks">
            <TermList items={PRACTICAL} />
          </Section>

          <Section id="partitions" title="What happens on a network partition">
            <DataTable columns={["Lock", "During a partition"]} rows={PARTITION_ROWS} />
            <p>
              The common thread: a lock service can always take a lock <em>away</em> from a holder it can’t reach (that is what the lease
              is for), but it can never tell that holder in time. Either the holder stops by itself when it loses contact (Curator’s
              SUSPENDED, an etcd lease keep-alive failing) or the resource fences it. The broader trade-off is on{" "}
              <P href="/concepts/consistency-and-quorums/">consistency and quorums</P>.
            </p>
          </Section>

          <Section id="in-interviews" title="Where it comes up in interviews">
            <DataTable columns={["Scenario", "Usual answer", "Why"]} rows={INTERVIEW_ROWS} />
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Remove the race in the data if you can. Lock in the database if the data lives there. Use a single Redis lock when a rare
              double run is acceptable. For correctness across systems, use ZooKeeper or etcd and check a fencing token at the resource.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <ProsCons
            prosLabel="What a distributed lock gives you"
            consLabel="What it can’t"
            pros={
              <BulletList
                spacing="tight"
                items={[
                  "Avoids most duplicate work across machines",
                  "Frees itself after a crash (lease, session)",
                  "With fencing: stale holders can’t corrupt the resource",
                ]}
              />
            }
            cons={
              <BulletList
                spacing="tight"
                items={[
                  "Guarantee a holder knows when it lost the lock",
                  "Protect resources that can’t check a token",
                  "Exactly-once side effects (emails, payments)",
                ]}
              />
            }
          />

          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <P href="/concepts/zookeeper/">ZooKeeper</P>: znodes, sessions, watches and leader election.
                </>,
                <>
                  <P href="/concepts/distributed-transactions/">Distributed transactions</P>: leases and fencing for work claimed from a
                  table, and why leases can’t give exactly-once side effects.
                </>,
                <>
                  <P href="/concepts/contention-and-locking/">Contention and locking</P>: locking inside one database, from atomic updates
                  to SERIALIZABLE.
                </>,
                <>
                  <P href="/concepts/java-locks/">Java locks</P>: the in-process locks this page starts from.
                </>,
                <>
                  <P href="/concepts/idempotency/">Idempotency</P>: making the second run harmless instead of preventing it.
                </>,
                <>
                  <P href="/concepts/redis-single-threaded/">Why Redis is single-threaded</P> and{" "}
                  <P href="/concepts/redis-persistence/">Redis persistence</P>: why a SET NX is atomic, and what survives a restart.
                </>,
                <>
                  <P href="/concepts/consistency-and-quorums/">Consistency and quorums</P>: why a majority can’t be split in two.
                </>,
                <>
                  <Soon slug="raft-leader-election">Raft and leader election</Soon> and{" "}
                  <Soon slug="gossip-heartbeats-clocks">gossip, heartbeats and clocks</Soon>: the consensus and failure detection under a
                  lock service.
                </>,
              ]}
            />
          </Section>

          <Section id="sources" title="Sources">
            <BulletList
              spacing="tight"
              items={[
                <a key="redis-dl" href="https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/" {...ext}>
                  Redis: Distributed Locks with Redis (single instance, DELEX, Redlock, disclaimer)
                </a>,
                <a key="redis-set" href="https://redis.io/docs/latest/commands/set/" {...ext}>
                  Redis: SET command (NX, PX)
                </a>,
                <a key="redis-wait" href="https://redis.io/docs/latest/commands/wait/" {...ext}>
                  Redis: WAIT command
                </a>,
                <a key="kleppmann" href="https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html" {...ext}>
                  Martin Kleppmann, How to do distributed locking (2016)
                </a>,
                <a key="antirez" href="http://antirez.com/news/101" {...ext}>
                  Salvatore Sanfilippo (antirez), Is Redlock safe? (2016)
                </a>,
                <a key="zk" href="https://zookeeper.apache.org/doc/r3.9.4/recipes.html" {...ext}>
                  Apache ZooKeeper: Recipes and Solutions (Locks)
                </a>,
                <a key="curator" href="https://curator.apache.org/docs/recipes-shared-reentrant-lock" {...ext}>
                  Apache Curator: Shared Reentrant Lock (InterProcessMutex)
                </a>,
                <a key="etcd-api" href="https://etcd.io/docs/v3.6/dev-guide/api_concurrency_reference_v3/" {...ext}>
                  etcd v3.6: Concurrency API reference
                </a>,
                <a key="etcd-why" href="https://etcd.io/docs/v3.6/learning/why/" {...ext}>
                  etcd v3.6: Notes on the usage of lock and lease
                </a>,
                <a key="pg" href="https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS" {...ext}>
                  PostgreSQL: Advisory Locks
                </a>,
                <a key="pgbouncer" href="https://www.pgbouncer.org/features.html" {...ext}>
                  PgBouncer: SQL feature map for pooling modes
                </a>,
                <a key="redisson" href="https://redisson.pro/docs/data-and-services/locks-and-synchronizers/" {...ext}>
                  Redisson: Locks and synchronizers (RLock, watchdog, RFencedLock, RedLock deprecation)
                </a>,
                <a key="chubby" href="https://research.google/pubs/the-chubby-lock-service-for-loosely-coupled-distributed-systems/" {...ext}>
                  Mike Burrows, The Chubby lock service for loosely-coupled distributed systems (OSDI 2006)
                </a>,
              ]}
            />
          </Section>
        </div>
      </LockProvider>
    </ConceptPage>
  );
}
