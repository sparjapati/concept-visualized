import type { Metadata } from "next";
import Link from "next/link";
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
import { ClassLoadingSim } from "@/components/sims/java-execution/class-loading-sim";
import { JourneySim } from "@/components/sims/java-execution/journey-sim";
import { JourneyProvider, LoadingProvider, ShowMeJourney, ShowMeLoading, type LoadVariant } from "@/components/sims/java-execution/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import { CALL_STEPS, type Shape } from "@/lib/sim/java-execution";
import {
  ANALOGY,
  CLASSPATH_CODE,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  LAZY_CODE,
  LOADERS,
  LOADER_CODE,
  MAIN_CODE,
  PITFALLS,
  PRINT_COMPILATION,
  SHUTDOWN_CODE,
  TAKEAWAYS,
  TIERS,
} from "./content";

const SLUG = "java-program-execution";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";
const idx = (calls: number) => CALL_STEPS.indexOf(calls as (typeof CALL_STEPS)[number]);

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

function Journey({ shape, calls, deopt, deoptAfter, children }: { shape: Shape; calls: number; deopt?: boolean; deoptAfter?: number; children: React.ReactNode }) {
  return (
    <ShowMeJourney action={{ type: "set", shape, callIndex: idx(calls), deopt: deopt ?? false, ...(deoptAfter ? { deoptIndex: idx(deoptAfter) } : {}) }}>
      {children}
    </ShowMeJourney>
  );
}

function Load({ variant, children }: { variant: LoadVariant; children: React.ReactNode }) {
  return <ShowMeLoading action={{ type: "setVariant", variant, play: true }}>{children}</ShowMeLoading>;
}

export default function JavaProgramExecutionPage() {
  return (
    <ConceptPage slug={SLUG}>
      <JourneyProvider>
        <LoadingProvider>
          <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
            <p className="text-pretty">“Write once, run anywhere.”</p>
            <p className="mt-1 text-sm">Sun Microsystems’ Java slogan (1995)</p>
            <p className="mt-2 text-sm italic text-pretty">Everything below is the machinery that slogan quietly hides.</p>
          </blockquote>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
            <div className="lg:order-2">
              <StickySim>
                <JourneySim />
              </StickySim>
            </div>

            <div className="space-y-14 lg:order-1">
              <Section id="two-steps" title="Two programs, two moments">
                <p>
                  <code>javac Demo.java</code> and <code>java Demo</code> are separate programs doing separate jobs. <code>javac</code>{" "}
                  (compile time) translates source into portable <strong>bytecode</strong> once. <code>java</code> (run time) turns that
                  bytecode into a running program, every time you launch it. The sim beside the text follows one method through that second
                  step: first interpreted, then compiled, sometimes thrown back.
                </p>
                <Analogy items={ANALOGY} intro="Think of a theatre staging a play tonight:" />
              </Section>

              <Section id="launcher" title="1. The launcher starts a JVM">
                <p>
                  <code>java</code> is a small native launcher, not the JVM itself. It loads the JVM library (<code>libjvm</code>), calls{" "}
                  <code>JNI_CreateJavaVM</code> and passes along the classpath, any <code>-X</code>/<code>-XX</code> options, the main class
                  name and the program arguments. The JVM then sets up its runtime areas (the heap, metaspace and thread management; see{" "}
                  <Link href="/concepts/java-memory-management/" className={link}>
                    Java memory management
                  </Link>
                  ) and starts background threads beside your own: GC threads, JIT compiler threads, a reference handler, a signal dispatcher.
                </p>
                <p>
                  It looks for <code>Demo.class</code> (compiled bytecode, not <code>Demo.java</code>) on the classpath, unless you use the
                  single-source-file launch (JEP 330, Java 11+): <code>java Demo.java</code> compiles in memory and runs in one step, meant for
                  quick scripts.
                </p>
                <Callout tone="side">
                  From JDK 24 the JVM can load a pre-built <strong>AOT cache</strong> of already-loaded-and-linked classes (JEP 483), and JDK
                  25 adds recorded method profiles (JEP 515), so a warmed-up run starts faster. The steps below still happen, just partly
                  done in advance.
                </Callout>
              </Section>

              <Section id="class-loading" title="2. Class loading: parent first, lazily">
                <p>
                  Getting <code>Demo.class</code> into the JVM is the job of a hierarchy of classloaders. Asked to load a class, a loader asks
                  its <strong>parent first</strong> and only tries itself if the parent can’t find it. That is what stops your own code from
                  shadowing <code>java.lang.String</code>.
                </p>
                <DataTable columns={["Classloader", "Loads"]} rows={LOADERS} caption="The three built-in classloaders" />
                <p>
                  Classes load <strong>lazily</strong>, on first active use. A class that <code>Demo</code> mentions but never touches at run
                  time (no instance, no static access) may never be loaded, which is why a missing, unused dependency’s{" "}
                  <code>ClassNotFoundException</code> can wait until the code path that needs it runs.
                </p>
                <Row>
                  <Load variant={{ name: "java.sql.Connection", setup: "plain" }}>Show me: the request climbing to Bootstrap and coming back down</Load>
                  <Load variant={{ name: "com.example.Ghost", setup: "plain" }}>Show me: a class no loader can find</Load>
                </Row>
                <ClassLoadingSim />

                <SubHeading>How a ClassLoader actually works</SubHeading>
                <p>
                  <code>java.lang.ClassLoader</code> is an ordinary Java class (Bootstrap is the exception: it predates being expressible as a
                  Java object, so Java code sees it as <code>null</code>). Three methods matter:
                </p>
                <BulletList
                  spacing="relaxed"
                  items={[
                    <>
                      <code>loadClass(name)</code>: the entry point and the delegation algorithm. Check this loader’s cache of loaded classes;
                      if absent, delegate to the parent’s <code>loadClass()</code>; only if that fails, call this loader’s own{" "}
                      <code>findClass()</code>.
                    </>,
                    <>
                      <code>findClass(name)</code>: where a loader <em>locates</em> its bytes: from disk, over a network, decrypted, or
                      generated on the fly. The default throws <code>ClassNotFoundException</code>; a custom loader overrides it.
                    </>,
                    <>
                      <code>defineClass(name, bytes, …)</code>: a <code>final</code> method that hands raw bytes to the JVM, which verifies and
                      parses them into a <code>Class</code> object.
                    </>,
                  ]}
                />
                <CodeBlock language="kotlin" caption="A custom loader overrides only findClass" code={LOADER_CODE} />
                <p>
                  Plugin systems (load a plugin’s classes from a JAR found at run time), hot-reloading dev tools and application servers (each
                  deployed app isolated from the others) all work this way, with no JVM support beyond what <code>ClassLoader</code> already
                  exposes.
                </p>

                <SubHeading>A class’s identity is its name and its loader</SubHeading>
                <p>
                  The JVM treats two classes as the same type only if they share a fully-qualified name <strong>and</strong> were defined by
                  the same loader. Load identical bytecode for <code>com.example.Widget</code> through two loaders and you get two distinct,
                  incompatible <code>Class</code> objects: an instance of one can’t be cast to the other. That lets app servers, OSGi and
                  plugin frameworks run two versions of one library side by side, and it is also the source of the baffling{" "}
                  <code>ClassCastException: Widget cannot be cast to Widget</code> in exactly those environments.
                </p>
                <Row>
                  <Load variant={{ name: "org.lib.Widget", setup: "parent-first" }}>Show me: Widget loaded parent-first (v1.0)</Load>
                  <Load variant={{ name: "org.lib.Widget", setup: "child-first" }}>Show me: Widget loaded child-first (v2.0)</Load>
                </Row>

                <SubHeading>Parent-first versus child-first</SubHeading>
                <p>
                  The default is parent-first, deliberately. Some containers invert it: a servlet container such as Tomcat gives each web app
                  a loader that checks the app’s own <code>WEB-INF/lib</code> <em>before</em> delegating to the shared container loader (still
                  sending <code>java.*</code> to the parent), so two apps, or an app and the container, can use different versions of a
                  library. OSGi goes further, letting each module declare exactly which packages it exports and imports.
                </p>
                <Callout tone="side">
                  A loader and the classes it defined keep each other alive: every <code>Class</code> points to its loader, and the loader
                  tracks its classes. So anything holding a reference to any object or class from it keeps the whole loader, and everything it
                  loaded, from being unloaded. That is the root of the classic “ClassLoader leak” when an app server hot-redeploys.
                </Callout>

                <SubHeading>What exactly is the classpath?</SubHeading>
                <p>
                  The ordered list of locations (directories and JAR/ZIP files) the Application loader searches for a class by name. It comes
                  from one of these, depending on how you launched:
                </p>
                <BulletList
                  spacing="relaxed"
                  items={[
                    <>
                      <strong>-cp / -classpath</strong> (or the <code>CLASSPATH</code> environment variable when there’s no flag): an explicit,
                      ordered list, colon-separated on Unix/macOS and semicolon-separated on Windows.
                    </>,
                    <>
                      <strong>The current directory</strong>, if there is no <code>-cp</code> at all.
                    </>,
                    <>
                      <strong>A JAR’s manifest <code>Class-Path</code> entry</strong>: <code>java -jar app.jar</code> ignores any{" "}
                      <code>-cp</code> and uses the manifest instead.
                    </>,
                  ]}
                />
                <CodeBlock language="bash" code={CLASSPATH_CODE} />
                <BulletList
                  spacing="relaxed"
                  items={[
                    <>
                      A <strong>directory</strong> entry must be the <em>root</em> of the package hierarchy: if the class is at{" "}
                      <code>com/example/Demo.class</code>, the entry is the directory containing <code>com/</code>, since the loader rebuilds
                      the path from <code>com.example.Demo</code>.
                    </>,
                    <>
                      A <strong>JAR</strong> entry is searched as if unpacked there, and a trailing <code>{"/*"}</code> expands to every JAR in
                      that directory.
                    </>,
                    <>
                      Entries are searched left to right, but that is separate from loader delegation: the Application loader as a whole is
                      still asked <em>after</em> Bootstrap and Platform.
                    </>,
                  ]}
                />
                <p>
                  In practice Maven or Gradle compute the classpath for you, and Spring Boot’s executable fat jar uses a custom loader that
                  reads dependency JARs nested inside the one jar. Java 9’s module system added the <strong>module path</strong>{" "}
                  (<code>--module-path</code>), where modules declare their dependencies and exported packages in{" "}
                  <code>module-info.java</code> instead of everything being mutually visible. It’s opt-in; most code still runs on the
                  classpath.
                </p>
              </Section>

              <Section id="linking" title="3. Linking: verify, prepare, resolve">
                <p>Three sub-phases run against the loaded bytecode before it’s usable.</p>
                <BulletList
                  spacing="relaxed"
                  items={[
                    <>
                      <strong>Verification:</strong> the bytecode verifier checks the class is structurally sound and obeys the JVM’s safety
                      rules: no stack over- or underflow, correct operand types, no illegal casts, no jumps into the middle of an
                      instruction, access rules honoured. A corrupted or hand-crafted class is rejected here instead of corrupting the JVM.
                    </>,
                    <>
                      <strong>Preparation:</strong> memory is allocated for static fields and given default values (<code>0</code>,{" "}
                      <code>false</code>, <code>null</code>). Static initialiser <em>code</em> hasn’t run yet.
                    </>,
                    <>
                      <strong>Resolution:</strong> symbolic references in the constant pool (to other classes, methods, fields) become direct
                      references, often lazily on first use.
                    </>,
                  ]}
                />
                <Row>
                  <Load variant={{ name: "com.example.Demo", setup: "plain" }}>Show me: Demo’s static field going from 0 to 5</Load>
                </Row>
              </Section>

              <Section id="initialization" title="4. Initialisation: static code, once">
                <p>
                  Static initialiser blocks and static field initialisers run now, in textual order, exactly once, the first time the class is
                  “actively used”: an instance created, a static method called, a static field read or assigned. Merely referencing the class
                  elsewhere doesn’t count. A superclass is always initialised before its subclass.
                </p>
                <CodeBlock language="kotlin" caption="Loaded at first use, not at startup" code={LAZY_CODE} />
                <Callout tone="side">
                  <strong>Loaded is not initialised.</strong> These are separate phases: a class can be loaded and verified without its static
                  initialisers having run.
                </Callout>
              </Section>

              <Section id="main" title="5. Finding and invoking main">
                <p>
                  The JVM looks for <code>public static void main(String[] args)</code> on the named class: public, static, <code>void</code>,
                  one <code>String[]</code> parameter. Otherwise it fails with “main method not found”. Since <strong>JDK 25</strong> (JEP
                  512) the launcher is more forgiving: it also accepts a non-public <code>main</code>, a <code>main()</code> with no
                  parameters, and an <em>instance</em> <code>main</code> (it creates the object first), trying the classic form first. Anything
                  older requires the classic signature.
                </p>
                <p>
                  A new thread, the <code>main</code> thread, calls <code>Demo.main(args)</code> with <code>args</code> filled from the command
                  line. From here it’s ordinary Java.
                </p>
                <CodeBlock language="kotlin" code={MAIN_CODE} />
              </Section>

              <Section id="engine" title="6. The execution engine: interpreter, then JIT">
                <p>
                  Bytecode doesn’t run natively from the start. The interpreter executes it one instruction at a time, which is why cold code
                  is slow. HotSpot’s <strong>tiered compilation</strong> promotes hot methods (called or looped often) to machine code:
                </p>
                <BulletList
                  spacing="relaxed"
                  items={[
                    <>
                      <strong>C1</strong> (client compiler): compiles quickly with modest optimisation, favouring fast warm-up.
                    </>,
                    <>
                      <strong>C2</strong> (server compiler): compiles slowly but optimises heavily (inlining, loop unrolling, escape analysis,
                      dead-code elimination), reserved for methods proven hot.
                    </>,
                    <>
                      <strong>Deoptimisation:</strong> if an assumption an optimised method relied on turns out wrong, the JVM throws that
                      code away and falls back to the interpreter until it can recompile.
                    </>,
                  ]}
                />
                <Row>
                  <Journey shape="plain" calls={100}>
                    Show me: 100 calls, still interpreted
                  </Journey>
                  <Journey shape="plain" calls={10_000}>
                    Show me: 10,000 calls, through all three tiers
                  </Journey>
                  <Journey shape="loopy" calls={2000}>
                    Show me: a loop gets to C2 sooner
                  </Journey>
                </Row>

                <SubHeading>The tiers and their default thresholds</SubHeading>
                <p>
                  Levels are numbered 0 to 4. Each method has an <strong>invocation counter</strong> <code>i</code> and a{" "}
                  <strong>back-edge counter</strong> <code>b</code> (one tick per loop iteration); crossing a threshold queues it for the next
                  tier. These are the defaults (<code>-XX:Tier*Threshold</code> flags); the JVM also scales them with the length of the
                  compile queues, so read them as the idle-machine case.
                </p>
                <DataTable columns={["Tier", "Runs as", "Profiling", "Entered when"]} rows={TIERS} caption="HotSpot's compilation tiers" />
                <BulletList
                  spacing="relaxed"
                  items={[
                    <>
                      <strong>Compilation is asynchronous.</strong> It runs on background compiler threads, so the method keeps executing at its
                      old tier until the new code is installed. The slider’s timeline shows that gap between “queued” and the colour change.
                    </>,
                    <>
                      <strong>One long call can’t wait for the next invocation.</strong> A method that loops for ages is compiled{" "}
                      <strong>on-stack</strong> (OSR, on-stack replacement) once <code>b</code> crosses the back-edge threshold, and the running
                      frame is swapped over mid-loop.
                    </>,
                    <>
                      <strong>Trivial methods stop at tier 1.</strong> A getter has nothing for C2 to improve, so it skips profiling entirely.
                    </>,
                  ]}
                />
                <Row>
                  <Journey shape="trivial" calls={100_000}>
                    Show me: a trivial getter never reaches C2
                  </Journey>
                </Row>

                <SubHeading>Deoptimisation in practice</SubHeading>
                <p>
                  C2 compiles with <strong>speculation</strong>. For example: “this call site has only ever seen <code>Circle</code>, and
                  class-hierarchy analysis says nothing else implements <code>Shape</code>”, so it inlines <code>Circle.area()</code> behind a
                  cheap guard. Loading a second <code>Shape</code> implementation (or a guard failing at run time: an unexpected type, a null,
                  a branch never taken before) invalidates that code. The JVM marks it <em>not entrant</em>, moves the running frames back to
                  the interpreter, throws the counters away, and the method climbs the tiers again, now with a profile that includes the second
                  type, so the new C2 code is less aggressive (a check for two types instead of a straight inline).
                </p>
                <Row>
                  <Journey shape="plain" calls={50_000} deopt deoptAfter={10_000}>
                    Show me: a second implementation loads after 10,000 calls
                  </Journey>
                  <Journey shape="plain" calls={5000} deopt deoptAfter={50}>
                    Show me: it loads while still interpreted (nothing to undo)
                  </Journey>
                </Row>
                <CodeBlock language="text" caption="Watching it happen" code={PRINT_COMPILATION} />
                <p>
                  This interpret-then-JIT pipeline is why Java starts slowly compared with ahead-of-time compiled languages, while its
                  steady-state throughput can match them once the hot paths are compiled.
                </p>
              </Section>

              <Section id="shutdown" title="7. Program end and shutdown">
                <p>
                  The JVM keeps running while at least one <strong>non-daemon</strong> thread is alive. The <code>main</code> thread is
                  non-daemon, and so is any thread you start unless you mark it otherwise. When every non-daemon thread finishes, or{" "}
                  <code>System.exit()</code> is called, shutdown begins: threads registered with{" "}
                  <code>Runtime.getRuntime().addShutdownHook(...)</code> run (concurrently, in no guaranteed order), then the JVM exits with
                  code <code>0</code> by default, the value passed to <code>System.exit(n)</code>, or <code>1</code> if an exception escaped{" "}
                  <code>main</code> uncaught.
                </p>
                <CodeBlock language="kotlin" code={SHUTDOWN_CODE} />
              </Section>
            </div>
          </div>

          <Section id="how-to-decide" title="How to decide: parent-first, child-first or per-module?">
            <p className="max-w-3xl">
              Every Java program uses default parent-first delegation. The choice only arises when you build or deploy into a container that
              hosts code you don’t control.
            </p>
            <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
            <div className="max-w-3xl">
              <Callout emphasis>
                Stay parent-first until two components must disagree about a library version; then give each component its own loader
                (child-first) instead of fighting over one shared classpath.
              </Callout>
            </div>
          </Section>

          <div className="max-w-3xl space-y-14">
            <Section id="gotchas" title="Common gotchas">
              <PitfallList items={PITFALLS} />
            </Section>

            <Section id="connections" title="Where this connects">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <Link href="/concepts/java-memory-management/" className={link}>
                      Java memory management
                    </Link>
                    : the stack, heap and metaspace that the startup above sets up, and where the classes loaded here end up.
                  </>,
                ]}
              />
            </Section>

            <Section id="key-takeaways" title="Key takeaways">
              <Takeaways items={TAKEAWAYS} />
            </Section>
          </div>
        </LoadingProvider>
      </JourneyProvider>
    </ConceptPage>
  );
}
