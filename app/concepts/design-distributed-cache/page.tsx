import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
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
import { CacheClusterProvider, CacheClusterSim, ShowCache } from "@/components/sims/distributed-cache/cache-cluster-sim";
import { LruPanel } from "@/components/sims/distributed-cache/lru-panel";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import { DETECT_S } from "@/lib/sim/distributed-cache";
import {
  ANALOGY, BOTTLENECKS, COMMANDS, DECIDE_OPTIONS, DECISIONS, ESTIMATES, FUNCTIONAL, KOTLIN_LRU, KOTLIN_RING, NODE_PARTS,
  NON_FUNCTIONAL, PITFALLS, TAKEAWAYS,
} from "./content";

const slug = "design-distributed-cache";
export const metadata = conceptMetadata(slug);
const link = "underline underline-offset-4 hover:text-flow-primary";

const REDIS_EVICTION = "https://redis.io/docs/latest/develop/reference/eviction/";
const REDIS_EXPIRE = "https://redis.io/docs/latest/commands/expire/";
const REDIS_CLUSTER = "https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/";
const REDIS_CONF = "https://github.com/redis/redis/blob/unstable/redis.conf";
const FB_MEMCACHE = "https://www.usenix.org/system/files/conference/nsdi13/nsdi13-final170_update.pdf";
const MEMCACHED = "https://docs.memcached.org/";
const MEMCACHED_PROTOCOL = "https://github.com/memcached/memcached/blob/master/doc/protocol.txt";
const TWEMPROXY = "https://github.com/twitter/twemproxy";

export default function DistributedCachePage() {
  return (
    <ConceptPage slug={slug}>
      <CacheClusterProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2"><StickySim><CacheClusterSim /></StickySim></div>
          <div className="space-y-14 lg:order-1">
            <Section id="requirements" title="Requirements">
              <p>
                “Design Memcached” or “design Redis Cluster” is a question about four things: where a key lives, what a
                node does when its memory is full, what happens when a node dies, and how the database behind it survives
                all of that. The caching patterns themselves (cache-aside, write-through, invalidation) are on the{" "}
                <ConceptLink slug="caching-fundamentals" className={link}>caching fundamentals</ConceptLink> page; this page is
                about the cache as a distributed system.
              </p>
              <SubHeading>Functional</SubHeading>
              <BulletList items={FUNCTIONAL} />
              <SubHeading>Non-functional</SubHeading>
              <BulletList items={NON_FUNCTIONAL} />
              <p>
                Say the consistency expectation out loud, because it drives everything else: a cache may be briefly stale
                and may lose data, so it can replicate asynchronously and skip quorums. Out of scope unless asked:
                persistence (see <ConceptLink slug="redis-persistence" className={link}>Redis persistence</ConceptLink>),
                rich data types, pub/sub, and cross-region strong consistency.
              </p>
            </Section>

            <Section id="estimates" title="Back-of-the-envelope estimates">
              <p>
                Illustrative inputs: 500 million keys, 1 KB values, 1 million reads and 100,000 writes per second at peak,
                64 GB machines and one replica per shard. The per-entry bookkeeping figure is a round number for
                illustration; measure it for your store and value sizes. The method is on the{" "}
                <ConceptLink slug="back-of-envelope-estimation" className={link}>back-of-the-envelope estimation</ConceptLink> page.
              </p>
              <DataTable columns={["Quantity", "How", "Result"]} rows={ESTIMATES} />
              <p>
                Memory, not CPU, sets the shard count here, and around 90,000 operations per second per shard is a load a
                single cache process can usually serve (benchmark your own hardware; see{" "}
                <ConceptLink slug="redis-single-threaded" className={link}>why single-threaded Redis is fast</ConceptLink>).
                The per-shard figure assumes even spread, which the next sections show is the first thing to go wrong.
              </p>
            </Section>

            <Section id="api" title="API">
              <p>
                The client sees a key-value API; the protocol below is Redis’s and Memcached’s, and a client library hides
                which node it talks to.
              </p>
              <CodeBlock language="text" caption="Redis commands: SET with a TTL, conditional SET, DEL" code={COMMANDS.redis} />
              <p>
                For read-modify-write without a lock, Memcached’s <code>gets</code> returns a 64-bit <em>cas unique</em>{" "}
                value with the item, and <code>cas</code> stores only if it still matches
                (<a className={link} href={MEMCACHED_PROTOCOL}>Memcached protocol</a>). Redis gets the same effect with{" "}
                <code>WATCH</code> plus <code>MULTI</code>/<code>EXEC</code>, or a Lua script.
              </p>
              <CodeBlock language="text" caption="Memcached text protocol: gets, then cas with the version it returned" code={COMMANDS.cas} />
            </Section>

            <Section id="data-model" title="Data model: inside one node">
              <p>
                Each node is a bounded hash table. The interesting parts are what it keeps beside each entry so it can
                expire and evict.
              </p>
              <DataTable columns={["Part", "Holds", "How real stores do it"]} rows={NODE_PARTS} />
              <LruPanel />
              <p>
                <strong>Eviction.</strong> Redis approximates LRU and LFU by sampling: it checks{" "}
                <code>maxmemory-samples</code> keys (default 5; 10 gets very close to true LRU at more CPU) and evicts the
                best candidate, which saves the memory a full linked list would cost. Its default{" "}
                <code>maxmemory-policy</code> is <code>noeviction</code>, which returns errors on writes when memory is
                full, so a cache must set <code>allkeys-lru</code> or <code>allkeys-lfu</code> explicitly
                (<a className={link} href={REDIS_EVICTION}>Redis eviction docs</a>,{" "}
                <a className={link} href={REDIS_CONF}>redis.conf</a>). Policies are compared on the{" "}
                <ConceptLink slug="caching-fundamentals" className={link}>caching fundamentals</ConceptLink> page.
              </p>
              <p>
                <strong>Expiry.</strong> Redis expires keys two ways: passively, when a client touches an expired key, and
                actively, by periodically testing a few random keys among those with a TTL and deleting the expired ones
                (<a className={link} href={REDIS_EXPIRE}>EXPIRE docs</a>). With the default{" "}
                <code>active-expire-effort 1</code> the cycle aims to keep expired-but-present keys under about 10% of memory
                without adding latency. Memcached also frees expired items on access, and since 1.5.0 a background
                crawler reclaims them too (<a className={link} href={MEMCACHED}>Memcached docs</a>).
              </p>
              <CodeBlock language="kotlin" caption="A tiny LRU: LinkedHashMap in access order" code={KOTLIN_LRU} />
            </Section>

            <Section id="high-level" title="High-level design">
              <FlowChain label="Path of one read" steps={[
                { label: "App server", detail: "cache-aside" },
                { label: "Client library", detail: "topology: ring or slot table", tone: "primary" },
                { label: "Cache node (primary)", detail: "hash table + LRU", tone: "success" },
                { label: "Replica", detail: "async copy, promoted on failure", tone: "side" },
                { label: "Database", detail: "on a miss: read, then SET", tone: "failure" },
              ]} />
              <p>
                The <strong>client library</strong> (or a proxy) hashes the key, finds the owning node in its copy of the
                topology and sends the request straight there: one network hop. On a miss the application reads the
                database and writes the value back with a TTL. Memcached keeps all of the distribution logic in the
                client: its servers “are unaware of each other”, with no crosstalk or replication
                (<a className={link} href={MEMCACHED}>Memcached overview</a>). Redis Cluster puts it in the servers: they
                gossip the slot table over a cluster bus and redirect clients that ask the wrong node
                (<a className={link} href={REDIS_CLUSTER}>Redis Cluster spec</a>).
              </p>
              <p>
                The sim models that layout: four nodes holding up to 400 keys each (illustrative), a keyspace of 4,000
                keys with Zipf popularity, and every miss counted as a database read.
              </p>
              <Analogy items={ANALOGY} />
            </Section>

            <Section id="placement" title="Deep dive: which node owns a key">
              <p>
                The obvious rule is <code>hash(key) mod N</code>. Add a fifth node to the warm cluster and watch the
                status line: about 80% of keys now map to a different node, each of those reads is a miss, and the hit ratio
                drops to around a third before traffic refills the caches.
              </p>
              <ShowCache action={{ type: "preset", name: "modAdd" }}>Add a node under mod N</ShowCache>
              <p>
                Consistent hashing puts nodes and keys on a ring and gives each key to the next node clockwise, so a new
                node takes over only the arcs it lands on: about 1/(N+1) of keys (Karger et al., 1997). The ring and its
                maths are on the{" "}
                <ConceptLink slug="consistent-hashing" className={link}>consistent hashing</ConceptLink> page.
              </p>
              <ShowCache action={{ type: "preset", name: "ringAdd" }}>Add a node on the ring</ShowCache>
              <p>
                With one point per node the arcs are uneven, so key shares are too. Virtual nodes (many points per node)
                even them out; set vnodes to 1 and compare the “owns” figures, then 100.
              </p>
              <div className="flex flex-wrap gap-2">
                <ShowCache action={{ type: "preset", name: "vnodes1" }}>1 vnode per node</ShowCache>
                <ShowCache action={{ type: "preset", name: "vnodes100" }}>100 vnodes per node</ShowCache>
              </div>
              <p>
                Redis Cluster uses a third scheme: a fixed table of 16,384 hash slots,{" "}
                <code>HASH_SLOT = CRC16(key) mod 16384</code> with the XMODEM CRC16, and each primary owns a set of slots.
                Adding a node means moving some slots to it; only their keys move
                (<a className={link} href={REDIS_CLUSTER}>Redis Cluster spec</a>). A hash tag such as{" "}
                <code>{"{user1000}"}.following</code> hashes only the part in braces, so related keys share a slot.
              </p>
              <ShowCache action={{ type: "preset", name: "slotsAdd" }}>Add a node with hash slots</ShowCache>
              <Callout>
                Even key share is not even load. With the default skew of 0.9 over 4,000 keys, the top key (k0) gets about 7% of all reads, so the
                node that owns it carries more even at 100 vnodes: look at “Load max/mean”.
              </Callout>
            </Section>

            <Section id="node-loss" title="Deep dive: losing a node">
              <p>
                Kill a node with no replica. For the first {DETECT_S} simulated seconds clients still send it requests, which time
                out and fall through to the database. Then the failure is detected and the node leaves the routing table.
                Under mod N that removal remaps about 3/4 of keys on top of the lost ones, so the database gets a second,
                bigger wave.
              </p>
              <ShowCache action={{ type: "preset", name: "modKill" }}>Kill a node under mod N</ShowCache>
              <p>
                On the ring only the dead node’s quarter moves, onto its neighbours, and the hit ratio recovers as soon as
                those keys are read once more. That refill is a burst of misses on the database: if many clients miss
                the same hot key at once, it is a{" "}
                <ConceptLink slug="thundering-herd" className={link}>thundering herd</ConceptLink>.
              </p>
              <ShowCache action={{ type: "preset", name: "ringKill" }}>Kill a node on the ring</ShowCache>
              <p>
                Facebook’s memcache deployment met both problems
                (<a className={link} href={FB_MEMCACHE}>“Scaling Memcache at Facebook”, NSDI 2013</a>):
              </p>
              <BulletList spacing="relaxed" items={[
                <><strong>Leases.</strong> On a miss, memcached hands the client a 64-bit lease token; only the holder may
                  set the value, and a delete in the meantime invalidates the token, which prevents stale sets. Tokens for a
                  key are issued at most once every 10 seconds by default; other clients are told to wait briefly and retry.
                  For a set of herd-prone keys this cut peak database queries from 17K/s to 1.3K/s.</>,
                <><strong>Gutter pool.</strong> About 1% of a cluster’s memcached servers stand by. When a get gets no
                  response, the client retries against Gutter and fills it from the database, with short-lived entries. The
                  paper rejects rehashing onto the survivors because a single key can be 20% of a server’s requests and
                  overload whichever node inherits it.</>,
              ]} />
            </Section>

            <Section id="replication" title="Deep dive: replicas and failover">
              <p>
                Give each node a replica and kill it again. During the detection window the client reads the replica’s copy
                (time-outs still cost a round trip), then the replica is promoted in place: no key changes owner, and the
                hit ratio barely moves.
              </p>
              <ShowCache action={{ type: "preset", name: "replicaKill" }}>Kill a node that has a replica</ShowCache>
              <p>
                In Redis Cluster a primary is failed over once a majority of primaries have not reached it for{" "}
                <code>cluster-node-timeout</code> (15,000 ms in the shipped redis.conf), and the spec says a failover usually
                takes a further 1 or 2 seconds. Replication is asynchronous, so “there are small windows where acknowledged
                writes can be lost” (<a className={link} href={REDIS_CLUSTER}>Redis Cluster spec</a>). For a cache that is
                acceptable: a lost write is a future miss. The sim treats the replica as an exact mirror and uses a 2-second
                detection delay to keep the demo short.
              </p>
              <p>
                The price is memory: a replica doubles the machines for the same hit ratio. That is the trade against a
                Gutter pool, which is small and shared but starts cold. Replicas can also serve reads (Redis’s{" "}
                <code>READONLY</code>) at the cost of possibly stale values; see{" "}
                <ConceptLink slug="consistency-and-quorums" className={link}>consistency and quorums</ConceptLink> for what
                stronger guarantees would cost.
              </p>
            </Section>

            <Section id="hot-keys" title="Deep dive: hot keys">
              <p>
                Push 40% of all reads at one key. Placement cannot help: every request for k0 goes to the one node that owns
                it, and it turns red at the illustrative 40k requests per second limit.
              </p>
              <ShowCache action={{ type: "preset", name: "hotKey" }}>One key takes 40% of reads</ShowCache>
              <p>
                Two fixes. A <strong>near-cache</strong> in each app server keeps k0 for a second or two, so the reads never
                leave the process; the cost is staleness up to that local TTL and memory on every app server.
              </p>
              <ShowCache action={{ type: "preset", name: "hotNear" }}>Add a client near-cache</ShowCache>
              <p>
                Or <strong>split the key</strong> into copies <code>k0#0</code> … <code>k0#7</code> that hash to different
                nodes; readers pick one at random, writers update (or delete) all of them. With 8 copies on 4 nodes the
                spread is real but uneven, because the copies land wherever their hashes fall.
              </p>
              <ShowCache action={{ type: "preset", name: "hotSplit" }}>Split k0 into 8 copies</ShowCache>
              <p>
                Facebook replicates a category of keys within a pool when one server cannot handle the request rate
                (<a className={link} href={FB_MEMCACHE}>NSDI 2013, §3.2.3</a>). Finding hot keys needs measurement:
                per-key sampling on the client or proxy, or <code>redis-cli --hotkeys</code>, which needs an LFU eviction policy.
              </p>
            </Section>

            <Section id="membership" title="Deep dive: who knows the topology">
              <p>
                Every client must agree on the member list, or two clients write the same key to different nodes. Three
                common answers:
              </p>
              <BulletList spacing="relaxed" items={[
                <><strong>Client-side, from configuration or discovery.</strong> Each client builds the ring from a list it
                  gets from config or a registry (see{" "}
                  <ConceptLink slug="service-discovery" className={link}>service discovery</ConceptLink>).</>,
                <><strong>A proxy.</strong> twemproxy supports <code>ketama</code> (consistent hashing, its default),{" "}
                  <code>modula</code> and <code>random</code> distribution, and can eject a failing host
                  (<a className={link} href={TWEMPROXY}>twemproxy README</a>); Facebook’s mcrouter routes memcache traffic
                  and pools connections. One extra hop, far fewer connections per node.</>,
                <><strong>Server-side gossip.</strong> Redis Cluster nodes gossip membership and failure reports over the
                  cluster bus; a client caches the slot table and, when it asks the wrong node, gets{" "}
                  <code>-MOVED 3999 127.0.0.1:6381</code> and updates its table
                  (<a className={link} href={REDIS_CLUSTER}>spec</a>). Gossip itself is on the{" "}
                  <ConceptLink slug="gossip-heartbeats-clocks" className={link}>gossip and heartbeats</ConceptLink> page.</>,
              ]} />
            </Section>
          </div>
        </div>
      </CacheClusterProvider>

      <div className="max-w-3xl space-y-14">
        <Section id="bottlenecks" title="Bottlenecks and trade-offs">
          <DataTable columns={["Where", "Why it hurts", "Mitigation"]} rows={BOTTLENECKS} />
          <p>
            Two trade-offs to name. <strong>Replica vs more shards</strong>: the same RAM spent on replicas buys fast
            failover, spent on shards buys a higher hit ratio. <strong>Freshness vs load</strong>: short TTLs and eager
            invalidation keep values fresh but send more reads to the database; watch the miss path’s{" "}
            <ConceptLink slug="latency-percentiles" className={link}>p99</ConceptLink>, not just the hit path’s.
          </p>
        </Section>
      </div>

      <Section id="how-to-decide" title="How to decide: mod N, consistent hashing or hash slots">
        <DecisionTable options={DECIDE_OPTIONS} rows={DECISIONS} />
      </Section>

      <div className="max-w-3xl space-y-14">
        <Section id="follow-ups" title="Follow-up questions interviewers ask">
          <SubHeading>Why does Redis Cluster use 16,384 slots instead of a ring?</SubHeading>
          <p>
            A fixed table makes ownership explicit: each slot has exactly one primary, recorded with a config epoch, and
            moving a slot is a deliberate operation the cluster can track with <code>MOVED</code> and <code>ASK</code>{" "}
            redirects. Every heartbeat carries a bitmap of the sender’s slots, so 16,384 slots is a 2 KB bitmap; the spec
            suggests clusters of up to about 1,000 nodes (<a className={link} href={REDIS_CLUSTER}>spec</a>). A ring needs no
            table at all but leaves placement to whatever the hash produces.
          </p>
          <SubHeading>What about very large values?</SubHeading>
          <p>
            Cap them. A multi-megabyte value takes milliseconds to send and, on a single-threaded node, delays every request
            queued behind it. Compress, split into chunks under separate keys, or put the blob in object storage and cache
            only its location.
          </p>
          <SubHeading>How does it work across regions?</SubHeading>
          <p>
            Usually one cache per region, each filled from that region’s database replica, and invalidations broadcast to
            all of them. Facebook runs <em>mcsqueal</em> daemons that read each database’s committed statements, extract the
            cache deletes and send them in batches through mcrouter to every frontend cluster in the region, and shares
            rarely used keys across clusters in <em>regional pools</em> (<a className={link} href={FB_MEMCACHE}>NSDI 2013, §4</a>).
            See <ConceptLink slug="multi-region-architecture" className={link}>multi-region architecture</ConceptLink>.
          </p>
          <SubHeading>How do you bring up an empty cache without crushing the database?</SubHeading>
          <p>
            Warm it from a warm one. Facebook’s Cold Cluster Warmup lets clients in a new cluster read misses from a warm
            cluster instead of the database, with a two-second hold-off on deletes to avoid racing invalidations; it brings
            a cold cluster to full capacity “in a few hours instead of a few days”. Simpler versions: replay recent keys,
            or move traffic over gradually.
          </p>
          <SubHeading>Client-side routing or a proxy?</SubHeading>
          <p>
            Client-side is one hop and no extra service, but every language’s client must implement the same hashing.
            A proxy (twemproxy, mcrouter, Envoy) costs a hop and a fleet to run, and gives one place for routing,
            connection pooling, failover and metrics.
          </p>
          <SubHeading>How do you keep the cache consistent with the database?</SubHeading>
          <p>
            Delete on write rather than update, use leases or versions so a slow writer cannot put back an old value, and
            keep TTLs as a backstop. The patterns are on{" "}
            <ConceptLink slug="caching-fundamentals" className={link}>caching fundamentals</ConceptLink>; partitioning the
            database behind it is on <ConceptLink slug="database-scaling" className={link}>database scaling</ConceptLink>.
          </p>
        </Section>

        <Section id="in-code" title="What it looks like in code" collapsible>
          <p>Client-side routing with virtual nodes: a sorted map from hash to node, and a ceiling lookup.</p>
          <CodeBlock language="kotlin" caption="CacheRing.nodeFor" code={KOTLIN_RING} />
          <p>
            Removing a node removes only its points, so only keys whose next point belonged to it move. All clients must
            use the same hash function and the same vnode labels, or they disagree on owners.
          </p>
        </Section>

        <Section id="mistakes" title="Common mistakes"><PitfallList items={PITFALLS} /></Section>
        <Section id="key-takeaways" title="Key takeaways"><Takeaways items={TAKEAWAYS} /></Section>
      </div>
    </ConceptPage>
  );
}
