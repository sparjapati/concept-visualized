/** Text and data for the Redis single-threaded page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const CASHIER_ANALOGY: AnalogyItem[] = [
  { analogy: "a shop with a single cashier", stands_for: "the execution thread" },
  { analogy: "at one till", stands_for: "the dataset" },
  { analogy: "customers queue up", stands_for: "clients’ requests" },
  { analogy: "the cashier serves exactly one at a time, start to finish", stands_for: "one command at a time" },
  { analogy: "so two cashiers never grab the same till at once", stands_for: "no locks needed" },
  { analogy: "and no sale is ever half-rung when the next begins", stands_for: "each command is atomic" },
  { analogy: "the sales are quick, so one cashier keeps a long queue moving", stands_for: "in-memory operations: high throughput on one core" },
  { analogy: "helpers can bag items and count out change in parallel", stands_for: "Redis 6 I/O threads reading requests and writing replies" },
  { analogy: "but only the cashier rings anything up", stands_for: "execution stays single-threaded" },
  { analogy: "a customer who asks the cashier to count every item in the stockroom holds up everyone behind them", stands_for: "KEYS *: head-of-line blocking" },
  { analogy: "the fix: count one shelf per visit, and rejoin the queue", stands_for: "SCAN" },
  {
    analogy: "a customer who checks the price, walks off to fetch cash and comes back can lose the last item to someone served in between",
    stands_for: "GET, compute in the app, then SET: the lost update",
  },
];

export const INCR_CODE = `Client A: INCR counter   → Redis reads 5, adds 1, writes 6, returns 6: one command
Client B: INCR counter   → Redis reads 6, adds 1, writes 7, returns 7: one command`;

export const GET_SET_CODE = `Client A: GET counter        → 5
Client B: GET counter        → 5   (before A's write happens)
Client A: SET counter 6      → OK
Client B: SET counter 6      → OK  (overwrites A's increment: one increment lost)`;

export const MULTI_CODE = `# WATCH: read, then a transaction that aborts if the key changed underneath
WATCH counter
GET counter                 → 5
MULTI
SET counter 6               → QUEUED
EXEC                        → nil if another client changed counter since WATCH (retry), else OK

# Lua: read, decide and write in one atomic step
EVAL "local v = tonumber(redis.call('GET', KEYS[1]) or '0')
      if v > 0 then return redis.call('DECR', KEYS[1]) end
      return -1" 1 stock:sku42`;

export const USE_CASES: DataTableRow[] = [
  row("sessions", "Session storage", <code key="c">SET / GET / EXPIRE</code>, "Login and cart state outside the app servers, so any server behind the load balancer can read it: no sticky sessions."),
  row(
    "rate",
    "Rate limiting",
    <code key="c">INCR + EXPIRE</code>,
    "A per-user counter per time window, counted atomically. Wrap the pair in MULTI/EXEC or a script, so a crash between them can’t leave a counter that never expires.",
  ),
  row("leaderboards", "Leaderboards", <code key="c">ZADD / ZREVRANGE</code>, "A sorted set keeps members ordered by score, so the top N is one command with no sorting in the app."),
  row(
    "pubsub",
    "Pub/Sub",
    <code key="c">PUBLISH / SUBSCRIBE</code>,
    "Instant fan-out for chat notifications and live updates. Fire-and-forget: a subscriber that’s disconnected misses the message (Streams keep them).",
  ),
  row(
    "locks",
    "Distributed locks",
    <code key="c">SET key token NX EX 10</code>,
    "Set-if-absent with an expiry, in one atomic command: only one server runs the nightly job. Release it only if the token is still yours, with a small script. Redlock is the separate multi-node algorithm built on this.",
  ),
  row("queues", "Job queues", <code key="c">LPUSH / BRPOP</code>, "A list as a simple queue, with a blocking pop for workers: lighter than RabbitMQ or Kafka for background jobs."),
  row(
    "analytics",
    "Counters and analytics",
    <code key="c">INCR, PFADD / PFCOUNT</code>,
    "View and like counts, and unique visitors with HyperLogLog (an approximate count in a few KB): no repeated COUNT DISTINCT on SQL.",
  ),
  row("geo", "Geospatial", <code key="c">GEOADD / GEOSEARCH</code>, "Store coordinates and ask for everything within X km: nearby drivers or restaurants."),
];

export const ONE = "One built-in command";
export const MULTI = "MULTI/EXEC (+ WATCH if it reads)";
export const LUA = "Lua script";
export const DECIDE_OPTIONS = [ONE, MULTI, LUA];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Does a built-in command already do the whole thing?",
    answers: { [ONE]: "Yes: use it, atomic for free", [MULTI]: "No: it takes several commands", [LUA]: "No: several commands, with logic between them" },
    examples: {
      [ONE]: "A page-view counter with INCR; a lock with SET lock:job token NX EX 10",
      [MULTI]: "Bump a counter and set its expiry",
      [LUA]: "Release a lock only if it still holds your token",
    },
  },
  {
    question: "Does a later step need an earlier step’s result?",
    answers: {
      [ONE]: "Nothing to read back",
      [MULTI]: "No for plain MULTI; yes with WATCH, reading before MULTI and retrying on conflict",
      [LUA]: "Yes: read, decide and write inside the script",
    },
    examples: {
      [ONE]: "HINCRBY cart:42 sku7 1 to bump a quantity",
      [MULTI]: "MULTI; INCR rate:user42; EXPIRE rate:user42 60; EXEC, so a crash between them can’t leave a counter that never expires",
      [LUA]: "“Decrement stock only if it’s above zero” for a flash sale",
    },
  },
  {
    question: "How contended are the keys?",
    answers: { [ONE]: "Doesn’t matter", [MULTI]: "Low: each conflict under WATCH is a retry", [LUA]: "High is fine: no retries" },
    examples: {
      [ONE]: "A global counter hit by every request",
      [MULTI]: "One user’s profile JSON, which rarely has two writers at once",
      [LUA]: "Thousands of buyers decrementing the same item’s stock in one second",
    },
  },
  {
    question: "How much work runs while everyone else waits?",
    answers: { [ONE]: "One command’s worth", [MULTI]: "The queued commands, back-to-back", [LUA]: "The whole script, so keep it short (no loops over big collections)" },
    examples: {
      [ONE]: "ZADD leaderboard 980 player7",
      [MULTI]: "Moving a job between two lists plus a status update",
      [LUA]: "A token-bucket rate limiter: a handful of reads and writes",
    },
  },
];

export const TAKEAWAYS = [
  <>
    <strong>One thread touches the data:</strong> commands run one at a time, start to finish, so Redis needs no locks and every
    single command is atomic.
  </>,
  <>
    <strong>Atomic commands, not atomic sequences:</strong> <code>GET</code> then <code>SET</code> from the app loses updates;{" "}
    <code>INCR</code> doesn’t, because the read-add-write happens inside one command.
  </>,
  <>
    <strong>For several commands:</strong> plain <code>MULTI</code>/<code>EXEC</code> when no step needs another’s result,{" "}
    <code>WATCH</code> when it does and contention is low, a short Lua script when it’s high. Neither rolls back.
  </>,
  <>
    <strong>The price of one thread:</strong> one slow command stalls every client. Use <code>SCAN</code>, not{" "}
    <code>KEYS *</code>; <code>UNLINK</code>, not <code>DEL</code>, on huge keys; and find offenders with <code>SLOWLOG</code>.
  </>,
  <>
    <strong>Not entirely single-threaded:</strong> since Redis 6, opt-in I/O threads read requests and write replies in parallel;
    execution stays on one thread.
  </>,
  <>
    <strong>More than a cache:</strong> sessions, rate limits, leaderboards, locks, queues, counters and geo all fall out of its data
    structures; caching dominates because it’s the cheapest one to adopt.
  </>,
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Sending MULTI, WATCH and EXEC over a connection pool one command at a time",
    consequence:
      "A transaction belongs to one connection, so if the pool hands each command a different connection, EXEC runs on a connection that never saw MULTI or WATCH. Run the whole block on one connection: in Spring Data Redis, inside a SessionCallback.",
  },
  {
    mistake: "Moving multi-key code to Redis Cluster unchanged",
    consequence:
      "Keys are spread over 16,384 hash slots, and a multi-key command, transaction or script whose keys sit in different slots fails with CROSSSLOT. Put keys that change together in one slot with a hash tag (user:{42}:cart, user:{42}:views), and pass every key a script touches in KEYS so the client can route it.",
  },
  {
    mistake: "Sending a hundred commands as a hundred round trips",
    consequence:
      "Each command is fast, but each round trip costs network latency, so a loop of GETs spends almost all its time waiting. Use MGET/MSET or a pipeline, which sends many commands before reading the replies.",
  },
  {
    mistake: "Opening a new connection for every request",
    consequence:
      "Each connect adds a TCP (and often TLS) handshake before the command, and thousands of short-lived clients cost Redis memory and file descriptors. Reuse connections from a pool, or one multiplexed connection as Lettuce does.",
  },
  {
    mistake: "Letting one key take most of the traffic",
    consequence:
      "A single hot key lives in one slot on one primary and is served by that node’s one thread, so adding cluster nodes doesn’t spread its writes. Split it into several keys (counter:1 to counter:8, summed on read), or cache it briefly in the application if it is read-hot.",
  },
];
