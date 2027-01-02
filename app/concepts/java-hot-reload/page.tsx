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
import { ProsCons } from "@/components/concept/pros-cons";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { DevtoolsLoaders } from "@/components/sims/java-hot-reload/devtools-loaders";
import { FrameSteps } from "@/components/sims/java-hot-reload/frame-steps";
import { HotReloadSim } from "@/components/sims/java-hot-reload/hot-reload-sim";
import { HotReloadProvider, ShowMeHotReload } from "@/components/sims/java-hot-reload/store";
import { FlowChain } from "@/components/viz/flow-chain";
import { StickySim } from "@/components/viz/sticky-sim";
import type { Change, Mechanism } from "@/lib/sim/java-hot-reload";
import { conceptMetadata } from "@/lib/metadata";
import {
  ANALOGY,
  ATTACH_CHAIN,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  DEVTOOLS_TERMS,
  FLAGS_CODE,
  GRADLE_CODE,
  JDWP_OPTIONS,
  JPDA_TERMS,
  KOTLIN_CODE,
  MAVEN_CODE,
  PITFALLS,
  RULE_ROWS,
  SUCCESSORS,
  TAKEAWAYS,
  YAML_CODE,
} from "./content";

const SLUG = "java-hot-reload";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";
const ext = { target: "_blank", rel: "noreferrer", className: link } as const;

function Show({ change, mechanism, children }: { change: Change; mechanism: Mechanism; children: React.ReactNode }) {
  return <ShowMeHotReload action={{ type: "demo", change, mechanism }}>{children}</ShowMeHotReload>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function JavaHotReloadPage() {
  return (
    <ConceptPage slug={SLUG}>
      <HotReloadProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <HotReloadSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="what-it-is" title="What hot reloading means here">
              <p>
                You’re stopped at a breakpoint, you see the bug, you fix one line. Restarting the JVM throws away the state it took you
                minutes to build up. <strong>Hot reloading</strong> puts the fixed code into the JVM that is already running. On the
                JVM there are two quite different ways to do it:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Redefine the class in place</strong> (HotSwap): the debugger hands the JVM new bytecode for a class it has
                    already loaded. Objects stay exactly as they are, but only some changes are allowed.
                  </>,
                  <>
                    <strong>Restart the application quickly</strong> (Spring Boot DevTools): load your classes again in a new
                    classloader inside the same JVM. Any change works, but the application’s state starts over.
                  </>,
                ]}
              />
              <p>
                The sim is paused inside <code>HitCounter.record(&quot;/home&quot;)</code> with some counts in memory. Pick a code change and
                a mechanism and apply it. This page builds on{" "}
                <Link href="/concepts/java-program-execution/" className={link}>
                  how a Java program runs
                </Link>{" "}
                (class loading and the JIT), and doesn’t repeat it.
              </p>
              <Analogy items={ANALOGY} intro="Think of changing a script during a live performance:" />
            </Section>

            <Section id="attaching" title="How the debugger attaches">
              <p>
                Debugging a JVM goes through three layers, together called JPDA (Java Platform Debugger Architecture):
              </p>
              <FlowChain steps={ATTACH_CHAIN} label="From the IDE to the JVM: JDI, JDWP, the JDWP agent, JVMTI" />
              <TermList items={JPDA_TERMS} />
              <p>
                You load the JDWP agent with a JVM option. IDEs add it for you when you click Debug; for a JVM you start yourself
                (a container, a remote box) you add it and attach the IDE to the port:
              </p>
              <CodeBlock language="shell" caption="Start a JVM that a debugger can attach to" code="java -agentlib:jdwp=transport=dt_socket,server=y,suspend=n,address=*:5005 -jar app.jar" />
              <DataTable columns={["Option", "Meaning", "Default"]} rows={JDWP_OPTIONS} caption="-agentlib:jdwp options" />
              <Callout tone="side">
                Since JDK 9, <code>address=5005</code> with no host listens on the loopback address only (JDK-8041435). Before that it
                listened on every interface. To accept connections from elsewhere you now write <code>*:5005</code>, which a
                container needs, and which you shouldn’t do anywhere the port can be reached.
              </Callout>
              <SubHeading>What “Reload changed classes” does</SubHeading>
              <p>
                In IntelliJ IDEA it’s <strong>Compile and Reload Modified Files</strong>, or <strong>Apply HotSwap</strong> in the
                “Code changed” popup that appears when you edit while debugging (under Settings | Build, Execution, Deployment |
                Debugger | HotSwap you can make it reload after every compile). Either way the IDE:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>compiles the changed files into new <code>.class</code> bytes;</>,
                  <>
                    calls JDI <code>VirtualMachine.redefineClasses</code> with every changed class at once, which sends JDWP{" "}
                    <code>VirtualMachine.RedefineClasses</code>;
                  </>,
                  <>
                    the JDWP agent calls JVMTI <code>RedefineClasses</code>; HotSpot checks the new bytes against the rules below
                    and swaps them in, or rejects the whole set: “If this method throws an exception, no classes have been
                    redefined.”
                  </>,
                ]}
              />
              <p>JDWP also clears every breakpoint in a redefined class; the IDE sets them again for you.</p>
            </Section>

            <Section id="what-hotswap-allows" title="What standard HotSwap can change">
              <p>
                The JVMTI spec (JDK 25) is short about it: the redefinition “may change method bodies, the constant pool and
                attributes” and “must not add, remove or rename fields or methods, change the signatures of methods, change
                modifiers, or change inheritance”. It ends with “These restrictions may be lifted in future versions”, and they have
                read that way for years. Each broken rule has its own error:
              </p>
              <DataTable columns={["Change", "Standard HotSwap", "JVMTI error (JVMTI_ERROR_UNSUPPORTED_REDEFINITION_…)"]} rows={RULE_ROWS} />
              <p>
                In JDI every one of them surfaces as an <code>UnsupportedOperationException</code>; over JDWP the codes are named{" "}
                <code>ADD_METHOD_NOT_IMPLEMENTED</code>, <code>SCHEMA_CHANGE_NOT_IMPLEMENTED</code> and so on. Try one that works and
                two that don’t:
              </p>
              <Row>
                <Show change="body" mechanism="hotswap">
                  Show me: edit a body
                </Show>
                <Show change="addMethod" mechanism="hotswap">
                  Add a method
                </Show>
                <Show change="addField" mechanism="hotswap">
                  Add a field
                </Show>
                <Show change="signature" mechanism="hotswap">
                  Change a signature
                </Show>
              </Row>
              <p>
                IntelliJ IDEA lists the same limits in its own words: only method bodies; no adding or removing methods, fields or
                inner classes; no changes to signatures, supertypes, field types or modifiers; and no adding a lambda or anonymous
                class, or changing what one captures.
              </p>
            </Section>

            <Section id="frames" title="Frames already on the stack keep the old code">
              <p>
                Redefinition replaces the method for <em>future</em> calls. The JVMTI spec: “If a method has active stack frames,
                those active frames continue to run the bytecodes of the original method version.” Your paused frame is one of them,
                so if you resume, the request you’re looking at finishes with the bug still in it. IntelliJ shows such a frame as
                obsolete.
              </p>
              <FrameSteps />
              <p>
                To run the new code on the same request, pop the frame: <strong>Reset Frame</strong> in IntelliJ (Drop Frame in older
                IntelliJ versions, Drop to Frame in Eclipse), which is JDWP <code>StackFrame.PopFrames</code> and JVMTI <code>PopFrame</code>. The
                thread goes back to the call instruction in the caller with the arguments restored, and re-enters the method when you
                step. The spec is blunt about the limits: “Finally blocks are not executed” and “Changes to global state are not
                addressed and thus remain changed.” Both the method and its caller must be Java (not native) methods.
              </p>
              <Row>
                <Show change="body" mechanism="hotswap">
                  Show me: reload, then Reset Frame
                </Show>
              </Row>
            </Section>

            <Section id="state" title="State already in memory doesn’t change">
              <p>
                Redefinition swaps code, not data. Per the JVMTI spec, “redefining a class does not cause its initializers to be
                run. The values of static fields will remain as they were prior to the call”, and the Instrumentation javadoc adds
                “Instances of the redefined class are not affected.” So:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    Changing <code>val LIMIT = 100</code> to <code>500</code> is a legal body edit (of the static initialiser), and
                    accepted, but <code>LIMIT</code> stays 100 because the initialiser already ran.
                  </>,
                  <>
                    Changing an instance field’s initial value edits the constructor: objects created from now on get the new value,
                    the existing ones don’t.
                  </>,
                  <>
                    Spring’s beans, proxies and request mappings were built at startup from the old classes, so a new{" "}
                    <code>@Transactional</code> or <code>@GetMapping</code> annotation redefines without complaint and does nothing.
                  </>,
                ]}
              />
              <Row>
                <Show change="initValue" mechanism="hotswap">
                  Show me: a static initial value under HotSwap
                </Show>
                <Show change="initValue" mechanism="devtools">
                  The same under DevTools
                </Show>
              </Row>
            </Section>

            <Section id="lambdas" title="Lambdas and inner classes" collapsible>
              <p>
                Source and bytecode don’t line up one to one. A lambda body becomes a <strong>synthetic method</strong> in the
                enclosing class (Java’s <code>invokedynamic</code> lambdas, and Kotlin’s since 2.0 by default); an anonymous
                class is a separate class file numbered by position (<code>Outer$1</code>). So an edit that looks like
                “one line inside a method” can add a method, which standard HotSwap rejects:
              </p>
              <Row>
                <Show change="lambda" mechanism="hotswap">
                  Show me: add a lambda
                </Show>
              </Row>
              <p>
                Editing the body of an existing lambda is usually fine; adding, removing or reordering lambdas can shift the
                synthetic names and turn into a deleted plus an added method. In Kotlin, lambdas passed to inline functions (
                <code>map</code>, <code>getOrPut</code>, <code>let</code>) are copied into the caller and have no synthetic method,
                which is why IntelliJ exempts them.
              </p>
            </Section>

            <Section id="jit" title="Redefinition and the JIT" collapsible>
              <p>
                By the time you debug, hot methods may already be compiled to machine code, sometimes inlined into their callers (see{" "}
                <Link href="/concepts/java-program-execution/" className={link}>
                  the interpreter and the JIT
                </Link>
                ). Redefining a method makes that compiled code wrong, so HotSpot <strong>deoptimises</strong> the code that depends
                on it and the method runs interpreted until it is hot again. You won’t notice it while debugging; it’s one more
                reason not to HotSwap a production JVM and then measure its performance.
              </p>
            </Section>
          </div>
        </div>

        <div className="max-w-3xl space-y-14">
          <Section id="successors" title="From restarts to HotSwap, and past it" collapsible>
            <FlowChain steps={SUCCESSORS} label="Each step fixes the previous one's limitation and adds a cost" />
            <SubHeading>1. Stop and restart the JVM</SubHeading>
            <p>
              Always works, for any change. <strong>Its limitation:</strong> a cold start is slow (every class loaded again, the
              Spring context rebuilt, the JIT warming up from scratch) and everything in memory is gone, including the state you
              spent minutes reproducing. The debugger disconnects and attaches again.
            </p>
            <SubHeading>2. HotSwap through the debugger</SubHeading>
            <p>
              Fixes both: about as fast as compiling one file, and every object stays put. <strong>Its limitation:</strong> method
              bodies only, the paused frame keeps the old code, initialisers don’t re-run, and framework wiring doesn’t notice.
              Anything structural sends you back to step 1.
            </p>
            <SubHeading>3a. Enhanced class redefinition (DCEVM, now in the JetBrains Runtime)</SubHeading>
            <p>
              DCEVM, the Dynamic Code Evolution VM, patched HotSpot to accept structural changes. It lives on in the{" "}
              <a href="https://github.com/JetBrains/JetBrainsRuntime" {...ext}>
                JetBrains Runtime
              </a>{" "}
              (JBR, the OpenJDK fork IntelliJ itself runs on; current builds are JBR 21 and 25), switched off by default and enabled
              with <code>-XX:+AllowEnhancedClassRedefinition</code>. It allows adding and removing methods and fields and changing
              signatures; the one exception HotswapAgent names is a hierarchy change such as a new superclass. New fields in existing
              objects start at their default value, with no constructor run. With DCEVM enabled, IntelliJ skips its own limitation
              checks.
            </p>
            <p>
              The JVM only reloads classes. To make frameworks notice (re-read a Spring bean definition, a Hibernate mapping, a
              Logback config) you add{" "}
              <a href="https://github.com/HotswapProjects/HotswapAgent" {...ext}>
                HotswapAgent
              </a>
              : for JBR 17, 21 and 25 it is not built in, so you copy <code>hotswap-agent.jar</code> into the JBR’s{" "}
              <code>lib/hotswap</code> folder and add <code>-XX:HotswapAgent=fatjar</code>. Its ClassInit plugin initialises new
              static fields after a redefinition and keeps the existing values. <strong>The cost:</strong> you have to run that
              particular JDK, framework support depends on the agent’s plugins, and a partly reloaded app can end up in states a
              fresh start never would.
            </p>
            <SubHeading>3b. Spring Boot DevTools restart</SubHeading>
            <p>
              Instead of redefining, restart fast. Your classes live in a throwaway classloader, the libraries in one that stays, so a
              restart reloads only your code, and any change works on a standard JDK. <strong>The cost:</strong> in-memory state and
              the paused request are gone, and the app’s own startup work (beans, connection pools, caches) runs again. Details below.
            </p>
            <SubHeading>4. JRebel</SubHeading>
            <p>
              A commercial JVM agent. The Spring Boot docs describe it as rewriting classes as they are loaded “to make them more
              amenable to reloading”; its maker says it also reloads framework configuration through plugins and keeps application
              state. With JRebel present, DevTools turns its automatic restart off. <strong>The cost:</strong> a paid licence, and one
              more agent between you and the JVM.
            </p>
          </Section>

          <Section id="devtools" title="Spring Boot DevTools" collapsible>
            <p>
              Described here as of Spring Boot 4.2 (the current docs; the restart mechanism is the same in 3.x). DevTools is a
              dependency, off in production by design: “If your application is launched from <code>java -jar</code> or if it is
              started from a special classloader, then it is considered a ‘production application’” and DevTools disables itself.
            </p>
            <SubHeading>Restart: two classloaders</SubHeading>
            <DevtoolsLoaders />
            <p>
              From the docs: “Classes that do not change (for example, those from third-party jars) are loaded into a <em>base</em>{" "}
              classloader. Classes that you are actively developing are loaded into a <em>restart</em> classloader.” A restart closes
              the application context, throws the restart classloader away, builds a new one and runs <code>main</code> again; the
              docs say it is “typically much faster” than a cold start. Because your classes come from a different loader, everything
              they created is rebuilt:
            </p>
            <Row>
              <Show change="addField" mechanism="devtools">
                Show me: add a field under DevTools
              </Show>
              <Show change="addField" mechanism="enhanced">
                The same with enhanced redefinition
              </Show>
            </Row>
            <SubHeading>What triggers it</SubHeading>
            <TermList items={DEVTOOLS_TERMS} />
            <SubHeading>DevTools with a debugger attached</SubHeading>
            <p>
              A DevTools restart happens inside the same JVM: in Spring Boot’s source, <code>Restarter</code> creates a new{" "}
              <code>RestartClassLoader</code> and relaunches <code>main</code> on a new thread named <code>restartedMain</code>. So
              the JDWP connection survives and you don’t reattach. Your classes are new classes as far as the JVM is concerned
              (same names, different loader), and the IDE, which tracks breakpoints by class and line, sets them again as those
              classes load. Breakpoints keep working; what you lose is the request you were paused in, which belonged to the old
              context.
            </p>
            <Callout tone="side">
              HotSwap and DevTools both react to the same build. With IntelliJ set to reload classes after compiling, the classes are
              hot-swapped <em>and</em> the changed classpath triggers a restart, so the state is gone anyway. A trigger file
              (IntelliJ’s Spring Boot run configuration can update one on “Update” or on frame deactivation) lets you pick when a
              restart happens.
            </Callout>
          </Section>

          <Section id="costs" title="Redefine or restart: what each costs">
            <ProsCons
              prosLabel="Redefining in place (HotSwap, enhanced)"
              consLabel="Restarting (DevTools, full)"
              pros={
                <BulletList
                  spacing="tight"
                  items={[
                    "Keeps every object, session and cache",
                    "Fast: one compile plus a redefinition",
                    "Works over a remote JDWP connection (standard HotSwap)",
                    "Limited changes; frameworks don’t notice without an agent",
                  ]}
                />
              }
              cons={
                <BulletList
                  spacing="tight"
                  items={[
                    "Any change, on any JDK",
                    "Framework wiring is rebuilt, so it’s always consistent",
                    "In-memory state and the paused request are lost",
                    "Seconds (DevTools) to much longer (full restart)",
                  ]}
                />
              }
            />
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide: HotSwap, enhanced redefinition, DevTools or a restart">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <div className="max-w-3xl">
            <Callout>
              A common setup: DevTools on for everyday Spring work, a trigger file so it restarts only when you ask, and HotSwap for
              body edits while you’re paused deep in a scenario you don’t want to rebuild. Reach for the JetBrains Runtime plus
              HotswapAgent when structural edits without losing state are worth running a particular JDK.
            </Callout>
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="code" title="Code" collapsible>
            <SubHeading>JVM flags</SubHeading>
            <CodeBlock language="shell" caption="Debug agent, and the JetBrains Runtime's enhanced redefinition" code={FLAGS_CODE} />
            <SubHeading>Adding DevTools</SubHeading>
            <CodeBlock language="kotlin" caption="build.gradle.kts" code={GRADLE_CODE} />
            <CodeBlock language="xml" caption="Fragment of pom.xml: inside <dependencies>" code={MAVEN_CODE} />
            <p>
              <code>developmentOnly</code> and <code>optional</code> also stop DevTools reaching other modules that depend on yours.
            </p>
            <CodeBlock language="yaml" caption="Fragment of application.yml" code={YAML_CODE} />
            <SubHeading>Which edits standard HotSwap accepts</SubHeading>
            <CodeBlock language="kotlin" caption="✓ accepted, ✗ rejected by RedefineClasses" code={KOTLIN_CODE} />
          </Section>

          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </HotReloadProvider>
    </ConceptPage>
  );
}
