import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DecisionTable } from "@/components/concept/decision-table";
import { Section } from "@/components/concept/section";
import { Takeaways } from "@/components/concept/takeaways";
import { HashMapSim } from "@/components/sims/hashmap/hashmap-sim";
import { PresizeSim } from "@/components/sims/hashmap/presize-sim";
import { ShowMeHashMap, HashMapProvider } from "@/components/sims/hashmap/store";
import { SplitSim } from "@/components/sims/hashmap/split-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import { sameHashKeys } from "@/lib/sim/hashmap";
import { CONTRACT_CODE, DECIDE_OPTIONS, DECIDE_ROWS, HASHMAP_ANALOGY, SIZE_CODE, SPLIT_CODE, SPREAD_CODE, TAKEAWAYS } from "./content";

const SLUG = "java-hashmap";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function HashMapPage() {
  return (
    <ConceptPage slug={SLUG}>
      <HashMapProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“Smart data structures and dumb code works a lot better than the other way around.”</p>
          <p className="mt-1 text-sm">Eric S. Raymond, The Cathedral and the Bazaar</p>
          <p className="mt-2 text-sm italic text-pretty">A HashMap is the canonical example: the cleverness is in the structure, so the calling code stays trivial.</p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <HashMapSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="short-answer" title="Compute where it is, instead of searching">
              <p>
                Finding a key by searching every entry is O(n). A HashMap instead <strong>computes a number from the key</strong> that says
                which slot of an array to look in, so a lookup is, on average, one array access: O(1).
              </p>
              <Analogy items={HASHMAP_ANALOGY} />
              <Row>
                <ShowMeHashMap action={{ type: "reset" }}>Show me: six words, three collisions</ShowMeHashMap>
              </Row>
            </Section>

            <Section id="mechanism" title="From a key to a bucket">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>1. An array of buckets.</strong> Its length is always a power of two, 16 by default, and it is allocated lazily
                    on the first <code>put</code>. Each bucket holds zero or more key-value pairs.
                  </>,
                  <>
                    <strong>2. Hash, spread, mask.</strong> <code>key.hashCode()</code> is an int (for a <code>String</code>:{" "}
                    <code>s[0]·31<sup>n−1</sup> + … + s[n−1]</code> over its UTF-16 code units). HashMap XORs the high 16 bits into the low
                    16, <code>h ^ (h &gt;&gt;&gt; 16)</code>, because the mask only looks at the low bits and many real hash codes differ
                    mostly in the high ones. The bucket is <code>(n − 1) &amp; hash</code>. A <code>null</code> key hashes to 0, so it lives
                    in bucket 0.
                  </>,
                  <>
                    <strong>3. Lookup walks the bucket.</strong> <code>get</code> hashes the key, jumps to the bucket, and compares each
                    entry’s stored hash and then <code>equals()</code>. Equal hashes alone prove nothing, since collisions are possible;{" "}
                    <code>equals()</code> is the tie-breaker.
                  </>,
                  <>
                    <strong>4. The contract.</strong> Keys that are <code>equals()</code> must have the same <code>hashCode()</code>,
                    otherwise they go to different buckets and are never recognised as the same key. The reverse isn’t required: unequal
                    keys may share a hash.
                  </>,
                ]}
              />
              <CodeBlock language="kotlin" code={SPREAD_CODE} />
              <p>
                Try it: put <code>orange</code> in the sim, then read its three steps. The index shown is the real one Java would pick.
              </p>
            </Section>

            <Section id="collisions" title="Collisions: chains, then trees">
              <p>
                Two keys landing in the same bucket is normal. The bucket becomes a <strong>linked list</strong>, with new entries appended
                at the tail since Java 8 (Java 7 inserted at the head). With the six starting words, <code>apple</code> and{" "}
                <code>cherry</code> already share bucket 1.
              </p>
              <p>
                A long chain makes a lookup O(n) again, and keys can be crafted to all collide. So once a bucket already holds{" "}
                <strong>8 entries and a 9th arrives</strong>, Java 8+ turns it into a <strong>red-black tree</strong>, O(log n) for that
                bucket. Two conditions make this less simple than it sounds:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>The table needs 64 or more buckets.</strong> In a smaller table the map <strong>resizes instead</strong>: a
                    bigger array usually spreads the entries out by itself.
                  </>,
                  <>
                    <strong>Identical hashes defeat resizing.</strong> <code>{'"Aa"'}</code> and <code>{'"BB"'}</code> have the same{" "}
                    <code>hashCode()</code> (2112), so every concatenation of those two blocks collides on every table size. That is the
                    case the tree is for. Tree bins order entries by hash and then by <code>compareTo</code> when the keys are{" "}
                    <code>Comparable</code>; non-comparable keys with one identical hash still degrade to a scan of that bin.
                  </>,
                  <>
                    <strong>A tree shrinks back.</strong> If a resize leaves a tree bin with 6 or fewer entries on a side, it becomes a list
                    again.
                  </>,
                ]}
              />
              <Row>
                <ShowMeHashMap action={{ type: "load", keys: sameHashKeys(8) }}>Show me: 8 same-hash keys</ShowMeHashMap>
                <ShowMeHashMap action={{ type: "load", keys: sameHashKeys(11) }}>Show me: 11 same-hash keys</ShowMeHashMap>
              </Row>
              <Callout tone="side">
                Press “Add a same-hashCode key” repeatedly from the 8-key state. The 9th doubles the table (16 to 32), the 10th doubles it
                again (to 64), and only the 11th becomes a tree. The chain never splits, because every key has the same hash.
              </Callout>
            </Section>

            <Section id="resizing" title="Resizing keeps buckets short">
              <p>
                The map compares <code>size</code> with <code>threshold = capacity × 0.75</code>. At 16 buckets the threshold is 12, and
                the <strong>13th entry</strong> doubles the table to 32. Bucket numbers depend on the capacity, so entries have to move.
                This is the one expensive operation, but it gets exponentially rarer, so inserts stay O(1) on average. A map never shrinks,
                even after you remove entries.
              </p>
              <Row>
                <ShowMeHashMap action={{ type: "preset", family: "words", count: 8 }}>Show me: add 8 more words (resize)</ShowMeHashMap>
              </Row>
              <p>
                After the resize, open “Last resize” in the sim to see each entry’s decision.
              </p>
            </Section>

            <Section id="why-doubling" title="Why 16, and why doubling?">
              <p>
                <strong>Why start at 16?</strong> The index is a bit mask, <code>(capacity − 1) &amp; hash</code>, because AND is far
                cheaper than a modulo. A mask only spreads hashes evenly when the capacity is a power of two (so <code>capacity − 1</code> is
                all 1-bits, like <code>1111</code> for 16), which is why <code>new HashMap(100)</code> quietly becomes 128 buckets. 16
                itself is just a good-enough default: smaller and most maps pay for several resizes, larger and the many tiny maps waste memory.
              </p>
              <p>
                <strong>Why double rather than grow by 50%?</strong> Any factor above 1 keeps inserts amortised O(1), since resizes get
                exponentially rarer (a fixed +16 each time would make total cost O(n²)). Doubling also stays a power of two. And it gives
                resizing a shortcut: the new index depends on exactly one more bit of the hash, so every entry of old bucket{" "}
                <code>j</code> either stays at <code>j</code> or moves to <code>j + oldCapacity</code>, decided by one{" "}
                <code>hash &amp; oldCapacity</code> test, with each list keeping its relative order.
              </p>
              <CodeBlock language="text" code={SPLIT_CODE} />
              <SplitSim />
            </Section>

            <Section id="sizing" title="Sizing a map up front">
              <p>
                If you know roughly how many entries are coming, skip the resizes: a map holding <code>n</code> entries without growing
                needs <code>n ÷ 0.75</code> buckets, rounded up to a power of two. Since Java 19, <code>HashMap.newHashMap(n)</code> does
                that arithmetic for you.
              </p>
              <CodeBlock language="kotlin" code={SIZE_CODE} />
              <PresizeSim />
            </Section>

            <Section id="gotchas" title="Gotchas">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Mutable keys.</strong> If a key’s <code>hashCode()</code> changes after insertion, the entry sits in a bucket
                    that no longer matches its hash, and <code>get</code> can’t find it. Use immutable keys.
                  </>,
                  <>
                    <strong>Equals without hashCode.</strong> Equal keys then land in different buckets and lookups miss.
                  </>,
                  <>
                    <strong>Not thread-safe.</strong> Concurrent puts can lose updates, and in Java 7 a concurrent resize could build a
                    cycle in a chain and spin forever. Share a map between threads with <code>ConcurrentHashMap</code>.
                  </>,
                  <>
                    <strong>Iteration order is unspecified</strong> and can change after a resize.
                  </>,
                ]}
              />
              <CodeBlock language="kotlin" caption="The contract, in code" code={CONTRACT_CODE} />
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide which map">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Default to HashMap. Reach for LinkedHashMap when order matters, TreeMap when you need sorted keys or ranges, and
              ConcurrentHashMap as soon as several threads write.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <Link href="/concepts/consistent-hashing/" className={link}>
                    Consistent hashing
                  </Link>
                  : the same bucket-and-hash-function problem across machines instead of inside one array, where a resize means moving
                  data over the network rather than rehashing in place.
                </>,
                <>
                  <Link href="/concepts/caching-fundamentals/" className={link}>
                    Caching fundamentals
                  </Link>
                  : an in-process cache is usually a map, and its size and eviction are the questions a plain HashMap leaves open.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </HashMapProvider>
    </ConceptPage>
  );
}
