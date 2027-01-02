import type { Metadata } from "next";
import Link from "@/components/navigation-link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { EmbedOrReference } from "@/components/sims/sql-vs-nosql/embed-or-reference";
import { ShapesSim } from "@/components/sims/sql-vs-nosql/shapes-sim";
import { ShapesProvider, ShowMeShapes } from "@/components/sims/sql-vs-nosql/store";
import { StickySim } from "@/components/viz/sticky-sim";
import type { Model, Op } from "@/lib/sim/sql-vs-nosql";
import { conceptMetadata } from "@/lib/metadata";
import {
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  DIFFERENCES,
  DOC_EXAMPLE,
  EMBED_OPTIONS,
  EMBED_ROWS,
  OFFICE_ANALOGY,
  PITFALLS,
  TABLE_EXAMPLE,
  TAKEAWAYS,
} from "./content";

const SLUG = "sql-vs-nosql";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ model, op, children }: { model: Model; op: Op; children: React.ReactNode }) {
  return <ShowMeShapes action={{ type: "set", model, op }}>{children}</ShowMeShapes>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function SqlVsNoSqlPage() {
  return (
    <ConceptPage slug={SLUG}>
      <ShapesProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">
            “Show me your flowcharts and conceal your tables, and I shall be continually mystified. Show me your tables, and I won’t
            usually need your flowcharts; they’ll be obvious.”
          </p>
          <p className="mt-1 text-sm">Fred Brooks, The Mythical Man-Month</p>
          <p className="mt-2 text-sm italic text-pretty">
            Which is why this decision starts from the data’s shape and access patterns, not from the framework.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <ShapesSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="same-idea" title="Same idea, different shape">
              <p>
                A MySQL row and a MongoDB document both store field → value pairs, so the difference isn’t in that basic idea. It’s
                in <strong>structure</strong>, <strong>schema enforcement</strong>, and <strong>how relationships are modelled</strong>
                , and those decide which operations are cheap.
              </p>
              <Analogy items={OFFICE_ANALOGY} />
              <p>
                The sim holds one small shop, two users, three orders and two products, both ways, and runs everyday operations
                against each. The answer is always the same; what changes is how much each shape has to touch to get it.
              </p>
              <Row>
                <Show model="sql" op="profile">
                  Show me: a profile page from tables
                </Show>
                <Show model="doc" op="profile">
                  Show me: the same from a document
                </Show>
              </Row>
            </Section>

            <Section id="structure" title="Structure: flat vs nested">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>MySQL row:</strong> flat in classic relational modelling. Every column holds one scalar value (or a
                    blob), never a list or sub-object. MySQL 5.7+ does have a <code>JSON</code> column that holds a nested value in
                    one cell; it’s the exception you reach for deliberately, not the default shape.
                  </>,
                  <>
                    <strong>MongoDB document:</strong> values can be nested objects or arrays of objects, arbitrarily deep.
                  </>,
                ]}
              />
              <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2">
                <CodeBlock language="text" code={TABLE_EXAMPLE} caption="MySQL" />
                <CodeBlock language="json" code={DOC_EXAMPLE} caption="MongoDB" />
              </div>
              <p>
                The same nested data in MySQL normally means separate <code>addresses</code> and <code>orders</code> tables joined by
                foreign keys, since a plain column can’t hold a list or an object.
              </p>
            </Section>

            <Section id="schema" title="Schema: enforced vs flexible">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>MySQL:</strong> columns and types are fixed for the whole table, and every row must conform. A new
                    field means altering the table.
                  </>,
                  <>
                    <strong>MongoDB:</strong> each document in a collection can have its own set of fields. Adding a field to one
                    document needs no migration.
                  </>,
                ]}
              />
              <Row>
                <Show model="sql" op="add-field">
                  Show me: add a field, tables
                </Show>
                <Show model="doc" op="add-field">
                  Show me: add a field, documents
                </Show>
              </Row>
              <Callout tone="side">
                “Schemaless” doesn’t mean there’s no schema: it moves from the database into the code that reads the documents
                (schema-on-read). That code must cope with documents written before a field existed, and old shapes linger until
                something rewrites them. MongoDB can enforce one when you want it: a <code>$jsonSchema</code> validator on the
                collection rejects documents missing required fields.
              </Callout>
            </Section>

            <Section id="relationships" title="Relationships: joins vs embedding">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>MySQL:</strong> related data lives in its own table, linked by a foreign key (<code>orders.user_id</code>
                    ), and is reassembled with a <code>JOIN</code> at query time.
                  </>,
                  <>
                    <strong>MongoDB:</strong> related data is usually embedded in the parent document, so one read returns everything
                    with no join. References to other collections are possible too, joined at query time with the{" "}
                    <code>$lookup</code> aggregation stage, but embedding is the idiom for tightly coupled data.
                  </>,
                ]}
              />
              <p>
                Embedding duplicates data that’s shared. If each embedded order copies the product’s name, renaming the product
                means updating every order that copied it, where MySQL changes one row in <code>products</code>. Sometimes a copy is
                exactly right: an order should keep the price it was <em>sold</em> at, not today’s price.
              </p>
              <p>
                It also decides which questions are cheap. A report across every user is one query over tables; over documents shaped
                for one-user-at-a-time reads, it has to open each one.
              </p>
              <Row>
                <Show model="sql" op="report">
                  Show me: a revenue report, tables
                </Show>
                <Show model="doc" op="report">
                  Show me: the same over documents
                </Show>
              </Row>
            </Section>

            <Section id="transactions" title="Transactions: what changes together">
              <p>
                Placing an order changes two things at once: the product’s stock and the order itself. They must change together or
                not at all. In MySQL that’s an everyday multi-table transaction.
              </p>
              <p>
                <strong>MongoDB has transactions too:</strong> multi-document ACID transactions since 4.0 (2018), across shards since
                4.2. They cost more (more coordination, a time limit, more contention), and the model’s idiom is to put what changes
                together in one document, because a single-document write is always atomic. So the real question isn’t “does it
                support transactions” but “will my core operations constantly need them”. If yes, a relational database fits more
                naturally.
              </p>
              <Row>
                <Show model="sql" op="place-order">
                  Show me: an order, tables
                </Show>
                <Show model="doc" op="place-order">
                  Show me: an order, documents
                </Show>
              </Row>
            </Section>

            <Section id="embed-or-reference" title="Embed or reference?">
              <p>
                The embedded <code>orders</code> array is fine for a user with two orders. For a user with fifty thousand, it’s a
                problem:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>A document is capped at 16 MB.</strong> At roughly 200 bytes per embedded order, that’s about 80,000
                    orders before writes start failing.
                  </>,
                  <>
                    <strong>Every read loads the whole document.</strong> A profile page showing the five latest orders still pulls
                    every order the user ever placed off disk and into memory, even if a projection trims what’s sent back.
                  </>,
                  <>
                    <strong>The document keeps growing,</strong> so the cost of reading it grows with the user’s history.
                  </>,
                ]}
              />
              <EmbedOrReference />
              <Callout emphasis>Embed what’s bounded and read with the parent; reference what grows without bound or is shared.</Callout>
              <p>
                For orders, that means an <code>orders</code> collection with a <code>userId</code> field and an index on{" "}
                <code>{"{ userId: 1, createdAt: -1 }"}</code>, so “latest five orders” is an indexed read of five small documents. A
                common middle ground, the <strong>subset pattern</strong>, embeds the latest few orders for the profile page and keeps
                the full history in its own collection.
              </p>
            </Section>

            <Section id="scaling" title="Scaling writes">
              <p>
                A single MySQL primary takes every write; spreading writes over many servers means sharding, which is bolted on
                (Vitess, application-level sharding, or a distributed SQL database). MongoDB builds sharding in. Much of what reads as
                “NoSQL scales better” is really that built-in sharding and replication, which is worth separating from the
                data-model question:{" "}
                <Link href="/concepts/database-scaling/" className={link}>
                  database scaling
                </Link>{" "}
                covers it, and the{" "}
                <Link href="/concepts/cap-theorem/" className={link}>
                  CAP theorem
                </Link>{" "}
                covers why distributed NoSQL stores often favour availability over strict consistency.
              </p>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="at-a-glance" title="At a glance">
            <DataTable columns={["", "MySQL table", "MongoDB document"]} rows={DIFFERENCES} />
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide: SQL or NoSQL for this data?">
          <p className="max-w-3xl">It isn’t one rule: weigh these together against your actual access pattern.</p>
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <p className="max-w-3xl">
            <strong>MySQL can hold flexible data too.</strong> A <code>JSON</code> column (MySQL 5.7+, PostgreSQL{" "}
            <code>JSONB</code>) stores a nested, variable-shaped value inside a row, and can be indexed through generated columns. A
            mostly relational system with one variable-shaped corner, like product attributes, can often stay on one database.
          </p>
        </Section>

        <Section id="how-to-decide-embedding" title="How to decide: embed or reference?">
          <DecisionTable options={EMBED_OPTIONS} rows={EMBED_ROWS} />
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="example" title="A worked example: an e-commerce app">
            <SubHeading>Orders and payments → MySQL</SubHeading>
            <BulletList
              items={[
                <>
                  Every order has the same shape: <code>order_id</code>, <code>user_id</code>, <code>amount</code>,{" "}
                  <code>status</code>.
                </>,
                <>Reduce inventory, create the order, charge the payment: together or not at all, which ACID transactions across tables handle.</>,
                <>
                  Reports like “total revenue per user per month” need <code>JOIN</code> + <code>GROUP BY</code> across{" "}
                  <code>orders</code>, <code>users</code> and <code>payments</code>: SQL’s strength.
                </>,
              ]}
            />
            <SubHeading>Product catalogue → MongoDB</SubHeading>
            <BulletList
              items={[
                <>
                  A laptop has <code>ram</code>, <code>cpu</code>, <code>screenSize</code>; a T-shirt has <code>size</code>,{" "}
                  <code>colour</code>, <code>fabric</code>. One MySQL table would need many nullable columns or extra tables per
                  category.
                </>,
                <>
                  A product page fetches one product as a whole (specs, images, a few top reviews) in a single document read. The
                  full review list, which grows without bound, lives in its own collection referencing the product.
                </>,
                <>New categories with new attributes can be added over time, without a schema migration.</>,
              ]}
            />
          </Section>

          <Section id="core-question" title="The core question">
            <Callout emphasis>
              When I read this data, do I read it as one self-contained blob, or do I need to slice and join across many related
              records?
            </Callout>
            <BulletList
              items={[
                <>Self-contained, variable-shaped → a document (MongoDB).</>,
                <>Needs strict cross-record consistency and relational querying → a table (MySQL).</>,
              ]}
            />
            <p>
              Many real systems use both: MySQL for orders, payments and users, MongoDB for the catalogue and content. That’s two
              databases to run, back up and keep consistent, so it pays off only when the second shape is a big part of the system;
              for a small variable-shaped corner, a <code>JSON</code> column is the cheaper answer.
            </p>
          </Section>

          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <Link href="/concepts/database-scaling/" className={link}>
                    Replication and sharding
                  </Link>
                  : what you reach for when one database, of either kind, isn’t enough.
                </>,
                <>
                  The{" "}
                  <Link href="/concepts/cap-theorem/" className={link}>
                    CAP theorem
                  </Link>
                  : the trade-off behind the consistency defaults of distributed stores.
                </>,
                <>
                  The{" "}
                  <Link href="/concepts/write-ahead-log/" className={link}>
                    write-ahead log
                  </Link>
                  : how either kind of database commits a write and survives a crash.
                </>,
                <>
                  <Link href="/concepts/blobs-and-large-objects/" className={link}>
                    BLOBs and large objects
                  </Link>
                  : where big files belong, whichever database holds the rows.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </ShapesProvider>
    </ConceptPage>
  );
}
