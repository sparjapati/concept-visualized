/** Text and data for the contention and locking page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({
  key,
  cells,
});

const No = ({ children = "possible" }: { children?: React.ReactNode }) => <span className="text-flow-failure">{children}</span>;
const Yes = ({ children = "prevented" }: { children?: React.ReactNode }) => <span className="text-flow-success">{children}</span>;

export const BOX_OFFICE_ANALOGY: AnalogyItem[] = [
  {
    analogy: "Two clerks at a box office share one card that says how many seats are left",
    stands_for: "two transactions and one row, shows.seats",
  },
  {
    analogy: "Each glances at the card (“1 left”), turns to sell a ticket, then writes “0” on the card",
    stands_for: "read, decide in application code, write back the computed value: the lost update",
  },
  {
    analogy: "Rule one: you may only change the card by crossing out one mark if there is a mark to cross out, in a single stroke",
    stands_for: "the atomic UPDATE … SET seats = seats - 1 WHERE seats > 0",
  },
  {
    analogy: "Rule two: you take the card into your hand before reading it, and the other clerk waits until you put it down",
    stands_for: "SELECT … FOR UPDATE: an exclusive row lock held until COMMIT",
  },
  {
    analogy:
      "Rule three: the card has an edition number; you may only write on it if the number is still the one you read, and you write a new number",
    stands_for: "optimistic locking with a version column; a changed number means retry",
  },
  {
    analogy:
      "Rule four: a supervisor watches both clerks and tears up one clerk’s sale if the two together couldn’t have happened one after the other",
    stands_for: "SERIALIZABLE isolation: the database aborts one transaction with a serialization failure",
  },
  {
    analogy:
      "On release day, a queue forms outside and people are let in a few at a time; whoever picks a seat has it held for ten minutes while they pay",
    stands_for: "a virtual waiting room and seat reservations with expiry",
  },
];

export const NAIVE_SQL = `-- Buyer code, run by every request (default isolation level)
BEGIN;
SELECT seats FROM shows WHERE id = 7;          -- returns 1
-- application: if (seats > 0) { newSeats = seats - 1 }
UPDATE shows SET seats = 0 WHERE id = 7;       -- the value the app computed
INSERT INTO bookings (show_id, user_id) VALUES (7, 'u-123');
COMMIT;`;

export const NAIVE_TIMELINE: DataTableRow[] = [
  row("1", "1", <code key="a">SELECT seats … → 1</code>, ""),
  row("2", "2", "", <code key="b">SELECT seats … → 1</code>),
  row("3", "3", <code key="a">UPDATE … SET seats = 0</code>, ""),
  row(
    "4",
    "4",
    "",
    <span key="b">
      <code>UPDATE … SET seats = 0</code>: waits for A’s row lock
    </span>,
  ),
  row(
    "5",
    "5",
    <code key="a">COMMIT</code>,
    <span key="b">
      lock granted; the WHERE (<code>id = 7</code>) still matches, so it writes 0 again
    </span>,
  ),
  row(
    "6",
    "6",
    "",
    <span key="b">
      <code>COMMIT</code>: two bookings, seats = 0, one decrement lost
    </span>,
  ),
];

export const ATOMIC_SQL = `BEGIN;
UPDATE shows
   SET seats = seats - 1
 WHERE id = 7 AND seats > 0;    -- "UPDATE 1": you got a seat; "UPDATE 0": sold out
-- only if 1 row was updated:
INSERT INTO bookings (show_id, user_id) VALUES (7, 'u-123');
COMMIT;`;

export const CHECK_SQL = `-- A safety net, not the mechanism: the database refuses to go below zero.
ALTER TABLE shows ADD CONSTRAINT seats_not_negative CHECK (seats >= 0);`;

export const ATOMIC_KOTLIN = `interface ShowRepository : JpaRepository<Show, Long> {
    @Modifying
    @Query("update Show s set s.seats = s.seats - 1 where s.id = :id and s.seats > 0")
    fun takeSeat(id: Long): Int   // rows updated: 1 = got a seat, 0 = sold out
}

@Transactional
fun book(showId: Long, userId: String): Boolean {
    if (shows.takeSeat(showId) == 0) return false
    bookings.save(Booking(showId = showId, userId = userId))
    return true
}`;

export const FOR_UPDATE_SQL = `BEGIN;
SELECT seats FROM shows WHERE id = 7 FOR UPDATE;   -- waits if another transaction holds the row
-- application: check seats, price, the user's limit, anything
UPDATE shows SET seats = seats - 1 WHERE id = 7;
INSERT INTO bookings (show_id, user_id) VALUES (7, 'u-123');
COMMIT;                                            -- the lock is released here`;

export const FOR_UPDATE_KOTLIN = `interface ShowRepository : JpaRepository<Show, Long> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from Show s where s.id = :id")
    fun findForUpdate(id: Long): Show?
}

@Transactional
fun book(showId: Long, userId: String): Boolean {
    val show = shows.findForUpdate(showId) ?: error("no show $showId")  // row locked until commit
    if (show.seats == 0) return false
    show.seats -= 1                      // flushed as an UPDATE before commit
    bookings.save(Booking(showId = showId, userId = userId))
    return true
}`;

export const LOCK_WAIT_ROWS: DataTableRow[] = [
  row(
    "wait",
    "How long a blocked statement waits",
    <span key="pg">
      <code>lock_timeout</code>, default <code>0</code>: forever. When set, the statement is aborted.
    </span>,
    <span key="my">
      <code>innodb_lock_wait_timeout</code>, default 50 s, then <code>ERROR 1205</code>. Only the statement is rolled back unless the server
      runs with <code>--innodb-rollback-on-timeout</code>.
    </span>,
  ),
  row(
    "deadlock",
    "Deadlock detection",
    <span key="pg">
      Checks after waiting <code>deadlock_timeout</code> (default 1 s), then aborts one transaction with SQLSTATE <code>40P01</code>. Which
      one is “difficult to predict”.
    </span>,
    <span key="my">
      On by default (<code>innodb_deadlock_detect</code>); rolls back a victim at once with <code>ERROR 1213</code>, preferring the
      transaction that changed fewer rows.
    </span>,
  ),
  row(
    "nowait",
    "Don’t wait at all",
    <span key="pg">
      <code>FOR UPDATE NOWAIT</code> errors at once (SQLSTATE <code>55P03</code>
      ); <code>SKIP LOCKED</code> leaves locked rows out
    </span>,
    <span key="my">
      Same two options on locking reads, <code>NOWAIT</code> and <code>SKIP LOCKED</code>
    </span>,
  ),
];

export const DEADLOCK_SQL = `-- Transaction 1                         -- Transaction 2
UPDATE shows SET seats = seats - 1       UPDATE shows SET seats = seats - 1
 WHERE id = 7;                            WHERE id = 8;
UPDATE shows SET seats = seats - 1       UPDATE shows SET seats = seats - 1
 WHERE id = 8;   -- waits for T2          WHERE id = 7;   -- waits for T1: deadlock

-- Fix: touch rows in one global order, e.g. lock them all first, sorted by id
SELECT id FROM shows WHERE id IN (7, 8) ORDER BY id FOR UPDATE;`;

export const OPTIMISTIC_SQL = `-- 1. Read, with no lock
SELECT seats, version FROM shows WHERE id = 7;     -- seats = 1, version = 41

-- 2. Write only if nobody changed the row since
UPDATE shows
   SET seats = 0, version = 42
 WHERE id = 7 AND version = 41;
-- "UPDATE 1": you won.  "UPDATE 0": someone else changed it first:
-- roll back, read again, decide again.`;

export const OPTIMISTIC_KOTLIN = `@Entity
class Show(
    @Id val id: Long,
    var seats: Int,
) {
    // Hibernate adds "and version = ?" to every UPDATE of this entity and writes the next value.
    @Version
    var version: Long = 0
}

fun book(showId: Long, userId: String): Boolean {
    repeat(3) {                                        // retry the whole transaction, never inside it
        try {
            return transactionTemplate.execute {
                val show = shows.findById(showId).orElseThrow()
                if (show.seats == 0) return@execute false
                show.seats -= 1
                bookings.save(Booking(showId = showId, userId = userId))
                true
            }!!
        } catch (e: OptimisticLockingFailureException) {
            // someone else changed the row first: loop, read again, decide again
        }
    }
    throw SeatsBusyException(showId)                   // tell the user to try again
}`;

export const ANOMALIES: Term[] = [
  {
    term: "Dirty read (P1)",
    detail: "You read a value another transaction wrote but hasn’t committed. If it rolls back, you acted on data that never existed.",
  },
  {
    term: "Non-repeatable read (P2)",
    detail: "You read a row twice in one transaction and get different values, because someone committed a change in between.",
  },
  {
    term: "Phantom (P3)",
    detail: "You run the same search twice and a row appears or disappears, because someone inserted or deleted a match in between.",
  },
  {
    term: "Lost update (P4)",
    detail:
      "Two transactions read the same value and both write back a result computed from it; the second write erases the first. The sim’s naive buyers.",
  },
  {
    term: "Write skew (A5B)",
    detail:
      "Two transactions read an overlapping set of rows, each checks a rule, and each writes a different row. Each write is fine alone; together they break the rule (101 bookings for 100 places).",
  },
];

export const STANDARD_ROWS: DataTableRow[] = [
  row("ru", "READ UNCOMMITTED", <No key="a" />, <No key="b" />, <No key="c" />),
  row("rc", "READ COMMITTED", <Yes key="a" />, <No key="b" />, <No key="c" />),
  row("rr", "REPEATABLE READ", <Yes key="a" />, <Yes key="b" />, <No key="c" />),
  row("s", "SERIALIZABLE", <Yes key="a" />, <Yes key="b" />, <Yes key="c" />),
];

export const ENGINE_ROWS: DataTableRow[] = [
  row(
    "pg-rc",
    <span key="l">
      PostgreSQL READ COMMITTED <span className="text-muted-foreground">(default; READ UNCOMMITTED behaves the same)</span>
    </span>,
    <Yes key="a" />,
    <No key="b" />,
    <No key="c" />,
    <No key="d" />,
    <No key="e" />,
  ),
  row(
    "pg-rr",
    <span key="l">
      PostgreSQL REPEATABLE READ <span className="text-muted-foreground">(snapshot isolation)</span>
    </span>,
    <Yes key="a" />,
    <Yes key="b" />,
    <Yes key="c">prevented (beyond the standard)</Yes>,
    <Yes key="d">prevented: the second writer gets 40001</Yes>,
    <No key="e" />,
  ),
  row(
    "pg-s",
    <span key="l">
      PostgreSQL SERIALIZABLE <span className="text-muted-foreground">(SSI)</span>
    </span>,
    <Yes key="a" />,
    <Yes key="b" />,
    <Yes key="c" />,
    <Yes key="d">prevented (40001)</Yes>,
    <Yes key="e">prevented (40001)</Yes>,
  ),
  row("my-ru", "InnoDB READ UNCOMMITTED", <No key="a" />, <No key="b" />, <No key="c" />, <No key="d" />, <No key="e" />),
  row("my-rc", "InnoDB READ COMMITTED", <Yes key="a" />, <No key="b" />, <No key="c" />, <No key="d" />, <No key="e" />),
  row(
    "my-rr",
    <span key="l">
      InnoDB REPEATABLE READ <span className="text-muted-foreground">(default)</span>
    </span>,
    <Yes key="a" />,
    <Yes key="b">prevented for plain reads</Yes>,
    <Yes key="c">plain reads: snapshot; locking reads: next-key locks</Yes>,
    <No key="d">possible: no error, the UPDATE overwrites</No>,
    <No key="e" />,
  ),
  row(
    "my-s",
    <span key="l">
      InnoDB SERIALIZABLE <span className="text-muted-foreground">(plain SELECT becomes FOR SHARE)</span>
    </span>,
    <Yes key="a" />,
    <Yes key="b" />,
    <Yes key="c" />,
    <Yes key="d">prevented, by locks: waits and deadlocks</Yes>,
    <Yes key="e">prevented, by locks: waits and deadlocks</Yes>,
  ),
];

export const ANATOMY_NOTE =
  "In the sim, PostgreSQL’s Serializable button behaves exactly as REPEATABLE READ would: for one row, the 40001 comes from the snapshot rule (you may not update a row changed after your snapshot), not from SSI’s dependency tracking. The two levels part ways on write skew, below.";

export const MVCC_STEPS: FlowStep[] = [
  { label: "v1: seats = 1", detail: "committed", tone: "success" },
  {
    label: "v2: seats = 0",
    detail: "written by A, not committed",
    tone: "primary",
  },
  {
    label: "Readers",
    detail: "still see v1, without waiting",
    tone: "neutral",
  },
  { label: "Writer B", detail: "waits for A’s row lock", tone: "side" },
];

export const WRITE_SKEW_SQL = `-- General admission: no seat numbers, capacity 100, one row per booking.
BEGIN ISOLATION LEVEL REPEATABLE READ;
SELECT count(*) FROM bookings WHERE show_id = 7;   -- 99: one place left
INSERT INTO bookings (show_id, user_id) VALUES (7, 'u-123');
COMMIT;`;

export const WRITE_SKEW_ROWS: DataTableRow[] = [
  row("1", "1", <code key="a">SELECT count(*) … → 99</code>, ""),
  row("2", "2", "", <code key="b">SELECT count(*) … → 99</code>),
  row("3", "3", <code key="a">{"INSERT … ('u-1')"}</code>, ""),
  row("4", "4", "", <code key="b">{"INSERT … ('u-2')"}</code>),
  row("5", "5", <code key="a">COMMIT</code>, ""),
  row(
    "6",
    "6",
    "",
    <span key="b">
      REPEATABLE READ: <code>COMMIT</code> succeeds, 101 bookings. SERIALIZABLE: B gets “could not serialize access due to read/write
      dependencies among transactions”, here or at an earlier statement
    </span>,
  ),
];

export const RETRY_KOTLIN = `// Retry the complete transaction: the reads, the decision and the writes.
fun <T> retryOnConflict(maxAttempts: Int = 3, work: () -> T): T {
    var attempt = 1
    while (true) {
        try {
            return work()
        } catch (e: ConcurrencyFailureException) {     // 40001, 40P01, 1213, optimistic lock failures
            if (attempt >= maxAttempts) throw e
            Thread.sleep(Random.nextLong(10L * (1 shl attempt)))   // backoff with jitter
            attempt++
        }
    }
}

val booked = retryOnConflict {
    transactionTemplate.execute { bookSeat(showId = 7, userId = "u-123") }   // SERIALIZABLE template
}`;

export const SSI_PRACTICE: React.ReactNode[] = [
  <>
    Every serializable transaction can fail with <code>40001</code>, on any statement or at <code>COMMIT</code>, so all of them go through a
    retry wrapper, not only the ones you expect to conflict.
  </>,
  <>
    Declare read-only transactions <code>READ ONLY</code>; a long report can use <code>SERIALIZABLE READ ONLY DEFERRABLE</code>, which waits
    for a safe snapshot and then can’t fail.
  </>,
  <>
    Keep transactions short, and index the columns you search: a sequential scan takes a predicate lock on the whole table, which makes
    false conflicts more likely.
  </>,
  <>Once you rely on SERIALIZABLE, drop the explicit FOR UPDATE / FOR SHARE locks you no longer need.</>,
];

export const RESERVATION_SQL = `-- One row per seat. Holding a seat is an atomic conditional update on that row.
UPDATE seats
   SET status = 'HELD', held_by = 'u-123', hold_expires_at = now() + interval '10 minutes'
 WHERE show_id = 7 AND seat_no = 'F12'
   AND (status = 'FREE' OR (status = 'HELD' AND hold_expires_at < now()));
-- "UPDATE 1": it's yours for ten minutes. "UPDATE 0": someone else has it.

-- After payment succeeds (same conditional shape, so an expired hold can't be confirmed):
UPDATE seats SET status = 'SOLD'
 WHERE show_id = 7 AND seat_no = 'F12' AND status = 'HELD' AND held_by = 'u-123'
   AND hold_expires_at > now();`;

export const SHARDED_SQL = `-- Split one hot counter into 16 rows; each buyer decrements a random shard that has stock.
UPDATE stock_shards
   SET remaining = remaining - 1
 WHERE sku = 'SKU-42' AND shard = 11 AND remaining > 0;
-- "UPDATE 0": that shard is empty: try another one. Total stock = SUM(remaining).`;

export const HOT_ROW_STEPS: FlowStep[] = [
  { label: "Waiting room", detail: "admits N users a minute", tone: "neutral" },
  {
    label: "Hold a seat",
    detail: "atomic UPDATE, 10-minute expiry",
    tone: "primary",
  },
  { label: "Pay", detail: "outside the transaction", tone: "side" },
  { label: "Confirm", detail: "conditional UPDATE → SOLD", tone: "success" },
];

export const INTERVIEW_ROWS: DataTableRow[] = [
  row(
    "tickets",
    "Ticketmaster / movie seats",
    "One row per seat; hold with an atomic conditional UPDATE and an expiry; confirm after payment; a waiting room in front for big on-sales",
    "Users need minutes to pay, so no database lock can span that; the hold is data, not a lock",
  ),
  row(
    "flash",
    "Flash sale, 1,000 units, 1M users",
    "Gate traffic (waiting room, rate limit), then an atomic decrement, on a sharded counter or in Redis, with the order written asynchronously",
    "One counter row serialises every buyer; the gate keeps the queue outside the database",
  ),
  row(
    "wallet",
    "Wallet balance / bank transfer",
    "Atomic UPDATE … WHERE balance >= :amount, or FOR UPDATE on both accounts in id order",
    "Money must never go negative or double-spend; locking in a fixed order prevents deadlocks",
  ),
  row(
    "edit",
    "Two people edit the same document or profile",
    "Optimistic locking: a version in the form, HTTP If-Match / ETag, 409 or 412 on conflict",
    "Edits rarely collide and a human can merge, so no lock is held while someone types",
  ),
  row(
    "oncall",
    "“At least one doctor must stay on call”",
    "SERIALIZABLE, or lock the parent row (the shift) FOR UPDATE",
    "A rule across several rows: write skew, which row locks on the rows you write don’t catch",
  ),
  row(
    "likes",
    "Like counter on a viral post",
    "Don’t lock: increment atomically, shard the counter, or count asynchronously from events",
    "Exactness can lag; contention on one row is the real problem",
  ),
];

const ATOMIC = "Atomic conditional UPDATE";
const PESS = "Pessimistic lock (FOR UPDATE)";
const OPT = "Optimistic version check";
const SER = "SERIALIZABLE isolation";
const RES = "Reservation / queue";

export const DECIDE_OPTIONS = [ATOMIC, PESS, OPT, SER, RES];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Can the whole check-and-change be one statement on one row?",
    answers: {
      [ATOMIC]: "Yes: the condition fits in a WHERE clause",
      [PESS]: "No: you need to read, compute in code, then write",
      [OPT]: "No, and you’d rather not hold a lock while computing",
      [SER]: "No: the rule spans rows or queries",
      [RES]: "No: the decision includes a human or an external call",
    },
    examples: {
      [ATOMIC]: "Decrement stock if stock > 0",
      [PESS]: "Transfer money: read both balances, apply fees, write both",
      [OPT]: "Update a product’s price and description from an admin form",
      [SER]: "Allow a booking only if the room has no overlapping booking",
      [RES]: "Pick a seat on a map, then pay with a card",
    },
  },
  {
    question: "How contended is the row?",
    answers: {
      [ATOMIC]: "Any level: one short lock per statement",
      [PESS]: "Moderate: waiters queue but nobody wastes work",
      [OPT]: "Low: conflicts are rare, so retries are rare",
      [SER]: "Low to moderate: aborts grow with overlap",
      [RES]: "Very high: a flash crowd on a few items",
    },
    examples: {
      [ATOMIC]: "A popular product’s stock during a sale",
      [PESS]: "A shared team budget a few people spend from",
      [OPT]: "A user editing their own profile",
      [SER]: "Scheduling rules checked a few times a minute",
      [RES]: "A stadium concert going on sale at 10:00",
    },
  },
  {
    question: "How long is the transaction?",
    answers: {
      [ATOMIC]: "Milliseconds",
      [PESS]: "Short, with no network calls or user input inside",
      [OPT]: "Can be long: nothing is held between read and write",
      [SER]: "Short; long ones are likelier to abort",
      [RES]: "Minutes, but only as data (a hold with an expiry), never as a lock",
    },
    examples: {
      [ATOMIC]: "Claim a coupon code",
      [PESS]: "Assign the next invoice number",
      [OPT]: "A form open for ten minutes before Save",
      [SER]: "Move a shift between two nurses",
      [RES]: "A ten-minute checkout timer on a ticket",
    },
  },
  {
    question: "Are retries acceptable?",
    answers: {
      [ATOMIC]: "Not needed: 0 rows means “no”",
      [PESS]: "Only for deadlocks and timeouts",
      [OPT]: "Yes: a conflict means re-read and retry, or ask the user",
      [SER]: "Yes: every transaction must be retryable",
      [RES]: "Not needed: a lost hold is a normal “seat taken”",
    },
    examples: {
      [ATOMIC]: "“Sorry, sold out”",
      [PESS]: "A batch job retries after a 40P01",
      [OPT]: "A wiki shows “someone else edited this page”",
      [SER]: "A booking service wraps every transaction in a retry loop",
      [RES]: "“This seat was just taken, pick another”",
    },
  },
  {
    question: "Is there a rule across several rows?",
    answers: {
      [ATOMIC]: "No: one row only",
      [PESS]: "Yes, if you lock a parent row that stands for the rule",
      [OPT]: "Only the versioned rows are protected",
      [SER]: "Yes: SSI catches write skew for you",
      [RES]: "Per item: each seat row is its own rule",
    },
    examples: {
      [ATOMIC]: "Stock of one SKU",
      [PESS]: "Lock the show row before counting its bookings",
      [OPT]: "A version on an order covers its lines only if every change bumps the order",
      [SER]: "At least one doctor on call",
      [RES]: "Seat F12 is free, held or sold",
    },
  },
  {
    question: "Does a user hold something while deciding?",
    answers: {
      [ATOMIC]: "No",
      [PESS]: "Never: a lock across user think-time blocks everyone",
      [OPT]: "Yes, safely: the version travels with the form",
      [SER]: "No",
      [RES]: "Yes: that is what the hold is for",
    },
    examples: {
      [ATOMIC]: "One-click “buy now” for a digital item",
      [PESS]: "(anti-pattern) locking a seat while the payment page loads",
      [OPT]: "An ETag sent back with If-Match on PUT",
      [SER]: "An API call that books in one request",
      [RES]: "Airline seat selection during check-in",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Reading a value, deciding in code, and writing the computed value back",
    consequence:
      "The lost update. Wrapping it in @Transactional doesn’t help at PostgreSQL’s or MySQL’s default level; it passes every single-user test and fails under load.",
  },
  {
    mistake: "Assuming REPEATABLE READ means the same thing everywhere",
    consequence:
      "In PostgreSQL it stops the lost update with a 40001 error; in InnoDB the UPDATE silently overwrites. Neither stops write skew.",
  },
  {
    mistake: "Not checking how many rows an UPDATE changed",
    consequence:
      "The atomic and optimistic patterns signal “no” with 0 rows, not an error. Ignore the count and you confirm bookings that never happened.",
  },
  {
    mistake: "Retrying inside the failed transaction",
    consequence:
      "After a 40001, a deadlock or an OptimisticLockException the transaction is already doomed (JPA marks it rollback-only). Retry the whole transaction, reads included, from outside.",
  },
  {
    mistake: "Holding a row lock across a network call or user input",
    consequence:
      "Everyone else queues for as long as the payment gateway or the user takes, and PostgreSQL’s default lock_timeout of 0 means they wait forever.",
  },
  {
    mistake: "Locking rows in a different order in different code paths",
    consequence: "Deadlocks. Lock in one global order (sort by id), or lock one parent row.",
  },
  {
    mistake: "Retrying without a limit or backoff",
    consequence:
      "Under a flash crowd, optimistic retries multiply the load on the very row that is hot. Cap attempts, add jitter, and tell the user.",
  },
  {
    mistake: "Using row locks across services or machines",
    consequence:
      "A database lock only coordinates transactions in that database. Work across several stores needs a different tool (a distributed lock with fencing, or a saga).",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  "Contention bugs come from a gap between reading a value and writing a result based on it. Every fix closes that gap: in one statement, with a lock, with a version check, or by having the database abort one side.",
  "Prefer one atomic conditional UPDATE and check the row count. It is the fastest correct answer whenever the rule fits in a WHERE clause.",
  "Pessimistic locks (SELECT … FOR UPDATE) make others wait; optimistic versions make losers retry. Pick by contention: high favours waiting, low favours retrying.",
  "Isolation levels differ by engine: PostgreSQL defaults to READ COMMITTED and its REPEATABLE READ is snapshot isolation; InnoDB defaults to REPEATABLE READ and lets a read-then-write lose an update.",
  "Write skew (a rule across rows) slips past row locks and snapshot isolation. Use SERIALIZABLE, or lock one row that stands for the rule.",
  "Anything that can abort (40001, deadlocks, version conflicts) needs a bounded retry of the whole transaction, with backoff.",
  "When one row is too hot for any lock, change the shape: holds with expiry, sharded counters, a queue with one writer, and a waiting room in front.",
];
