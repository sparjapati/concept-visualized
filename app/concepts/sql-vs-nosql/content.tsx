/** Text and data for the SQL vs NoSQL page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const OFFICE_ANALOGY: AnalogyItem[] = [
  { analogy: "an office of ledgers", stands_for: "tables" },
  { analogy: "each with fixed printed columns", stands_for: "an enforced schema" },
  { analogy: "each fact written once, in one ledger", stands_for: "normalization" },
  { analogy: "ledgers point to each other by number: “customer #42”", stands_for: "foreign keys" },
  { analogy: "telling one customer’s story means pulling several ledgers and matching numbers", stands_for: "a JOIN" },
  { analogy: "a clerk updates three ledgers as one all-or-nothing entry", stands_for: "a multi-table ACID transaction" },
  { analogy: "or: a filing cabinet with one folder per customer, holding everything about them", stands_for: "a document" },
  { analogy: "each folder free to hold different forms", stands_for: "a flexible schema" },
  { analogy: "grab one folder and you have the whole story", stands_for: "one read, no join" },
  { analogy: "but a fact copied into many folders must be corrected in each", stands_for: "duplication" },
  { analogy: "a report across every customer means opening every folder", stands_for: "a scan or aggregation pipeline" },
  { analogy: "and a folder that keeps growing eventually won’t close", stands_for: "the 16 MB document limit" },
];

export const TABLE_EXAMPLE = `users table
| id | name | city   |
|----|------|--------|
| 1  | Asha | Mumbai |`;

export const DOC_EXAMPLE = `{
  "_id": 1,
  "name": "Asha",
  "address": { "city": "Mumbai", "pincode": "400001" },
  "orders": [
    { "item": "Book", "price": 300 },
    { "item": "Pen", "price": 20 }
  ]
}`;

export const DIFFERENCES: DataTableRow[] = [
  row("structure", "Structure", "Flat: one scalar per column (a JSON column is the deliberate exception)", "Nested objects and arrays, arbitrarily deep"),
  row("schema", "Schema", "Fixed for the whole table; a new field is an ALTER TABLE", "Per document; optional $jsonSchema validation"),
  row("relationships", "Relationships", "Own table plus a foreign key, reassembled with JOIN", "Embedded in the parent, or referenced and joined with $lookup"),
  row("atomicity", "Atomic unit", "A transaction across any rows and tables", "One document always; multi-document transactions since 4.0, at a cost"),
  row("scaling", "Scaling writes", "One primary; sharding is bolted on (Vitess, app-level, distributed SQL)", "Sharding built in"),
];

export const MYSQL = "Lean MySQL";
export const MONGO = "Lean MongoDB";
export const DECIDE_OPTIONS = [MYSQL, MONGO];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Does every record have basically the same fields?",
    answers: { [MYSQL]: "Yes", [MONGO]: "No: fields vary a lot per record" },
    examples: {
      [MYSQL]: "Every order has order_id, user_id, amount, status, created_at",
      [MONGO]: "A laptop has ram, cpu, screenSize; a T-shirt has size, colour, fabric",
    },
  },
  {
    question: "Do you need all-or-nothing changes across several entities?",
    answers: { [MYSQL]: "Yes, routinely", [MONGO]: "Rarely: most changes touch one entity" },
    examples: {
      [MYSQL]: "A bank transfer: debit one account, credit another, write a ledger row, all or none",
      [MONGO]: "Updating one user’s profile and preferences, which live in one document, so the write is already atomic",
    },
  },
  {
    question: "Will you often query across entities (joins, aggregates, ad-hoc reports)?",
    answers: { [MYSQL]: "Yes", [MONGO]: "No: mostly fetch one entity at a time by its key" },
    examples: {
      [MYSQL]: "“Revenue per city per month” for finance, plus whatever they ask next quarter",
      [MONGO]: "A product page loads one product by its ID; nobody reports across the catalogue’s specs",
    },
  },
  {
    question: "Is the data many-to-many, with entities shared between records?",
    answers: { [MYSQL]: "Yes", [MONGO]: "No: mostly parent → children, owned by the parent" },
    examples: {
      [MYSQL]: "Students and courses; a product referenced by thousands of orders, carts and wishlists",
      [MONGO]: "A blog post with its own tags and a handful of edit-history entries",
    },
  },
  {
    question: "Will the schema change often as the product evolves?",
    answers: { [MYSQL]: "No: stable, and worth enforcing", [MONGO]: "Yes: new attributes appear per record" },
    examples: {
      [MYSQL]: "Payment records whose shape is fixed by regulation and accounting",
      [MONGO]: "A catalogue that adds a new category with new attributes every month",
    },
  },
  {
    question: "Do you need to scale writes across many servers?",
    answers: { [MYSQL]: "Harder: sharding is bolted on", [MONGO]: "Easier: sharding is built in" },
    examples: {
      [MYSQL]: "A ledger that fits on one large primary with read replicas",
      [MONGO]: "An IoT platform writing millions of sensor readings a minute, sharded by device ID",
    },
  },
];

export const EMBED = "Lean embed";
export const REFERENCE = "Lean reference";
export const EMBED_OPTIONS = [EMBED, REFERENCE];

export const EMBED_ROWS: DecisionRow[] = [
  {
    question: "How many children can one parent have?",
    answers: { [EMBED]: "A few, with a known upper bound", [REFERENCE]: "Unbounded: it grows with time or activity" },
    examples: { [EMBED]: "A user’s 1–3 shipping addresses", [REFERENCE]: "A user’s order history; a product’s reviews" },
  },
  {
    question: "Are the children read together with the parent?",
    answers: { [EMBED]: "Almost always", [REFERENCE]: "Often on their own, or paged" },
    examples: { [EMBED]: "A blog post’s tags, shown with the post every time", [REFERENCE]: "Reviews loaded ten at a time below the product" },
  },
  {
    question: "Is the child shared by several parents?",
    answers: { [EMBED]: "No: the parent owns it", [REFERENCE]: "Yes: many parents point at it" },
    examples: { [EMBED]: "A line item inside one order", [REFERENCE]: "A product appearing in thousands of orders, carts and wishlists" },
  },
  {
    question: "Does the child change independently and often?",
    answers: { [EMBED]: "No, or it changes with the parent", [REFERENCE]: "Yes, on its own schedule" },
    examples: { [EMBED]: "An order’s delivery address, frozen once shipped", [REFERENCE]: "A product’s stock level, updated on every sale" },
  },
];

export const TAKEAWAYS = [
  <>
    <strong>Same field → value pairs, different shape:</strong> a row is flat and shares its table’s schema; a document nests, and
    each can have its own fields.
  </>,
  <>
    <strong>Start from the access pattern:</strong> read as one self-contained blob → document; slice, join and change across
    entities → tables.
  </>,
  <>
    <strong>Neither side is absolute:</strong> MongoDB has multi-document transactions (costlier than its single-document
    writes), and MySQL has JSON columns for the odd variable-shaped corner.
  </>,
  <>
    <strong>“Schemaless” moves the schema into your code:</strong> every reader must cope with every shape a document was ever
    written in.
  </>,
  <>
    <strong>Embed what’s bounded and owned; reference what’s unbounded or shared.</strong> An embedded history grows every read
    and eventually hits the 16 MB cap.
  </>,
  <>
    <strong>Using both is common, and has a cost:</strong> two databases to run and keep consistent, worth it only when the second
    shape is a big part of the system.
  </>,
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Porting the table design straight into MongoDB",
    consequence:
      "One collection per table, linked by ids and stitched back together with $lookup on every read, gives you joins that are slower and harder to write than SQL’s, with none of the foreign keys. Model documents around how each screen or API reads the data; if every read needs joins, the data is relational.",
  },
  {
    mistake: "Sharding a MongoDB collection on an always-increasing key",
    consequence:
      "With a timestamp or ObjectId as the ranged shard key, every new document lands in the chunk at the top of the range, so one shard takes all the inserts while the rest idle. Use a hashed shard key, or a compound key that starts with a well-spread field.",
  },
  {
    mistake: "Putting fields you filter and join on into a JSON column",
    consequence:
      "Inside JSON there are no foreign keys, no column types and no NOT NULL, and each filter needs its own generated column to be indexed. Keep queried, related fields as real columns; use JSON for the variable attributes you mostly read whole.",
  },
  {
    mistake: "Storing money as a floating-point number",
    consequence:
      "0.1 + 0.2 isn’t 0.3 in binary floating point, so totals drift by fractions of a cent. Numbers in JSON documents usually arrive as doubles. Use DECIMAL in SQL, Decimal128 in MongoDB (its docs recommend it for monetary data), or integer minor units such as cents.",
  },
];
