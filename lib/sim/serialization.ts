/**
 * Java serialization, mechanism by mechanism. A writer that walks an object graph and emits a
 * stream the way ObjectOutputStream does (class descriptors, handles from 0x7E0000, canonical field
 * order, TC_REFERENCE for anything seen before); a reader that rebuilds a copy and applies
 * ObjectStreamClass's compatibility rules (UID, field name+type, defaults instead of initializers);
 * a Jackson-style JSON round trip for contrast (tree, not graph); and the JEP 290 ObjectInputFilter
 * pattern rules applied to a deserialization gadget chain. Pure and deterministic.
 */

// ---------- classes and object graphs ----------

export const BASE_HANDLE = 0x7e0000;

export type FieldType = string; // "int" | "long" | "boolean" | "String" | a class name
export type FieldDef = { name: string; type: FieldType; transient?: boolean; initializer?: string };
export type ClassDef = {
  name: string;
  fields: FieldDef[];
  methods: string[];
  /** explicit: `serialVersionUID = 1L`. auto: the JVM hashes the class's structure. */
  uidMode: "explicit" | "auto";
};
export type ClassSet = Record<string, ClassDef>;

export type Value = number | boolean | string | null | { ref: string };
export type Obj = { id: string; cls: string; values: Record<string, Value> };
export type Graph = { objects: Record<string, Obj>; roots: string[] };

const PRIM_SIZE: Record<string, number> = { int: 4, long: 8, boolean: 1 };
const PRIM_SIG: Record<string, string> = { int: "I", long: "J", boolean: "Z" };

export function isPrimitive(type: FieldType): boolean {
  return type in PRIM_SIZE;
}

/** The JVM type signature the stream stores for a field: `I`, `J`, `Z`, `Ljava/lang/String;`, `LAddress;`. */
export function signature(type: FieldType): string {
  if (isPrimitive(type)) return PRIM_SIG[type];
  return type === "String" ? "Ljava/lang/String;" : `L${type};`;
}

export function defaultValue(type: FieldType): Value {
  if (type === "int" || type === "long") return 0;
  if (type === "boolean") return false;
  return null;
}

const EXPLICIT_UID = "0000000000000001";

function fnv(text: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/**
 * The serialVersionUID the stream carries. Explicit: the 1L you declared. Auto: derived from the
 * class's name, its non-transient field names and types (sorted by name) and its method names, so
 * any structural change moves it. (The JDK hashes the same canonical description with SHA-1; this
 * uses a small FNV-1a hash so the sim stays dependency-free.)
 */
export function classUid(cls: ClassDef): string {
  if (cls.uidMode === "explicit") return EXPLICIT_UID;
  const fields = cls.fields
    .filter((f) => !f.transient)
    .map((f) => `${f.name}:${signature(f.type)}`)
    .sort();
  const description = `${cls.name}|${fields.join(",")}|${[...cls.methods].sort().join(",")}`;
  return fnv(description, 0x811c9dc5).toString(16).padStart(8, "0") + fnv(description, 0x1234567).toString(16).padStart(8, "0");
}

/** The order the stream writes fields in: primitives first, then references, each alphabetical by name. Transient fields are skipped. */
export function serializedFields(cls: ClassDef): FieldDef[] {
  const byName = (a: FieldDef, b: FieldDef) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const kept = cls.fields.filter((f) => !f.transient);
  return [...kept.filter((f) => isPrimitive(f.type)).sort(byName), ...kept.filter((f) => !isPrimitive(f.type)).sort(byName)];
}

export type GraphOptions = { sharedAddress: boolean; cycle: boolean; passwordTransient: boolean; uidMode: "explicit" | "auto" };

export const DEFAULT_OPTIONS: GraphOptions = { sharedAddress: true, cycle: true, passwordTransient: true, uidMode: "explicit" };

export function baseClasses(options: Pick<GraphOptions, "passwordTransient" | "uidMode">): ClassSet {
  return {
    User: {
      name: "User",
      uidMode: options.uidMode,
      methods: ["getName()"],
      fields: [
        { name: "name", type: "String" },
        { name: "age", type: "int" },
        { name: "password", type: "String", transient: options.passwordTransient },
        { name: "friend", type: "User" },
        { name: "address", type: "Address" },
      ],
    },
    Address: { name: "Address", uidMode: options.uidMode, methods: [], fields: [{ name: "city", type: "String" }] },
  };
}

/** Two users, optionally sharing one Address and optionally pointing at each other. */
export function baseGraph(options: Pick<GraphOptions, "sharedAddress" | "cycle">): Graph {
  const objects: Record<string, Obj> = {
    alice: { id: "alice", cls: "User", values: { name: "alice", age: 30, password: "hunter2", friend: options.cycle ? { ref: "bob" } : null, address: { ref: "home" } } },
    bob: { id: "bob", cls: "User", values: { name: "bob", age: 28, password: "swordfish", friend: options.cycle ? { ref: "alice" } : null, address: { ref: options.sharedAddress ? "home" : "home2" } } },
    home: { id: "home", cls: "Address", values: { city: "Pune" } },
  };
  if (!options.sharedAddress) objects.home2 = { id: "home2", cls: "Address", values: { city: "Pune" } };
  return { objects, roots: ["alice", "bob"] };
}

// ---------- the writer: an ObjectOutputStream ----------

export type EntryKind = "header" | "object" | "classdesc" | "string" | "reference" | "null" | "primitive" | "reset";
export type StreamEntry = { offset: number; size: number; kind: EntryKind; depth: number; label: string; handle?: number };

/** What an object looked like when first written; the reader rebuilds from these. Keys are "epoch.handle" so a reset() cannot collide. */
export type StreamValue = number | boolean | string | null | { handle: string };
export type StreamRecord = {
  key: string;
  cls: string;
  uid: string;
  fields: { name: string; type: FieldType }[];
  values: Record<string, StreamValue>;
};
export type Stream = { entries: StreamEntry[]; records: StreamRecord[]; roots: string[]; bytes: number };

export type WriteOp =
  | { op: "write"; id: string; unshared?: boolean }
  | { op: "reset" }
  | { op: "mutate"; id: string; field: string; value: Value };

export const hex = (handle: number) => `0x${handle.toString(16).toUpperCase().padStart(6, "0")}`;

class Writer {
  entries: StreamEntry[] = [];
  records: StreamRecord[] = [];
  roots: string[] = [];
  private offset = 0;
  private epoch = 0;
  private nextHandle = BASE_HANDLE;
  private table = new Map<string, { handle: number; key: string }>();
  private graph: Graph;

  constructor(
    private classes: ClassSet,
    graph: Graph,
  ) {
    this.graph = structuredClone(graph);
    this.emit("header", 4, 0, "magic AC ED, version 00 05");
  }

  private emit(kind: EntryKind, size: number, depth: number, label: string, handle?: number): StreamEntry {
    const entry: StreamEntry = { offset: this.offset, size, kind, depth, label, handle };
    this.entries.push(entry);
    this.offset += size;
    return entry;
  }

  private assign(): { handle: number; key: string } {
    const handle = this.nextHandle++;
    return { handle, key: `${this.epoch}.${handle}` };
  }

  get bytes(): number {
    return this.offset;
  }

  apply(op: WriteOp) {
    if (op.op === "reset") this.reset();
    else if (op.op === "mutate") this.graph.objects[op.id].values[op.field] = op.value;
    else this.roots.push(this.writeObject(op.id, 0, op.unshared ?? false));
  }

  private reset() {
    this.emit("reset", 1, 0, "TC_RESET: handle table cleared, numbering restarts");
    this.table.clear();
    this.nextHandle = BASE_HANDLE;
    this.epoch++;
  }

  private writeString(text: string, depth: number, label: string): string {
    const known = this.table.get(`s:${text}`);
    if (known) {
      this.emit("reference", 5, depth, `${label}: TC_REFERENCE → ${hex(known.handle)} "${text}"`);
      return known.key;
    }
    const h = this.assign();
    this.table.set(`s:${text}`, h);
    this.emit("string", 3 + text.length, depth, `${label}: TC_STRING "${text}"`, h.handle);
    return h.key;
  }

  private writeClassDesc(def: ClassDef, depth: number) {
    const known = this.table.get(`c:${def.name}`);
    if (known) {
      this.emit("reference", 5, depth, `class descriptor: TC_REFERENCE → ${hex(known.handle)} (${def.name})`);
      return;
    }
    const h = this.assign();
    this.table.set(`c:${def.name}`, h);
    const fields = serializedFields(def);
    // TC_CLASSDESC, name, uid, flags, field count, each field's typecode + name, TC_ENDBLOCKDATA, TC_NULL (no serializable superclass)
    const size = 1 + 2 + def.name.length + 8 + 1 + 2 + fields.reduce((sum, f) => sum + 1 + 2 + f.name.length, 0) + 1 + 1;
    this.emit("classdesc", size, depth, `TC_CLASSDESC ${def.name}, uid ${classUid(def)}, fields ${fields.map((f) => f.name).join(", ") || "none"}`, h.handle);
    for (const f of fields) if (!isPrimitive(f.type)) this.writeString(signature(f.type), depth + 1, `type of ${f.name}`);
  }

  private writeObject(id: string, depth: number, unshared: boolean): string {
    const known = this.table.get(`o:${id}`);
    if (known && !unshared) {
      this.emit("reference", 5, depth, `${id}: TC_REFERENCE → ${hex(known.handle)}, contents not repeated`);
      return known.key;
    }
    const obj = this.graph.objects[id];
    const def = this.classes[obj.cls];
    const entry = this.emit("object", 1, depth, `TC_OBJECT ${obj.cls} "${id}"`);
    this.writeClassDesc(def, depth + 1);
    const h = this.assign();
    if (!unshared) this.table.set(`o:${id}`, h);
    entry.handle = h.handle;
    const record: StreamRecord = {
      key: h.key,
      cls: def.name,
      uid: classUid(def),
      fields: serializedFields(def).map((f) => ({ name: f.name, type: f.type })),
      values: {},
    };
    this.records.push(record);
    for (const f of serializedFields(def)) {
      const v = obj.values[f.name] ?? defaultValue(f.type);
      if (isPrimitive(f.type)) {
        this.emit("primitive", PRIM_SIZE[f.type], depth + 1, `${f.name} = ${v}`);
        record.values[f.name] = v as number | boolean;
      } else if (v === null) {
        this.emit("null", 1, depth + 1, `${f.name}: TC_NULL`);
        record.values[f.name] = null;
      } else if (typeof v === "string") {
        this.writeString(v, depth + 1, f.name);
        record.values[f.name] = v;
      } else if (typeof v === "object") {
        record.values[f.name] = { handle: this.writeObject(v.ref, depth + 1, false) };
      }
    }
    return h.key;
  }
}

/** Run a sequence of writeObject / reset / mutate calls against one ObjectOutputStream. */
export function writeStream(classes: ClassSet, graph: Graph, ops: WriteOp[]): Stream {
  const writer = new Writer(classes, graph);
  for (const op of ops) writer.apply(op);
  return { entries: writer.entries, records: writer.records, roots: writer.roots, bytes: writer.bytes };
}

export function serializeGraph(classes: ClassSet, graph: Graph): Stream {
  return writeStream(classes, graph, graph.roots.map((id) => ({ op: "write", id })));
}

/** Count of TC_REFERENCE entries and the bytes they cost. */
export function referenceStats(stream: Stream): { count: number; bytes: number } {
  const refs = stream.entries.filter((e) => e.kind === "reference");
  return { count: refs.length, bytes: refs.reduce((s, e) => s + e.size, 0) };
}

// ---------- the reader: an ObjectInputStream ----------

export type ReadObj = { id: string; cls: string; values: Record<string, Value> };
export type ReadNote = { cls: string; field: string; detail: string };
export type ReadResult =
  | { ok: true; objects: Record<string, ReadObj>; roots: string[]; defaulted: ReadNote[]; ignored: ReadNote[] }
  | { ok: false; exception: "ClassNotFoundException" | "InvalidClassException" | "UnrecognizedPropertyException"; message: string };

/**
 * Rebuild objects from a stream against the classes as they are NOW. Mirrors ObjectStreamClass:
 * the class must exist, the serialVersionUID must match, fields are matched by name and type
 * (a same-named field with another type is fatal), stream-only fields are skipped, and local-only
 * fields get the type's default, never the initializer, because no constructor runs.
 */
export function readStream(stream: Stream, local: ClassSet): ReadResult {
  for (const rec of stream.records) {
    const def = local[rec.cls];
    if (!def) return { ok: false, exception: "ClassNotFoundException", message: rec.cls };
    const localUid = classUid(def);
    if (localUid !== rec.uid) {
      return {
        ok: false,
        exception: "InvalidClassException",
        message: `${rec.cls}; local class incompatible: stream classdesc serialVersionUID = ${rec.uid}, local class serialVersionUID = ${localUid}`,
      };
    }
    for (const sf of rec.fields) {
      const lf = serializedFields(def).find((f) => f.name === sf.name);
      if (lf && lf.type !== sf.type) {
        return { ok: false, exception: "InvalidClassException", message: `${rec.cls}; incompatible types for field ${sf.name}` };
      }
    }
  }

  const ids = new Map<string, string>(stream.records.map((r, i) => [r.key, `n${i + 1}`]));
  const objects: Record<string, ReadObj> = {};
  const defaulted: ReadNote[] = [];
  const ignored: ReadNote[] = [];
  for (const rec of stream.records) {
    const def = local[rec.cls];
    const values: Record<string, Value> = {};
    for (const lf of def.fields) {
      const inStream = !lf.transient && rec.fields.some((f) => f.name === lf.name);
      if (inStream) {
        const v = rec.values[lf.name];
        values[lf.name] = v !== null && typeof v === "object" ? { ref: ids.get(v.handle) as string } : v;
      } else {
        values[lf.name] = defaultValue(lf.type);
        const why = lf.transient ? "transient: never written" : "not in the stream";
        defaulted.push({ cls: rec.cls, field: lf.name, detail: lf.initializer ? `${why}; initializer ${lf.initializer} did not run` : why });
      }
    }
    for (const sf of rec.fields) {
      if (!def.fields.some((f) => f.name === sf.name && !f.transient)) ignored.push({ cls: rec.cls, field: sf.name, detail: "in the stream, no such field now: skipped" });
    }
    objects[ids.get(rec.key) as string] = { id: ids.get(rec.key) as string, cls: rec.cls, values };
  }
  const roots = stream.roots.map((k) => ids.get(k) as string);
  return { ok: true, objects, roots, defaulted, ignored };
}

// ---------- evolving the class ----------

export const CHANGES = ["none", "add-method", "add-field", "remove-field", "rename-field", "change-type", "rename-class"] as const;
export type Change = (typeof CHANGES)[number];

export const CHANGE_LABEL: Record<Change, string> = {
  none: "No change",
  "add-method": "Add a method",
  "add-field": "Add field email",
  "remove-field": "Remove field age",
  "rename-field": "Rename age to years",
  "change-type": "Change age: int to long",
  "rename-class": "Rename class User to Member",
};

/** The User class after a code change; Address is untouched. */
export function evolve(classes: ClassSet, change: Change): ClassSet {
  const user = structuredClone(classes.User);
  const next: ClassSet = { ...classes };
  switch (change) {
    case "add-method":
      user.methods.push("greet()");
      break;
    case "add-field":
      user.fields.push({ name: "email", type: "String", initializer: '""' });
      break;
    case "remove-field":
      user.fields = user.fields.filter((f) => f.name !== "age");
      break;
    case "rename-field":
      user.fields = user.fields.map((f) => (f.name === "age" ? { ...f, name: "years" } : f));
      break;
    case "change-type":
      user.fields = user.fields.map((f) => (f.name === "age" ? { ...f, type: "long" } : f));
      break;
    case "rename-class":
      delete next.User;
      user.name = "Member";
      next.Member = user;
      return next;
  }
  next.User = user;
  return next;
}

// ---------- identity checks on a rebuilt graph ----------

export type Identity = {
  /** Did the two users' addresses come back as one shared object? */
  sharedAddress: boolean | null;
  /** Does alice.friend.friend lead back to alice? */
  cycle: boolean | null;
  /** Number of distinct Address objects after the round trip. */
  addressObjects: number;
};

export function identity(objects: Record<string, ReadObj>, roots: string[]): Identity {
  const [a, b] = roots.map((r) => objects[r]);
  const refOf = (o: ReadObj | undefined, field: string): string | null => {
    const v = o?.values[field];
    return v && typeof v === "object" ? v.ref : null;
  };
  const addrs = new Set(Object.values(objects).filter((o) => o.cls === "Address").map((o) => o.id));
  const aAddr = refOf(a, "address");
  const bAddr = refOf(b, "address");
  const aFriend = refOf(a, "friend");
  const bFriend = refOf(b, "friend");
  return {
    sharedAddress: aAddr !== null && bAddr !== null ? aAddr === bAddr : null,
    cycle: aFriend !== null && bFriend !== null ? bFriend === a?.id && aFriend === b?.id : null,
    addressObjects: addrs.size,
  };
}

// ---------- JSON, for contrast: a tree, not a graph ----------

export type JsonWrite = { ok: true; text: string } | { ok: false; exception: string; message: string };

/**
 * Jackson-style: walks properties into a tree. A shared object is written once per path (duplicated);
 * a cycle recurses forever unless identity is enabled (@JsonIdentityInfo), which emits `@id` on first
 * sight and the bare id afterwards. The JSON also keeps `password` even when the field is `transient`,
 * because Jackson serialises the public getter: `transient` is not a JSON opt-out, use @JsonIgnore.
 */
export function writeJson(graph: Graph, options: { identity: boolean }): JsonWrite {
  const ids = new Map<string, number>();
  const stack: string[] = [];
  const walk = (id: string): unknown => {
    const obj = graph.objects[id];
    if (options.identity && ids.has(id)) return ids.get(id);
    if (!options.identity && stack.includes(id)) throw new Error(`${stack.join(".friend.")}.friend.${id}`);
    const out: Record<string, unknown> = {};
    if (options.identity) {
      ids.set(id, ids.size + 1);
      out["@id"] = ids.get(id);
    }
    stack.push(id);
    for (const [k, v] of Object.entries(obj.values)) out[k] = v !== null && typeof v === "object" ? walk(v.ref) : v;
    stack.pop();
    return out;
  };
  try {
    return { ok: true, text: JSON.stringify(graph.roots.map(walk), null, 2) };
  } catch (e) {
    const chain = (e as Error).message.split(".friend.").slice(0, 3).join(" -> ");
    return { ok: false, exception: "JsonMappingException", message: `Infinite recursion (StackOverflowError), through reference chain: ${chain} -> ...` };
  }
}

/**
 * Read JSON into the classes as they are now. It names no classes (the caller supplies the target
 * type), is tolerant (unknown properties ignored, as Spring Boot configures Jackson; missing ones
 * take the constructor's default), and cannot see shared references unless `@id`s are present.
 */
export function readJson(text: string, local: ClassSet, options: { identity: boolean }): ReadResult {
  const userDef = local.User ?? local.Member;
  const addrDef = local.Address;
  const parsed = JSON.parse(text) as Record<string, unknown>[];
  const objects: Record<string, ReadObj> = {};
  const byId = new Map<number, string>();
  let counter = 0;
  const defaulted: ReadNote[] = [];
  const ignored: ReadNote[] = [];

  const build = (node: unknown, def: ClassDef): string => {
    if (typeof node === "number" && options.identity) return byId.get(node) as string;
    const raw = node as Record<string, unknown>;
    const id = `n${++counter}`;
    if (options.identity && typeof raw["@id"] === "number") byId.set(raw["@id"], id);
    const values: Record<string, Value> = {};
    for (const f of def.fields) {
      if (!(f.name in raw)) {
        values[f.name] = f.initializer ? "" : defaultValue(f.type);
        defaulted.push({ cls: def.name, field: f.name, detail: f.initializer ? `missing in JSON: the constructor default ${f.initializer} applies` : "missing in JSON" });
        continue;
      }
      const v = raw[f.name];
      if (v !== null && typeof v === "object") values[f.name] = { ref: build(v, f.type === "Address" ? addrDef : userDef) };
      else if (typeof v === "number" && options.identity && (f.type === "User" || f.type === "Address")) values[f.name] = { ref: build(v, f.type === "Address" ? addrDef : userDef) };
      else values[f.name] = v as Value;
    }
    for (const key of Object.keys(raw)) {
      if (key !== "@id" && !def.fields.some((f) => f.name === key)) ignored.push({ cls: def.name, field: key, detail: "unknown property ignored" });
    }
    objects[id] = { id, cls: def.name, values };
    return id;
  };
  const roots = parsed.map((n) => build(n, userDef));
  return { ok: true, objects, roots, defaulted, ignored };
}

// ---------- ObjectInputFilter (JEP 290) and a gadget chain ----------

export type FilterStatus = "ALLOWED" | "REJECTED" | "UNDECIDED";
export type FilterRule = { raw: string; reject: boolean; kind: "all" | "package" | "subpackages" | "class"; value: string };

/** Parse a jdk.serialFilter-style pattern: `;`-separated, `!` rejects, `pkg.*`, `pkg.**`, `a.b.Class`, `*`. Limits such as maxdepth=10 are recognised and skipped. */
export function parseFilter(pattern: string): { rules: FilterRule[]; limits: string[] } {
  const rules: FilterRule[] = [];
  const limits: string[] = [];
  for (const raw of pattern.split(";").map((p) => p.trim()).filter(Boolean)) {
    if (raw.includes("=")) {
      limits.push(raw);
      continue;
    }
    const reject = raw.startsWith("!");
    const body = (reject ? raw.slice(1) : raw).replace(/^[\w.]+\//, ""); // drop a module prefix such as java.base/
    if (body === "*") rules.push({ raw, reject, kind: "all", value: "" });
    else if (body.endsWith(".**")) rules.push({ raw, reject, kind: "subpackages", value: body.slice(0, -3) });
    else if (body.endsWith(".*")) rules.push({ raw, reject, kind: "package", value: body.slice(0, -2) });
    else rules.push({ raw, reject, kind: "class", value: body });
  }
  return { rules, limits };
}

function ruleMatches(rule: FilterRule, className: string): boolean {
  switch (rule.kind) {
    case "all":
      return true;
    case "class":
      return className === rule.value;
    case "package": {
      const pkg = className.slice(0, className.lastIndexOf("."));
      return pkg === rule.value;
    }
    case "subpackages":
      return className.startsWith(`${rule.value}.`);
  }
}

/** The first matching pattern decides; if none matches the answer is UNDECIDED, which the JVM treats as allowed. */
export function checkClass(pattern: string, className: string): FilterStatus {
  for (const rule of parseFilter(pattern).rules) if (ruleMatches(rule, className)) return rule.reject ? "REJECTED" : "ALLOWED";
  return "UNDECIDED";
}

export type ChainLink = { cls: string; role: string };

export const LEGIT_PAYLOAD: ChainLink[] = [
  { cls: "com.myapp.dto.User", role: "the type you expect" },
  { cls: "java.util.ArrayList", role: "its list of tags" },
  { cls: "java.lang.String", role: "a tag" },
];

const COMMON_LINKS: ChainLink[] = [
  { cls: "java.util.HashMap", role: "readObject rehashes its keys, calling key.hashCode()" },
  { cls: "org.apache.commons.collections.keyvalue.TiedMapEntry", role: "hashCode() calls map.get(key)" },
  { cls: "org.apache.commons.collections.map.LazyMap", role: "get() on a missing key calls factory.transform(key)" },
  { cls: "org.apache.commons.collections.functors.ChainedTransformer", role: "feeds each transformer the previous result" },
];

export const GADGET_PAYLOADS: Record<"invoker" | "instantiate", ChainLink[]> = {
  invoker: [...COMMON_LINKS, { cls: "org.apache.commons.collections.functors.InvokerTransformer", role: "calls any method by name, reflectively: Runtime.exec(cmd)" }],
  instantiate: [
    ...COMMON_LINKS,
    { cls: "org.apache.commons.collections.functors.InstantiateTransformer", role: "constructs a class of the attacker's choice" },
    { cls: "com.sun.org.apache.xalan.internal.xsltc.trax.TemplatesImpl", role: "loads attacker bytecode from the stream and runs it" },
  ],
};

export const FILTER_PRESETS = {
  none: "",
  allowlist: "com.myapp.dto.*;java.util.ArrayList;java.lang.String;!*",
  "allowlist-no-reject": "com.myapp.dto.*;java.util.ArrayList;java.lang.String",
  denylist: "!org.apache.commons.collections.functors.InvokerTransformer",
} as const;
export type FilterPreset = keyof typeof FILTER_PRESETS;

export type DeserializeStep = { cls: string; role: string; status: FilterStatus | "NO FILTER"; loaded: boolean };
export type DeserializeOutcome = {
  steps: DeserializeStep[];
  /** Index of the class the filter refused, or null. */
  blockedAt: number | null;
  /** The whole chain was loaded: code ran during readObject, before the caller's cast. */
  codeExecuted: boolean;
  summary: string;
};

/**
 * Feed a stream's class list to readObject. Every class named is checked by the filter as it is
 * read; the first REJECTED aborts with InvalidClassException before anything later is instantiated.
 * If a malicious chain loads completely, its readObject methods have already run by the time the
 * caller's `as User` cast could object.
 */
export function deserialize(payload: ChainLink[], filter: string | null): DeserializeOutcome {
  const steps: DeserializeStep[] = [];
  let blockedAt: number | null = null;
  for (let i = 0; i < payload.length; i++) {
    const status: DeserializeStep["status"] = filter === null || filter.trim() === "" ? "NO FILTER" : checkClass(filter, payload[i].cls);
    if (blockedAt === null && status === "REJECTED") blockedAt = i;
    steps.push({ cls: payload[i].cls, role: payload[i].role, status, loaded: blockedAt === null });
  }
  const malicious = payload[0].cls === "java.util.HashMap";
  const codeExecuted = malicious && blockedAt === null;
  const summary =
    blockedAt !== null
      ? `InvalidClassException: filter status: REJECTED, at ${payload[blockedAt].cls}; nothing after it was instantiated`
      : codeExecuted
        ? "the gadget chain ran inside readObject; the cast to User fails afterwards, too late"
        : "deserialized normally";
  return { steps, blockedAt, codeExecuted, summary };
}

// ---------- the mutated-object-written-twice trap ----------

export type RewriteMode = "plain" | "reset" | "unshared";

/** writeObject(order); order.status = SHIPPED; writeObject(order) again: what does the receiver see the second time? */
export function rewriteDemo(mode: RewriteMode) {
  const classes: ClassSet = {
    Order: { name: "Order", uidMode: "explicit", methods: [], fields: [{ name: "status", type: "String" }, { name: "qty", type: "int" }] },
  };
  const graph: Graph = { objects: { order: { id: "order", cls: "Order", values: { status: "PENDING", qty: 2 } } }, roots: [] };
  const ops: WriteOp[] = [
    { op: "write", id: "order" },
    { op: "mutate", id: "order", field: "status", value: "SHIPPED" },
    ...(mode === "reset" ? [{ op: "reset" } as WriteOp] : []),
    { op: "write", id: "order", unshared: mode === "unshared" },
  ];
  const stream = writeStream(classes, graph, ops);
  const read = readStream(stream, classes);
  if (!read.ok) throw new Error(read.message);
  const status = (i: number) => read.objects[read.roots[i]].values.status as string;
  const topLevel = stream.entries.filter((e) => e.depth === 0 && (e.kind === "object" || e.kind === "reference")).map((e) => e.kind);
  return {
    stream,
    firstRead: status(0),
    secondRead: status(1),
    sameInstance: read.roots[0] === read.roots[1],
    secondWriteWasReference: topLevel[1] === "reference",
  };
}

// ---------- the main sim's whole pipeline ----------

export type Format = "jdk" | "json";
export type RoundTripConfig = GraphOptions & { change: Change; format: Format; jsonIdentity: boolean };

export type RoundTrip = {
  config: RoundTripConfig;
  /** Present for the JDK format. */
  stream?: Stream;
  /** Present for the JSON format. */
  json?: JsonWrite;
  /** Absent when the write itself failed (JSON on a cycle). */
  read?: ReadResult;
  after?: Identity;
  before: { sharedAddress: boolean; cycle: boolean; password: string };
};

/** Write the graph with the classes as they were, evolve the User class, read the bytes back, and report what survived. */
export function roundTrip(config: RoundTripConfig): RoundTrip {
  const graph = baseGraph(config);
  const before = { sharedAddress: config.sharedAddress, cycle: config.cycle, password: "hunter2" };
  if (config.format === "jdk") {
    const written = baseClasses(config);
    const stream = serializeGraph(written, graph);
    const read = readStream(stream, evolve(written, config.change));
    return { config, stream, read, before, after: read.ok ? identity(read.objects, read.roots) : undefined };
  }
  // Jackson has no notion of `transient` for properties with getters, so the field stays in the JSON.
  const jsonClasses = baseClasses({ ...config, passwordTransient: false });
  const json = writeJson(graph, { identity: config.jsonIdentity });
  if (!json.ok) return { config, json, before };
  const read = readJson(json.text, evolve(jsonClasses, config.change), { identity: config.jsonIdentity });
  return { config, json, read, before, after: read.ok ? identity(read.objects, read.roots) : undefined };
}
