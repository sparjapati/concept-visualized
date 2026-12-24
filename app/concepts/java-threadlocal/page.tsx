import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptLink } from "@/components/concept/concept-link";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { Lifetimes } from "@/components/sims/java-threadlocal/lifetimes";
import { MapDiagram } from "@/components/sims/java-threadlocal/map-diagram";
import { ShowMeTl, TlProvider } from "@/components/sims/java-threadlocal/store";
import { ThreadLocalSim } from "@/components/sims/java-threadlocal/threadlocal-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import { TL_PRESETS, type TlPresetKey } from "@/lib/sim/java-threadlocal";
import {
  API_TERMS,
  BASIC_CODE,
  COMPARE_ROWS,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  DECORATOR_CODE,
  FIX_CODE,
  FORMATTER_CODE,
  INHERIT_CODE,
  LOCKER_ANALOGY,
  PARAM_CODE,
  PITFALLS,
  SCOPED_CODE,
  TAKEAWAYS,
} from "./content";

const SLUG = "java-threadlocal";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

function Show({ preset, children }: { preset: TlPresetKey; children: React.ReactNode }) {
  return <ShowMeTl action={{ type: "setVariant", variant: TL_PRESETS[preset], play: true }}>{children}</ShowMeTl>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

/** A link to a series page that may not be published yet. */
function To({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <ConceptLink slug={slug} className={link}>
      {children}
    </ConceptLink>
  );
}

function Jep({ n }: { n: number }) {
  return (
    <a href={`https://openjdk.org/jeps/${n}`} {...ext}>
      JEP {n}
    </a>
  );
}

const TL_SOURCE = "https://github.com/openjdk/jdk/blob/jdk-25-ga/src/java.base/share/classes/java/lang/ThreadLocal.java";

export default function ThreadLocalPage() {
  return (
    <ConceptPage slug={SLUG}>
      <TlProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <ThreadLocalSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="why" title="The other way out: don’t share">
              <p>
                Every page of this series so far shares state between threads and then protects it:{" "}
                <To slug="java-synchronized">synchronized</To>, <To slug="java-locks">explicit locks</To>, <To slug="java-atomics">atomics</To>,{" "}
                <To slug="java-concurrent-collections">concurrent collections</To>. Each one costs something: waiting, retries, contention, and the
                chance of a <To slug="java-deadlock">deadlock</To>. The other way to make state thread-safe is not to share it at all, which is called{" "}
                <strong>thread confinement</strong>: state only one thread can reach needs no lock and has no visibility problem (see{" "}
                <Link href="/concepts/java-concurrency/" className={link}>
                  Java concurrency
                </Link>
                ). Local variables are confined for free, because they live on the thread’s own stack.
              </p>
              <p>
                The trouble is context that many layers need but few use: the logged-in user, a request id for log lines, the current transaction, a
                tenant id. Confining it with local variables means passing it through every method signature on the way down:
              </p>
              <CodeBlock language="kotlin" code={PARAM_CODE} />
              <p>
                <code>ThreadLocal</code>, added in <strong>Java 1.2</strong>, gives every thread its own value behind one shared variable. The javadoc
                describes the typical use as private static fields “that wish to associate state with a thread (e.g., a user ID or Transaction ID)”.
                The middle layers no longer carry it, and the code that needs it reads it directly.
              </p>
            </Section>

            <Section id="how-it-works" title="How it works: the map lives in the thread">
              <p>
                A <code>ThreadLocal</code> doesn’t hold values itself. Each <code>Thread</code> has a field, <code>threadLocals</code>, pointing to a{" "}
                <code>ThreadLocalMap</code> (and a second one, <code>inheritableThreadLocals</code>, for inheritable values). The ThreadLocal object is
                the <strong>key</strong>: <code>get()</code> looks itself up in the current thread’s map. Two threads calling <code>get()</code> on the
                same ThreadLocal search two different maps, so they never contend.
              </p>
              <MapDiagram />
              <p>
                The implementation notes in OpenJDK’s{" "}
                <a href={TL_SOURCE} {...ext}>
                  ThreadLocal.java
                </a>{" "}
                (tag <code>jdk-25-ga</code>; the map is the same in current mainline) describe it as a custom hash map:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Open addressing with linear probing</strong>: an <code>Entry[]</code> table, 16 slots to start, with a resize threshold at 2/3
                    full. Each ThreadLocal gets a hash code from a global counter, spaced so consecutive ThreadLocals rarely collide.
                  </>,
                  <>
                    <strong>Weak keys, strong values</strong>: each <code>Entry</code> extends <code>WeakReference&lt;ThreadLocal&gt;</code> and holds
                    the value in a normal field. If nothing else references the ThreadLocal, the GC can clear the key, and the source calls an entry
                    with a null key a <em>stale entry</em>.
                  </>,
                  <>
                    <strong>Cleanup is opportunistic</strong>: no reference queue is used, so stale entries are expunged only when{" "}
                    <code>get()</code> misses its home slot and meets one while probing, when <code>set()</code> meets one or scans about log2(n) slots after
                    inserting, when <code>remove()</code> runs, or in a full sweep before the table resizes. The source puts it plainly: stale entries
                    “are guaranteed to be removed only when the table starts running out of space”.
                  </>,
                ]}
              />
              <p>
                So a value lives <strong>as long as the thread</strong>, unless it is removed. When a thread ends, its map goes with it; the javadoc:
                “after a thread goes away, all of its copies of thread-local instances are subject to garbage collection”.
              </p>
              <CodeBlock language="kotlin" code={BASIC_CODE} />
              <TermList items={API_TERMS} />
              <Analogy items={LOCKER_ANALOGY} />
            </Section>

            <Section id="leak" title="The pool leak: memory, and other people’s data">
              <p>
                Threads in a <Link href="/concepts/java-thread-pools/" className={link}>pool</Link> don’t end: the same few run task after task for
                the life of the server. A ThreadLocal set by one task and never removed is still there when the thread runs the next one.
              </p>
              <Row>
                <Show preset="leak">Show me: no remove()</Show>
                <Show preset="fixed">With remove() in finally</Show>
              </Row>
              <p>
                In the sim, two workers serve six requests. Logged-in requests call <code>currentUser.set(user)</code>; the two anonymous ones set
                nothing but still read <code>currentUser.get()</code> later, as an audit log or a “my orders” query would. Without{" "}
                <code>remove()</code>, request #3 on worker-1 reads <strong>alice</strong> and request #5 on worker-2 reads <strong>carol</strong>:
                2 of 6 requests see another user’s data. That is the worse half of the leak. <Jep n={506} /> calls it out: a value “set in one task
                could, if not properly cleared, accidentally leak into an unrelated task, potentially leading to dangerous security
                vulnerabilities”. With <code>remove()</code> in <code>finally</code>, all six read correctly and each worker goes back to the pool
                empty.
              </p>
              <CodeBlock language="kotlin" caption="Set and clear at the same level, in finally" code={FIX_CODE} />
              <p>
                Frameworks do this for their own holders: Spring binds <code>RequestContextHolder</code> and <code>SecurityContextHolder</code> per
                request and clears them afterwards (see{" "}
                <Link href="/concepts/spring-execution-contexts/#ambient" className={link}>
                  thread-bound context in Spring
                </Link>
                ). Your own ThreadLocals need the same discipline.
              </p>
              <SubHeading>The memory side</SubHeading>
              <p>
                A leftover value is also memory nobody can free, because it stays reachable from a live thread, a GC root (see{" "}
                <Link href="/concepts/garbage-collection/#leaks" className={link}>
                  memory leak patterns
                </Link>{" "}
                and{" "}
                <Link href="/concepts/java-memory-management/" className={link}>
                  memory management
                </Link>
                ). A deliberate per-thread cache is the bounded version of this: turn on the buffer cache and the pool allocates only 2 buffers for 6
                requests, because each worker keeps and reuses its own. The cost is threads × buffer size, held for ever.
              </p>
              <Row>
                <Show preset="buffer">Show me: a per-thread buffer cache</Show>
              </Row>
              <SubHeading>Classloader leaks in app servers</SubHeading>
              <p>
                In a servlet container, the pool threads belong to the server, but the values may be instances of classes from a web application.
                Every object references its class, and every class its classloader, so one leftover value pins the application’s classloader and
                every class it loaded after the app is undeployed; repeated redeploys then fill metaspace. Tomcat’s{" "}
                <a href="https://cwiki.apache.org/confluence/display/TOMCAT/MemoryLeakProtection" {...ext}>
                  memory-leak protection notes
                </a>{" "}
                say such leaks “are quite common”. Its defences: when an app stops it attempts to clear ThreadLocals populated with the app’s classes (the
                context attribute <code>clearReferencesThreadLocals</code>, on by default), and the <code>ThreadLocalLeakPreventionListener</code> renews the
                executor’s threads one by one when a context stops, so the old maps die with the old threads (
                <a href="https://tomcat.apache.org/tomcat-11.0-doc/config/listeners.html" {...ext}>
                  listener docs
                </a>
                ; thread renewal dates from Tomcat 7.0.6).
              </p>
            </Section>

            <Section id="weak-keys" title="Weak keys don’t save you">
              <p>
                Why weak keys at all? So a ThreadLocal that the program has dropped doesn’t stay in every thread’s map for ever. But only the{" "}
                <em>key</em> is weak.
              </p>
              <Row>
                <Show preset="dropped">Show me: a dropped ThreadLocal</Show>
              </Row>
              <p>
                Each request creates a <code>ReportBuilder</code> with a ThreadLocal in an instance field and sets a 512 KB buffer. When the builder
                is dropped, its ThreadLocal is reachable only through the weak key, and after a GC the keys turn to <code>null</code>. The buffers
                don’t go: Thread → <code>threadLocals</code> → entry → value is a chain of strong references. Worker-1’s next <code>set()</code>{" "}
                happens to clean its stale entry; worker-2 hasn’t touched its map since, so its 512 KB stays. And the usual{" "}
                <code>static final</code> ThreadLocal never loses its key at all, so weak keys do nothing for the common pool leak above.
              </p>
            </Section>

            <Section id="inheritable" title="InheritableThreadLocal: copied at creation">
              <p>
                <code>InheritableThreadLocal</code> (also Java 1.2) keeps its values in the thread’s second map. When a thread is created, the
                constructor, running in the parent, copies the parent’s inheritable map into the child, passing each value through{" "}
                <code>childValue(parentValue)</code>, which returns the same object unless overridden. So a mutable value is shared, not cloned.
                A thread can opt out: since Java 9 with the five-argument <code>Thread</code> constructor’s{" "}
                <code>inheritThreadLocals</code> flag, and since 21 with <code>Thread.Builder.inheritInheritableThreadLocals(false)</code>.
              </p>
              <Row>
                <Show preset="inheritChild">Show me: a new thread per task</Show>
                <Show preset="inheritPool">A mail pool</Show>
              </Row>
              <p>
                With a new thread per email, every email reads the right user. With a one-thread mail pool, the pool creates its worker on the first
                submit, from inside alice’s request, so the worker inherits <strong>alice</strong> and keeps her: bob’s, carol’s and dave’s receipts
                all read alice. Turning on <code>remove()</code> clears only the request thread’s map; the worker’s copy is its own. Copies happen
                at thread <em>creation</em>, and pools exist precisely to avoid creating threads.
              </p>
              <CodeBlock language="kotlin" code={INHERIT_CODE} />
              <p>
                The same applies to every asynchronous hop. A{" "}
                <Link href="/concepts/java-completable-future/" className={link}>
                  CompletableFuture
                </Link>{" "}
                stage may run on any pool thread, so ThreadLocal context (the logging MDC, the security context) doesn’t follow the pipeline, and
                the <Link href="/concepts/java-fork-join/" className={link}>ForkJoin common pool</Link>’s default workers in OpenJDK clear their
                ThreadLocals between top-level tasks. The fix is to <strong>capture</strong> the value when the task is created and{" "}
                <strong>restore</strong> it when the task runs. Libraries do this for you, for example Micrometer’s{" "}
                <a href="https://github.com/micrometer-metrics/context-propagation" {...ext}>
                  context-propagation
                </a>{" "}
                (used by Spring’s <code>ContextPropagatingTaskDecorator</code>, 6.1+) and Alibaba’s{" "}
                <a href="https://github.com/alibaba/transmittable-thread-local" {...ext}>
                  TransmittableThreadLocal
                </a>
                , which wraps tasks and executors. These are examples, not recommendations; the idea fits in a few lines:
              </p>
              <CodeBlock language="kotlin" code={DECORATOR_CODE} />
            </Section>

            <Section id="virtual-threads" title="ThreadLocal on virtual threads">
              <p>
                Virtual threads support <code>ThreadLocal</code> and <code>InheritableThreadLocal</code> like platform threads. The previews (JDK 19
                and 20) let you create virtual threads that couldn’t have thread locals; <Jep n={444} /> dropped that in JDK 21: virtual threads
                “now always support thread-local variables”, so existing libraries run unchanged.
              </p>
              <Row>
                <Show preset="virtual">Show me: a virtual thread per request</Show>
              </Row>
              <p>
                Two things change. A virtual thread per request ends with the request, so its map is gone and nothing leaks into the next one, even
                without <code>remove()</code> (JEP 506 notes this makes long-term leaks “less acute”). But nothing is reused either: the buffer cache
                allocates <strong>6 buffers for 6 requests</strong>, against 2 on the pool. At a million threads, a million copies. JEP 444’s
                guidance: “use thread locals only after careful consideration”, and don’t use them to pool costly resources, since virtual threads
                “should never be pooled”. <code>-Djdk.traceVirtualThreadLocals=true</code> prints a stack trace whenever a virtual thread sets one.
                More in{" "}
                <Link href="/concepts/java-virtual-threads/#scoped-values" className={link}>
                  virtual threads
                </Link>
                .
              </p>
            </Section>

            <Section id="scoped-value" title="ScopedValue: bound for a scope, then gone">
              <p>
                JEP 506 names three design flaws of thread locals: <strong>unconstrained mutability</strong> (any code can <code>set()</code> at any
                time), <strong>unbounded lifetime</strong> (the leak above) and <strong>expensive inheritance</strong> (each child copies the map).{" "}
                <code>ScopedValue</code> fixes all three for one-way context. It was an incubator API in JDK 20 (<Jep n={429} />), a preview in 21–24,
                and is <strong>final in JDK 25</strong> (<Jep n={506} />).
              </p>
              <Row>
                <Show preset="scoped">Show me: ScopedValue</Show>
              </Row>
              <p>
                <code>ScopedValue.where(USER, user).run {"{ … }"}</code> binds the value for the dynamic scope of that call: the handler and
                everything it calls can read <code>USER.get()</code>, and when <code>run</code> returns, normally or by exception, the binding is
                gone. In the sim no ThreadLocalMap ever holds anything, all six requests read correctly, and there is no <code>remove()</code> to
                forget. Subtasks forked in a <code>StructuredTaskScope</code> inherit the bindings; the javadoc says that costs “no more than copying
                a pointer”.
              </p>
              <CodeBlock language="kotlin" code={SCOPED_CODE} />
              <p>The limits:</p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>No mutation.</strong> There is no <code>set()</code>; a callee that needs a different value rebinds it in a nested scope,
                    which reverts when that scope ends. Code that passes data back <em>up</em> the stack through a ThreadLocal can’t migrate.
                  </>,
                  <>
                    <strong>JDK 25+.</strong> On 21–24 it is a preview with <code>--enable-preview</code>, and <code>StructuredTaskScope</code>, its main
                    way across threads, is final only in JDK 28.
                  </>,
                  <>
                    <strong>No executors.</strong> It reaches only structured subtasks, not a task submitted to an ExecutorService.
                  </>,
                  <>
                    <strong>Meant for few values.</strong> The javadoc suggests binding one record rather than many scoped values, because of a small
                    per-thread cache.
                  </>,
                ]}
              />
              <p>
                JEP 506 doesn’t deprecate <code>ThreadLocal</code>. The details, and how it pairs with structured concurrency, are on the{" "}
                <Link href="/concepts/java-virtual-threads/#scoped-values" className={link}>
                  virtual threads page
                </Link>
                .
              </p>
            </Section>
          </div>
        </div>
      </TlProvider>

      <div className="mt-14 max-w-3xl space-y-14">
        <Section id="compare" title="Three lifetimes side by side">
          <Lifetimes />
          <DataTable columns={["", "ThreadLocal", "InheritableThreadLocal", "ScopedValue"]} rows={COMPARE_ROWS} />
        </Section>

        <Section id="formatters" title="The SimpleDateFormat idiom, and why it’s obsolete">
          <p>
            The classic use of a per-thread cache: <code>SimpleDateFormat</code> is mutable and its javadoc says “Date formats are not synchronized”,
            so code kept one per thread. JEP 506 points out that such code “could move to” <code>DateTimeFormatter</code>, whose javadoc says “This
            class is immutable and thread-safe”: a single <code>static final</code> instance serves every thread.
          </p>
          <CodeBlock language="kotlin" code={FORMATTER_CODE} />
        </Section>
      </div>

      <Section id="how-to-decide" title="How to decide">
        <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
        <div className="max-w-3xl">
          <Callout>
            Pass a parameter when you can. For one-way request context on JDK 25+, use <code>ScopedValue</code>. Keep <code>ThreadLocal</code> for
            genuinely per-thread mutable state, and always pair <code>set()</code> with <code>remove()</code> in <code>finally</code> on pooled
            threads. To cross an executor, capture the value into the task.
          </Callout>
        </div>
      </Section>

      <div className="max-w-3xl space-y-14">
        <Section id="mistakes" title="Common mistakes">
          <PitfallList items={PITFALLS} />
        </Section>

        <Section id="key-takeaways" title="Key takeaways">
          <Takeaways items={TAKEAWAYS} />
        </Section>

        <Section id="next" title="Next">
          <p>
            ScopedValue was designed alongside virtual threads and structured concurrency. Next:{" "}
            <Link href="/concepts/java-virtual-threads/" className={link}>
              virtual threads and structured concurrency
            </Link>
            , where a million threads make every per-thread copy count.
          </p>
        </Section>
      </div>
    </ConceptPage>
  );
}
