import type { Metadata } from "next";
import Link from "@/components/navigation-link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { Takeaways } from "@/components/concept/takeaways";
import { ShowMeTimers, TimersProvider } from "@/components/sims/scheduler/store";
import { TimersSim } from "@/components/sims/scheduler/timers-sim";
import { WheelStepper } from "@/components/sims/scheduler/wheel-stepper";
import { StickySim } from "@/components/viz/sticky-sim";
import type { Strategy } from "@/lib/sim/scheduler";
import { conceptMetadata } from "@/lib/metadata";
import { ALARM_ANALOGY, DECIDE_OPTIONS, DECIDE_ROWS, LOOP_CODE, PITFALLS, SCHEDULED_CODE, TAKEAWAYS, WHEEL_ANALOGY } from "./content";

const SLUG = "scheduler-internals";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ strategy, countIndex, children }: { strategy: Strategy; countIndex: number; children: React.ReactNode }) {
  return <ShowMeTimers action={{ type: "set", strategy, countIndex }}>{children}</ShowMeTimers>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function SchedulerPage() {
  return (
    <ConceptPage slug={SLUG}>
      <TimersProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“All of humanity’s problems stem from man’s inability to sit quietly in a room alone.”</p>
          <p className="mt-1 text-sm">Blaise Pascal</p>
          <p className="mt-2 text-sm italic text-pretty">A good scheduler solves exactly that: it sits still until the next deadline instead of busy-checking the clock.</p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <TimersSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="short-answer" title="Schedulers don’t poll">
              <p>
                The naive design (loop forever, check the clock, ask “is it time yet?”) burns CPU for nothing, since almost every check says
                “not yet”. That’s <strong>polling</strong>, and every real scheduler, from the OS kernel up to an app’s{" "}
                <code>@Scheduled</code> job, replaced it long ago with <strong>sleeping until the next deadline</strong>.
              </p>
              <Row>
                <Show strategy="poll" countIndex={0}>
                  Show me: polling 10 timers
                </Show>
                <Show strategy="heap" countIndex={0}>
                  Show me: a heap, 10 timers
                </Show>
              </Row>
            </Section>

            <Section id="mechanism" title="Sleep exactly until the next deadline">
              <Analogy items={ALARM_ANALOGY} />
              <p>
                Most in-process schedulers work this way: Java’s <code>ScheduledThreadPoolExecutor</code> (which Spring’s{" "}
                <code>@Scheduled</code> runs on), and JavaScript timers, which Node keeps in a min-heap in libuv.
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>1.</strong> Every task carries a <strong>next fire time</strong>, an absolute timestamp.
                  </>,
                  <>
                    <strong>2.</strong> Pending tasks sit in a <strong>min-heap</strong> ordered by it: the soonest is always at the root,
                    O(log n) to insert or remove.
                  </>,
                  <>
                    <strong>3.</strong> The worker thread peeks the earliest deadline and <strong>blocks</strong> for exactly{" "}
                    <code>deadline − now</code> (<code>Condition.awaitNanos</code> inside the executor’s delay queue).
                  </>,
                  <>
                    <strong>4.</strong> It wakes when the wait elapses, or early when a new task arrives with an earlier deadline.
                  </>,
                  <>
                    <strong>5.</strong> It runs what’s due, re-peeks, and sleeps again. Between deadlines, the CPU does no work at all.
                  </>,
                ]}
              />
              <CodeBlock language="text" caption="The loop, in pseudocode" code={LOOP_CODE} />
              <p>
                <strong>Which clock?</strong> Deadlines are measured on a <strong>monotonic</strong> clock (<code>System.nanoTime()</code>,{" "}
                <code>CLOCK_MONOTONIC</code>), never wall time, which can jump when NTP corrects it or a VM resumes. Wall time matters only
                when the schedule itself is written in it, as with cron.
              </p>
            </Section>

            <Section id="wheels" title="Millions of timers: timer wheels">
              <p>
                O(log n) is fine for thousands of tasks but strains with millions of short timers, like an idle timeout on every open
                socket, almost all cancelled before they fire. And <code>ScheduledThreadPoolExecutor</code> by default{" "}
                <strong>keeps a cancelled task in the heap until its delay elapses</strong>, so a million cancelled 30-second timeouts are
                a million dead objects for 30 seconds. A <strong>timer wheel</strong> makes insert, cancel and expire O(1).
              </p>
              <Analogy items={WHEEL_ANALOGY} />
              <Row>
                <Show strategy="heap" countIndex={3}>
                  Show me: a heap, a million timers
                </Show>
                <Show strategy="wheel" countIndex={3}>
                  Show me: a wheel, a million timers
                </Show>
              </Row>
              <WheelStepper />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Precision is one tick.</strong> Netty’s <code>HashedWheelTimer</code> defaults to a 100 ms tick and 512 buckets:
                    perfect for “close this if idle for 30 s”, useless for millisecond accuracy.
                  </>,
                  <>
                    <strong>Beyond one revolution,</strong> a timer needs a <strong>rounds</strong> counter (Netty’s hashed wheel: one lap
                    is 51.2 s) or <strong>hierarchical</strong> wheels, where a coarse wheel cascades timers into a finer one as they near,
                    like a clock’s hour and minute hands. Linux and Kafka use hierarchical wheels.
                  </>,
                  <>
                    <strong>A plain wheel ticks even when empty:</strong> Netty’s worker wakes every tick. Kafka’s request purgatory avoids
                    even that by putting only non-empty buckets into a <code>DelayQueue</code> (a heap) and sleeping until the next one.
                  </>,
                ]}
              />
            </Section>

            <Section id="kernel" title="The bottom layer: hardware timers" collapsible>
              <p>
                Even “sleep until the deadline” needs the OS to wake the thread at the right instant without polling itself. CPUs have a
                programmable timer (the APIC timer, TSC-deadline mode on x86) that fires a single interrupt at an arbitrary future instant.
                A <strong>tickless kernel</strong> (Linux’s <code>NO_HZ</code>, since 2.6.21 in 2007) finds the earliest deadline of every
                sleeping thread in the system and arms the hardware for exactly that.
              </p>
              <p>
                Older kernels used a fixed tick, an interrupt every 4–10 ms, and really did wake up to check: polling, which wasted power
                when nothing was due. Kernels still borrow the wheel’s trade: <strong>timer slack</strong>, 50 µs by default, lets nearby
                wake-ups merge into one interrupt.
              </p>
            </Section>

            <Section id="spring" title="Back to @Scheduled" collapsible>
              <p>
                Spring doesn’t test a cron expression every second. It computes the <strong>single next fire time</strong> once, schedules
                exactly there on the delay-queue executor, and computes the next one only after that run finishes. Two consequences:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Cron is wall-clock time, so daylight saving matters.</strong> A 2:30 job has no 2:30 on the night clocks spring
                    forward, and two in the autumn. Spring skips the missing time and doesn’t run twice, but other cron implementations
                    differ; pin the zone when the hour matters.
                  </>,
                  <>
                    <strong>Every instance runs it.</strong> With three replicas, the nightly job runs three times. Running it once needs a
                    database lock (ShedLock, or claiming a row as in{" "}
                    <Link href="/concepts/distributed-transactions/" className={link}>
                      distributed transactions
                    </Link>
                    ),{" "}
                    <Link href="/concepts/zookeeper/" className={link}>
                      leader election
                    </Link>
                    , or a dedicated scheduler service.
                  </>,
                ]}
              />
              <CodeBlock language="kotlin" code={SCHEDULED_CODE} />
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide which mechanism">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout emphasis>
              Default: a min-heap delay queue, which your language’s scheduler already is. Reach for a timer wheel when there are very many
              short, mostly cancelled timeouts and a tick of imprecision is fine; use a fixed tick only when the work happens every tick
              anyway.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <Link href="/concepts/zookeeper/" className={link}>
                    ZooKeeper and coordination
                  </Link>
                  : electing the one instance that runs a scheduled job.
                </>,
                <>
                  The{" "}
                  <Link href="/concepts/thundering-herd/" className={link}>
                    thundering herd
                  </Link>
                  : why many timers set to the same instant, like every cache entry expiring at :00, need jitter.
                </>,
                <>
                  <Link href="/concepts/websockets/" className={link}>
                    WebSockets
                  </Link>
                  : a server holding thousands of idle connections, each with a heartbeat timeout, is a timer wheel’s home ground.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </TimersProvider>
    </ConceptPage>
  );
}
