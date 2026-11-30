import type { Metadata } from "next";
import { Analogy } from "@/components/concept/analogy";
import { ConceptPage } from "@/components/concept/concept-page";
import { Section } from "@/components/concept/section";
import { HashRingProvider } from "@/components/sims/hash-ring/context";
import { HashRingSim } from "@/components/sims/hash-ring/hash-ring-sim";
import { ShowMeButton } from "@/components/sims/hash-ring/show-me-button";
import { getConcept } from "@/lib/concepts";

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
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <div className="lg:sticky lg:top-6">
              <HashRingSim />
            </div>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="the-problem" title="The problem with hash(key) mod N">
              <p>
                You have 4 cache servers and 1,000,000 keys, routed the obvious way:{" "}
                <code>server = hash(key) mod 4</code>. Traffic grows, so you add a fifth server, and
                the formula becomes <code>hash(key) mod 5</code>.
              </p>
              <p>
                A key stays put only when <code>hash(key) mod 4</code> equals{" "}
                <code>hash(key) mod 5</code>, which is about one key in five. So{" "}
                <strong>roughly 800,000 of the 1,000,000 keys now belong to a different server.</strong>
              </p>
              <dl className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-flow-failure/40 bg-flow-failure/5 p-4">
                  <dt className="text-sm text-muted-foreground">
                    <code>mod N</code>, 4 → 5 servers
                  </dt>
                  <dd className="mt-1 text-3xl font-semibold text-flow-failure tabular-nums">~80%</dd>
                  <dd className="text-sm text-muted-foreground">of keys move</dd>
                </div>
                <div className="rounded-xl border border-flow-success/40 bg-flow-success/5 p-4">
                  <dt className="text-sm text-muted-foreground">Ring, 4 → 5 servers</dt>
                  <dd className="mt-1 text-3xl font-semibold text-flow-success tabular-nums">~1/5</dd>
                  <dd className="text-sm text-muted-foreground">of keys move, on average</dd>
                </div>
              </dl>
              <p>
                For a cache, 80% of it is instantly invalid: every one of those keys misses and the
                traffic lands on the database at once, a thundering herd triggered by adding capacity.
                For a database, 80% of the data has to move between machines while serving live
                traffic. Either way, it hurts most exactly when you are growing.
              </p>
              <ShowMeButton action={{ type: "scenario", servers: FOUR, vnodes: 1, then: { type: "add" } }}>
                Show me: add a fifth server to the ring
              </ShowMeButton>
            </Section>

            <Section id="the-ring" title="The ring">
              <p>
                Hash both <strong>keys and servers</strong> into the same space, a 32-bit integer
                from <code>0</code> to <code>2<sup>32</sup>−1</code>, and bend that space into a circle so the
                maximum value wraps back to 0.
              </p>
              <p className="rounded-xl border-l-4 border-l-flow-primary bg-flow-primary/5 py-3 pr-4 pl-4 font-medium">
                A key belongs to the first server found walking clockwise from the key’s position.
              </p>
              <p>
                In the ring above, the outer band is coloured by which server owns each arc, and the
                dots on the inner track are the keys, each coloured by its owner. A key past the
                last server wraps around to the first one; forgetting that case is the classic
                first-implementation bug.
              </p>
              <p>
                Any client can work out a key’s owner on its own, with no central directory to ask,
                as long as every client agrees on two things: the hash function (the sim uses a fast
                non-cryptographic 32-bit hash) and the current list of servers.
              </p>
            </Section>

            <Section id="adding-and-removing" title="Adding and removing a server">
              <p>
                <strong>Adding a server:</strong> it hashes to one position and takes over only the
                arc between its predecessor and itself. Every key outside that arc stays where it
                is.
              </p>
              <ShowMeButton action={{ type: "scenario", servers: FOUR, vnodes: 1, then: { type: "add" } }}>
                Show me: add N5
              </ShowMeButton>
              <p>
                <strong>Removing a server:</strong> its arc merges into its successor. Only the keys
                it owned move, and they all move to that one neighbour.
              </p>
              <ShowMeButton
                action={{ type: "scenario", servers: FOUR, vnodes: 1, then: { type: "remove", server: "N2" } }}
              >
                Show me: remove N2
              </ShowMeButton>
              <p>
                On average, going from N to N+1 servers moves about <code>1/(N+1)</code> of the
                keys, compared with nearly all of them under <code>mod N</code>. Try a few adds and
                removes and watch the counter in the middle of the ring.
              </p>
            </Section>

            <Section id="virtual-nodes" title="Virtual nodes">
              <p>
                With one position per server, the arcs are random and therefore unequal. Three
                servers placed at random do not get 33% each: one can easily own 55% and another
                15%. The bar under the ring shows the same lopsidedness for four servers.
              </p>
              <p>
                Worse, when a server dies its <strong>entire</strong> arc lands on a single
                successor, which now carries its own load plus all of the dead server’s, and may
                fall over too: a cascading failure.
              </p>
              <ShowMeButton
                action={{ type: "scenario", servers: FOUR, vnodes: 1, then: { type: "remove", server: "N2" } }}
              >
                Show me: N2 fails with 1 position per server
              </ShowMeButton>
              <p>
                The fix is to give each physical server many positions on the ring, called{" "}
                <strong>virtual nodes</strong> (or tokens). Three servers with 16 tokens each make 48
                small, interleaved arcs. That buys three things:
              </p>
              <ul className="list-disc space-y-2 pl-5 marker:text-flow-primary">
                <li>
                  <strong>Even distribution.</strong> Many small random arcs average out; the
                  imbalance shrinks roughly as <span className="whitespace-nowrap">1/√V</span> for V tokens per server.
                </li>
                <li>
                  <strong>Graceful failure.</strong> A dead server’s arcs are scattered, so its keys
                  spread across all the survivors instead of landing on one.
                </li>
                <li>
                  <strong>Different-sized machines.</strong> A machine with twice the capacity simply
                  gets twice the tokens.
                </li>
              </ul>
              <div className="flex flex-wrap gap-2">
                <ShowMeButton
                  action={{ type: "scenario", servers: FOUR, vnodes: 1, then: { type: "setVnodes", n: 32 } }}
                >
                  Show me: 32 vnodes per server
                </ShowMeButton>
                <ShowMeButton
                  action={{ type: "scenario", servers: FOUR, vnodes: 16, then: { type: "remove", server: "N2" } }}
                >
                  Show me: N2 fails with 16 vnodes
                </ShowMeButton>
              </div>
              <p>
                Real systems use a lot of them: libketama, the memcached client standard, uses 160
                points per server; Cassandra used 256 tokens per node by default and lowered it to
                16 in 4.0. More tokens means better balance, but also a bigger ring to store and
                search and, in a database, more and smaller ranges to stream during repair.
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
                    stands_for: "a server’s token, its position on the ring",
                  },
                  {
                    analogy:
                      "A passenger is served by the first conductor at or after the stop where they boarded, in the direction the bus travels",
                    stands_for: "a key belongs to the first server clockwise",
                  },
                  {
                    analogy: "A new conductor boards at a stop between two existing ones",
                    stands_for: "adding a server",
                  },
                  {
                    analogy:
                      "Some passengers who were served by the next conductor along now get the newcomer, and everyone else keeps theirs",
                    stands_for: "only the arc between the new server and its predecessor changes owner",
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
          </div>
        </div>
      </HashRingProvider>
    </ConceptPage>
  );
}
