/** Text and data for the “How a Java Program Runs” page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

export const ANALOGY: AnalogyItem[] = [
  { analogy: "the playwright’s script translated once into a universal stage-direction notation every theatre can read", stands_for: "javac turning source into bytecode, once" },
  { analogy: "tonight, this company staging it", stands_for: "java Demo starting a JVM" },
  { analogy: "fetching the notation booklet from the archive: the head librarian’s shelf, then the department archivist’s, then this production’s own assistant’s, each asked only after the one above has said no", stands_for: "class loading: Bootstrap, then Platform, then Application loader, parent first" },
  { analogy: "only fetching the booklets for scenes actually staged tonight", stands_for: "lazy loading, on first active use" },
  { analogy: "a safety inspector checking the directions contain nothing physically impossible", stands_for: "bytecode verification" },
  { analogy: "stagehands setting every prop to its default position", stands_for: "preparation: static fields get default values" },
  { analogy: "“the sword from Act 2” turning into the real prop only when first needed", stands_for: "resolution of symbolic references" },
  { analogy: "the cast running through entrance blocking once before the show opens", stands_for: "static initialisation, once per class" },
  { analogy: "the show starting at the scene marked “enter protagonist”", stands_for: "public static void main" },
  { analogy: "actors reading unfamiliar lines stiffly off the page", stands_for: "the interpreter running cold code" },
  { analogy: "a line delivered nightly, memorised with the prompter’s notes still in hand", stands_for: "C1 with profiling" },
  { analogy: "once the prompter has noted exactly how it’s always played, delivering it fluently from memory with the pauses cut", stands_for: "C2 compiling with speculation" },
  { analogy: "a late rewrite sending the actor back to the page until it’s re-memorised", stands_for: "deoptimisation" },
  { analogy: "the show ending only when every essential cast member has left the stage; background crew never hold up the closing", stands_for: "the JVM exiting when the last non-daemon thread ends; daemon threads don’t count" },
];

export const LOADERS: DataTableRow[] = [
  { key: "boot", cells: ["Bootstrap", "Core JDK classes (java.lang.*, java.util.*, java.logging, …). Implemented inside the JVM; shown as null in Java code."] },
  { key: "platform", cells: ["Platform (Java 9+; formerly “Extension”)", "The rest of the JDK’s modules, such as java.sql and java.net.http."] },
  { key: "app", cells: ["Application (System)", "Your classes, from the classpath (-cp, or the current directory by default)."] },
];

export const LOADER_CODE = `class NetworkClassLoader(parent: ClassLoader) : ClassLoader(parent) {
    // loadClass() already did: own cache -> parent -> (only now) findClass()
    override fun findClass(name: String): Class<*> {
        val bytes = fetchOverNetwork(name)            // a custom bytecode source
        return defineClass(name, bytes, 0, bytes.size) // hand the bytes to the JVM
    }
}`;

export const LAZY_CODE = `object Config {
    val limit: Int
    init {                                  // the static initialiser
        println("Config initialised")
        limit = 5
    }
}

fun main() {
    println("started")        // Config is not even loaded yet
    println(Config.limit)     // first active use: loads, links, initialises, THEN reads limit
}
// started
// Config initialised
// 5`;

export const CLASSPATH_CODE = `java -cp .:lib/commons.jar:lib/gson.jar Demo     # Unix/macOS; use ; on Windows
java -cp "lib/*" Demo                            # every .jar in lib/
java -jar app.jar                                # ignores -cp: reads Class-Path: from META-INF/MANIFEST.MF`;

export const MAIN_CODE = `// Kotlin: a top-level main compiles to a public static void main(String[]) on DemoKt
fun main(args: Array<String>) {
    println("hello \${args.joinToString()}")
}
// java DemoKt a b   ->  hello a, b`;

export const PRINT_COMPILATION = `$ java -XX:+PrintCompilation Demo
 timestamp  id  flags  tier  method
      112   41         3     Demo::area (12 bytes)              <- queued by C1 with profiling
      118   41         3     Demo::area (12 bytes)   (compiled)
     2431   87         4     Demo::area (12 bytes)              <- C2, after thousands of profiled calls
     2433   41         3     Demo::area (12 bytes)   made not entrant   <- the tier-3 version retired
     9020   87         4     Demo::area (12 bytes)   made not entrant   <- deopt: an assumption broke
  (illustrative layout: real columns and numbers vary by JDK version)`;

export const SHUTDOWN_CODE = `fun main() {
    Runtime.getRuntime().addShutdownHook(Thread { println("cleaning up") })   // concurrent, unordered

    thread(isDaemon = true) { while (true) { heartbeat() } }   // never holds the JVM open
    thread { doRealWork() }                                    // non-daemon: the JVM waits for it
}   // main ends, but the JVM runs until doRealWork() finishes, then exits 0`;

export const TIERS: DataTableRow[] = [
  { key: "t0", cells: ["0", "Interpreter", "Counts invocations and back-edges.", "Every method starts here."] },
  { key: "t3", cells: ["3", "C1, full profiling", "Types and branches; about 30% slower than plain C1 code.", <>i ≥ 200, or i ≥ 100 and i + b ≥ 2000, or b ≥ 60,000</> ] },
  { key: "t4", cells: ["4", "C2, fully optimised", "None: it speculates using tier 3’s profile.", <>From tier 3: i ≥ 5000, or i ≥ 600 and i + b ≥ 15,000, or b ≥ 40,000</> ] },
  { key: "t1", cells: ["1", "C1, no profiling", "None.", "Trivial methods (a getter, an empty method): C2 couldn’t improve them, so they stop here."] },
  { key: "t2", cells: ["2", "C1, limited profiling", "Invocation and back-edge counts only.", "Used while C2’s queue is long, then promoted to 3."] },
];

export const PARENT_FIRST = "Parent-first (default)";
export const CHILD_FIRST = "Child-first (Tomcat web apps)";
export const PER_MODULE = "Per-module imports (OSGi)";
export const DECIDE_OPTIONS = [PARENT_FIRST, CHILD_FIRST, PER_MODULE];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "Must your code never be able to shadow a core class?",
    answers: { [PARENT_FIRST]: "Yes: the JDK and platform always win", [CHILD_FIRST]: "Mostly: it still sends java.* to the parent first", [PER_MODULE]: "Yes: only declared exports are visible" },
    examples: {
      [PARENT_FIRST]: "A command-line tool whose own java.lang.String would be a security hole",
      [CHILD_FIRST]: "A web app that bundles its own copy of a logging library but never a java.* class",
      [PER_MODULE]: "An IDE plugin that can only see the packages another plugin explicitly exports",
    },
  },
  {
    question: "Does each deployed app need its own version of a library?",
    answers: { [PARENT_FIRST]: "No: one shared copy, the first one found wins", [CHILD_FIRST]: "Yes: the app’s WEB-INF/lib copy beats the container’s", [PER_MODULE]: "Yes: several versions of a package can coexist, chosen per importing module" },
    examples: {
      [PARENT_FIRST]: "A Spring Boot fat jar with one classpath and one Jackson",
      [CHILD_FIRST]: "Two WARs in one Tomcat, one on Jackson 2.12 and one on 2.17",
      [PER_MODULE]: "An IDE running plugins that need different versions of the same parser",
    },
  },
  {
    question: "Do you want the simplest mental model and the fewest ClassCastExceptions?",
    answers: { [PARENT_FIRST]: "Yes", [CHILD_FIRST]: "No: one name can mean different classes in different apps", [PER_MODULE]: "No: the most precise, and the most to configure" },
    examples: {
      [PARENT_FIRST]: "A small service where “Widget” always means one class",
      [CHILD_FIRST]: "A shared-hosting server where tenants’ apps must not interfere",
      [PER_MODULE]: "A long-lived platform with hundreds of independently updated plugins",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  { mistake: "Running java Demo against Demo.java", consequence: "The launcher needs Demo.class. Only the single-source-file launch (java Demo.java, JEP 330) compiles in memory, and it’s meant for quick scripts." },
  { mistake: "Assuming every class loads at startup", consequence: "Classes load lazily, so a missing, unused dependency stays unnoticed until the code path that touches it runs." },
  { mistake: "Treating “loaded” and “initialised” as one thing", consequence: "A class can be loaded and verified without its static initialisers having run; those wait for first active use." },
  { mistake: "Getting main’s signature slightly wrong on JDK 24 or older", consequence: "A missing static, a different parameter type or a different casing makes the JVM report it can’t find a main method. JDK 25 relaxes this (JEP 512), so code that runs there may fail on an older JVM." },
  { mistake: "Benchmarking a cold method", consequence: "The first thousands of calls run interpreted or in C1, so the numbers describe warm-up, not steady state." },
];

export const TAKEAWAYS = [
  <>
    <strong>javac and java are two steps.</strong> javac produces portable bytecode once; java starts a JVM that loads, links, initialises and runs it every time.
  </>,
  <>
    <strong>Class loaders ask their parent first,</strong> so core classes can’t be shadowed. A class’s identity is its name <em>and</em> its loader.
  </>,
  <>
    <strong>Loaded, linked and initialised are three different moments,</strong> and classes only reach them on first active use.
  </>,
  <>
    <strong>Code starts interpreted.</strong> Counters on invocations and loop back-edges promote it to C1 around 200 calls, then to C2 around 5,000 more, on background compiler threads.
  </>,
  <>
    <strong>C2 speculates,</strong> and when a speculation is broken (a second implementation appears) the JVM discards that code, falls back to the interpreter, and climbs again.
  </>,
  <>
    <strong>The JVM exits when the last non-daemon thread ends,</strong> after running shutdown hooks; daemon threads never hold it open.
  </>,
];
