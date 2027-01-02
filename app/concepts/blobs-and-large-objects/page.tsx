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
import { PlacementSim } from "@/components/sims/blob-storage/placement-sim";
import { BlobProvider, ShowMeBlob } from "@/components/sims/blob-storage/store";
import { UploadFlow } from "@/components/sims/blob-storage/upload-flow";
import { StickySim } from "@/components/viz/sticky-sim";
import type { Op, Place } from "@/lib/sim/blob-storage";
import { conceptMetadata } from "@/lib/metadata";
import {
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  ENGINES,
  ENVELOPE_ANALOGY,
  FAILURES,
  JDBC_CODE,
  JPA_CODE,
  MEANINGS,
  PITFALLS,
  TAKEAWAYS,
  UPLOAD_CODE,
} from "./content";

const SLUG = "blobs-and-large-objects";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ place, op, children }: { place: Place; op: Op; children: React.ReactNode }) {
  return <ShowMeBlob action={{ type: "set", place, op }}>{children}</ShowMeBlob>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function BlobsPage() {
  return (
    <ConceptPage slug={SLUG}>
      <BlobProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“Data is a precious thing and will last longer than the systems themselves.”</p>
          <p className="mt-1 text-sm">Tim Berners-Lee</p>
          <p className="mt-2 text-sm italic text-pretty">
            Which is why “where do the bytes live” outlives the app that decided it: a LOB segment or a storage key is a commitment
            you’ll still be honouring years later.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <PlacementSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="what-it-is" title="What a BLOB is">
              <p>
                <strong>BLOB</strong> stands for <strong>Binary Large OBject</strong>: a column holding raw bytes the database doesn’t
                interpret. No character set, no structure, nothing to index or query inside. The database stores it, replicates it,
                backs it up, and hands it back byte for byte.
              </p>
              <p>
                Its sibling, <strong>CLOB</strong> (or <code>TEXT</code>), is the same idea for characters, so it does carry a
                character set and can take part in text search. <strong>BLOB for bytes</strong> (images, PDFs, ciphertext),{" "}
                <strong>CLOB/TEXT for characters</strong> (long descriptions, HTML).
              </p>
              <Analogy items={ENVELOPE_ANALOGY} />
              <p>
                The sim is a photo-sharing app with 100,000 photos of 2 MB each, kept either as a BLOB column in the{" "}
                <code>photos</code> table or in object storage with only a key in the row. Each operation shows every leg the bytes
                travel, and how much of it lands on your app and database.
              </p>
              <Row>
                <Show place="row" op="list">
                  Show me: a list page over BLOBs
                </Show>
                <Show place="object" op="list">
                  Show me: the same with keys
                </Show>
              </Row>
            </Section>

            <Section id="four-meanings" title="The word means four different things">
              <DataTable columns={["Usage", "What it is"]} rows={MEANINGS} />
              <p>All four share one idea: an opaque bag of bytes, identified from outside, never interpreted by whatever stores it.</p>
            </Section>

            <Section id="how-stored" title="How databases store them">
              <p>
                Rows live in fixed-size pages, and a multi-megabyte value would wreck page density, so large values usually{" "}
                <strong>aren’t stored inline</strong>. The row keeps a pointer; the bytes live elsewhere.
              </p>
              <DataTable columns={["Database", "Types", "Where large values go"]} rows={ENGINES} />
              <p>
                Because of that pointer, <strong>a query that doesn’t select the column doesn’t read the bytes</strong>.{" "}
                <code>SELECT id, title</code> stays cheap; <code>SELECT *</code>, or an ORM loading the whole entity, chases every
                pointer and drags the bytes along.
              </p>
            </Section>

            <Section id="costs" title="What big BLOBs cost the database">
              <p>Off-row storage keeps pages dense, but the bytes are still the database’s, and they’re paid for in several places:</p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Every read that touches the column.</strong> A list page needing 20 titles reads 40 MB through{" "}
                    <code>SELECT *</code>.
                  </>,
                  <>
                    <strong>The buffer pool.</strong> Blob pages compete with your hot index and row pages for the same memory; a
                    few big reads can evict what every other query needed.
                  </>,
                  <>
                    <strong>The write-ahead log and every replica.</strong> A 2 MB insert is written to the log and shipped to each
                    replica, so a burst of uploads becomes replication lag for everyone.
                  </>,
                  <>
                    <strong>Backups and restores.</strong> Every full backup copies every photo again, and restore time is your
                    recovery time.
                  </>,
                  <>
                    <strong>Serving them.</strong> A download holds a database connection or app memory while a slow phone
                    receives it; a few hundred at once can drain the connection pool.
                  </>,
                  <>
                    <strong>Memory in your app.</strong> Drivers often buffer whole values, so concurrent large reads multiply into
                    heap pressure.
                  </>,
                ]}
              />
              <Row>
                <Show place="row" op="upload">
                  Show me: an upload, as a BLOB
                </Show>
                <Show place="row" op="download">
                  Show me: 1,000 views
                </Show>
                <Show place="row" op="backup">
                  Show me: the nightly backup
                </Show>
              </Row>
              <p>
                None of this matters at small sizes. A 2006 Microsoft Research study, “To BLOB or Not To BLOB” (Sears, van Ingen and
                Gray), comparing SQL Server with a filesystem, found objects under about <strong>256 KB</strong> were better kept in
                the database and objects over about <strong>1 MB</strong> better kept outside it, with the range between depending on
                the workload. Hardware has changed since; the shape of the answer hasn’t.
              </p>
              <Row>
                <Show place="object" op="download">
                  Show me: views from a CDN
                </Show>
                <Show place="object" op="backup">
                  Show me: backing up keys
                </Show>
              </Row>
            </Section>

            <Section id="kotlin" title="Reading and writing them from Kotlin" collapsible>
              <CodeBlock language="kotlin" caption="JDBC" code={JDBC_CODE} />
              <CodeBlock language="kotlin" caption="JPA" code={JPA_CODE} />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>
                      <code>ByteArray</code> loads the entire value into heap.
                    </strong>{" "}
                    A 200 MB document in a 512 MB container is an out-of-memory error.
                  </>,
                  <>
                    <strong>
                      <code>@Basic(fetch = LAZY)</code> is only a hint
                    </strong>{" "}
                    without bytecode enhancement, so entities silently drag their blobs into memory on every load.
                  </>,
                  <>
                    <strong>“Streaming” depends on the driver.</strong> <code>getBinaryStream</code> keeps the value out of your own
                    arrays, but pgjdbc reads a whole <code>bytea</code> into memory anyway (only Postgres Large Objects truly
                    stream), and MySQL Connector/J buffers the entire result set unless you turn on streaming results.
                  </>,
                  <>
                    <strong>
                      A <code>Blob</code> locator lives only as long as its transaction,
                    </strong>{" "}
                    so reading it afterwards throws.
                  </>,
                  <>
                    <strong>Hibernate’s default mapping differs per dialect:</strong> <code>bytea</code> vs <code>oid</code> on
                    Postgres has caused many migrations.
                  </>,
                ]}
              />
            </Section>

            <Section id="serialized" title="A serialized object in a BLOB: think twice" collapsible>
              <p>
                The classic reason Java developers meet BLOBs: run an object through <code>ObjectOutputStream</code> and store the
                bytes. It works, and it’s almost always the wrong long-term choice:
              </p>
              <BulletList
                items={[
                  <>It’s opaque to SQL: no filtering, aggregating or indexing; every question means loading and deserializing rows.</>,
                  <>It couples stored data to class definitions: rename a field and years-old rows become unreadable.</>,
                  <>No other tool can read it: no BI query, no database console, no other language.</>,
                  <>Deserializing rows someone else wrote is a remote-code-execution risk.</>,
                ]}
              />
              <p>
                For structured data, use a <code>JSON</code>/<code>JSONB</code> column: the same flexibility, and the database can
                index and query inside it. Keep BLOBs for bytes that really are opaque: images, PDFs, archives, ciphertext.
              </p>
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide: BLOB or object storage?">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <p className="max-w-3xl">
            If you need to <strong>query inside</strong> the content, it isn’t a BLOB question at all: text belongs in{" "}
            <code>TEXT</code> with full-text search, structured data in <code>JSON</code>/<code>JSONB</code>. For a file you need to
            filter on, extract what matters at upload time (a photo’s dimensions, a PDF’s page count) into ordinary columns.
          </p>
          <div className="max-w-3xl">
            <Callout emphasis>
              The default: metadata in the database (owner, filename, type, size, checksum, status), bytes in object storage,
              referenced by key. Keep bytes in the database only when they’re small and must commit with the row.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="upload-flow" title="The default in practice: a two-phase upload">
            <p>
              The client uploads straight to storage with a <strong>pre-signed URL</strong>: a time-limited URL your app signs, so the
              bytes never touch your servers. Because the row and the object live in two systems, a{" "}
              <strong>two-phase upload</strong> gets close enough to atomic:
            </p>
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <strong>1. Phone → app:</strong> “I want to upload <code>cat.jpg</code>, 2 MB.” The app inserts a row as{" "}
                  <code>PENDING</code> and returns a PUT URL for its key, valid for about 15 minutes.
                </>,
                <>
                  <strong>2. Phone → storage:</strong> PUT the bytes to the signed URL. Your app sees none of this traffic.
                </>,
                <>
                  <strong>3. Phone → app:</strong> “done.” The app doesn’t trust the client: it <code>HEAD</code>s the object,
                  checks the size (and checksum, if required) against the row, then marks it <code>READY</code>. A storage “object
                  created” event can do the same without waiting for the client.
                </>,
                <>
                  <strong>4. Readers</strong> see only <code>READY</code> rows, and get a CDN or pre-signed GET link.
                </>,
              ]}
            />
            <Row>
              <Show place="object" op="upload">
                Show me: the upload in the sim
              </Show>
            </Row>
            <CodeBlock language="kotlin" caption="Steps 1 and 3" code={UPLOAD_CODE} />
            <SubHeading>When the client doesn’t follow through</SubHeading>
            <UploadFlow />
            <DataTable columns={["The client…", "What’s left behind", "Cleanup"]} rows={FAILURES} />
            <p>
              This is a small{" "}
              <Link href="/concepts/saga-pattern/" className={link}>
                saga
              </Link>
              : a forward step in each system, and a sweeper as the compensation. The repair steps must be{" "}
              <Link href="/concepts/idempotency/" className={link}>
                idempotent
              </Link>
              , since the sweeper and a storage event may both try to mark the same row <code>READY</code>.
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
                  <Link href="/concepts/sql-vs-nosql/" className={link}>
                    SQL vs NoSQL
                  </Link>
                  : the neighbouring decision about where structured data belongs, and why big embedded fields hurt.
                </>,
                <>
                  The{" "}
                  <Link href="/concepts/write-ahead-log/" className={link}>
                    write-ahead log
                  </Link>
                  : why every blob byte is written twice and shipped to every replica.
                </>,
                <>
                  <Link href="/concepts/caching-fundamentals/" className={link}>
                    Caching
                  </Link>
                  : a CDN in front of object storage removes most read traffic.
                </>,
                <>
                  <Link href="/concepts/database-scaling/" className={link}>
                    Replication and sharding
                  </Link>
                  : moving big columns off the primary often removes the pressure that looked like a sharding problem.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </BlobProvider>
    </ConceptPage>
  );
}
