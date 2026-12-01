import type { Metadata } from "next";
import { Analogy } from "@/components/concept/analogy";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { CheckMatrix } from "@/components/concept/check-matrix";
import { DecisionTable } from "@/components/concept/decision-table";
import { InfoCard, InfoCardGrid } from "@/components/concept/info-card";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { HashRingSim } from "@/components/sims/hash-ring/hash-ring-sim";
import { ModNComparison } from "@/components/sims/hash-ring/mod-n-comparison";
import { ReplicaWalk } from "@/components/sims/hash-ring/replica-walk";
import { HashRingProvider, ShowMeButton } from "@/components/sims/hash-ring/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import {
  REQUIREMENT_OPTIONS,
  REQUIREMENTS,
  LOOKUP_CODE,
  PREFERENCE_CODE,
  LIMITS,
  ALTERNATIVES,
  USED_BY,
  CH,
  FP,
  RJ,
  STRATEGY_ROWS,
  LOW,
  HIGH,
  VNODE_ROWS,
  MISTAKES,
  TAKEAWAYS,
  CONNECTIONS,
} from "./content";

const SLUG = "consistent-hashing";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const FOUR = ["N1", "N2", "N3", "N4"];

export default function ConsistentHashingPage() {
  return (
    <ConceptPage slug={SLUG}>
      <HashRingProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">
            “There are only two hard things in distributed systems: exactly-once delivery, and deciding which machine
            owns your data.” <span className="text-sm">(adapted from an old joke)</span>
          </p>
          <p className="mt-2 text-sm italic text-pretty">
            Consistent hashing is the standard answer to the second one, and its whole value is what happens when the
            machine list changes.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <HashRingSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="the-problem" title="The problem with hash(key) mod N">
              <p>
                You have 4 cache servers and 1,000,000 keys, routed the obvious way:{" "}
                <code>server = hash(key) mod 4</code>. Traffic grows, so you add a fifth server, and the formula
                becomes <code>hash(key) mod 5</code>.
              </p>
              <p>
                A key stays put only when <code>hash(key) mod 4</code> equals <code>hash(key) mod 5</code>, which is
                about one key in five. So{" "}
                <strong>roughly 800,000 of the 1,000,000 keys now belong to a different server.</strong> Here is the
                same thing for 60 keys:
              </p>
              <ModNComparison />
              <p>
                For a cache, 80% of it is instantly invalid: every one of those keys misses and all of that traffic
                lands on the database at once, a thundering herd triggered by a capacity increase. For a database, 80%
                of the dataset has to move between machines while serving live traffic.
              </p>
              <p>
                It is worst precisely when you’re growing: the operation meant to add capacity is the one that melts
                the system.
              </p>
              <ShowMeButton action={{ type: "scenario", servers: FOUR, vnodes: 1, then: { type: "add" } }}>
                Show me: add a fifth server to the ring
              </ShowMeButton>
            </Section>

            <Section id="what-we-want" title="What we actually want">
              <p>
                A key’s <strong>owner</strong> is the node responsible for it: the cache server that stores the entry,
                the shard that holds the row, the backend that handles the session. Routing means working out the
                owner. With replication, the owner is the <em>first</em> node responsible; the extra copies are its
                replicas.
              </p>
              <CheckMatrix criterion="Requirement" options={REQUIREMENT_OPTIONS} rows={REQUIREMENTS} />
              <p>
                <code>mod N</code> satisfies three of the four and fails the first one catastrophically. Consistent
                hashing fixes that one while keeping the others.
              </p>
              <p>
                Determinism needs <strong>two</strong> things to agree, and only the first is easy. The{" "}
                <strong>hash function</strong> is code, so it matches as long as everyone runs the same build, which
                is why a non-portable hash like <code>String.hashCode()</code> breaks it across languages. The{" "}
                <strong>node list</strong> is state, and can be stale: a client that hasn’t yet learned a node joined
                computes a different owner. The ring removes the per-key directory, not the need for membership
                agreement.
              </p>
            </Section>

            <Section id="the-ring" title="The ring">
              <p>
                Hash both <strong>keys and nodes</strong> into the same space, say a 32-bit integer from{" "}
                <code>0</code> to <code>2<sup>32</sup>−1</code>, and treat it as a circle where the maximum value wraps
                back to 0.
              </p>
              <Callout emphasis>A key belongs to the first node found walking clockwise from the key’s position.</Callout>
              <p>
                In the ring sim, the outer band is coloured by which server owns each arc, and the dots on the inner
                track are keys, each coloured by its owner. A key past the last node wraps around to the first one. The
                sim hashes with a fast non-cryptographic 32-bit hash.
              </p>
            </Section>

            <Section id="adding-and-removing" title="Adding and removing a node">
              <p>Only two operations exist, and they’re both cheap.</p>
              <p>
                <strong>Adding a node:</strong> it hashes to one position and takes over only the arc between its
                predecessor and itself. Nothing else in the ring is affected; only keys in that sub-arc move, and only
                from one neighbour.
              </p>
              <ShowMeButton action={{ type: "scenario", servers: FOUR, vnodes: 1, then: { type: "add" } }}>
                Show me: add N5
              </ShowMeButton>
              <p>
                <strong>Removing a node:</strong> its arc merges into its successor. Every other key stays where it
                is.
              </p>
              <ShowMeButton
                action={{ type: "scenario", servers: FOUR, vnodes: 1, then: { type: "remove", server: "N2" } }}
              >
                Show me: remove N2
              </ShowMeButton>
              <p>
                That’s the entire mechanism. Going from N to N+1 nodes moves about <code>1/(N+1)</code> of the keys
                on average, versus nearly all of them under <code>mod N</code>.
              </p>
            </Section>

            <Section id="analogy" title="An everyday version">
              <Analogy
                intro="Picture a night bus route that runs in a loop."
                items={[
                  {
                    analogy: "The loop of stops, which runs from the first stop round to the last and back again",
                    stands_for: "the hash space, wrapping from 2³²−1 back to 0",
                  },
                  {
                    analogy: "Each conductor is assigned one stop",
                    stands_for: "a node’s token, its position on the ring",
                  },
                  {
                    analogy:
                      "A passenger is served by the first conductor at or after the stop where they boarded, in the direction the bus travels",
                    stands_for: "a key belongs to the first node clockwise",
                  },
                  {
                    analogy: "A new conductor boards at a stop between two existing ones",
                    stands_for: "adding a node",
                  },
                  {
                    analogy:
                      "Some passengers who were served by the next conductor along now get the newcomer, and everyone else keeps theirs",
                    stands_for: "only the arc between the new node and its predecessor changes owner",
                  },
                  {
                    analogy: "Passengers just look ahead to find their conductor, without checking a roster",
                    stands_for: "no central directory; the owner is computed locally",
                  },
                  {
                    analogy: "Renumbering every conductor whenever one joins",
                    stands_for: "hash(key) mod N, which changes almost everyone’s assignment",
                  },
                ]}
              />
            </Section>

            <Section id="lookup" title="Lookup, in code">
              <p>
                The ring is just a sorted map of token → node, and lookup is a binary search with one wrap-around case.
              </p>
              <CodeBlock language="kotlin" caption="ConsistentHashRing" code={LOOKUP_CODE} />
              <p>
                <code>ceilingEntry(position) ?: firstEntry()</code> is the only line that makes this a ring rather
                than a line. Lookup is <code>O(log(nodes × vnodes))</code>.
              </p>
            </Section>

            <Section id="virtual-nodes" title="Virtual nodes">
              <p>
                With one token per node, the arcs are random and therefore unequal. Three nodes placed at random do
                not get 33% each: one can easily own 55% and another 15%. The share bar in the sim shows the same
                lopsidedness for four nodes.
              </p>
              <p>
                Worse, when a node dies its <strong>entire</strong> arc lands on a single successor, which now
                carries double load and may itself fall over: a cascading failure caused by the mechanism meant to
                provide resilience.
              </p>
              <ShowMeButton
                action={{ type: "scenario", servers: FOUR, vnodes: 1, then: { type: "remove", server: "N2" } }}
              >
                Show me: N2 fails with one token per node
              </ShowMeButton>
              <p>
                The fix is to give each physical node many positions on the ring, called <strong>virtual nodes</strong>{" "}
                or tokens. Three machines with 16 tokens each make 48 small, interleaved arcs. Each benefit matters on
                its own:
              </p>
              <ul className="list-disc space-y-2 pl-5 marker:text-flow-primary">
                <li>
                  <strong>Even distribution.</strong> Averaging many small random arcs converges on the mean; relative
                  imbalance shrinks roughly as <span className="whitespace-nowrap">1/√V</span> for V tokens per node.
                </li>
                <li>
                  <strong>Graceful failure.</strong> A dead node’s 16 arcs are scattered, so its load spreads across
                  all survivors, each absorbing about <span className="whitespace-nowrap">1/(N−1)</span> extra, not
                  100%.
                </li>
                <li>
                  <strong>Heterogeneous capacity.</strong> A machine with twice the RAM simply gets twice the tokens.
                  Plain consistent hashing has no way to say “this box is bigger”.
                </li>
              </ul>
              <div className="flex flex-wrap gap-2">
                <ShowMeButton
                  action={{ type: "scenario", servers: FOUR, vnodes: 1, then: { type: "setVnodes", n: 32 } }}
                >
                  Show me: 32 vnodes per node
                </ShowMeButton>
                <ShowMeButton
                  action={{ type: "scenario", servers: FOUR, vnodes: 16, then: { type: "remove", server: "N2" } }}
                >
                  Show me: N2 fails with 16 vnodes
                </ShowMeButton>
              </div>
              <p>
                Real values: <strong>libketama</strong> (the memcached client standard) uses 160 points per server.{" "}
                <strong>Cassandra</strong> used 256 tokens per node by default and lowered it to 16 in 4.0, alongside
                a smarter allocation algorithm, because very high token counts hurt elsewhere.
              </p>
              <p>
                <strong>The trade-off in picking V:</strong> higher V means better balance but a bigger ring to store
                and search, slower gossip and topology exchange, and, in a database, more and smaller ranges to stream
                during repair or rebuild. Balance is not the only cost function.
              </p>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="limits" title="What consistent hashing does not solve">
            <p>This is where expectations break.</p>
            <InfoCardGrid>
              {LIMITS.map(({ icon, title, body }) => (
                <InfoCard key={title} title={title} icon={icon}>
                  <p>{body}</p>
                </InfoCard>
              ))}
            </InfoCardGrid>
          </Section>

          <Section id="replication" title="Replication on the ring">
            <p>
              Once you’re on a ring, replication is nearly free:{" "}
              <strong>walk clockwise past the key’s owner and take the next R distinct physical nodes.</strong> That
              list is Dynamo’s <strong>preference list</strong>.
            </p>
            <ReplicaWalk />
            <p>
              Deduplication does the important work. Without it you “replicate” onto three virtual nodes that all
              belong to the same physical machine: three copies on one box, which is no replication at all. This is a
              real bug people ship. Turn the switch off above to see it.
            </p>
            <CodeBlock language="kotlin" caption="preferenceList" code={PREFERENCE_CODE} />
          </Section>

          <Section id="alternatives" title="The alternatives, and when they’re better">
            <p>Consistent hashing is not automatically the right answer. Four genuine competitors:</p>
            <InfoCardGrid>
              {ALTERNATIVES.map((a) => (
                <InfoCard key={a.name} title={a.name}>
                  <p>{a.how}</p>
                  <p className="text-foreground">
                    <span className="font-medium text-flow-success">Strengths: </span>
                    {a.strengths}
                  </p>
                  <p className="text-foreground">
                    <span className="font-medium text-flow-failure">Weaknesses: </span>
                    {a.weaknesses}
                  </p>
                </InfoCard>
              ))}
            </InfoCardGrid>
            <p>
              <strong>The honest recommendation for databases: prefer a fixed partition count.</strong> Elasticsearch
              (fixed primary shards), Kafka (topic partitions) and Redis Cluster (16384 hash slots) all chose it over
              consistent hashing, because database nodes join and leave rarely and deliberately. Consistent hashing
              earns its complexity when membership changes <strong>often and unpredictably</strong>: caches, service
              meshes, load balancers, peer-to-peer systems.
            </p>
            <Callout tone="side">
              <strong>A common misconception:</strong> Redis Cluster does not use consistent hashing. It uses 16384
              fixed hash slots, <code>CRC16(key) mod 16384</code>, with slots assigned to nodes. Kafka doesn’t either:
              it’s <code>murmur2(key) mod partitions</code>.
            </Callout>
          </Section>

          <Section id="where-used" title="Where it’s genuinely used">
            <TermList items={USED_BY} columns={2} />
            <p>
              The pattern:{" "}
              <strong>
                consistent hashing wins where nodes are transient and the cost of a wrong guess is a cache miss, not
                data loss.
              </strong>
            </p>
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <SubHeading>Consistent hashing, fixed partitions, or something else?</SubHeading>
          <DecisionTable options={[CH, FP, RJ]} rows={STRATEGY_ROWS} />
          <SubHeading className="pt-6">How many virtual nodes per physical node?</SubHeading>
          <DecisionTable options={[LOW, HIGH]} rows={VNODE_ROWS} />
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="common-mistakes" title="Common mistakes">
            <PitfallList items={MISTAKES} />
          </Section>

          <Section id="takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>

          <Section id="connections" title="Where it connects">
            <TermList items={CONNECTIONS} />
          </Section>
        </div>
      </HashRingProvider>
    </ConceptPage>
  );
}
