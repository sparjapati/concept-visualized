import type { DecisionRow } from "@/components/concept/decision-table";

export const FORMATS = [
  ["Database sequence", "Usually 64 bits", "One allocator hands out distinct numbers", "Allocation can precede commit by any amount"],
  ["Snowflake variant", "63 payload bits", "Unique combination of millisecond, worker and counter", "Worker number breaks ties across workers"],
  ["UUIDv4", "128 bits", "122 random bits after version and variant", "No time information"],
  ["UUIDv7", "128 bits", "48-bit Unix millisecond plus up to 74 random bits", "Time prefix, optional sub-millisecond or counter fields"],
  ["ULID", "128 bits", "48-bit Unix millisecond plus 80 bits of randomness", "26 Base32 characters, optional monotonic generation"],
].map(cells => ({ key: cells[0], cells }));

export const DECISIONS: DecisionRow[] = [
  {
    question: "Where can writers coordinate?",
    answers: {
      Sequence: "Every writer can reach the same allocator.",
      Snowflake: "Workers can acquire distinct slots before issuing locally.",
      UUIDv4: "Independent writers need no shared allocator.",
      "UUIDv7 / ULID": "Writers have local clocks and independent randomness.",
    },
    examples: {
      Sequence: "A booking app inserts into one PostgreSQL primary.",
      Snowflake: "An event pipeline assigns a slot to each producer.",
      UUIDv4: "Field devices create inspection reports offline.",
      "UUIDv7 / ULID": "Regional services later merge their audit records.",
    },
  },
  {
    question: "What does the storage or API require?",
    answers: {
      Sequence: "Compact numeric keys with simple allocation.",
      Snowflake: "Compact time-prefixed keys across many writers.",
      UUIDv4: "An identifier without an embedded timestamp.",
      "UUIDv7 / ULID": "Time locality with room for 128 bits.",
    },
    examples: {
      Sequence: "A small inventory system uses integer foreign keys.",
      Snowflake: "A message store has an existing BIGINT schema.",
      UUIDv4: "A public attachment URL should omit creation time.",
      "UUIDv7 / ULID": "A timeline stores native UUIDs or fixed-width sortable text.",
    },
  },
];

export const PITFALLS = [
  { mistake: "Reusing a worker slot after a restart", consequence: "If the previous owner issued IDs at this timestamp, resetting the counter can reproduce one. Fence the old owner and wait past its last issued time or restore durable state." },
  { mistake: "Passing a 64-bit ID through a JavaScript number", consequence: "Above the safe integer range two distinct keys can round to the same value. Send decimal strings in JSON and use BigInt for arithmetic." },
  { mistake: "Using the largest ID as a commit watermark", consequence: "A slower transaction can commit a smaller ID after you advance the cursor. Use a change log ordered by commit for reliable ingestion." },
  { mistake: "Treating the ID as an access check", consequence: "Predictable keys can be enumerated and random ones can leak. Authorize every access." },
];

export const TAKEAWAYS = [
  "A sequence coordinates through an allocator. Snowflake moves coordination to worker assignment and clock handling.",
  "A random ID relies on independent entropy. Time-prefixed formats also group writes by millisecond.",
  "Uniqueness, creation order and commit order are separate requirements.",
  "Test the busiest millisecond, clock rollback, worker replacement and serialization before shipping.",
];
