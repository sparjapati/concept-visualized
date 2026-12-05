import type { Metadata } from "next";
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
import { FilterSim } from "@/components/sims/serialization/filter-sim";
import { RewriteSim } from "@/components/sims/serialization/rewrite-sim";
import { RoundTripSim } from "@/components/sims/serialization/roundtrip-sim";
import { RoundTripProvider, ShowMeRoundTrip } from "@/components/sims/serialization/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { RoundTripConfig } from "@/lib/sim/serialization";
import {
  ADDRESS_REASONS,
  COLLECTIONS_AFTER,
  COLLECTIONS_CODE,
  COLLECTIONS_INTRO,
  COLLECTIONS_WHY,
  COLLECTION_GOTCHAS,
  COLLECTION_JSON_NOTE,
  COLLECTION_ROWS,
  COMPAT_ROWS,
  CONTRACT_AFTER,
  CONTRACT_BULLETS,
  CUSTOM_ORDER_CODE,
  CYCLE_CODE,
  DECISION_OPTIONS,
  DECISION_ROWS,
  DEFAULT_ADVICE,
  DEFENSIVE_CODE,
  DISCOURAGED_POINTS,
  ESCAPE_HATCH_CODE,
  FIELD_ORDER_CODE,
  FIELD_ORDER_RULES,
  FIELD_ORDER_WHY,
  FILTER_CODE,
  FLATPACK_ANALOGY,
  GOTCHAS,
  HANDLE_BULLETS,
  HANDLE_CONSEQUENCES,
  HANDLE_DETAILS,
  HEAP_OBJECT,
  HOOKS_CODE,
  HOOK_BULLETS,
  INEFFICIENT_BULLETS,
  INSTEAD_ROWS,
  JSON_BOTTOM_LINE,
  JSON_ROWS,
  JSON_SECURITY,
  JSON_VS_CODE,
  MEET_BULLETS,
  NO_CONSTRUCTOR_CODE,
  NO_CONSTRUCTOR_CONSEQUENCES,
  NO_CONSTRUCTOR_EXCEPTIONS,
  NO_CONSTRUCTOR_STEPS,
  NO_CONSTRUCTOR_WHY,
  OVERRIDE_INTRO,
  OVERRIDE_SUMMARY,
  PLOT_ANALOGY,
  PROCESS_BOUND,
  READ_BY_NAME,
  REWRITE_CODE,
  STACK_AFTER,
  STACK_CODE,
  STACK_TEXT,
  STREAM_SKETCH,
  TAKEAWAYS,
  UID_TEXT,
  USER_CODE,
  WHY_BULLETS,
} from "./content";

const SLUG = "java-serialization";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

function Show({ patch, children }: { patch: Partial<RoundTripConfig>; children: React.ReactNode }) {
  return <ShowMeRoundTrip action={{ type: "set", patch }}>{children}</ShowMeRoundTrip>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function JavaSerializationPage() {
  return (
    <ConceptPage slug={SLUG}>
      <RoundTripProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“Java serialization was a horrible mistake.”</p>
          <p className="mt-2 text-sm text-pretty">
            Mark Reinhold, chief architect of the Java Platform (2018), noting that a large share of Java&rsquo;s security vulnerabilities have involved it.
          </p>
          <p className="mt-2 text-sm italic text-pretty">
            The summary of this whole page: know how it works, know where you&rsquo;ll still meet it, and use something else for anything new.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <RoundTripSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="what" title="Objects to bytes and back">
              <p>
                <strong>Serialization</strong> converts a live object into a <strong>byte sequence</strong> you can store or transmit;{" "}
                <strong>deserialization</strong> rebuilds an object from those bytes. This is the <em>object-to-bytes</em> meaning of the
                word, unrelated to &ldquo;serialized execution&rdquo; in concurrency (forcing operations to run one at a time).
              </p>
              <p>
                The problem: an object on the heap is a graph of <strong>references</strong>, memory addresses that mean nothing to a file,
                a socket or another JVM. You can&rsquo;t write a pointer to disk and expect it to work tomorrow. Serialization flattens the
                graph into something self-contained. Why you&rsquo;d want that:
              </p>
              <BulletList spacing="relaxed" items={WHY_BULLETS} />
              <p>
                The sim writes two users (and what they point at) into a stream, changes the class, and reads it back. Start by watching
                the sharing and the cycle survive:
              </p>
              <Row>
                <Show patch={{ format: "jdk", sharedAddress: true, cycle: true, passwordTransient: true, change: "none" }}>
                  Show me: a shared, cyclic graph
                </Show>
                <Show patch={{ format: "jdk", sharedAddress: false, cycle: false, passwordTransient: false, change: "none" }}>
                  Show me: no sharing, nothing transient
                </Show>
              </Row>
            </Section>

            <Section id="analogy" title="Flat-pack furniture">
              <Analogy items={FLATPACK_ANALOGY} />
            </Section>

            <Section id="pointers" title="Why a pointer can’t be written to disk">
              <p>The opening claim, that references are addresses meaningless outside this JVM, explains every design choice below.</p>
              <SubHeading>What an object physically is</SubHeading>
              <p>
                A Java object is a <strong>header plus fields</strong>. The mark word holds runtime bookkeeping (identity hash once
                computed, lock state, GC age); the klass pointer points into metaspace; a reference field holds an address (or, with
                compressed oops on heaps under about 32 GB, a 32-bit offset from the heap base). So <code>user.name</code> doesn&rsquo;t
                contain the string, it contains a number saying where it lives. Your one &ldquo;object&rdquo; is a <strong>graph</strong>{" "}
                spread across the heap.
              </p>
              <CodeBlock language="text" caption="One object on the heap" code={HEAP_OBJECT} />
              <SubHeading>Four independent reasons that number is useless elsewhere</SubHeading>
              <BulletList spacing="relaxed" items={ADDRESS_REASONS} />
              <p>A raw memory dump would be non-portable <em>and</em> semantically wrong: it records where things are, not what they are.</p>
              <Analogy items={PLOT_ANALOGY} />

              <SubHeading>What serialization substitutes: handles</SubHeading>
              <p>
                Serialization is a <strong>graph traversal that replaces addresses with stream-local identifiers</strong>. The writer keeps
                a table of everything it has already written: the first time an object is met it writes the class descriptor and field
                values and assigns the next <strong>handle</strong>; every later encounter writes just the handle. The reader keeps the
                mirror table, handle to the new object it built. That single mechanism buys three things:
              </p>
              <BulletList spacing="relaxed" items={HANDLE_BULLETS} />
              <p>
                A handle is just a <strong>sequential integer the stream assigns to each thing it writes</strong>, nothing more exotic than a
                footnote marker:
              </p>
              <BulletList spacing="relaxed" items={HANDLE_DETAILS} />
              <CodeBlock language="text" caption="Two users sharing an address" code={STREAM_SKETCH} />
              <p>
                The sim&rsquo;s left column shows the same thing for real: handle numbers, the orange 5-byte back-references, and how much
                a shared address saves.
              </p>
              <Row>
                <Show patch={{ format: "jdk", sharedAddress: true, cycle: false, change: "none" }}>Show me: a shared address, once</Show>
                <Show patch={{ format: "jdk", sharedAddress: false, cycle: true, change: "none" }}>Show me: a cycle terminating</Show>
              </Row>
              <p>Handles are <strong>per-stream and cumulative</strong>, which has two consequences that surprise people:</p>
              <BulletList spacing="relaxed" items={HANDLE_CONSEQUENCES} />
              <CodeBlock language="kotlin" code={REWRITE_CODE} />
              <RewriteSim />
              <Callout emphasis>Serialization converts pointer identity into positional identity.</Callout>
              <p>
                Every format solves the same problem the same way: relational databases use foreign keys instead of pointers, protobuf
                uses field numbers, and JSON uses nesting, which is exactly why JSON <em>loses</em> sharing (a tree can&rsquo;t say &ldquo;these
                two branches are the same object&rdquo;) unless you bolt identity back on with <code>@JsonIdentityInfo</code>.
              </p>
              <SubHeading>Two consequences that look arbitrary until you see this</SubHeading>
              <BulletList spacing="relaxed" items={PROCESS_BOUND} />
            </Section>

            <Section id="mechanism" title="How Java’s built-in mechanism works">
              <p>
                <code>Serializable</code> is a <strong>marker interface</strong>: no methods, it just flags &ldquo;the JVM may write my
                fields out.&rdquo;
              </p>
              <CodeBlock language="kotlin" code={USER_CODE} />
              <p>
                <strong>What goes into the stream:</strong> a magic header and version, then for each object its class name,{" "}
                <code>serialVersionUID</code>, field descriptors, and the values of all <strong>non-static, non-transient</strong> fields,
                recursively for everything reachable from the root. Shared and cyclic references use handles, so identity <em>within one
                stream</em> is preserved.
              </p>
              <Row>
                <Show patch={{ format: "jdk", passwordTransient: true, change: "none" }}>Show me: transient password, null on read</Show>
                <Show patch={{ format: "json", passwordTransient: true, cycle: false, change: "none" }}>Show me: JSON ignoring transient</Show>
              </Row>

              <SubHeading>How deserialization creates an object without your constructor</SubHeading>
              <p>
                <code>readObject</code> does <strong>not</strong> do <code>new User(...)</code>. It:
              </p>
              <ol className="list-decimal space-y-1.5 pl-5">
                {NO_CONSTRUCTOR_STEPS.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
              <p>Three things therefore never run: your constructors, your field initializers and your instance initializer blocks.</p>
              <CodeBlock language="kotlin" code={NO_CONSTRUCTOR_CODE} />
              <p>The consequences are all the same consequence:</p>
              <BulletList spacing="relaxed" items={NO_CONSTRUCTOR_CONSEQUENCES} />
              <p>{NO_CONSTRUCTOR_WHY}</p>
              <p>The exceptions worth remembering:</p>
              <BulletList spacing="relaxed" items={NO_CONSTRUCTOR_EXCEPTIONS} />

              <SubHeading>What order are the fields written in?</SubHeading>
              <p>{FIELD_ORDER_WHY} The rules, in order of application:</p>
              <BulletList spacing="relaxed" items={FIELD_ORDER_RULES} />
              <CodeBlock language="kotlin" code={FIELD_ORDER_CODE} />
              <p>
                Check it in the sim: <code>age</code> is written before <code>address</code>, <code>friend</code> and <code>name</code>.
              </p>
              <p>{READ_BY_NAME}</p>
              <SubHeading>When you take over the ordering</SubHeading>
              <p>
                The moment you write a custom <code>writeObject</code>, the extra values you emit are a <strong>positional protocol you
                own</strong>, and <code>readObject</code> must mirror it exactly. If you want name-based robustness for your own fields,
                use the <code>PutField</code>/<code>GetField</code> API, which looks fields up by name and supplies a default when absent.
              </p>
              <CodeBlock language="kotlin" code={CUSTOM_ORDER_CODE} />

              <SubHeading>serialVersionUID, the model number</SubHeading>
              <p>{UID_TEXT}</p>
              <p>
                Roughly what&rsquo;s compatible: adding a field (comes back as default), removing a field (the stream&rsquo;s value is
                ignored), adding a class to the hierarchy. What breaks: changing a field&rsquo;s type, renaming a field or class, moving
                the class in the hierarchy, making it non-serializable. The table below runs the same reader the sim uses, once with the UID
                declared and once left to the JVM.
              </p>
              <DataTable columns={["The class changes: ", "Explicit UID", "Undeclared UID"]} rows={COMPAT_ROWS} />
              <Row>
                <Show patch={{ format: "jdk", change: "add-field", uidMode: "explicit" }}>Show me: add a field</Show>
                <Show patch={{ format: "jdk", change: "rename-field", uidMode: "explicit" }}>Show me: a rename that loses data</Show>
                <Show patch={{ format: "jdk", change: "change-type", uidMode: "explicit" }}>Show me: a type change</Show>
                <Show patch={{ format: "jdk", change: "add-method", uidMode: "auto" }}>Show me: just adding a method</Show>
              </Row>

              <SubHeading>The customization hooks</SubHeading>
              <CodeBlock language="kotlin" code={HOOKS_CODE} />
              <BulletList spacing="relaxed" items={HOOK_BULLETS} />
            </Section>

            <Section id="override" title="Why classes override the default form">
              <p>{OVERRIDE_INTRO}</p>
              <SubHeading>1. It&rsquo;s inefficient, because fields aren&rsquo;t the same as content</SubHeading>
              <BulletList spacing="relaxed" items={INEFFICIENT_BULLETS} />
              <p>
                So the fix isn&rsquo;t just &ldquo;smaller&rdquo;: writing <code>size</code> plus the elements is the <em>correct</em>{" "}
                description of a list. The array is an implementation choice.
              </p>
              <SubHeading>2. Recursive internal structures blow the stack</SubHeading>
              <p>{STACK_TEXT}</p>
              <CodeBlock language="kotlin" code={STACK_CODE} />
              <p>{STACK_AFTER}</p>
              <SubHeading>3. It freezes your internals into a permanent public contract</SubHeading>
              <p>The stream carries <strong>field descriptors</strong>, your private field names and types, so the serialized form is an API you publish without meaning to:</p>
              <BulletList spacing="relaxed" items={CONTRACT_BULLETS} />
              <p>{CONTRACT_AFTER}</p>
              <SubHeading>4. It bypasses your constructor, so invariants aren&rsquo;t enforced</SubHeading>
              <p>
                <code>readObject</code> is effectively <strong>another public constructor that accepts arbitrary bytes</strong>: an attacker
                can hand-edit a stream into a state your class believes impossible (a negative balance, a date range running backwards). Two
                defences belong in every custom <code>readObject</code>:
              </p>
              <CodeBlock language="kotlin" code={DEFENSIVE_CODE} />
              <SubHeading>The advanced escape hatch: declare the form explicitly</SubHeading>
              <p>
                Beyond <code>transient</code>, you can decouple the serialized form from your fields entirely; now the internals can change
                freely and only the declared names are promised. In practice the <strong>serialization proxy</strong> pattern achieves the
                same decoupling more readably, and is the recommended route.
              </p>
              <CodeBlock language="kotlin" code={ESCAPE_HATCH_CODE} />
              <DataTable columns={["Problem with the default form", "Symptom", "Fix"]} rows={OVERRIDE_SUMMARY} />
            </Section>

            <Section id="discouraged" title="Why it’s discouraged">
              <p>
                <strong>1. Security: the big one.</strong> Deserializing untrusted data is remote code execution waiting to happen. Because{" "}
                <code>readObject</code> runs <em>before</em> you can inspect anything, and constructs arbitrary classes found on the
                classpath, an attacker can craft a stream that chains existing library classes (<strong>gadget chains</strong>) into
                arbitrary command execution. Apache Commons Collections was the famous carrier, and <code>ysoserial</code> made it
                point-and-click. The rule is absolute: <strong>never deserialize data you don&rsquo;t control.</strong> If you must, use an
                allowlist filter. Try it: the chain below fires inside <code>readObject</code>, before the caller&rsquo;s cast to{" "}
                <code>User</code> could object.
              </p>
              <FilterSim />
              <CodeBlock language="kotlin" caption="JEP 290 filter" code={FILTER_CODE} />
              <p>
                Since Java 17 (JEP 415) you can also install a JVM-wide <strong>filter factory</strong> to pick a filter per call context,
                and <code>ObjectInputFilter.allowFilter</code>/<code>rejectFilter</code> build lists without the pattern syntax. The filter
                runs while the stream is read, class by class, so a hostile class is refused before it is instantiated, but only if it is
                installed <em>before</em> <code>readObject</code> is called.
              </p>
              <BulletList spacing="relaxed" items={DISCOURAGED_POINTS} />
            </Section>

            <Section id="instead" title="What to use instead">
              <DataTable columns={["Format", "Shape", "Good for", "Trade-offs"]} rows={INSTEAD_ROWS} />
              <Callout>{DEFAULT_ADVICE}</Callout>
            </Section>

            <Section id="json" title="How this differs from JSON">
              <p>
                Both are &ldquo;serialization&rdquo; in the object-to-bytes sense, so it&rsquo;s fair to ask whether{" "}
                <code>objectMapper.writeValueAsString(user)</code> is the same thing in a nicer format. It isn&rsquo;t: they serialize{" "}
                <strong>different things</strong>.
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>JDK serialization encodes the object:</strong> exact class identity, private fields regardless of access, the shape of the graph. Its goal is to reconstruct <em>that class</em> with <em>that internal state</em>.
                  </>,
                  <>
                    <strong>Jackson encodes the data:</strong> it walks properties and emits a document describing the <em>logical content</em>, which is why reading it back requires you to name the target type.
                  </>,
                ]}
              />
              <CodeBlock language="kotlin" code={JSON_VS_CODE} />
              <p>Flip the sim to JSON to see the difference on the same graph:</p>
              <Row>
                <Show patch={{ format: "json", sharedAddress: true, cycle: false, jsonIdentity: false, change: "none" }}>Show me: the shared Address duplicated</Show>
                <Show patch={{ format: "json", cycle: true, jsonIdentity: false, change: "none" }}>Show me: JSON on a cycle</Show>
                <Show patch={{ format: "json", cycle: true, sharedAddress: true, jsonIdentity: true, change: "none" }}>Show me: with @JsonIdentityInfo</Show>
                <Show patch={{ format: "json", cycle: false, change: "change-type" }}>Show me: JSON shrugging off a class change</Show>
              </Row>
              <DataTable columns={["", "JDK serialization", "Jackson JSON"]} rows={JSON_ROWS} />
              <p>{JSON_SECURITY}</p>
              <p>Two practical consequences of the graph-versus-tree row, since they&rsquo;re the bugs people actually hit:</p>
              <CodeBlock language="kotlin" code={CYCLE_CODE} />
              <p>
                And if the same <code>Address</code> is referenced by two <code>User</code>s, JDK serialization writes it once and both point
                at one object after reading; Jackson writes it twice and you get <strong>two distinct <code>Address</code> objects</strong>:
                same values, different identity.
              </p>
              <Callout>{JSON_BOTTOM_LINE}</Callout>
            </Section>

            <Section id="collections" title="Do different collections serialize differently?">
              <p>{COLLECTIONS_INTRO}</p>
              <CodeBlock language="java" caption="Abbreviated JDK source" code={COLLECTIONS_CODE} />
              <p>{COLLECTIONS_AFTER}</p>
              <p>Why the JDK bothers, which is the lesson worth taking away:</p>
              <BulletList spacing="relaxed" items={COLLECTIONS_WHY} />
              <p>Practical differences that do show up:</p>
              <DataTable columns={["", "ArrayList", "LinkedList"]} rows={COLLECTION_ROWS} />
              <p>{COLLECTION_JSON_NOTE}</p>
              <SubHeading>Related collection gotchas</SubHeading>
              <BulletList spacing="relaxed" items={COLLECTION_GOTCHAS} />
            </Section>

            <Section id="meet" title="Where you’ll still meet Java serialization">
              <p>Even if you never call <code>writeObject</code> yourself:</p>
              <BulletList spacing="relaxed" items={MEET_BULLETS} />
            </Section>

            <Section id="gotchas" title="Gotchas">
              <PitfallList items={GOTCHAS} />
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide: how should this object cross a boundary?">
          <DecisionTable options={DECISION_OPTIONS} rows={DECISION_ROWS} />
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </RoundTripProvider>
    </ConceptPage>
  );
}
