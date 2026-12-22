/** Text and data for the hot reloading page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import type { FlowStep } from "@/components/viz/flow-chain";

export const ANALOGY: AnalogyItem[] = [
  { analogy: "A play is mid-performance, an actor frozen mid-speech while the director thinks", stands_for: "the running JVM, with a thread paused at a breakpoint" },
  {
    analogy: "The director passes rewritten lines for one scene to the prompter, who swaps the pages in the script",
    stands_for: "the IDE compiles the class and sends its new bytes over JDWP; the JVM redefines it (RedefineClasses)",
  },
  {
    analogy: "You may rewrite what a character says, but you can’t add a character or change the cast list mid-show",
    stands_for: "method bodies can change; adding methods or fields, or changing signatures, is rejected",
  },
  {
    analogy: "The frozen actor finishes the speech they’d already started, from the old pages; the new lines are used the next time the scene is played",
    stands_for: "an active frame keeps running the old bytecode; new calls get the new version",
  },
  {
    analogy: "The director can shout “take it again from the top of the scene”, but a vase broken in the first take stays broken",
    stands_for: "Reset Frame (PopFrames) re-enters the method, but side effects already made aren’t undone",
  },
  {
    analogy: "Rewriting the stage directions for curtain-up doesn’t move props already on stage",
    stands_for: "static initialisers and constructors don’t re-run, so objects and static values keep what they hold",
  },
  {
    analogy: "For bigger rewrites you keep the theatre, crew and lighting rig and restart the play with a fresh cast; rebuilding the theatre is the slowest option",
    stands_for: "a DevTools restart keeps the JVM and library classes and reloads your classes; a full restart starts a new JVM",
  },
];

export const ATTACH_CHAIN: FlowStep[] = [
  { label: "IDE debugger", detail: "IntelliJ, Eclipse, VS Code", tone: "primary" },
  { label: "JDI", detail: "Java Debug Interface (in the IDE)" },
  { label: "JDWP", detail: "wire protocol, e.g. a socket on :5005", tone: "side" },
  { label: "JDWP agent", detail: "libjdwp, a JVMTI agent" },
  { label: "JVMTI", detail: "the JVM’s tool interface" },
  { label: "HotSpot JVM", tone: "neutral" },
];

export const JPDA_TERMS: Term[] = [
  {
    term: "JVMTI (JVM Tool Interface)",
    detail:
      "The native interface inside the JVM that tools use to inspect and control it: breakpoints, stepping, reading frames, and RedefineClasses. Redefinition is an optional capability, can_redefine_classes, which HotSpot implements.",
  },
  {
    term: "JDWP (Java Debug Wire Protocol)",
    detail:
      "The protocol between debugger and JVM. -agentlib:jdwp loads the JDWP agent (a JVMTI agent) into the JVM, which listens on (or connects to) a socket and turns commands such as VirtualMachine.RedefineClasses or StackFrame.PopFrames into JVMTI calls.",
  },
  {
    term: "JDI (Java Debug Interface)",
    detail:
      "The Java API on the debugger side (com.sun.jdi, module jdk.jdi). An IDE calls VirtualMachine.redefineClasses(…) and ThreadReference.popFrames(…); JDI sends the JDWP commands.",
  },
  {
    term: "java.lang.instrument",
    detail:
      "The same capability for Java agents (-javaagent, or attached at run time): Instrumentation.redefineClasses replaces a class’s bytes, retransformClasses re-runs the agent’s transformers on the original bytes. The agent JAR needs Can-Redefine-Classes: true in its manifest, and the same restrictions apply.",
  },
];

export const JDWP_OPTIONS: DataTableRow[] = [
  ["transport", "dt_socket (sockets; dt_shmem is shared memory on Windows)", "required"],
  ["server", "y = listen for a debugger to attach; n = connect out to a waiting debugger", "n"],
  ["suspend", "y = pause the whole JVM before main until a debugger attaches", "y"],
  ["address", "5005 = loopback only (JDK 9+); *:5005 = every interface; host:5005 = that address", "none: with server=y it picks a port and prints it"],
  ["allow", "only accept debuggers from these addresses, e.g. 192.168.1.0/24", "anyone who can reach the port"],
].map(([o, m, d]) => ({ key: o, cells: [<code key="o">{o}</code>, m, d] }));

export const RULE_ROWS: DataTableRow[] = [
  {
    key: "body",
    cells: ["Edit a method body (constructors and static initialisers included)", <span key="r" className="text-flow-success">Allowed</span>, "–"],
  },
  { key: "add-method", cells: ["Add a method (including a synthetic one for a new lambda)", "Rejected", <code key="e">METHOD_ADDED</code>] },
  { key: "del-method", cells: ["Remove or rename a method", "Rejected", <code key="e">METHOD_DELETED</code>] },
  { key: "signature", cells: ["Change a method’s parameters or return type", "Rejected: it’s a deleted method plus an added one", <code key="e">METHOD_DELETED / _ADDED</code>] },
  { key: "field", cells: ["Add, remove, rename or retype a field", "Rejected", <code key="e">SCHEMA_CHANGED</code>] },
  { key: "hierarchy", cells: ["Change the superclass or the implemented interfaces", "Rejected", <code key="e">HIERARCHY_CHANGED</code>] },
  {
    key: "modifiers",
    cells: ["Change class or method modifiers (public, static, final…)", "Rejected", <code key="e">CLASS_ / METHOD_MODIFIERS_CHANGED</code>],
  },
  {
    key: "attrs",
    cells: ["Change NestHost, NestMembers, Record or PermittedSubclasses", "Rejected", <code key="e">CLASS_ATTRIBUTE_CHANGED</code>],
  },
];

export const SUCCESSORS: FlowStep[] = [
  { label: "Full restart", detail: "any change, state lost", tone: "neutral" },
  { label: "HotSwap", detail: "keeps state, bodies only", tone: "primary" },
  { label: "Enhanced redefinition", detail: "structure too, JBR only", tone: "side" },
  { label: "DevTools restart", detail: "any change, seconds, state lost", tone: "success" },
  { label: "JRebel", detail: "commercial", tone: "neutral" },
];

export const DEVTOOLS_TERMS: Term[] = [
  {
    term: "What triggers a restart",
    detail:
      "Only a change on the classpath. Saving a .kt file does nothing until it is compiled: Build → Build Project in IntelliJ IDEA (or “Build project automatically”), saving in Eclipse, or mvn compile / gradle build.",
  },
  {
    term: "What doesn’t",
    detail:
      "Changes under /META-INF/maven, /META-INF/resources, /resources, /static, /public and /templates: by default they don’t restart the app (they trigger a LiveReload instead, if it’s on).",
  },
  {
    term: "spring.devtools.restart.exclude / additional-exclude",
    detail: "exclude replaces those default patterns; additional-exclude keeps them and adds yours.",
  },
  {
    term: "spring.devtools.restart.additional-paths",
    detail: "Watch folders that aren’t on the classpath too.",
  },
  {
    term: "spring.devtools.restart.trigger-file",
    detail:
      "Restart only when this one file changes, so continuous compilation (or a HotSwap) doesn’t restart you on every keystroke. IntelliJ IDEA’s Spring Boot run configuration can update it for you (“On ‘Update’ action”).",
  },
  {
    term: "LiveReload",
    detail:
      "An embedded server that tells a browser extension to refresh the page after a change. Deprecated in Spring Boot 4.1.0 “with no replacement”; the current docs say the server starts only if you set spring.devtools.livereload.enabled=true.",
  },
];

export const HOTSWAP = "Standard HotSwap";
export const ENHANCED = "Enhanced redefinition";
export const DEVTOOLS = "DevTools restart";
export const RESTART = "Full restart";
export const DECIDE_OPTIONS = [HOTSWAP, ENHANCED, DEVTOOLS, RESTART];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "What kind of change is it?",
    answers: {
      [HOTSWAP]: "Only inside method bodies: a fixed condition, a new log line, a different calculation.",
      [ENHANCED]: "Structural changes too: new methods and fields, new signatures. Not a new superclass.",
      [DEVTOOLS]: "Anything in your own classes and resources, including new classes and configuration.",
      [RESTART]: "Anything at all, including dependencies, JVM flags and the build itself.",
    },
    examples: {
      [HOTSWAP]: "Paused in a discount calculation, you spot >= that should be > and fix it in place.",
      [ENHANCED]: "Mid-session you add a lastLoginAt field and a helper method to a domain class.",
      [DEVTOOLS]: "You add a new @GetMapping endpoint and the @Service it calls.",
      [RESTART]: "You bump a library version in build.gradle.kts, or raise -Xmx.",
    },
  },
  {
    question: "Must the in-memory state survive?",
    answers: {
      [HOTSWAP]: "Yes: every object and static value is untouched.",
      [ENHANCED]: "Yes; added fields start at their default value (0, false, null).",
      [DEVTOOLS]: "No: the application context and everything your classes created is rebuilt.",
      [RESTART]: "No: it’s a new JVM.",
    },
    examples: {
      [HOTSWAP]: "It took ten minutes of clicking to get a basket into the state that shows the bug.",
      [ENHANCED]: "A local import job is half-way through a million rows and you need to log one more field.",
      [DEVTOOLS]: "A stateless REST API where every request stands alone.",
      [RESTART]: "The bug is in startup itself: a bean that fails to initialise.",
    },
  },
  {
    question: "Does framework wiring change (beans, endpoints, proxies, config)?",
    answers: {
      [HOTSWAP]: "Not picked up: Spring built its beans, proxies and mappings at startup and doesn’t look again.",
      [ENHANCED]: "Only with HotswapAgent’s Spring plugin, which reloads bean definitions after a change.",
      [DEVTOOLS]: "Yes: the context is created from scratch, so new beans and mappings appear.",
      [RESTART]: "Yes.",
    },
    examples: {
      [HOTSWAP]: "Adding @Transactional to a method redefines fine but changes nothing: the proxy was made at startup.",
      [ENHANCED]: "With HotswapAgent installed, you add a new @Autowired dependency to a controller.",
      [DEVTOOLS]: "You add a new @RestController, or change a datasource URL in application.yml.",
      [RESTART]: "You add a new Spring Boot starter dependency.",
    },
  },
  {
    question: "Is the JVM local or remote?",
    answers: {
      [HOTSWAP]: "Either: it works over any JDWP connection, e.g. through a tunnel or port-forward. Never on production.",
      [ENHANCED]: "The remote JVM must itself run the JetBrains Runtime with the flag, so it’s mostly local.",
      [DEVTOOLS]: "Local by default. Remote mode needs DevTools packaged in the jar plus a secret, isn’t supported for WebFlux, and must never be on in production.",
      [RESTART]: "Anywhere: it’s a redeploy.",
    },
    examples: {
      [HOTSWAP]: "kubectl port-forward to a dev pod’s port 5005 to add a log line to a running service.",
      [ENHANCED]: "A team’s local Docker image built on a JBR base so everyone gets structural reloads.",
      [DEVTOOLS]: "Running RemoteSpringApplication against an app in a cloud dev environment on a trusted network.",
      [RESTART]: "CI redeploys the service to staging after each merge.",
    },
  },
];

export const FLAGS_CODE = `
# JDK 9+: a port alone listens on the loopback address only (the safe default)
java -agentlib:jdwp=transport=dt_socket,server=y,suspend=n,address=5005 -jar app.jar

# Every interface, e.g. inside a container whose port you forward. Never on a public host.
java -agentlib:jdwp=transport=dt_socket,server=y,suspend=n,address=*:5005 -jar app.jar

# JetBrains Runtime only: enhanced redefinition, plus HotswapAgent for framework reloads
# (hotswap-agent.jar copied into <jbr>/lib/hotswap/ first)
java -XX:+AllowEnhancedClassRedefinition -XX:HotswapAgent=fatjar \\
     -agentlib:jdwp=transport=dt_socket,server=y,suspend=n,address=5005 -jar app.jar
`;

export const GRADLE_CODE = `
dependencies {
    // On bootRun's classpath; left out of the packaged jar
    developmentOnly("org.springframework.boot:spring-boot-devtools")
}
`;

export const MAVEN_CODE = `
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-devtools</artifactId>
    <optional>true</optional>
</dependency>
`;

export const YAML_CODE = `
spring:
  devtools:
    restart:
      additional-exclude: "reports/**"        # keep the defaults, add one more
      additional-paths: "../shared-config"    # also watch a folder off the classpath
      trigger-file: ".reloadtrigger"          # restart only when this file changes
`;

export const KOTLIN_CODE = `
class PriceService(private val rates: RateClient) {
    private val cache = HashMap<String, Double>()
    // private val hits = 0                  ✗ new field: SCHEMA_CHANGED

    fun price(sku: String): Double {
        val base = cache.getOrPut(sku) { rates.fetch(sku) }   // inline lambda: no synthetic method
        return base * 1.18                   // ✓ change 1.18 → 1.2: a body edit
    }

    // fun price(sku: String, region: String)  ✗ new signature: METHOD_DELETED / _ADDED
    // fun clear() = cache.clear()             ✗ new method: METHOD_ADDED

    companion object {
        val VAT = 0.18                       // ✓ redefines, but the value already in memory stays 0.18
    }
}
`;

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Changing a field’s initial value and expecting HotSwap to apply it",
    consequence:
      "The edit redefines fine (it only changes a constructor or static initialiser body), but initialisers never re-run, so the objects and static values already in memory keep their old values. Only new objects see it; a static needs a restart.",
  },
  {
    mistake: "Changing a const val (or a Java static final constant) and reloading one class",
    consequence:
      "Compile-time constants are copied into every class that uses them when that class is compiled, so callers that weren’t recompiled keep the old value.",
  },
  {
    mistake: "Saving the file and waiting for DevTools to restart",
    consequence:
      "DevTools only watches the classpath. Without a build (Build Project, or “Build project automatically” on) there are no new .class files, so nothing restarts.",
  },
  {
    mistake: "Expecting HotSwap to keep your state while DevTools is on the classpath",
    consequence:
      "The build that IntelliJ hot-swaps from also changes the classpath, so DevTools restarts anyway and throws the state away. Use a trigger file to decide when DevTools restarts.",
  },
  {
    mistake: "Trusting a run after Reset Frame as if it were the first",
    consequence:
      "PopFrames restores the method’s arguments and local state only: finally blocks don’t run, and anything the method already did (a row inserted, a message sent, a map updated) stays done.",
  },
  {
    mistake: "Leaving suspend=y (the default) in a container’s JVM options",
    consequence: "The whole JVM waits before main for a debugger to attach, so the app never starts and health checks restart the container in a loop.",
  },
  {
    mistake: "Listening on address=*:5005 on a reachable host, or in production",
    consequence:
      "JDWP has no authentication: anyone who can connect can redefine classes and invoke methods, which means running any code they like. Keep the loopback default and use an SSH tunnel or port-forward, or at least allow=.",
  },
  {
    mistake: "Forcing DevTools on in a deployed app",
    consequence:
      "It’s off in a java -jar app for a reason. Setting spring.devtools.restart.enabled=true there, or enabling remote DevTools on production, is the security risk the Spring Boot docs warn about.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  <>
    <strong>HotSwap is JVMTI RedefineClasses</strong>, driven from the IDE through JDI and JDWP: it swaps method bodies in a running
    JVM and keeps every object as it is.
  </>,
  <>
    <strong>Standard HotSwap changes bodies only.</strong> Adding, removing or renaming methods or fields, changing signatures,
    modifiers or the superclass is rejected, and the redefinition is all or nothing.
  </>,
  <>
    <strong>A frame already running keeps the old code</strong> until it returns; Reset Frame (PopFrames) re-enters the method but
    doesn’t undo its side effects.
  </>,
  <>
    <strong>Initialisers don’t re-run</strong>, so changed field and static initial values don’t reach the objects already in memory.
  </>,
  <>
    <strong>The JetBrains Runtime’s enhanced redefinition</strong> lifts most structural limits (not superclass changes), and
    HotswapAgent adds framework reloads on top.
  </>,
  <>
    <strong>DevTools restarts instead of redefining</strong>: a new classloader for your classes, the same JVM and debugger
    connection, any change, a few seconds, and all in-memory state gone.
  </>,
];
