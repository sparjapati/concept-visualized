/** Text and data for the BLOBs and large objects page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const ENVELOPE_ANALOGY: AnalogyItem[] = [
  { analogy: "a sealed envelope filed in a customer’s folder", stands_for: "a BLOB column in a row" },
  { analogy: "index cards find the folder by name or account number", stands_for: "the row’s ordinary indexed columns" },
  { analogy: "the clerk never opens the envelope, just hands it over whole", stands_for: "the database can’t index or search inside the bytes" },
  { analogy: "a bulky envelope is kept on a shelf, with a slip in the folder: “shelf 12, box 4”", stands_for: "off-row storage, with a pointer in the row" },
  { analogy: "every envelope still goes into the nightly photocopy and to every branch office", stands_for: "backups and replicas carry every byte" },
  { analogy: "or the folder holds only a courier tracking number", stands_for: "an object-storage key" },
  { analogy: "customers collect parcels at the depot with a time-limited slip, never queueing at the clerk", stands_for: "pre-signed URLs, bypassing your app and database" },
];

export const MEANINGS: DataTableRow[] = [
  row("sql", <strong key="k">SQL BLOB column</strong>, "A database type for uninterpreted bytes: this page’s main subject"),
  row("azure", <strong key="k">Azure Blob Storage</strong>, "An object storage service, Azure’s S3, where “blob” means a stored object with a key"),
  row("js", <strong key="k">JavaScript Blob</strong>, <>A browser File-API object for immutable raw data, used with <code>File</code>, <code>fetch</code> and <code>URL.createObjectURL</code></>),
  row("git", <strong key="k">Git blob</strong>, "Git’s object type holding a file’s contents, as opposed to trees and commits"),
];

export const ENGINES: DataTableRow[] = [
  row(
    "mysql",
    <strong key="k">MySQL / InnoDB</strong>,
    <>
      <code>TINYBLOB</code> 255 B, <code>BLOB</code> 64 KB, <code>MEDIUMBLOB</code> 16 MB, <code>LONGBLOB</code> 4 GB
    </>,
    <>
      When a row is too big for its page (about half of 16 KB), long values move whole to overflow pages, leaving a 20-byte pointer.{" "}
      <code>max_allowed_packet</code> caps a single value.
    </>,
  ),
  row(
    "postgres",
    <strong key="k">PostgreSQL</strong>,
    <>
      <code>bytea</code> up to 1 GB; Large Objects up to 4 TB
    </>,
    <>
      Past about 2 KB per row, <strong>TOAST</strong> compresses values and moves them to a side table. Large Objects are chunked
      in <code>pg_largeobject</code> and can be streamed and seeked.
    </>,
  ),
  row("oracle", <strong key="k">Oracle</strong>, <><code>BLOB</code>, <code>CLOB</code></>, <>The row holds a LOB locator; the bytes live in a LOB segment. SecureFiles adds dedup, compression and encryption.</>),
  row(
    "sqlserver",
    <strong key="k">SQL Server</strong>,
    <>
      <code>VARBINARY(MAX)</code> up to 2 GB
    </>,
    <>Off-row once the row passes about 8 KB; FILESTREAM keeps the bytes on NTFS while staying transactional.</>,
  ),
];

export const JDBC_CODE = `// JDBC: pass a stream rather than building one big ByteArray in your own code
conn.prepareStatement("INSERT INTO doc(id, body) VALUES (?, ?)").use { ps ->
    ps.setLong(1, id)
    ps.setBinaryStream(2, input, length)
    ps.executeUpdate()
}

conn.prepareStatement("SELECT body FROM doc WHERE id = ?").use { ps ->
    ps.setLong(1, id)
    ps.executeQuery().use { rs ->
        if (rs.next()) rs.getBinaryStream("body").use { it.copyTo(out) }
    }
}`;

export const JPA_CODE = `@Entity
class Document(
    @Id val id: Long,

    @Lob @Basic(fetch = FetchType.LAZY)   // LAZY on a basic field needs bytecode enhancement
    var body: ByteArray,                  // ByteArray → BLOB;  String → CLOB/TEXT

    @Lob var streamed: java.sql.Blob,     // locator-based, for streaming where the driver supports it
)`;

export const UPLOAD_CODE = `// Step 1: record the upload, then hand back a short-lived URL (AWS SDK for Java v2)
fun startUpload(userId: Long, fileName: String, size: Long, contentType: String): UploadTicket {
    val key = "uploads/$userId/\${UUID.randomUUID()}"
    val id = photos.insert(userId, key, fileName, size, contentType, status = Status.PENDING)
    val url = presigner.presignPutObject { req ->
        req.signatureDuration(Duration.ofMinutes(15))
            .putObjectRequest { it.bucket(BUCKET).key(key).contentType(contentType) }
    }.url()
    return UploadTicket(id, url)
}

// Step 3: confirm the object really is there and matches before trusting it
fun completeUpload(id: Long) {
    val photo = photos.find(id)
    val head = s3.headObject { it.bucket(BUCKET).key(photo.key) }   // throws NoSuchKeyException if absent
    require(head.contentLength() == photo.size) { "size mismatch" }
    photos.markReady(id)
}`;

export const FAILURES: DataTableRow[] = [
  row("abandoned", "Asks for a URL, never uploads", <>A <code>PENDING</code> row, no object</>, <>The sweeper deletes <code>PENDING</code> rows older than, say, 24 hours</>),
  row("unconfirmed", "Uploads, never says “done”", <>A <code>PENDING</code> row and an object</>, <>The sweeper, or the storage’s “object created” event, checks the object and marks the row <code>READY</code></>),
  row("expired", "Uploads after the URL expired", "Nothing: storage answers 403", "The client asks for a new URL"),
  row("oversized", "Uploads something other than it declared", "An object that doesn’t match its row", <>Step 3’s <code>HEAD</code> rejects it and the object is deleted; a pre-signed POST policy (<code>content-length-range</code>) refuses it up front</>),
  row("multipart", "Abandons a multipart upload halfway", "Invisible parts you still pay for", "A bucket lifecycle rule that aborts incomplete multipart uploads after a few days"),
  row("orphan", "Row deleted but not the object, or the reverse", "An orphan in one system", "Delete the row first, then the object; a periodic reconciliation lists objects with no row"),
];

export const BLOB = "Lean BLOB";
export const OBJECT = "Lean object storage";
export const DECIDE_OPTIONS = [BLOB, OBJECT];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "How big are the values?",
    answers: { [BLOB]: "Small: up to tens or low hundreds of KB", [OBJECT]: "Large or unbounded" },
    examples: { [BLOB]: "A user’s signature image, a generated PDF receipt, a QR code", [OBJECT]: "Video uploads, MRI scans, ML training data" },
  },
  {
    question: "Must the bytes commit atomically with the row?",
    answers: { [BLOB]: "Yes: one transaction, one rollback", [OBJECT]: "No: eventual consistency with an orphan-cleanup job is fine" },
    examples: { [BLOB]: "A signed consent document that must never exist without its record", [OBJECT]: "A profile photo upload; a stray object is harmless" },
  },
  {
    question: "Do clients need to download it directly, at scale?",
    answers: { [BLOB]: "No: a trickle of traffic through your app is fine", [OBJECT]: "Yes: pre-signed URLs and a CDN take it off your servers" },
    examples: { [BLOB]: "An internal admin tool serving a few files a day", [OBJECT]: "Product images served worldwide" },
  },
  {
    question: "How much do backup size and restore time matter?",
    answers: { [BLOB]: "Little: the dataset stays small", [OBJECT]: "A lot: the bytes would dwarf the real data" },
    examples: { [BLOB]: "A small dataset where one system to back up is simpler", [OBJECT]: "A 4 TB media library that would make database restores take hours" },
  },
  {
    question: "Are writes frequent enough to load the WAL and replicas?",
    answers: { [BLOB]: "No: a trickle of small values", [OBJECT]: "Yes: the bytes would dominate replication traffic" },
    examples: { [BLOB]: "A few hundred receipts a day", [OBJECT]: "A chat app where users post thousands of photos a minute" },
  },
  {
    question: "Do you need streaming or range reads (seek, resume, partial)?",
    answers: { [BLOB]: "No: values are read whole", [OBJECT]: "Yes: HTTP Range, multipart and resumable uploads are native" },
    examples: { [BLOB]: "Reading a 50 KB thumbnail in one go", [OBJECT]: "Seeking in a video; resuming a failed 2 GB upload" },
  },
  {
    question: "What are your ops constraints?",
    answers: { [BLOB]: "Few moving parts: one system to secure, back up and monitor", [OBJECT]: "You can run bucket policies, lifecycle rules, credentials and cleanup" },
    examples: { [BLOB]: "A small internal app with no cloud storage available", [OBJECT]: "Anything already running in AWS, GCP or Azure" },
  },
];

export const TAKEAWAYS = [
  <>
    <strong>A BLOB is bytes the database stores but never interprets:</strong> no charset, no structure, nothing to index inside.
    CLOB/TEXT is the character equivalent.
  </>,
  <>
    <strong>Large values live off-row</strong> (overflow pages, TOAST, LOB segments), so queries that skip the column stay cheap and{" "}
    <code>SELECT *</code> quietly gets expensive.
  </>,
  <>
    <strong>The bytes are still the database’s:</strong> buffer-pool memory, WAL and replication traffic, backup size and restore
    time, and connections held while downloads trickle out.
  </>,
  <>
    <strong>
      <code>ByteArray</code> pulls the whole value into heap,
    </strong>{" "}
    and many drivers buffer it even behind <code>getBinaryStream</code>; a <code>Blob</code> locator dies with its transaction.
  </>,
  <>
    <strong>Don’t store serialized objects in a BLOB:</strong> use <code>JSON</code>/<code>JSONB</code> for structured data, and keep
    BLOBs for genuinely opaque bytes.
  </>,
  <>
    <strong>Default: metadata rows in the database, bytes in object storage,</strong> with pre-signed URLs, a{" "}
    <code>PENDING</code> → <code>READY</code> upload that verifies the object, and a sweeper for what failed clients leave behind.
  </>,
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Saving the full URL in the row instead of the storage key",
    consequence:
      "A pre-signed URL expires (S3 allows at most 7 days, and less when signed with temporary credentials), and a public URL bakes in a bucket or CDN hostname you may change. Store the key; build the URL when you read the row.",
  },
  {
    mistake: "Using the uploader’s filename as the object key",
    consequence:
      "Two users uploading photo.jpg write to the same key, and the second silently replaces the first. Generate the key (a UUID under a per-owner prefix) and keep the original filename as a column for display.",
  },
  {
    mistake: "Serving uploads from your own domain with the type the client declared",
    consequence:
      "An “image” that is really HTML or SVG with a script runs as your site: stored cross-site scripting. Serve user files from a separate domain, set the Content-Type yourself after checking the bytes, and send Content-Disposition: attachment for anything you don’t render.",
  },
  {
    mistake: "Deleting the row and forgetting the object",
    consequence:
      "Orphaned objects keep costing storage and keep personal data you promised to delete. Mark the row deleted, delete the object, then the row, with a sweeper retrying failures, the same pattern as the two-phase upload above.",
  },
  {
    mistake: "Making the bucket public so images load",
    consequence:
      "Every object becomes readable by anyone who learns or guesses its key, including files that were meant to be private. Keep the bucket private and serve through a CDN that alone may read it, or hand out short-lived pre-signed GET links.",
  },
];
