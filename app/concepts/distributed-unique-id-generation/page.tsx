import { Analogy } from "@/components/concept/analogy";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { Takeaways } from "@/components/concept/takeaways";
import { IdProvider, IdSim, SequenceSim, ShowIds, SortSim } from "@/components/sims/distributed-ids/id-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import { DECISIONS, FORMATS, PITFALLS, TAKEAWAYS } from "./content";

const slug = "distributed-unique-id-generation";
export const metadata = conceptMetadata(slug);
const link = "underline underline-offset-4 hover:text-flow-primary";

export default function DistributedIdsPage() {
  return (
    <ConceptPage slug={slug}>
      <IdProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2"><StickySim><IdSim /></StickySim></div>
          <div className="space-y-14 lg:order-1">
            <Section id="problem" title="Two shards both create order 42">
              <p>
                Paris and Mumbai each accept an order. Each database increments its own counter from 41 to 42.
                Both inserts succeed. A customer support agent searches for order 42 in the combined order history.
                Which one should appear?
              </p>
              <p>
                If every lookup includes the shard, the pair <code>(shard, local ID)</code> can be a valid key.
                If links and downstream services carry one ID, the writers need a shared way to keep keys distinct.
                Try giving both generators the same worker number.
              </p>
              <ShowIds action={{ preset: "shared" }}>Show me a collision</ShowIds>
              <p>
                A single database can allocate IDs for everyone. Across <ConceptLink slug="database-scaling" className={link}>shards</ConceptLink>,
                that adds a shared dependency. Leasing disjoint numeric ranges lets each writer run locally until it needs another block.
                A crash can strand unused numbers, and one writer can still be issuing 101 while another has reached 2050.
              </p>
            </Section>
            <Section id="snowflake" title="Snowflake fits three fields into one integer">
              <p>
                Give each active generator a distinct worker number. Each generator tracks the last millisecond it used and
                how many IDs it has issued in that millisecond. The high bits encode time, the middle bits identify the worker,
                and the low bits distinguish requests on that worker.
              </p>
              <Analogy items={[
                { analogy: "A ticket printer stamps the date on every ticket", stands_for: "time bucket" },
                { analogy: "Each counter has its own printer number", stands_for: "worker ID" },
                { analogy: "Each printer numbers its tickets from zero again each day", stands_for: "sequence within the bucket" },
              ]} />
              <p>
                This model combines the data centre and worker fields from the
                {" "}<a className={link} href="https://github.com/twitter-archive/snowflake/blob/snowflake-2010/src/main/scala/com/twitter/service/snowflake/IdWorker.scala">original Snowflake implementation</a>{" "}
                into one 10-bit slot. The sign bit stays zero. Other implementations divide the bits differently.
              </p>
              <CodeBlock language="JavaScript" caption="Pack a validated timestamp, worker and sequence" code={`const ms = 100000000000n
const worker = 7n
const sequence = 0n
const id = (ms << 22n) | (worker << 12n) | sequence
console.log(id.toString())`} />
              <ShowIds action={{ preset: "normal" }}>Show me separate workers</ShowIds>
              <p>
                Press <strong>Issue pair</strong> twice. Each ID increases by one. The workers’ IDs stay 4,096 apart
                because one step in the worker field skips all 12 sequence bits. Worker 7 can issue a later request
                with a smaller ID than worker 8 in the same millisecond.
              </p>
            </Section>
            <Section id="capacity" title="What happens on request 4,097?">
              <p>
                Twelve sequence bits give each worker values 0 through 4,095. Wrapping to zero in the same millisecond
                would repeat an ID. Fill the current millisecond, try one more pair, then advance the clock by 1 ms.
              </p>
              <ShowIds action={{ preset: "full" }}>Show me an exhausted counter</ShowIds>
              <p>
                A worker can wait for the next tick or reject excess work. The theoretical ceiling is 4,096,000 IDs
                per second per worker, assuming perfectly distributed load and negligible overhead.
                A burst of 5,000 in one millisecond still leaves 904 requests waiting or rejected.
              </p>
              <p>
                Ten worker bits allow 1,024 slots. The 41-bit time field lasts about 69.7 years from the chosen epoch.
                Moving one bit from the sequence to the worker field doubles the slots and halves each worker’s burst limit.
                Plan a migration before the timestamp field overflows.
              </p>
            </Section>
            <Section id="rollback" title="When the clock goes backward">
              <p>
                Suppose a generator has already used millisecond 100 and its clock now reads 98.
                Resetting its counter could repeat a key from the first visit to 98.
                This generator refuses requests until the clock catches up. Advance twice and watch the sequence resume.
              </p>
              <ShowIds action={{ preset: "back" }}>Roll the clock back 2 ms</ShowIds>
              <p>
                Protect the timestamp and counter together with a lock or an atomic state transition. A process restart
                can erase that memory. Give a replacement a fresh slot, or exclude the old owner and recover a safe timestamp
                before reusing its slot. A lease alone cannot stop a paused process from waking up and issuing IDs.
                See <ConceptLink slug="clock-synchronization" className={link}>clock synchronization</ConceptLink>.
              </p>
            </Section>
          </div>
        </div>
      </IdProvider>

      <div className="max-w-3xl space-y-14">
        <Section id="sequence" title="A database sequence can leave gaps">
          <p>
            PostgreSQL’s <a className={link} href="https://www.postgresql.org/docs/current/functions-sequence.html">nextval</a>{" "}
            allocates distinct values atomically from a shared sequence. Imagine a fresh, non-cycling sequence with
            increment and cache size both set to one. Two transactions have already received 41 and 42.
          </p>
          <SequenceSim />
          <p>
            Commit 42 first, then 41. The rows become visible in the opposite order from allocation.
            Restart and roll back 41 instead. The next value remains 43. If the business requires gapless invoice
            numbers, design a separate, serialized finalization step and account for its contention.
          </p>
        </Section>
        <Section id="uuid" title="Generating IDs without worker assignments">
          <p>
            A phone creating records offline may have no way to reserve a worker slot.
            <strong> UUIDv4</strong> draws 122 random bits. Six other bits identify the version and variant.
            For independent uniform samples, a trillion UUIDv4 values have an approximate collision probability
            of 9.4 × 10⁻¹⁴, using n(n − 1) / (2 × 2¹²²). Replaying a generator’s state invalidates that assumption.
          </p>
          <p>
            Random keys scatter writes across a <ConceptLink slug="database-indexing" className={link}>B-tree index</ConceptLink>.
            <strong> UUIDv7</strong> puts the Unix millisecond first. <strong>ULID</strong> uses a similar prefix
            and a 26-character Crockford Base32 representation. Both tend to group nearby writes, which can also
            concentrate load on the newest range in a range-sharded store.
          </p>
          <SortSim />
          <p>
            Choose <strong>Same ms</strong>. With matching timestamps, random bits break the tie.
            A monotonic ULID generator increments the random portion for successive calls in that millisecond.
            UUIDv7 also allows counters. Independent generators still lack a shared order, and skewed clocks can
            reverse the apparent order across machines.
          </p>
          <p>
            For random-tail UUIDv7 or ULID, count collision opportunities within each timestamp bucket.
            Two distinct timestamps already differ in their prefixes. See{" "}
            <a className={link} href="https://www.rfc-editor.org/rfc/rfc9562.html">RFC 9562</a> and the{" "}
            <a className={link} href="https://github.com/ulid/spec">ULID specification</a>.
          </p>
        </Section>
      </div>

      <Section id="comparison" title="What each format guarantees">
        <DataTable columns={["Strategy", "Size", "How IDs differ", "Ordering"]} rows={FORMATS} />
      </Section>
      <Section id="how-to-decide" title="How to choose an ID strategy">
        <DecisionTable options={["Sequence", "Snowflake", "UUIDv4", "UUIDv7 / ULID"]} rows={DECISIONS} />
        <p className="max-w-3xl">
          Prefer UUIDv7 when your database and clients already support standard UUIDs and you want time locality.
          ULID is convenient for compact sortable text with a consistent alphabet and bytewise collation.
          For strict ordering across writers, assign positions through a shared sequencer or ordered log.
        </p>
      </Section>
      <div className="max-w-3xl space-y-14">
        <Section id="retries" title="What if the same order arrives twice?">
          <p>
            A timeout can cause the client to retry an order that already succeeded. A new unique ID on each attempt
            happily creates two rows. Reuse an <ConceptLink slug="idempotency" className={link}>idempotency key</ConceptLink> across
            retries and enforce uniqueness for that key within its scope. Keep a unique constraint on generated IDs
            wherever the storage layer can enforce it.
          </p>
        </Section>
        <Section id="mistakes" title="Common mistakes"><PitfallList items={PITFALLS} /></Section>
        <Section id="key-takeaways" title="Key takeaways"><Takeaways items={TAKEAWAYS} /></Section>
      </div>
    </ConceptPage>
  );
}
