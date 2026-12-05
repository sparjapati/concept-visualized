/**
 * Runs a tiny program one operation at a time and records where everything lives: stack frames
 * (locals: primitives by value, references as pointers), heap objects, the string pool, and the
 * classes in metaspace. Also the reachability a GC would use, a toy stack and heap that can
 * overflow, and the compressed-oops arithmetic. Pure and deterministic: no React.
 */

export type Scenario = "call-return" | "strings" | "stack-overflow" | "heap-oom";
export const SCENARIOS: readonly Scenario[] = ["call-return", "strings", "stack-overflow", "heap-oom"];
export const SCENARIO_LABEL: Record<Scenario, string> = {
  "call-return": "Call and return",
  strings: "Strings and the pool",
  "stack-overflow": "Runaway recursion",
  "heap-oom": "A leaking list",
};

/** The toy limits: real stacks hold ~10-20 thousand simple frames (1 MB) and heaps gigabytes. */
export const MAX_DEPTH = 6;
export const HEAP_CAPACITY = 320;

// Object sizes (bytes) on a 64-bit JVM with compressed oops: a 12-byte header, then fields, padded to 8.
export const STRING_BYTES = 48; // String object (24) + its byte[] (24) for "hello"
export const ORDER_BYTES = 24; // 12 header + int + compressed reference = 20, padded to 24
export const CHUNK_BYTES = 48; // ByteArray(32): 16-byte array header + 32
export const LIST_BYTES = 40;

export type Value = { kind: "int"; value: number } | { kind: "ref"; id: number | null };
type Arg = { int: number } | { local: string } | { inc: string };
type FieldInit = { local: string } | { lit: string };

type Op =
  | { op: "new"; name: string; cls: string; size: number; fields?: Record<string, FieldInit>; line: number }
  | { op: "lit"; name: string; text: string; line: number }
  | { op: "newString"; name: string; text: string; line: number }
  | { op: "call"; method: string; args: Arg[]; into?: string; line: number }
  | { op: "return"; value?: string; line: number }
  | { op: "compare"; a: string; b: string; by: "identity" | "equals"; line: number }
  | { op: "gc"; line: number }
  | { op: "staticList"; cls: string; field: string; line: number }
  | { op: "add"; cls: string; field: string; item: string; line: number };

type MethodDef = { params: string[]; ops: Op[]; endLine: number };
export type Program = { source: string[]; methods: Record<string, MethodDef>; entry: string; classOf: Record<string, string> };

export type StackFrameView = { method: string; line: number; locals: { name: string; value: Value }[] };
export type HeapObjectView = {
  id: number;
  label: string;
  size: number;
  /** Rendered fields, e.g. `qty = 3` or `tag → #1`. References carry the target id for colouring. */
  fields: { name: string; value: Value }[];
  pooled: boolean;
  /** Not reachable from any stack frame, static or the pool: a GC may free it. */
  garbage: boolean;
};
export type MemFrame = {
  line: number;
  caption: string;
  stack: StackFrameView[];
  heap: HeapObjectView[];
  heapUsed: number;
  /** Loaded classes in order; `statics` are the class's static references (a GC root). */
  classes: { name: string; statics: { field: string; id: number }[] }[];
  output: string[];
  error: "StackOverflowError" | "OutOfMemoryError" | null;
  freed: number[];
};

const ref = (id: number | null): Value => ({ kind: "ref", id });
const int = (value: number): Value => ({ kind: "int", value });

function repeatOps(times: number, ops: Op[]): Op[] {
  return Array.from({ length: times }, () => ops).flat();
}

export const PROGRAMS: Record<Scenario, Program> = {
  "call-return": {
    source: [
      "class Order(val qty: Int, val tag: String)",
      "",
      "fun main() {",
      "    val kept = build(3)",
      "    discard(5)",
      "    System.gc()",
      "}",
      "fun build(q: Int): Order {",
      '    val o = Order(q, "hello")',
      "    return o",
      "}",
      "fun discard(q: Int) {",
      '    val tmp = Order(q, "hello")',
      "}",
    ],
    entry: "main",
    classOf: { main: "MainKt", build: "MainKt", discard: "MainKt" },
    methods: {
      main: {
        params: [],
        endLine: 6,
        ops: [
          { op: "call", method: "build", args: [{ int: 3 }], into: "kept", line: 3 },
          { op: "call", method: "discard", args: [{ int: 5 }], line: 4 },
          { op: "gc", line: 5 },
        ],
      },
      build: {
        params: ["q"],
        endLine: 10,
        ops: [
          { op: "new", name: "o", cls: "Order", size: ORDER_BYTES, fields: { qty: { local: "q" }, tag: { lit: "hello" } }, line: 8 },
          { op: "return", value: "o", line: 9 },
        ],
      },
      discard: {
        params: ["q"],
        endLine: 13,
        ops: [{ op: "new", name: "tmp", cls: "Order", size: ORDER_BYTES, fields: { qty: { local: "q" }, tag: { lit: "hello" } }, line: 12 }],
      },
    },
  },
  strings: {
    source: [
      "fun main() {",
      '    val a = "hello"',
      '    val b = "hello"',
      '    val c = String("hello".toCharArray())',
      "    println(a === b)",
      "    println(a === c)",
      "    println(a == c)",
      "}",
    ],
    entry: "main",
    classOf: { main: "MainKt" },
    methods: {
      main: {
        params: [],
        endLine: 7,
        ops: [
          { op: "lit", name: "a", text: "hello", line: 1 },
          { op: "lit", name: "b", text: "hello", line: 2 },
          { op: "newString", name: "c", text: "hello", line: 3 },
          { op: "compare", a: "a", b: "b", by: "identity", line: 4 },
          { op: "compare", a: "a", b: "c", by: "identity", line: 5 },
          { op: "compare", a: "a", b: "c", by: "equals", line: 6 },
        ],
      },
    },
  },
  "stack-overflow": {
    source: ["fun main() {", "    recurse(1)", "}", "fun recurse(n: Int): Int {", "    return recurse(n + 1)", "}"],
    entry: "main",
    classOf: { main: "MainKt", recurse: "MainKt" },
    methods: {
      main: { params: [], endLine: 2, ops: [{ op: "call", method: "recurse", args: [{ int: 1 }], line: 1 }] },
      recurse: { params: ["n"], endLine: 5, ops: [{ op: "call", method: "recurse", args: [{ inc: "n" }], line: 4 }] },
    },
  },
  "heap-oom": {
    source: [
      "object Cache { val items = ArrayList<ByteArray>() }",
      "fun main() {",
      "    repeat(10) {",
      "        val chunk = ByteArray(32)",
      "        Cache.items.add(chunk)",
      "    }",
      "}",
    ],
    entry: "main",
    classOf: { main: "MainKt" },
    methods: {
      main: {
        params: [],
        endLine: 6,
        ops: [
          { op: "staticList", cls: "Cache", field: "items", line: 0 },
          ...repeatOps(10, [
            { op: "new", name: "chunk", cls: "ByteArray(32)", size: CHUNK_BYTES, line: 3 },
            { op: "add", cls: "Cache", field: "items", item: "chunk", line: 4 },
          ]),
        ],
      },
    },
  },
};

type Heap = {
  id: number;
  cls: string;
  size: number;
  fields: { name: string; value: Value }[];
  pooled: boolean;
  text?: string;
  refs: number[];
};
type Frame = { method: string; pc: number; locals: { name: string; value: Value }[]; into?: string };

class Stop extends Error {}

/** Every snapshot of one scenario: frame 0 is `main` about to start, the last is the end (or the error). */
export function memoryFrames(scenario: Scenario): MemFrame[] {
  const program = PROGRAMS[scenario];
  const frames: MemFrame[] = [];
  const stack: Frame[] = [];
  const heap: Heap[] = [];
  const pool = new Map<string, number>();
  const classes: { name: string; statics: { field: string; id: number }[] }[] = [{ name: "String", statics: [] }];
  const output: string[] = [];
  let nextId = 1;
  let error: MemFrame["error"] = null;

  const used = () => heap.reduce((n, o) => n + o.size, 0);
  const classNamed = (name: string) => classes.find((c) => c.name === name);
  const load = (name: string): boolean => {
    if (classNamed(name)) return false;
    classes.push({ name, statics: [] });
    return true;
  };

  const reachable = (): Set<number> => {
    const seen = new Set<number>();
    const queue: number[] = [...pool.values()];
    for (const f of stack) for (const l of f.locals) if (l.value.kind === "ref" && l.value.id !== null) queue.push(l.value.id);
    for (const c of classes) for (const s of c.statics) queue.push(s.id);
    while (queue.length) {
      const id = queue.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      const obj = heap.find((o) => o.id === id);
      if (obj) queue.push(...obj.refs);
    }
    return seen;
  };

  const snapshot = (line: number, caption: string, freed: number[] = []) => {
    const live = reachable();
    frames.push({
      line,
      caption,
      stack: stack.map((f, depth) => ({
        method: f.method,
        line: depth === stack.length - 1 ? line : program.methods[f.method].ops[f.pc - 1]?.line ?? 0,
        locals: f.locals.map((l) => ({ name: l.name, value: l.value })),
      })),
      heap: heap.map((o) => ({
        id: o.id,
        label: o.text !== undefined ? `String "${o.text}"` : o.cls,
        size: o.size,
        fields: o.fields.map((f) => ({ name: f.name, value: f.value })),
        pooled: o.pooled,
        garbage: !live.has(o.id),
      })),
      heapUsed: used(),
      classes: classes.map((c) => ({ name: c.name, statics: c.statics.map((s) => ({ ...s })) })),
      output: [...output],
      error,
      freed,
    });
  };

  const collect = (line: number, why: string): number[] => {
    const live = reachable();
    const dead = heap.filter((o) => !live.has(o.id));
    for (const o of dead) heap.splice(heap.indexOf(o), 1);
    const freedBytes = dead.reduce((n, o) => n + o.size, 0);
    snapshot(
      line,
      dead.length
        ? `${why} The GC marks everything reachable from the stack, the statics and the pool, and frees the rest: ${dead.map((o) => `#${o.id}`).join(", ")} (${freedBytes} B).`
        : `${why} The GC marks everything reachable from the stack, the statics and the pool, and finds nothing to free.`,
      dead.map((o) => o.id),
    );
    return dead.map((o) => o.id);
  };

  /** Allocates, running a GC first when the toy heap is full, and throwing OutOfMemoryError if that frees too little. */
  const alloc = (line: number, obj: Omit<Heap, "id">): Heap => {
    if (used() + obj.size > HEAP_CAPACITY) {
      collect(line, `The heap has ${HEAP_CAPACITY - used()} B free and ${obj.cls} needs ${obj.size} B.`);
    }
    if (used() + obj.size > HEAP_CAPACITY) {
      error = "OutOfMemoryError";
      snapshot(
        line,
        `Still only ${HEAP_CAPACITY - used()} B free and ${obj.cls} needs ${obj.size} B: every object is still reachable through Cache.items. The JVM throws OutOfMemoryError: Java heap space, and nothing running here can free them.`,
      );
      throw new Stop();
    }
    const full: Heap = { ...obj, id: nextId++ };
    heap.push(full);
    return full;
  };

  const internLiteral = (line: number, text: string): { id: number; created: boolean } => {
    const existing = pool.get(text);
    if (existing !== undefined) return { id: existing, created: false };
    const obj = alloc(line, { cls: "String", size: STRING_BYTES, fields: [], pooled: true, text, refs: [] });
    pool.set(text, obj.id);
    return { id: obj.id, created: true };
  };

  const setLocal = (frame: Frame, name: string, value: Value) => {
    const found = frame.locals.find((l) => l.name === name);
    if (found) found.value = value;
    else frame.locals.push({ name, value });
  };
  const getLocal = (frame: Frame, name: string): Value => {
    const found = frame.locals.find((l) => l.name === name);
    if (!found) throw new Error(`no local ${name} in ${frame.method}`);
    return found.value;
  };

  const push = (method: string, args: Value[], into: string | undefined, line: number) => {
    const def = program.methods[method];
    stack.push({ method, pc: 0, locals: def.params.map((p, i) => ({ name: p, value: args[i] })), into });
    const cls = program.classOf[method];
    const loaded = load(cls);
    return { line, loaded, cls };
  };

  try {
    const start = push(program.entry, [], undefined, 0);
    snapshot(program.entry === "main" ? firstLine(program) : 0, `The JVM starts the main thread: a frame for ${program.entry}() is pushed on its stack. ${start.cls} is loaded into metaspace.`);

    while (stack.length) {
      const frame = stack[stack.length - 1];
      const def = program.methods[frame.method];
      const op = def.ops[frame.pc];
      if (!op) {
        // Falling off the end of a method is an implicit return.
        stack.pop();
        const caller = stack.at(-1);
        snapshot(
          caller ? (program.methods[caller.method].ops[caller.pc - 1]?.line ?? def.endLine) : def.endLine,
          `${frame.method}() ends: its frame is popped and every local in it disappears at once. Nothing on the heap is touched.`,
        );
        continue;
      }
      frame.pc += 1;
      step(op, frame);
    }
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
  }
  return frames;

  function step(op: Op, frame: Frame) {
    switch (op.op) {
      case "lit": {
        const { id, created } = internLiteral(op.line, op.text);
        setLocal(frame, op.name, ref(id));
        snapshot(
          op.line,
          created
            ? `"${op.text}" is a literal: the JVM interns it into the string pool (a String on the heap, #${id}) and ${op.name} holds a reference to it.`
            : `"${op.text}" is already in the pool, so ${op.name} points to the same String #${id}: no new object.`,
        );
        return;
      }
      case "newString": {
        const obj = alloc(op.line, { cls: "String", size: STRING_BYTES, fields: [], pooled: false, text: op.text, refs: [] });
        setLocal(frame, op.name, ref(obj.id));
        snapshot(op.line, `Building a String at run time always allocates a new object (#${obj.id}), even though "${op.text}" is in the pool.`);
        return;
      }
      case "new": {
        const loaded = !op.cls.includes("(") && load(op.cls);
        const fields: Heap["fields"] = [];
        const refs: number[] = [];
        let poolNote = "";
        for (const [name, init] of Object.entries(op.fields ?? {})) {
          if ("lit" in init) {
            const { id, created } = internLiteral(op.line, init.lit);
            fields.push({ name, value: ref(id) });
            refs.push(id);
            poolNote = created ? ` The literal "${init.lit}" was interned first (#${id}).` : ` The literal "${init.lit}" is already pooled (#${id}), so the field shares it.`;
          } else {
            const v = getLocal(frame, init.local);
            fields.push({ name, value: v });
            if (v.kind === "ref" && v.id !== null) refs.push(v.id);
          }
        }
        const obj = alloc(op.line, { cls: op.cls, size: op.size, fields, pooled: false, refs });
        setLocal(frame, op.name, ref(obj.id));
        snapshot(
          op.line,
          `${loaded ? `${op.cls} is loaded into metaspace on first use. ` : ""}new ${op.cls}: the object (${op.size} B) goes on the heap as #${obj.id}; only the reference ${op.name} lives in this frame.${poolNote}`,
        );
        return;
      }
      case "call": {
        const values = op.args.map((a): Value => {
          if ("int" in a) return int(a.int);
          if ("local" in a) return getLocal(frame, a.local);
          const v = getLocal(frame, a.inc);
          return v.kind === "int" ? int(v.value + 1) : v;
        });
        if (stack.length >= MAX_DEPTH) {
          error = "StackOverflowError";
          snapshot(
            op.line,
            `${op.method}() needs one more frame, but this toy stack holds only ${MAX_DEPTH}. The JVM throws StackOverflowError. (A real 1 MB stack takes roughly ten to twenty thousand frames to get here.)`,
          );
          throw new Stop();
        }
        const { loaded } = push(op.method, values, op.into, op.line);
        snapshot(
          op.line,
          `${frame.method}() calls ${op.method}(${values.map((v) => (v.kind === "int" ? v.value : "ref")).join(", ")}): a new frame is pushed with its own locals. Arguments are copied: ints by value, references as pointers.${loaded ? " The class is loaded first." : ""}`,
        );
        return;
      }
      case "return": {
        const value = op.value ? getLocal(frame, op.value) : undefined;
        stack.pop();
        const caller = stack[stack.length - 1];
        if (caller && frame.into && value) setLocal(caller, frame.into, value);
        snapshot(
          caller ? (program.methods[caller.method].ops[caller.pc - 1]?.line ?? op.line) : op.line,
          `${frame.method}() returns: its frame is popped and ${frame.locals.length ? frame.locals.map((l) => l.name).join(", ") : "its locals"} vanish instantly.${
            value && value.kind === "ref" && frame.into
              ? ` The returned reference is copied into ${frame.into}: the object on the heap is still reachable.`
              : ""
          }`,
        );
        return;
      }
      case "compare": {
        const x = getLocal(frame, op.a);
        const y = getLocal(frame, op.b);
        const ox = x.kind === "ref" ? heap.find((o) => o.id === x.id) : undefined;
        const oy = y.kind === "ref" ? heap.find((o) => o.id === y.id) : undefined;
        const result = op.by === "identity" ? ox?.id === oy?.id : ox?.text === oy?.text;
        output.push(`${op.a} ${op.by === "identity" ? "===" : "=="} ${op.b}  →  ${result}`);
        snapshot(
          op.line,
          op.by === "identity"
            ? `${op.a} === ${op.b} compares references (Java's ==): #${ox?.id} and #${oy?.id} are ${result ? "the same object" : "two different objects"}.`
            : `${op.a} == ${op.b} calls equals() (Kotlin's ==): the characters match, whichever objects hold them. This is the comparison you almost always want.`,
        );
        return;
      }
      case "gc": {
        collect(op.line, "System.gc() asks for a collection.");
        return;
      }
      case "staticList": {
        load(op.cls);
        const obj = alloc(op.line, { cls: "ArrayList", size: LIST_BYTES, fields: [], pooled: false, refs: [] });
        classNamed(op.cls)!.statics.push({ field: op.field, id: obj.id });
        snapshot(op.line, `${op.cls} is loaded and its static initialiser builds the list (#${obj.id}). The static reference ${op.cls}.${op.field} is a GC root for as long as the class is loaded.`);
        return;
      }
      case "add": {
        const item = getLocal(frame, op.item);
        const list = heap.find((o) => o.id === classNamed(op.cls)!.statics.find((s) => s.field === op.field)!.id)!;
        if (item.kind === "ref" && item.id !== null) {
          list.refs.push(item.id);
          list.fields.push({ name: `[${list.fields.length}]`, value: item });
        }
        snapshot(op.line, `The list now holds #${item.kind === "ref" ? item.id : "?"}. When the loop moves on, ${op.item} points elsewhere, but the list still reaches this chunk, so it is never garbage.`);
        return;
      }
    }
  }
}

function firstLine(program: Program): number {
  return program.methods[program.entry].ops[0]?.line ?? 0;
}

// ---------------------------------------------------------------------------------------------
// Compressed oops: why a 31 GB heap can hold more than a 33 GB one
// ---------------------------------------------------------------------------------------------

export type OopsMode = "unscaled" | "zero-based" | "base+shift" | "off";
export const ALIGNMENTS = [8, 16] as const;
export type Alignment = (typeof ALIGNMENTS)[number];

/** Compressed oops work while the maximum heap stays under 4 GB × the object alignment: 32 GB at 8 bytes, 64 GB at 16. */
export function compressedLimitGb(alignment: Alignment): number {
  return 4 * alignment;
}

/** Approximate: HotSpot picks the cheapest encoding that the heap's address range allows (check with -Xlog:gc+heap+coops). */
export function oopsMode(heapGb: number, alignment: Alignment): OopsMode {
  if (heapGb >= compressedLimitGb(alignment)) return "off";
  if (heapGb <= 4) return "unscaled";
  if (heapGb <= 26) return "zero-based";
  return "base+shift";
}

export type SampleObject = { header: number; refBytes: number; size: number };
/** A sample `class Order(qty: Int, id: Long, customer: Customer, items: List<Item>)`: one int, one long, two references. */
export function sampleObject(opts: { heapGb: number; alignment: Alignment; compactHeaders: boolean }): SampleObject {
  const compressed = opts.heapGb < compressedLimitGb(opts.alignment);
  const header = opts.compactHeaders ? 8 : compressed ? 12 : 16;
  const refBytes = compressed ? 4 : 8;
  const raw = header + 4 + 8 + 2 * refBytes;
  return { header, refBytes, size: Math.ceil(raw / opts.alignment) * opts.alignment };
}

const GB = 1024 ** 3;
/** How many sample objects fit in the heap (ignoring everything else the heap holds). */
export function objectsThatFit(opts: { heapGb: number; alignment: Alignment; compactHeaders: boolean }): number {
  return Math.floor((opts.heapGb * GB) / sampleObject(opts).size);
}

/** The heap that, once compressed oops are off, holds as many objects as `baseGb` did with them on. */
export function breakEvenHeapGb(baseGb: number, alignment: Alignment, compactHeaders: boolean): number {
  const on = sampleObject({ heapGb: baseGb, alignment, compactHeaders }).size;
  const off = sampleObject({ heapGb: compressedLimitGb(alignment), alignment, compactHeaders }).size;
  return (baseGb * off) / on;
}

/** The sample object's bytes, field by field, for drawing: header, int, long, two references, then padding. */
export function sampleLayout(opts: { heapGb: number; alignment: Alignment; compactHeaders: boolean }): { label: string; bytes: number }[] {
  const o = sampleObject(opts);
  const parts = [
    { label: "header", bytes: o.header },
    { label: "qty: Int", bytes: 4 },
    { label: "id: Long", bytes: 8 },
    { label: "customer", bytes: o.refBytes },
    { label: "items", bytes: o.refBytes },
  ];
  const padding = o.size - parts.reduce((n, p) => n + p.bytes, 0);
  return padding > 0 ? [...parts, { label: "padding", bytes: padding }] : parts;
}
