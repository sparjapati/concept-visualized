/** Text and data for the Java serialization page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import { CHANGES, CHANGE_LABEL, baseClasses, baseGraph, evolve, readStream, serializeGraph, type Change } from "@/lib/sim/serialization";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });
const b = (text: string) => <strong key={text}>{text}</strong>;

export const WHY_BULLETS = [
  <>
    <strong>Persistence:</strong> write state to a file or a database blob.
  </>,
  <>
    <strong>Transport:</strong> send an object to another process or machine.
  </>,
  <>
    <strong>Caching:</strong> store values in Redis, Memcached or Hazelcast, which speak bytes.
  </>,
  <>
    <strong>Session replication:</strong> Tomcat copying <code>HttpSession</code> contents to another node.
  </>,
  <>
    <strong>Deep copy:</strong> serialize then deserialize to clone an entire object graph.
  </>,
];

export const FLATPACK_ANALOGY: AnalogyItem[] = [
  { analogy: "an assembled chair that can’t go through the letterbox", stands_for: "a live object graph on the heap" },
  { analogy: "flat panels plus a parts list saying which panel bolts to which", stands_for: "the byte stream: field values plus reference handles linking the objects" },
  { analogy: "posting the box", stands_for: "writing to a file or socket" },
  { analogy: "the recipient rebuilding it", stands_for: "deserialization" },
  { analogy: "what arrives is a different physical chair, identical in shape", stands_for: "a new object, equal in content but not ==" },
  { analogy: "the instructions only fit if the model number matches", stands_for: "serialVersionUID; a changed class throws InvalidClassException" },
  { analogy: "the cushion is sold separately and isn’t in the box", stands_for: "a transient field, skipped and back as null or 0" },
  { analogy: "the rebuilt chair never went down the factory line with its quality checks", stands_for: "the constructor and its validation are never run: the root of the security problem" },
  { analogy: "anything bolted to the chair ships with it", stands_for: "the whole reachable graph is written; one non-serializable field throws NotSerializableException" },
];

export const PLOT_ANALOGY: AnalogyItem[] = [
  { analogy: "your address book says the Smiths live at plot #47", stands_for: "a reference field holding a heap address" },
  { analogy: "posted to another city, plot #47 is an unrelated building", stands_for: "the same address in another JVM or process" },
  { analogy: "the council renumbers plots during redevelopment, even in your own city", stands_for: "the garbage collector relocating objects and rewriting references" },
  { analogy: "“the Smiths, whose neighbour is person #2 named later in this letter”", stands_for: "stream handles: identity by position within the payload" },
  { analogy: "the recipient lays out their own street with their own numbering", stands_for: "new objects at new addresses, graph topology preserved" },
];

export const HEAP_OBJECT = `0x7f3a2c001a40:  [ mark word ][ klass pointer ]     <- the header
                 [ age: 42 ]                        <- a primitive field, inline
                 [ name:    0x7f3a2c0019c0 ]        <- a REFERENCE field: an address
                 [ address: 0x7f3a2c001b80 ]        <- another address`;

export const ADDRESS_REASONS = [
  <>
    <strong>Address spaces are per-process.</strong> The same number refers to something else, or nothing, in another process, and ASLR
    changes the layout on every launch.
  </>,
  <>
    <strong>The garbage collector moves objects.</strong> Even inside one JVM an address goes stale: compacting collectors (Serial,
    Parallel, G1) copy live objects and rewrite every reference, and ZGC and Shenandoah relocate them concurrently with your code.
  </>,
  <>
    <strong>Layout is JVM-, version- and platform-specific:</strong> header size, field order and padding, compressed oops, endianness.
  </>,
  <>
    <strong>Most of the header isn’t your data:</strong> lock state, GC age and the identity hash describe this object’s life in this JVM.
  </>,
];

export const STREAM_SKETCH = `0xAC 0xED 0x00 0x05        stream magic + version
TC_OBJECT ... User ...     first User    -> handle 0x7E0002 (say)
  TC_OBJECT ... Address    its address   -> handle 0x7E0003
TC_OBJECT ... User ...     second User   -> handle 0x7E0004
  TC_REFERENCE 0x007E0003  same address  -> 5 bytes, no contents repeated`;

export const HANDLE_BULLETS = [
  <>
    <strong>Sharing survives.</strong> Two users referencing one address write it once; after reading, both point at one object again.
  </>,
  <>
    <strong>Cycles terminate.</strong> <code>a.b = b; b.a = a</code> writes a, starts b, meets the back-reference to a&rsquo;s handle and stops.
  </>,
  <>
    <strong>The result is topologically equivalent, physically unrelated:</strong> the same who-points-to-whom at different addresses, and{" "}
    <code>deserialized != original</code>.
  </>,
];

export const HANDLE_DETAILS = [
  <>
    The writer keeps a counter starting at <code>baseWireHandle = 0x7E0000</code> and an <strong>identity-based</strong> map (keyed by{" "}
    <code>==</code>, not <code>equals</code>) of object to handle, handed out in order of first appearance.
  </>,
  <>
    Handles go to class descriptors, strings, arrays and enum constants too, which is why 10,000 <code>User</code>s carry the class
    descriptor once.
  </>,
  <>
    A repeat of the same instance writes <code>TC_REFERENCE</code> (<code>0x71</code>) plus a 4-byte handle: <strong>5 bytes instead of the whole object</strong>.
  </>,
  <>The reader keeps the mirror array, handle to object; a back-reference is a lookup returning the same instance it already built.</>,
];

export const HANDLE_CONSEQUENCES = [
  <>
    <strong>A long-lived <code>ObjectOutputStream</code> never forgets.</strong> The handle table strongly references every object ever
    written, so a stream held open for hours is a leak by design. <code>reset()</code> clears both tables and restarts numbering.
  </>,
  <>
    <strong>Re-writing a mutated object sends only the handle, not the new state.</strong> The receiver keeps seeing the old values.
  </>,
];

export const REWRITE_CODE = `out.writeObject(order)       // full contents
order.status = Status.SHIPPED // mutate
out.writeObject(order)       // just TC_REFERENCE: the receiver still sees PENDING!

out.reset()                  // fix: forget the handle table, so the object is written fresh
// or: out.writeUnshared(order)  // write without participating in handle sharing`;

export const PROCESS_BOUND = [
  <>
    <strong>
      <code>transient</code> exists because some state is process-bound.
    </strong>{" "}
    An open <code>Socket</code>, a <code>FileChannel</code>, a thread, a JDBC <code>Connection</code>, a held lock: each holds a number
    that indexes this OS process&rsquo;s resources. Copied elsewhere it dangles, so mark it <code>transient</code> and re-establish it
    after reading.
  </>,
  <>
    <strong>The class itself is re-resolved, not transported.</strong> The stream carries the class <em>name</em> and{" "}
    <code>serialVersionUID</code>; the reader looks the name up through its own classloader (a class&rsquo;s identity is the name plus the
    loader). Absent: <code>ClassNotFoundException</code>; a different version: <code>InvalidClassException</code>. <strong>Enum
    constants</strong> are written by name and resolved to the existing constant, so enum identity survives, which is why an enum is the
    most robust serializable singleton.
  </>,
];

export const USER_CODE = `class User(
    val name: String,                     // written
    val age: Int,                         // written
    val address: Address,                 // written: Address must also be Serializable
    @Transient var password: String?,     // SKIPPED: comes back null
) : Serializable {
    companion object {
        private const val serialVersionUID = 1L   // always declare this explicitly
        var appName = "demo"                      // SKIPPED: static state belongs to the class, not the instance
    }
}

// write
ObjectOutputStream(FileOutputStream("user.ser")).use { it.writeObject(user) }

// read
val u = ObjectInputStream(FileInputStream("user.ser")).use { it.readObject() as User } // ClassNotFoundException if the class is missing`;

export const NO_CONSTRUCTOR_CODE = `class User(name: String) : Serializable {
    private var tags: MutableList<String> = mutableListOf()  // initializer NEVER runs during deserialization
    private val version: Int
    init {                                                    // NEVER runs
        validate(name)
        audit("constructed")
        version = 1
    }
}`;

export const NO_CONSTRUCTOR_STEPS = [
  <>
    Ask <code>ReflectionFactory.newConstructorForSerialization</code> for a synthetic constructor that runs the{" "}
    <strong>no-arg constructor of the nearest non-<code>Serializable</code> superclass</strong>, usually just <code>Object()</code>.
  </>,
  <>Allocate the object with it: it exists but is entirely blank.</>,
  <>Set each serializable field <strong>directly</strong>, reflectively, including <code>final</code> ones.</>,
  <>Call your <code>readObject</code> if you wrote one, per class in the hierarchy, superclass first.</>,
];

export const NO_CONSTRUCTOR_CONSEQUENCES = [
  <>
    <strong>A field absent from the stream is <code>null</code>/<code>0</code>, not its initializer value.</strong> Add{" "}
    <code>tags = mutableListOf()</code> in v2, read v1 data, and <code>tags</code> is <code>null</code>: an NPE far from the cause. Fix it in{" "}
    <code>readObject</code>.
  </>,
  <>
    <strong><code>final</code> fields aren&rsquo;t what the constructor promised:</strong> they are assigned from the stream.
  </>,
  <>
    <strong>Validation is skipped</strong>, so <code>readObject</code> is <em>another public constructor accepting arbitrary bytes</em>:
    re-validate and defensively copy.
  </>,
  <>
    <strong>Injected or derived state is missing:</strong> a <code>transient</code> logger, a Spring-injected collaborator or a cached
    total is blank until you rebuild it.
  </>,
  <>
    <strong>Singletons get duplicated</strong>, which is what <code>readResolve()</code> and enums fix.
  </>,
];

export const NO_CONSTRUCTOR_WHY =
  "Why it works this way: the goal is to restore state that already existed, and a constructor is the wrong tool. It may need arguments the stream can’t supply, may reject values that were valid in an older version, and may have side effects (registering listeners, opening resources, writing audit rows) that must not happen again. The mechanism isn’t unique: Unsafe.allocateInstance, Objenesis, Kryo and Hibernate’s lazy proxies all create objects without running constructors.";

export const NO_CONSTRUCTOR_EXCEPTIONS = [
  <>
    <code>Externalizable</code> requires a <strong>public no-arg constructor and does call it</strong> before <code>readExternal</code>.
  </>,
  <>
    A <strong>record</strong> is rebuilt through its <strong>canonical constructor</strong>, so validation runs.
  </>,
  <>
    The <strong>serialization-proxy pattern</strong> routes reconstruction through a real constructor on purpose.
  </>,
];

export const FIELD_ORDER_CODE = `class User(
    private val name: String,      // declared 1st
    private val age: Int,          // declared 2nd
    private val active: Boolean,   // declared 3rd
    private val address: Address,  // declared 4th
) : Serializable
// Written as: active, age  (primitives, alphabetical)
//         then address, name  (references, alphabetical)`;

export const FIELD_ORDER_RULES = [
  <>
    <strong>Superclass data first:</strong> the stream is per-class blocks from the topmost <code>Serializable</code> superclass down,
    each with its own descriptor, field block and <code>writeObject</code>/<code>readObject</code>.
  </>,
  <>
    <strong>Within a class: primitives first, then object references.</strong>
  </>,
  <>
    <strong>Within each group: alphabetical by field name.</strong>
  </>,
];

export const FIELD_ORDER_WHY =
  "Not declaration order, because the spec can’t rely on anything else: Class.getDeclaredFields() has an explicitly unspecified order and a compiler may emit fields in any order, so bytes from one compiler could be unreadable by another build of the same class.";

export const READ_BY_NAME =
  "Reading matches by name and type, not position. The stream is self-describing, so ObjectInputStream maps stream fields to local fields by name+type: a stream-only field is skipped, a local-only field gets its default (null/0, not its initializer). The auto-computed serialVersionUID sorts fields by name and methods by signature too, so shuffling declarations is safe while renaming one is not. HotSpot’s in-memory layout has nothing to do with any of this.";

export const CUSTOM_ORDER_CODE = `private fun writeObject(out: ObjectOutputStream) {
    out.defaultWriteObject()      // the canonical block, in spec order
    out.writeInt(checksum)        // then YOUR data, in YOUR order
    out.writeUTF(region)
}
private fun readObject(inp: ObjectInputStream) {
    inp.defaultReadObject()
    checksum = inp.readInt()      // must read in the SAME order
    region = inp.readUTF()        // swap these two lines and you get garbage
}                                 // or StreamCorruptedException / EOFException

// name-based alternative: adding a field later is a non-event
val f = inp.readFields()
checksum = f.get("checksum", 0)`;

export const HOOKS_CODE = `// 1. Custom read/write: private, with these exact names and parameter types
private fun writeObject(out: ObjectOutputStream) {
    out.defaultWriteObject()                // write the normal fields first
    out.writeUTF(encrypt(password))         // then handle the transient one yourself
}
private fun readObject(inp: ObjectInputStream) {
    inp.defaultReadObject()
    password = decrypt(inp.readUTF())
    if (age < 0) throw InvalidObjectException("age")   // validate: the ctor did NOT run
}

// 2. readResolve: swap the deserialized instance for another (protects singletons)
private fun readResolve(): Any = INSTANCE

// 3. writeReplace: serialize a stand-in instead (the "serialization proxy" pattern)
private fun writeReplace(): Any = UserProxy(this)`;

export const HOOK_BULLETS = [
  <>
    <strong><code>Externalizable</code></strong> goes further: you implement <code>writeExternal</code>/<code>readExternal</code> and
    control every byte, including the superclass state. It needs a public no-arg constructor, which <em>is</em> called on read.
  </>,
  <>
    <strong>The serialization proxy pattern</strong> (Effective Java, Item 90) is the safest form: serialize a small private nested class
    holding the logical state and rebuild the real object through its normal constructor in <code>readResolve()</code>, so invariants are enforced.
  </>,
  <>
    <strong>Records</strong> (Java 16+; <code>@JvmRecord data class</code> in Kotlin) serialize their components and deserialize
    <strong> through the canonical constructor</strong>, so validation runs. <code>writeObject</code>/<code>readObject</code>/{" "}
    <code>Externalizable</code> customization is deliberately ignored (<code>writeReplace</code>/<code>readResolve</code> still apply). That
    closes the invariant-bypass hole, but a record is still a class a hostile stream may name: <strong>records do not make untrusted
    input safe</strong>.
  </>,
];

export const UID_TEXT =
  "If you don’t declare it, the JVM computes one from the class’s structure (name, fields, methods, modifiers), so adding a field or renaming a method silently changes it and old bytes stop loading with InvalidClassException. It can even differ between compilers. Declare it explicitly and keep it stable while changes stay compatible.";

const T = (change: Change) => CHANGE_LABEL[change];

/** What actually happens when v1 bytes meet the changed class, computed by the same reader the sim uses. */
function outcome(change: Change, uidMode: "explicit" | "auto"): string {
  const classes = baseClasses({ passwordTransient: true, uidMode });
  const read = readStream(serializeGraph(classes, baseGraph({ sharedAddress: true, cycle: false })), evolve(classes, change));
  if (!read.ok) return `${read.exception}`;
  const notes = [
    ...new Set(read.defaulted.filter((d) => d.field !== "password").map((d) => `${d.field} comes back ${d.field === "years" ? "0 (alice's 30 is lost)" : "null"}`)),
    ...new Set(read.ignored.map((d) => `${d.field} skipped`)),
  ];
  return notes.length > 0 ? `reads: ${notes.join("; ")}` : "reads fine";
}

export const COMPAT_ROWS: DataTableRow[] = CHANGES.map((c) => row(c, b(T(c)), outcome(c, "explicit"), outcome(c, "auto")));

export const OVERRIDE_INTRO =
  "Default serialization is convenient, but it makes your private field layout the wire format. That is rarely what you want, for four reasons.";

export const INEFFICIENT_BULLETS = [
  <>
    <strong>Unused capacity.</strong> An <code>ArrayList</code> with <code>size == 3</code> and capacity 1000 would write an{" "}
    <code>Object[1000]</code>: 997 <code>TC_NULL</code> markers. A <code>HashMap</code> would write its whole table.
  </>,
  <>
    <strong>Per-node framing.</strong> A <code>LinkedList</code>&rsquo;s internals wrap each element in a <code>Node</code> (marker,
    descriptor reference, handle, three fields): easily 2 to 3 times the bytes.
  </>,
  <>
    <strong>Derived and cached state:</strong> memoized hash codes, <code>modCount</code>, cached views, totals. Recomputable, and some
    wrong to restore.
  </>,
];

export const STACK_TEXT =
  "writeObject walks the graph depth-first on the Java call stack. In a chain where each node references the next, serializing node 1 recurses into node 2 while node 1’s frames are still live, so N elements need N nested levels. With a 512 KB to 1 MB thread stack that is a StackOverflowError at a few thousand elements, mid-write, leaving a truncated stream; readObject recurses symmetrically, so a stream written on a big-stack thread can still fail to load elsewhere.";

export const STACK_CODE = `// Default form: depth = number of elements -> StackOverflowError on long chains
//   (defaultWriteObject writes first, which writes next, which writes next ...)

// Custom form: depth = 1 per element, iterative -> no stack growth at all
var x = first
while (x != null) { s.writeObject(x.item); x = x.next }`;

export const STACK_AFTER =
  "This is why LinkedList marks first/last transient. It bites user code too: hand-rolled linked lists, parent/child trees serialized through their links, long Exception.cause chains and JPA entity graphs.";

export const CONTRACT_BULLETS = [
  <>
    Rename <code>elementData</code> to <code>items</code>: old data no longer loads.
  </>,
  <>Change a field&rsquo;s type, move it to a superclass or restructure the hierarchy: incompatible.</>,
  <>Replace an array with chunked segments: impossible without breaking every stored byte.</>,
];

export const CONTRACT_AFTER =
  "Compare the JDK: HashMap gained treeified bins in Java 8, ArrayList lazy empty-array allocation, List.of whole new immutable classes, and data written by Java 6 still reads today, because none of those classes ever serialized their representation. Choosing transient plus writeObject is choosing which promises you will keep forever.";

export const DEFENSIVE_CODE = `private fun readObject(inp: ObjectInputStream) {
    inp.defaultReadObject()
    items = ArrayList(items)                 // defensive COPY of mutable components:
                                             // the stream may hold an extra reference to
                                             // the original ("stolen reference" attack),
                                             // letting the attacker mutate it afterwards
    if (start.isAfter(end)) throw InvalidObjectException("start after end")  // re-validate
}`;

export const ESCAPE_HATCH_CODE = `companion object {
    @JvmStatic private val serialPersistentFields = arrayOf(
        ObjectStreamField("size", Int::class.javaPrimitiveType),   // the wire contract, independent of real fields
    )
}
private fun writeObject(out: ObjectOutputStream) {
    val f = out.putFields()
    f.put("size", computeSize())                  // fill the declared form however you like
    out.writeFields()
}`;

export const OVERRIDE_SUMMARY: DataTableRow[] = [
  row("inefficient", "Writes representation, not content", "Bloated streams (null slots, wrapper nodes, caches)", <><code>transient</code> internals and write the logical state in <code>writeObject</code></>),
  row("stack", "Depth-first recursion over links", <><code>StackOverflowError</code> mid-write on long chains</>, <>Iterate in <code>writeObject</code>; rebuild in a loop in <code>readObject</code></>),
  row("contract", "Private fields become the contract", "Renaming a field breaks old data forever", <>Design the form deliberately: <code>transient</code>, <code>serialPersistentFields</code> or a proxy</>),
  row("ctor", "Constructor never runs", "Invalid or maliciously crafted objects", "Validate and defensively copy in readObject, or use a proxy so the real constructor runs"),
];

export const DISCOURAGED_POINTS = [
  <>
    <strong>It breaks encapsulation.</strong> Your private fields <em>are</em> the wire format; rename one and you break compatibility
    with old data.
  </>,
  <>
    <strong>It bypasses constructors.</strong> No constructor, no validation, no final-field guarantees: an object can exist in a state
    your class considers impossible.
  </>,
  <>
    <strong>It&rsquo;s Java-only</strong>, and the bytes are opaque to every debugging tool.
  </>,
  <>
    <strong>It&rsquo;s neither compact nor fast</strong> compared with purpose-built formats, because it writes class metadata alongside the data.
  </>,
];

export const FILTER_CODE = `// JEP 290 (Java 9, backported to 8u121): allow only known-safe classes, reject everything else.
// Patterns are checked in order and the first match decides; classes that match NO pattern are
// UNDECIDED, which counts as allowed, so the trailing "!*" is what makes this an allowlist.
val filter = ObjectInputFilter.Config.createFilter(
    "com.myapp.dto.*;java.util.ArrayList;java.lang.String;java.lang.Number;maxdepth=10;maxbytes=100000;!*"
)
inp.objectInputFilter = filter          // per stream; or -Djdk.serialFilter for the whole JVM`;

export const INSTEAD_ROWS: DataTableRow[] = [
  row("json", b("JSON (Jackson, Gson)"), "Text, self-describing", "REST APIs, config, logs, anything a human may read", "Verbose; no schema by default; dates and precision need care"),
  row("proto", b("Protocol Buffers / Thrift"), "Binary, schema-first (.proto)", "Service-to-service RPC (gRPC), strict versioned contracts", "Needs a schema and codegen; not human-readable"),
  row("avro", b("Avro"), "Binary, schema travels with or beside the data", "Kafka topics, data lakes, schema-registry setups", "Schema management overhead"),
  row("msgpack", b("MessagePack / CBOR"), "Binary JSON-ish", "A compact wire format keeping JSON’s flexibility", "Less tooling than JSON or protobuf"),
  row("kotlinx", b("kotlinx.serialization"), "Compile-time generated serializers; JSON, protobuf or CBOR", "Kotlin services and Multiplatform; no reflection, so no classpath gadgets", "Kotlin-only; needs the compiler plugin and @Serializable on every type; polymorphism needs a sealed hierarchy or registered subclasses"),
  row("kryo", b("Kryo / FST"), "Binary, JVM-only", "Fast internal caching, Spark-style shuffles", "Java-only; version-fragile; the untrusted-data caveats apply (Kryo’s class registration is the filter)"),
  row("java", b("Java Serializable"), "Binary, JVM-only, class-coupled", "Legacy interop only", "The security, versioning and coupling problems above"),
];

export const DEFAULT_ADVICE =
  "Practical default: JSON for anything external or human-facing, protobuf or Avro when you need compactness and a strict schema, and records plus Jackson for DTOs inside a Spring app.";

export const JSON_VS_CODE = `// JDK: no type argument needed: the class name is inside the bytes
val u = inp.readObject() as User

// Jackson: YOU supply the type; the JSON is just a document
val u2 = mapper.readValue(json, User::class.java)   // or mapper.readValue<User>(json) with jackson-module-kotlin

// kotlinx.serialization: also you supply the type, and the serializer is generated at compile time
val u3 = Json.decodeFromString<User>(json)`;

export const JSON_ROWS: DataTableRow[] = [
  row("payload", b("What’s in the payload"), "Class name, serialVersionUID, all non-static, non-transient fields", "Whatever properties are visible (public getters by default)"),
  row("rebuilt", b("How the object is rebuilt"), <>Memory allocated directly, <strong>your constructor never runs</strong>, private fields set reflectively</>, <>A <strong>normal constructor</strong> (no-arg plus setters, <code>@JsonCreator</code>, or a record&rsquo;s canonical constructor), so validation runs</>),
  row("optin", b("Class must opt in"), <>Every class in the graph must <code>implement Serializable</code></>, "Nothing required; plain classes and records work"),
  row("graph", b("Object graph"), <>A true graph: <strong>handles</strong> preserve sharing and cycles</>, <>A <strong>tree</strong>: shared objects are duplicated; cycles blow up unless you add <code>@JsonIdentityInfo</code>/<code>@JsonBackReference</code></>),
  row("fidelity", b("Type fidelity"), "Exact: a LinkedList returns a LinkedList, subclass identity preserved", <>Lossy: one number type, <code>Object</code>-typed fields land as <code>LinkedHashMap</code>/<code>Integer</code>/<code>Double</code>, dates need configuration, subclasses need <code>@JsonTypeInfo</code></>),
  row("hide", b("Hiding a field"), <><code>transient</code></>, <><code>@JsonIgnore</code>. <strong><code>transient</code> is not reliably honoured:</strong> a transient field with a public getter is still serialized</>),
  row("read", b("Readable / debuggable"), "Opaque binary", "Text you can curl, grep, diff and paste into a bug report"),
  row("lang", b("Cross-language"), "Java only", "Any language"),
  row("evolve", b("Schema evolution"), <><code>serialVersionUID</code> plus strict field-compatibility rules</>, <>Tolerant once configured: plain Jackson fails on unknown properties by default, Spring Boot turns <code>FAIL_ON_UNKNOWN_PROPERTIES</code> off; missing ones take the constructor default</>),
  row("untrusted", b("Untrusted input"), "Instantiates arbitrary classpath classes: gadget-chain RCE", <>Instantiates only the type you asked for, <strong>unless</strong> you enable polymorphic default typing, which has produced a long line of CVEs</>),
  row("size", b("Size / speed"), "Compact-ish but carries class metadata", "Larger (text), compresses well, Jackson is fast; binary variants (Smile, CBOR) close the size gap"),
];

export const JSON_SECURITY =
  "The security line is the one to internalise: Jackson is safer not because JSON is text, but because deserializing into a known target type means an attacker can’t choose which classes get constructed. Switch that off (activateDefaultTyping, or @JsonTypeInfo over an unconstrained base type) and you are back to the same class of vulnerability, which is why Jackson ships a PolymorphicTypeValidator and why the old enableDefaultTyping() is deprecated.";

export const CYCLE_CODE = `class Order(val items: MutableList<Item> = mutableListOf())
class Item(var order: Order? = null)    // bidirectional JPA-style relationship

// JDK serialization: fine, the cycle becomes a back-reference handle
// Jackson: JsonMappingException (infinite recursion, StackOverflowError) until you annotate:
//   @JsonManagedReference on items, @JsonBackReference on order (or @JsonIdentityInfo)`;

export const JSON_BOTTOM_LINE =
  "JSON via Jackson is the right default for APIs, config, logs and cross-service messages, and it’s safer by construction. JDK serialization’s one real advantage is that it faithfully restores an exact Java object graph, which is why frameworks still use it for session replication and JVM-to-JVM caching, and why it’s dangerous on untrusted input.";

export const COLLECTIONS_INTRO =
  "Both implement Serializable, and both deliberately refuse to serialize their internal representation. Each declares its guts transient and supplies a custom writeObject/readObject that writes only the logical content: the element count, then the elements in order. The snippets below are abbreviated JDK source, quoted in Java on purpose (it is the JDK’s own code, not code you would write).";

export const COLLECTIONS_CODE = `// java.util.ArrayList
private transient Object[] elementData;          // the backing array is NOT serialized
private int size;
private void writeObject(ObjectOutputStream s) {
    s.defaultWriteObject();                      // writes \`size\`
    s.writeInt(size);
    for (int i = 0; i < size; i++) s.writeObject(elementData[i]);
}

// java.util.LinkedList
transient int size;
transient Node<E> first, last;                   // the Node chain is NOT serialized
private void writeObject(ObjectOutputStream s) {
    s.defaultWriteObject();
    s.writeInt(size);
    for (Node<E> x = first; x != null; x = x.next) s.writeObject(x.item);
}`;

export const COLLECTIONS_AFTER =
  "So the two byte streams have nearly identical shape: class descriptor, a count, the elements. Only the class name and serialVersionUID in the header differ, and how each rebuilds itself on read (ArrayList allocates one array and fills it; LinkedList allocates a Node per element and links them).";

export const COLLECTIONS_WHY = [
  <>
    A naive <code>LinkedList</code> would serialize its <code>Node</code> graph: three objects&rsquo; worth of overhead per element, and{" "}
    <code>writeObject</code> would recurse through <code>node.next</code> and overflow the stack on a long list. An iterative loop avoids both.
  </>,
  <>
    A naive <code>ArrayList</code> would serialize its whole backing array including unused null slots: 997 nulls for 3 elements at capacity 1000.
  </>,
  <>
    It is the serialization-proxy idea again: <strong>serialize logical state, not representation</strong>, which also frees the JDK
    collections to change internals without breaking old data.
  </>,
];

export const COLLECTION_ROWS: DataTableRow[] = [
  row("size", b("Stream size for the same elements"), "Essentially identical: count plus elements", "Essentially identical (its larger heap footprint doesn’t reach the wire)"),
  row("lost", b("What’s lost"), <><strong>Capacity</strong>: the deserialized list has capacity == size, effectively <code>trimToSize()</code></>, "Nothing; there is no capacity concept"),
  row("read", b("Read cost"), "One array allocation, then fill", <>One <code>Node</code> allocation <strong>per element</strong>: slower, more GC pressure</>),
  row("class", b("Class that comes back"), <><code>ArrayList</code></>, <><code>LinkedList</code>: the concrete class is baked into the stream, so you can&rsquo;t read one as the other</>),
];

export const COLLECTION_JSON_NOTE =
  "That last row is a real difference from JSON: JDK serialization preserves the concrete implementation, while Jackson reading into a List<T> field gives you an ArrayList regardless of what was written.";

export const COLLECTION_GOTCHAS = [
  <>
    <strong><code>HashMap</code>/<code>HashSet</code></strong> follow the same pattern: <code>table</code> is transient and the stream
    carries capacity, load factor, size and entries; the map <strong>re-inserts and rehashes on read</strong>, so iteration order can
    differ after a round trip if a key&rsquo;s <code>hashCode</code> isn&rsquo;t stable across JVMs (anything relying on identity hash).
  </>,
  <>
    <strong><code>subList()</code> views are not serializable:</strong> <code>NotSerializableException</code> on{" "}
    <code>AbstractList$SubList</code>. Wrap in <code>ArrayList(view)</code> first. The same holds for most view types (<code>keySet()</code>, <code>values()</code>, <code>entrySet()</code> of some maps).
  </>,
  <>
    <strong><code>List.of(...)</code></strong> is serializable but goes through a <code>writeReplace</code> proxy (
    <code>ImmutableCollections.CollSer</code>) and comes back immutable: the proxy pattern living in the JDK.
  </>,
  <>
    <strong>Elements must be serializable too.</strong> The collection being <code>Serializable</code> says nothing about its contents;
    one bad element throws <code>NotSerializableException</code> naming that element&rsquo;s class, not the list.
  </>,
];

export const MEET_BULLETS = [
  <>
    <strong>Session replication / clustering:</strong> Tomcat, Spring Session (with JDK serialization configured), and caches such as
    Hazelcast, Ignite and Infinispan require <code>Serializable</code> values by default.
  </>,
  <>
    <strong>RMI, JMX and older EJB remoting</strong> are built on it.
  </>,
  <>
    <strong><code>HttpSession</code> attributes</strong> must be serializable the moment you enable session persistence across restarts.
  </>,
  <>
    <strong>Serializable lambdas:</strong> casting a lambda to a <code>Serializable</code> functional interface (query DSLs such as
    QueryDSL, jOOQ method references) uses this machinery.
  </>,
  <>
    <strong><code>Exception</code> and most JDK value types</strong> implement <code>Serializable</code>, which is why exceptions cross
    RMI boundaries.
  </>,
];

export const GOTCHAS: Pitfall[] = [
  { mistake: "Missing serialVersionUID", consequence: "InvalidClassException after an unrelated code change. Declare it explicitly from day one." },
  { mistake: "A transient field needed at runtime", consequence: "An NPE on a field that was populated before. Restore it in readObject, or recompute lazily." },
  { mistake: "A field’s class isn’t serializable", consequence: "NotSerializableException naming a nested type. Make it serializable, mark it transient, or use a DTO." },
  { mistake: "A singleton broken by deserialization", consequence: "Two “singleton” instances exist. Use readResolve(), or make it an enum." },
  { mistake: "A non-serializable superclass", consequence: "InvalidClassException: the superclass needs an accessible no-arg constructor." },
  { mistake: "A long-lived ObjectOutputStream", consequence: "Memory grows, because the handle table retains every object written. reset() periodically." },
  { mistake: "Re-writing a mutated object on the same stream", consequence: "The receiver keeps seeing the old state (only a 5-byte back-reference was sent). reset() before re-writing, or writeUnshared." },
  { mistake: "Deserializing untrusted input", consequence: "Remote code execution. Don’t; otherwise an ObjectInputFilter allowlist." },
  { mistake: "Assuming identity survives", consequence: "deserialized != original, and equals may fail. Implement equals/hashCode by value." },
  { mistake: "Sensitive data in fields", consequence: "Passwords and keys land in a file or cache in near-plaintext. transient plus explicit encryption in writeObject." },
];

export const YES = "If yes";
export const NO = "If no";
export const DECISION_OPTIONS = [YES, NO];

const d = (question: string, yes: string, yesEx: string, no: string, noEx: string): DecisionRow => ({
  question,
  answers: { [YES]: yes, [NO]: no },
  examples: { [YES]: yesEx, [NO]: noEx },
});

export const DECISION_ROWS: DecisionRow[] = [
  d("Does a non-Java consumer read it?", "JSON or protobuf", "A React app or a Python job consuming your API", "JSON is still the default; Java serialization only if something forces it", "Two Spring services you own sharing a cache: JSON or Kryo is still the better pick"),
  d("Is the data from an untrusted source?", "JSON or protobuf into a known DTO type; never Java serialization", "A public webhook payload", "Java serialization is tolerable, but only behind a strict ObjectInputFilter allowlist", "An internal RMI call between two services you own"),
  d("Do you need a strict, versioned contract?", "Protobuf or Avro with a schema registry", "Kafka events shared across teams", "JSON with tolerant readers", "An internal API where fields are added often"),
  d("Is it a short-lived internal cache where raw speed beats debuggability?", "Kryo or protobuf", "Spark shuffle data; a hot Redis cache of computed values", "JSON, so you can read it", "Cached API responses you want to GET and eyeball in Redis"),
  d("Must it survive class evolution over years?", "A schema-based format with explicit field numbers", "Event-sourced data replayed from 2019", "Java serialization’s brittleness is tolerable because the data is discarded soon", "A session stored for 30 minutes in a clustered Tomcat"),
  d("Are you forced into Serializable by a framework?", "Keep the class a thin DTO with an explicit serialVersionUID; use the serialization-proxy pattern if it has invariants", "Session attributes in a clustered Tomcat; a value object with validation rules", "Pick a format from the rows above", "The payload of a new REST endpoint"),
  d("Is it a record or an immutable value?", "Records serialize via the canonical constructor, so validation still runs", "A record Money(amount, currency)", "A mutable class needs readObject validation by hand", "A legacy JavaBean with setters"),
];

export const TAKEAWAYS = [
  <>
    Serialization turns an object <em>graph</em> into a self-contained byte sequence, because references are meaningless outside the
    running JVM; deserialization rebuilds a <strong>copy</strong>, never the same instance.
  </>,
  <>
    <code>Serializable</code> is a marker interface; the stream carries class metadata plus every non-<code>static</code>,
    non-<code>transient</code> field of the whole reachable graph, with handles for shared and cyclic references.
  </>,
  <>
    Always declare <code>serialVersionUID</code>: the auto-computed value changes when the class does, and old data stops loading.
  </>,
  <>
    Deserialization <strong>does not call your constructor</strong>: validate in <code>readObject</code>, use <code>readResolve</code> for
    singletons, or better the serialization-proxy pattern. Records fix the invariants, not the security problem.
  </>,
  <>
    Never deserialize untrusted data: gadget chains turn it into remote code execution. If unavoidable, install an{" "}
    <code>ObjectInputFilter</code> allowlist that ends in <code>!*</code>.
  </>,
  <>The serialized form becomes a permanent public API coupled to your private fields, the deep reason it&rsquo;s considered a design mistake.</>,
  <>For anything new: JSON for external or human-facing data, protobuf or Avro for compact versioned contracts, Kryo for JVM-internal speed. Java serialization is for legacy interop.</>,
];
