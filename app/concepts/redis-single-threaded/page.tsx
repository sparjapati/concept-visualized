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
import { Takeaways } from "@/components/concept/takeaways";
import { IoThreads } from "@/components/sims/redis-single-threaded/io-threads";
import { RaceSim } from "@/components/sims/redis-single-threaded/race-sim";
import { SlowCommand } from "@/components/sims/redis-single-threaded/slow-command";
import { RedisRaceProvider, ShowMeRedisRace } from "@/components/sims/redis-single-threaded/store";
import { StickySim } from "@/components/viz/sticky-sim";
import type { Race } from "@/lib/sim/redis-single-threaded";
import { conceptMetadata } from "@/lib/metadata";
import { CASHIER_ANALOGY, DECIDE_OPTIONS, DECIDE_ROWS, GET_SET_CODE, INCR_CODE, MULTI_CODE, PITFALLS, TAKEAWAYS, USE_CASES } from "./content";

const SLUG = "redis-single-threaded";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ race, children }: { race: Race; children: React.ReactNode }) {
  return <ShowMeRedisRace action={{ type: "setVariant", variant: race, play: true }}>{children}</ShowMeRedisRace>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function RedisSingleThreadedPage() {
  return (
    <ConceptPage slug={SLUG}>
      <RedisRaceProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“Concurrency is not parallelism.”</p>
          <p className="mt-1 text-sm">Rob Pike</p>
          <p className="mt-2 text-sm italic text-pretty">
            Redis serves thousands of clients concurrently on exactly one core: the clearest demonstration of the difference.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <RaceSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="how" title="How Redis works">
              <p>
                Redis is an in-memory key-value store. It keeps the entire dataset in RAM, which is why reads and writes take
                microseconds, compared with disk-backed databases like MySQL or MongoDB.
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Data structures, not just strings:</strong> values can be strings, hashes, lists, sets or sorted sets.
                    As a cache it’s usually the distributed layer among the{" "}
                    <Link href="/concepts/caching-fundamentals/" className={link}>
                      caching layers
                    </Link>
                    , and a hot key expiring under heavy traffic can set off a{" "}
                    <Link href="/concepts/thundering-herd/" className={link}>
                      thundering herd
                    </Link>{" "}
                    against the database it was protecting.
                  </>,
                  <>
                    <strong>Persistence is optional:</strong> Redis can snapshot to disk or log every write so data survives a
                    restart (
                    <Link href="/concepts/redis-persistence/" className={link}>
                      RDB vs AOF
                    </Link>
                    ), even though serving requests never touches the disk.
                  </>,
                  <>
                    <strong>Client-server:</strong> clients open a TCP connection and send commands (<code>GET</code>,{" "}
                    <code>SET</code>, <code>LPUSH</code>); Redis runs them and replies.
                  </>,
                ]}
              />
            </Section>

            <Section id="why-one-thread" title="Why it’s called single-threaded">
              <p>
                The part of Redis that reads and writes the data runs on a single thread, in an event loop: wait for any client’s
                request to be ready, run that command to completion, queue the reply, move on to the next. It’s a deliberate choice:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>No locks needed:</strong> only one thread touches the data, so two commands never run at the same moment
                    and no command ever sees another one half-done.
                  </>,
                  <>
                    <strong>Commands are atomic by default:</strong> <code>INCR counter</code> can’t be interrupted, because nothing
                    else runs until it finishes.
                  </>,
                  <>
                    <strong>CPU usually isn’t the bottleneck:</strong> the operations are hash lookups and list pushes on RAM. The
                    real limit is network I/O, waiting on clients, so one thread still delivers very high throughput.
                  </>,
                  <>
                    <strong>No context switching:</strong> threads fighting over shared memory would add synchronisation costs that
                    a single thread sidesteps entirely.
                  </>,
                ]}
              />
              <Analogy items={CASHIER_ANALOGY} />
            </Section>

            <Section id="incr" title="Why INCR is atomic, and GET then SET isn’t">
              <p>
                <code>INCR</code> bundles read, add one and write back into a single command that runs start to finish on the
                thread. Two clients calling it can’t interleave:
              </p>
              <CodeBlock language="text" code={INCR_CODE} />
              <p>Do the same from application code with a separate GET and SET, and the two round trips can interleave:</p>
              <CodeBlock language="text" code={GET_SET_CODE} />
              <Row>
                <Show race="get-set">Show me: GET then SET</Show>
                <Show race="incr">Show me: INCR</Show>
              </Row>
              <p>
                Both clients meant to add one (5 → 7), but the counter ends at 6. Each command was atomic on its own; the race is in
                the gap <em>between</em> them, while the client adds one in its own code and the other client’s commands run.
              </p>
              <Callout emphasis>Single-threading makes every command atomic, not every sequence of commands.</Callout>
            </Section>

            <Section id="several-commands" title="Making several commands atomic">
              <p>When no single command does what you need, there are two ways to make a group of commands atomic:</p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>
                      <code>MULTI</code> … <code>EXEC</code>:
                    </strong>{" "}
                    after <code>MULTI</code>, Redis queues each command instead of running it; <code>EXEC</code> runs the whole queue
                    back-to-back, with no other client’s command in between. The catch: a queued command replies{" "}
                    <code>QUEUED</code>, not its value, so a later command can’t use an earlier one’s result. Fine for an{" "}
                    <code>INCR</code> plus an <code>EXPIRE</code>; useless for GET then SET, because doing the GET before{" "}
                    <code>MULTI</code> still leaves the gap.
                  </>,
                  <>
                    <strong>
                      <code>WATCH</code> + <code>MULTI</code>/<code>EXEC</code>:
                    </strong>{" "}
                    optimistic locking. <code>WATCH counter</code> before the GET; if anyone else changes <code>counter</code> before
                    your <code>EXEC</code>, the <code>EXEC</code> aborts and you retry. Correct, but every conflict costs a retry.
                  </>,
                  <>
                    <strong>A Lua script</strong> (<code>EVAL</code>, or a Redis 7 function): it runs on the execution thread as
                    one unit, so it can read, decide and write with nothing else in between. No retries; the cost is that a slow
                    script blocks every other client.
                  </>,
                ]}
              />
              <CodeBlock language="text" code={MULTI_CODE} />
              <Row>
                <Show race="watch">Show me: WATCH, with a retry</Show>
                <Show race="lua">Show me: a Lua script</Show>
              </Row>
              <Callout tone="side">
                Neither rolls back. If a command inside <code>EXEC</code> fails at runtime (<code>INCR</code> on a non-number), the
                others still run; a Lua script that errors keeps the writes it already made. Atomic here means no other command
                interleaves, not all-or-nothing.
              </Callout>
            </Section>

            <Section id="io-threads" title="Not entirely single-threaded anymore">
              <p>
                Each request is two jobs. <strong>Network I/O</strong>: reading the bytes off the socket, parsing them into a
                command, and later writing the reply back. <strong>Execution</strong>: looking up the key in Redis’s hash table or
                list, reading or changing it, and producing the result.
              </p>
              <p>
                Since Redis 6 the first job can be spread across threads. It’s opt-in (the <code>io-threads</code> setting defaults
                to one thread, i.e. off), and execution always stays on one thread. So “single-threaded” describes{" "}
                <strong>the part that touches the data</strong>, not the whole process. If execution were multi-threaded, two
                threads could change the same key at once and Redis would need locks again.
              </p>
              <IoThreads />
              <p>
                Redis has also long had a few background threads for slow housekeeping that never touches live data: fsyncing the
                AOF, closing files, and freeing large values deleted with <code>UNLINK</code> or <code>FLUSHALL ASYNC</code>.
              </p>
            </Section>

            <Section id="slow-commands" title="The catch: one slow command blocks everyone">
              <p>
                The thread that makes every command atomic also means only one command runs at a time, <em>for everyone</em>. A
                command that takes 300 ms stalls every other client for 300 ms: their requests sit read and parsed, waiting. This
                head-of-line blocking is the most common way a healthy Redis suddenly shows latency spikes.
              </p>
              <SlowCommand />
              <p>The usual culprits are commands whose cost grows with the data:</p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>
                      <code>KEYS *</code>
                    </strong>{" "}
                    walks every key. Fine on a laptop with 100 keys; on an instance with millions it blocks for tens or hundreds of
                    milliseconds. Use <code>SCAN</code>: a cursor that walks a small batch per call, letting other commands run
                    between batches.
                  </>,
                  <>
                    <strong>Reading a whole big collection:</strong> <code>HGETALL</code>, <code>SMEMBERS</code> or{" "}
                    <code>LRANGE list 0 -1</code> on millions of elements. Use <code>HSCAN</code>/<code>SSCAN</code>/
                    <code>ZSCAN</code>, or read a bounded range.
                  </>,
                  <>
                    <strong>Deleting a huge key:</strong> <code>DEL</code> frees all that memory on the main thread.{" "}
                    <code>UNLINK</code> removes the key at once and frees the memory on a background thread.
                  </>,
                  <>
                    <strong>Long Lua scripts</strong> hold the thread for their whole run. Past <code>busy-reply-threshold</code> (5
                    s by default) Redis answers other clients with <code>BUSY</code> errors until the script is killed or finishes.
                  </>,
                ]}
              />
              <p>
                To find them, <code>SLOWLOG GET</code> lists recent commands that ran longer than{" "}
                <code>slowlog-log-slower-than</code> (10 ms by default). It counts execution time only, so the GETs stuck behind a{" "}
                <code>KEYS *</code> don’t appear in it; only the <code>KEYS *</code> does. Those waits show up in client-side{" "}
                <Link href="/concepts/latency-percentiles/" className={link}>
                  p99 latency
                </Link>{" "}
                instead.
              </p>
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide: one command, MULTI/EXEC, or Lua?">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="use-cases" title="Use cases beyond caching">
            <p>Redis is usually introduced as “just a cache”, but its data structures and speed make it useful for much more:</p>
            <DataTable columns={["Use", "Commands", "Why Redis fits"]} rows={USE_CASES} />
            <p>
              <strong>Why caching dominates in practice:</strong> most apps already have a source-of-truth database, and the cheapest
              win is putting Redis in front of slow, repeated reads. The other uses make Redis the primary store for that data, a
              bigger commitment (it now needs{" "}
              <Link href="/concepts/redis-persistence/" className={link}>
                persistence
              </Link>
              ), so teams reach for it there less often, even though Redis is fully capable.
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
                  <Link href="/concepts/rate-limiters/" className={link}>
                    Rate limiters
                  </Link>{" "}
                  are the classic Redis job: a fixed window is <code>INCR</code> + <code>EXPIRE</code>, and a token bucket is a
                  short Lua script.
                </>,
                <>
                  Redis Cluster splits keys over 16,384 fixed hash slots rather than a{" "}
                  <Link href="/concepts/consistent-hashing/" className={link}>
                    hash ring
                  </Link>
                  . A <code>MULTI</code>/<code>EXEC</code> or a script can only touch keys in one slot, which is what hash tags (
                  <code>{"{user42}"}:cart</code>, <code>{"{user42}"}:views</code>) are for.
                </>,
                <>
                  <Link href="/concepts/idempotency/" className={link}>
                    Idempotency
                  </Link>{" "}
                  keys are often kept in Redis with <code>SET key value NX EX</code>: the first request claims the key atomically,
                  and a retry finds it taken.
                </>,
                <>
                  How Redis keeps its data across a restart:{" "}
                  <Link href="/concepts/redis-persistence/" className={link}>
                    RDB snapshots and the AOF
                  </Link>
                  .
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </RedisRaceProvider>
    </ConceptPage>
  );
}
