import type { Metadata } from "next";
import Link from "next/link";
import { ConceptLink } from "@/components/concept/concept-link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { ProsCons } from "@/components/concept/pros-cons";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { MemoryLayout } from "@/components/sims/java-threads/memory-layout";
import { ShowMeThreads, ThreadsProvider } from "@/components/sims/java-threads/store";
import { ThreadsSim } from "@/components/sims/java-threads/threads-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { ScenarioId } from "@/lib/sim/java-threads";
import {
  BUILDER_CODE,
  DEADLOCK_EXCERPT,
  DECIDE_DAEMON_OPTIONS,
  DECIDE_DAEMON_ROWS,
  DECIDE_THREAD_OPTIONS,
  DECIDE_THREAD_ROWS,
  DUMP_COMMANDS,
  DUMP_EXCERPT,
  JOIN_CODE,
  KOTLIN_THREAD_CODE,
  OFFICE_ANALOGY,
  PITFALLS,
  SOCKET_EXCERPT,
  SPIN_CODE,
  STACK_ROWS,
  START_RUN_CODE,
  STATE_TERMS,
  TAKEAWAYS,
  TRANSITION_ROWS,
  WAIT_NOTIFY_CODE,
} from "./content";

const SLUG = "java-threads";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

function Show({ id, children }: { id: ScenarioId; children: React.ReactNode }) {
  return <ShowMeThreads action={{ type: "scenario", id }}>{children}</ShowMeThreads>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

function To({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <ConceptLink slug={slug} className={link}>
      {children}
    </ConceptLink>
  );
}

export default function JavaThreadsPage() {
  return (
    <ConceptPage slug={SLUG}>
      <ThreadsProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <ThreadsSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="why-threads" title="Before threads: one process per job">
              <p>
                The{" "}
                <To slug="java-multithreading">overview</To> starts from <code>extends Thread</code>; this page looks at what that
                thread actually is. The older way to do two things at once is to run two <strong>processes</strong>. The OS keeps them
                apart, which is safe, but that separation is exactly what makes them awkward for cooperating work:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Separate address spaces.</strong> Each process has its own memory, so sharing data means copying it through
                    inter-process communication: pipes, sockets, files, or a shared-memory segment set up on purpose.
                  </>,
                  <>
                    <strong>Costly to create and switch.</strong> A new process gets its own memory mappings, open-file table and other
                    kernel state, and switching between processes changes the whole address space.
                  </>,
                ]}
              />
              <p>
                <strong>A thread</strong> is a second line of execution <em>inside</em> one process. Threads share the heap, the loaded
                classes and the open files, so one thread can hand another an object just by passing a reference. Each thread gets only
                what it needs to run on its own: a <strong>stack</strong> (its method frames and local variables) and a{" "}
                <strong>program counter</strong> (the instruction it’s on).
              </p>
              <MemoryLayout />
              <p>
                The cost of sharing: two threads can now change the same object at the same time. That’s the problem the{" "}
                <To slug="java-concurrency">next page</To> deals with.
              </p>
              <Analogy items={OFFICE_ANALOGY} />
            </Section>

            <Section id="platform-threads" title="What a Java platform thread costs">
              <p>
                A classic <code>java.lang.Thread</code> is a <strong>platform thread</strong>: in the javadoc’s words it is “typically
                mapped 1:1 to kernel threads scheduled by the operating system”. Creating one asks the OS for a real thread, and the
                OS scheduler decides when it runs. Three costs follow from that.
              </p>
              <SubHeading>1. A stack reserved per thread</SubHeading>
              <p>
                Each thread reserves address space for its stack, set by <code>-Xss</code> (or <code>-XX:ThreadStackSize</code>, in
                KB). The{" "}
                <a href="https://docs.oracle.com/en/java/javase/26/docs/specs/man/java.html" {...ext}>
                  java tool docs
                </a>{" "}
                (JDK 26) give the defaults as platform-dependent:
              </p>
              <DataTable columns={["Platform", "Default -Xss"]} rows={STACK_ROWS} />
              <p>
                It’s a reservation of address space; the OS typically commits pages as the stack actually grows. A deep recursion that
                runs out of it throws <code>StackOverflowError</code>.
              </p>
              <SubHeading>2. Creation and context switches</SubHeading>
              <p>
                Starting a thread is a system call plus stack setup, far more work than allocating an object. And when there are more
                runnable threads than cores, the OS keeps pausing one and resuming another: each <strong>context switch</strong> saves
                and restores registers and tends to leave the CPU caches cold. With a handful of threads that’s noise; with thousands
                of busy ones a visible share of CPU time goes to switching instead of work. That’s why the{" "}
                <To slug="java-thread-pools">thread pool</To> exists: create a few threads once and reuse them.
              </p>
              <SubHeading>3. The OS limit</SubHeading>
              <p>
                There is a ceiling on threads per process or user (on Linux: <code>ulimit -u</code>, <code>kernel.threads-max</code>,
                and a container’s pids limit), and on memory for their stacks. Past it, <code>start()</code> fails with{" "}
                <code>OutOfMemoryError: unable to create native thread: possibly out of memory or process/resource limits reached</code>
                . Despite the name, a bigger heap doesn’t help; often it’s the other way round.
              </p>
              <Callout>
                <strong>Virtual threads</strong> (final in Java 21) remove most of this: they are scheduled by the JVM, their stacks
                live on the heap and grow as needed, and one JVM can run millions. They keep the same <code>Thread</code> API and the
                same six states. See{" "}
                <To slug="java-virtual-threads">Virtual threads</To>; the decision table below says when each fits.
              </Callout>
            </Section>

            <Section id="creating" title="Creating and starting a thread">
              <p>
                A <code>Thread</code> runs a <code>Runnable</code>, the task, usually a lambda (why the task was split out from the
                thread is covered in the <To slug="java-multithreading">overview</To>). The one call that matters is{" "}
                <code>start()</code>:
              </p>
              <CodeBlock language="kotlin" code={START_RUN_CODE} />
              <p>
                <code>start()</code> asks the JVM for a new thread, which then calls <code>run()</code>. Calling <code>run()</code>{" "}
                yourself is just a method call on the current thread. A thread can be started at most once, even after it has
                terminated: the second <code>start()</code> throws <code>IllegalThreadStateException</code>.
              </p>
              <Row>
                <Show id="errors">Show me: start() twice</Show>
              </Row>
              <SubHeading>Builders, names and daemon status</SubHeading>
              <p>
                Java 21 added <code>Thread.ofPlatform()</code> and <code>Thread.ofVirtual()</code>, builders that set everything up
                front and can also hand out a <code>ThreadFactory</code> for a pool:
              </p>
              <CodeBlock language="kotlin" code={BUILDER_CODE} />
              <CodeBlock language="kotlin" code={KOTLIN_THREAD_CODE} />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Names.</strong> Unnamed platform threads get <code>Thread-</code>&lt;n&gt;; virtual threads get no name at
                    all (<code>getName()</code> is empty). Name them: the name is what you search for in logs and thread dumps.
                  </>,
                  <>
                    <strong>Daemon vs user threads.</strong> The JVM starts shutting down when every <em>started</em> non-daemon
                    thread has terminated; daemon threads don’t hold it open. When the JVM finally terminates, any thread still
                    running stops mid-method: <code>finally</code> blocks don’t run. <code>setDaemon</code> must be called before{" "}
                    <code>start()</code>, and a new thread inherits its creator’s daemon status. Virtual threads are always daemon.
                  </>,
                  <>
                    <strong>Priorities</strong> (1 to 10; inherited from the creating thread, 5 for <code>main</code>) are passed to the OS, but neither the javadoc nor the JLS says what
                    they do to scheduling; treat them as a hint at most. A virtual thread’s priority is fixed at{" "}
                    <code>NORM_PRIORITY</code>.
                  </>,
                  <>
                    <strong>Uncaught exceptions</strong> end only the thread that threw. The thread’s own handler runs if set, else its{" "}
                    <code>ThreadGroup</code>, which defers to <code>Thread.setDefaultUncaughtExceptionHandler</code> and, failing
                    that, prints <code>{`Exception in thread "name"`}</code> and the stack trace to <code>System.err</code>. The rest of the
                    app carries on. (A task submitted to a pool with <code>submit()</code> is different: the exception is kept in its{" "}
                    <code>Future</code>; see <To slug="java-thread-pools">thread pools</To>.)
                  </>,
                ]}
              />
            </Section>

            <Section id="states" title="The six states">
              <p>
                <code>Thread.getState()</code> returns one of six <code>Thread.State</code> values. The javadoc is precise about which
                calls cause which, and these are <em>JVM</em> states: they “do not reflect any operating system thread states”.
              </p>
              <TermList items={STATE_TERMS} />
              <p>Play each scenario in the sim and watch the threads move through the diagram:</p>
              <Row>
                <Show id="lifecycle">Show me: a whole life</Show>
                <Show id="contention">Lock contention</Show>
                <Show id="waitNotify">wait / notify</Show>
                <Show id="join">join()</Show>
                <Show id="park">park / unpark</Show>
              </Row>
              <SubHeading>Two classic misreadings</SubHeading>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>RUNNABLE doesn’t mean “on a CPU”.</strong> It covers a thread that is running, one that is ready and waiting
                    for a core, and one blocked inside native code, typically a socket or file read. The JVM can’t see inside the
                    system call, so it reports RUNNABLE.
                  </>,
                  <>
                    <strong>BLOCKED is only for monitors.</strong> A thread waiting on a <code>ReentrantLock</code>,{" "}
                    <code>Semaphore</code> or <code>BlockingQueue</code> is parked through <code>LockSupport.park</code>, so it shows{" "}
                    <strong>WAITING (parking)</strong>, never BLOCKED. How monitors work is on{" "}
                    <To slug="java-synchronized">synchronized</To>; how explicit locks queue and park is on{" "}
                    <To slug="java-locks">Locks</To>.
                  </>,
                ]}
              />
              <SubHeading>Which call leads where</SubHeading>
              <DataTable columns={["Call", "State", "Back to RUNNABLE when", "Interruptible?"]} rows={TRANSITION_ROWS} />
              <p>
                The one that surprises people is <code>wait()</code>: being notified doesn’t make the thread RUNNABLE. It goes to{" "}
                <strong>BLOCKED</strong>, because it has to re-acquire the monitor it gave up, and the notifier still holds it until it
                leaves its <code>synchronized</code> block. A <code>notify()</code> when nobody is waiting does nothing at all: the
                signal isn’t stored.
              </p>
              <CodeBlock language="java" code={WAIT_NOTIFY_CODE} />
              <p>
                That’s the low-level tool; <To slug="java-thread-coordination">Coordinating threads</To> covers it properly, along with
                the safer replacements (<code>Condition</code>, latches, <code>BlockingQueue</code>).
              </p>
            </Section>

            <Section id="join-sleep-interrupt" title="join, sleep, yield and interrupt">
              <SubHeading>join(): wait for a thread to finish</SubHeading>
              <CodeBlock language="kotlin" code={JOIN_CODE} />
              <p>
                <code>join()</code> on a thread that was never started returns at once; <code>join(Duration)</code> (Java 19+) throws{" "}
                <code>IllegalThreadStateException</code> instead. In the JDK, <code>join</code> is itself a loop of{" "}
                <code>wait()</code> on the target <code>Thread</code> object, woken when it terminates, which is why a joining thread
                shows <code>WAITING (on object monitor)</code> in a dump.
              </p>
              <SubHeading>sleep(): pause, keeping your locks</SubHeading>
              <p>
                <code>Thread.sleep</code> makes the current thread TIMED_WAITING “subject to the precision and accuracy of system
                timers and schedulers”, and “the thread does not lose ownership of any monitors”: sleeping inside{" "}
                <code>synchronized</code> keeps every other thread out. JLS §17.3 adds that sleep and <code>yield</code> have{" "}
                <strong>no synchronization semantics</strong>: a loop that sleeps while polling a non-<code>volatile</code> flag may
                never see another thread’s change.
              </p>
              <Row>
                <Show id="contention">Show me: sleeping with the lock</Show>
              </Row>
              <SubHeading>yield() and onSpinWait(): hints only</SubHeading>
              <p>
                <code>Thread.yield()</code> is “a hint to the scheduler that the current thread is willing to yield its current use of
                a processor. The scheduler is free to ignore this hint”, and the javadoc says it is rarely appropriate.{" "}
                <code>Thread.onSpinWait()</code> (Java 9) marks a busy-wait loop so the runtime can optimise it; the loop must be
                correct without it.
              </p>
              <CodeBlock language="kotlin" code={SPIN_CODE} />
              <SubHeading>interrupt(): asking a thread to stop</SubHeading>
              <p>
                Java has no way to kill a thread (<code>Thread.stop()</code> was removed in JDK 26 after throwing since JDK 20).{" "}
                <code>t.interrupt()</code> sets a flag. If <code>t</code> is in <code>sleep</code>, <code>wait</code> or{" "}
                <code>join</code>, that call throws <code>InterruptedException</code> and clears the flag (a waiter first re-acquires
                its monitor); a parked thread just returns; a thread BLOCKED entering <code>synchronized</code> ignores it. The full
                protocol, and why you must never swallow the exception, is in{" "}
                <Link href="/concepts/java-concurrency/#interruption" className={link}>
                  Java Concurrency: interruption
                </Link>
                .
              </p>
              <Row>
                <Show id="interrupt">Show me: interrupt a BLOCKED and a sleeping thread</Show>
              </Row>
            </Section>

            <Section id="costs" title="Threads by hand: what you get and what it costs">
              <ProsCons
                prosLabel="What a raw thread gives you"
                consLabel="What it costs"
                pros={
                  <BulletList
                    spacing="tight"
                    items={[
                      "Real parallelism on several cores",
                      "Shared memory: hand over objects by reference",
                      "A full stack: blocking code reads top to bottom",
                      "Precise control: name, daemon status, priority, stack size",
                    ]}
                  />
                }
                cons={
                  <BulletList
                    spacing="tight"
                    items={[
                      "An OS thread and a reserved stack each, with a hard limit",
                      "Shared memory means races unless you lock",
                      "No result value; waiting and cancelling are by hand",
                      "Easy to leak: forgotten non-daemon threads keep the JVM up",
                    ]}
                  />
                }
              />
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="thread-dumps" title="Reading a thread dump">
            <p>
              A thread dump is every thread’s name, state and stack at one moment: the quickest way to see why an app is stuck or slow.
              From the{" "}
              <a href="https://docs.oracle.com/en/java/javase/26/docs/specs/man/jcmd.html" {...ext}>
                jcmd
              </a>{" "}
              and{" "}
              <a href="https://docs.oracle.com/en/java/javase/26/docs/specs/man/jstack.html" {...ext}>
                jstack
              </a>{" "}
              docs (JDK 26):
            </p>
            <CodeBlock language="bash" code={DUMP_COMMANDS} />
            <p>
              The classic flat dump doesn’t scale to a million virtual threads, so{" "}
              <a href="https://openjdk.org/jeps/444" {...ext}>
                JEP 444
              </a>{" "}
              (JDK 21) added <code>Thread.dump_to_file</code>, in plain text or JSON. That format leaves out object addresses and lock
              details, and taking it doesn’t pause the application. In JDK 26, <code>Thread.print</code> covers platform threads and
              virtual threads that are mounted at that moment.
            </p>
            <SubHeading>What the state lines look like</SubHeading>
            <p>
              Each thread starts with a header (name, id, priority, CPU time) and a <code>java.lang.Thread.State</code> line whose
              bracket says which call put it there. An abridged excerpt, three threads of the sim’s kind:
            </p>
            <CodeBlock language="text" caption="Excerpt: line numbers and most frames trimmed" code={DUMP_EXCERPT} />
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <code>- locked &lt;0x…3c40&gt;</code> under worker-1 and <code>- waiting to lock &lt;0x…3c40&gt;</code> under
                  worker-2 name the <em>same</em> object: worker-2 is stuck because worker-1 is sleeping with the lock. Search the dump
                  for the address to find the holder.
                </>,
                <>
                  The bracket tells you the call: <code>(sleeping)</code> is <code>sleep</code>, <code>(on object monitor)</code> is{" "}
                  <code>wait</code> or <code>join</code> (or, for BLOCKED, a <code>synchronized</code> entry), <code>(parking)</code> is{" "}
                  <code>LockSupport.park</code> from a <code>java.util.concurrent</code> lock or queue. A notified thread waiting to get
                  its monitor back prints <code>- waiting to re-lock in wait()</code>.
                </>,
              ]}
            />
            <SubHeading>Spotting trouble</SubHeading>
            <TermList
              items={[
                {
                  term: "Dozens of threads BLOCKED on one address",
                  detail:
                    "One hot lock. Find the thread holding it (its “- locked” line) and see what it’s doing while holding it: often I/O or a sleep inside synchronized.",
                },
                {
                  term: "A RUNNABLE thread in a native read",
                  detail: "It’s waiting for the network, not burning CPU. Many of them at once usually means a slow downstream with no timeout.",
                },
                {
                  term: "The same stacks in several dumps a few seconds apart",
                  detail: "Take three or so dumps in a row: a thread that hasn’t moved between them is stuck; one that has moved was just caught mid-work.",
                },
                {
                  term: "“Found one Java-level deadlock”",
                  detail: "The JVM detects cycles of threads waiting on monitors or java.util.concurrent locks and prints them at the end of the dump.",
                },
              ]}
            />
            <CodeBlock language="text" caption="Excerpt: the deadlock report at the end of a dump" code={DEADLOCK_EXCERPT} />
            <p>
              How deadlocks form, livelock and starvation, and how to fix them are on{" "}
              <To slug="java-deadlock">Deadlock and liveness</To>.
            </p>
            <SubHeading>The RUNNABLE trap</SubHeading>
            <CodeBlock language="text" caption="Excerpt: JDK-internal class names vary by version" code={SOCKET_EXCERPT} />
            <p>
              This request thread reads as RUNNABLE, but it’s waiting for a payment service to answer. A dump where every request
              thread looks like this is an app doing nothing while its downstream is slow: the fix is a timeout, not more CPU.
            </p>
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <SubHeading>Platform thread or virtual thread?</SubHeading>
          <DecisionTable options={DECIDE_THREAD_OPTIONS} rows={DECIDE_THREAD_ROWS} />
          <SubHeading>User thread or daemon thread?</SubHeading>
          <DecisionTable options={DECIDE_DAEMON_OPTIONS} rows={DECIDE_DAEMON_ROWS} />
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>

          <Section id="next" title="Next: shared state">
            <p>
              Threads are cheap to share data between, and that is the problem: two threads updating the same object without
              coordination lose updates, see stale values, or see half-built objects.{" "}
              <To slug="java-concurrency">Java Concurrency</To> picks up from here: race conditions, mutual exclusion,{" "}
              <code>synchronized</code>, <code>volatile</code>, atomics and locks.
            </p>
          </Section>
        </div>
      </ThreadsProvider>
    </ConceptPage>
  );
}
