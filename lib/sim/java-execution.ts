/**
 * How a Java method gets from the interpreter to optimised machine code (HotSpot's tiered
 * compilation), and how a class gets from a name to an initialised `Class` (delegation, loading,
 * linking, initialisation). Pure and deterministic: no React, no randomness.
 */

// ---------------------------------------------------------------------------------------------
// Tiered compilation
// ---------------------------------------------------------------------------------------------

/** 0 interpreter, 1 C1 without profiling, 3 C1 with full profiling, 4 C2 (tier 2 is skipped here). */
export type Tier = 0 | 1 | 3 | 4;

/** HotSpot's default `-XX:Tier*Threshold` values (an idle machine: the JVM scales them with queue load). */
export const THRESHOLDS = {
  tier3Invocation: 200,
  tier3MinInvocation: 100,
  tier3Compile: 2000,
  tier3BackEdge: 60_000,
  tier4Invocation: 5000,
  tier4MinInvocation: 600,
  tier4Compile: 15_000,
  tier4BackEdge: 40_000,
} as const;

/** Relative cost of one call at each tier (illustrative, not measured): the interpreter is tens of times slower than C2. */
export const TIER_COST: Record<Tier, number> = { 0: 30, 1: 2, 3: 3, 4: 1 };
/** After a deopt the call site has seen two types, so C2's code keeps a type check and runs a little slower. */
export const POLYMORPHIC_C2_COST = 1.5;
/**
 * Compilation runs on a background thread, so a method keeps running at its old tier for a while
 * after it qualifies. The delays, counted in calls, are illustrative: C2 takes far longer than C1.
 */
export const COMPILE_LAG: Record<1 | 3 | 4, number> = { 1: 5, 3: 10, 4: 200 };

export type Shape = "plain" | "loopy" | "trivial";
export const SHAPES: readonly Shape[] = ["plain", "loopy", "trivial"];
export const SHAPE_INFO: Record<Shape, { label: string; backEdgesPerCall: number; virtualCall: boolean; blurb: string }> = {
  plain: { label: "Plain method", backEdgesPerCall: 0, virtualCall: true, blurb: "No loop; calls shape.area() through an interface." },
  loopy: { label: "Method with a loop", backEdgesPerCall: 50, virtualCall: true, blurb: "A 50-iteration loop per call, so every call adds 50 back-edges." },
  trivial: { label: "Trivial getter", backEdgesPerCall: 0, virtualCall: false, blurb: "Returns a field: no calls, no loop, nothing for C2 to improve." },
};

/** The reason a method qualifies for tier 3 (null when it doesn't yet). `i`: invocations, `b`: loop back-edges. */
export function tier3Reason(i: number, b: number): string | null {
  if (i >= THRESHOLDS.tier3Invocation) return `invocations ${i} ≥ ${THRESHOLDS.tier3Invocation}`;
  if (i >= THRESHOLDS.tier3MinInvocation && i + b >= THRESHOLDS.tier3Compile) {
    return `invocations ${i} ≥ ${THRESHOLDS.tier3MinInvocation} and invocations + back-edges ${i + b} ≥ ${THRESHOLDS.tier3Compile}`;
  }
  if (b >= THRESHOLDS.tier3BackEdge) return `back-edges ${b} ≥ ${THRESHOLDS.tier3BackEdge}`;
  return null;
}

/** The reason a method running profiled code qualifies for C2 (null when it doesn't yet). */
export function tier4Reason(i: number, b: number): string | null {
  if (i >= THRESHOLDS.tier4Invocation) return `invocations ${i} ≥ ${THRESHOLDS.tier4Invocation}`;
  if (i >= THRESHOLDS.tier4MinInvocation && i + b >= THRESHOLDS.tier4Compile) {
    return `invocations ${i} ≥ ${THRESHOLDS.tier4MinInvocation} and invocations + back-edges ${i + b} ≥ ${THRESHOLDS.tier4Compile}`;
  }
  if (b >= THRESHOLDS.tier4BackEdge) return `back-edges ${b} ≥ ${THRESHOLDS.tier4BackEdge}`;
  return null;
}

export type RunEvent = {
  /** The call number (1-based) the event happens at. */
  call: number;
  kind: "queued" | "installed" | "second-impl" | "deopt" | "discarded";
  tier?: Tier;
  text: string;
};
export type Segment = { tier: Tier; from: number; to: number; polymorphic: boolean };
export type MethodRun = {
  calls: number;
  segments: Segment[];
  events: RunEvent[];
  totalCost: number;
  /** What the same calls would cost if they all stayed interpreted / all ran as warm C2 code. */
  interpretedCost: number;
  steadyCost: number;
  finalTier: Tier;
  /** Counters of the profiled code that is running at the end (they restart on each entry to tier 3, and on a deopt). */
  counters: { invocations: number; backEdges: number };
  /** The first call that ran in C2 (null if none did). */
  firstC2Call: number | null;
  deopted: boolean;
};

/**
 * Calls one method `calls` times. `deoptAfter`: a second implementation of the interface is loaded
 * after that many calls (null: never). Compiled code that inlined the call site on the strength of
 * "only one implementation exists" is thrown away; a trivial getter has no such call site.
 */
export function runMethod(opts: { shape: Shape; calls: number; deoptAfter: number | null }): MethodRun {
  const { shape, calls, deoptAfter } = opts;
  const info = SHAPE_INFO[shape];
  let tier: Tier = 0;
  let i = 0;
  let b = 0;
  let polymorphic = false;
  let deopted = false;
  let pending: { to: 1 | 3 | 4; readyAt: number } | null = null;
  let totalCost = 0;
  let firstC2Call: number | null = null;
  const segments: Segment[] = [];
  const events: RunEvent[] = [];

  for (let call = 1; call <= calls; call++) {
    if (pending && call >= pending.readyAt) {
      tier = pending.to;
      events.push({ call, kind: "installed", tier, text: `${tierName(tier)} code installed` });
      if (tier === 3) {
        i = 0;
        b = 0;
      }
      pending = null;
    }

    if (deoptAfter !== null && call === deoptAfter + 1) {
      if (!info.virtualCall) {
        events.push({ call, kind: "second-impl", text: "A second implementation loads: this method has no virtual call, so nothing it compiled depended on it" });
      } else {
        polymorphic = true;
        if (tier === 3 || tier === 4) {
          events.push({ call, kind: "deopt", tier: 0, text: `A second implementation loads: ${tierName(tier)} code that assumed one implementation is thrown away, back to the interpreter` });
          if (pending) events.push({ call, kind: "discarded", text: `The ${tierName(pending.to)} compile in flight is discarded too: it was built on the same assumption` });
          tier = 0;
          i = 0;
          b = 0;
          pending = null;
          deopted = true;
        } else if (pending) {
          events.push({ call, kind: "discarded", text: `A second implementation loads while ${tierName(pending.to)} is compiling: that result is discarded` });
          pending = null;
        } else {
          events.push({ call, kind: "second-impl", text: "A second implementation loads while the method is still interpreted: nothing compiled yet, so nothing to undo" });
        }
      }
    }

    totalCost += tier === 4 && polymorphic ? POLYMORPHIC_C2_COST : TIER_COST[tier];
    if (tier === 4 && firstC2Call === null) firstC2Call = call;
    const last = segments.at(-1);
    if (last && last.tier === tier && last.polymorphic === polymorphic) last.to = call;
    else segments.push({ tier, from: call, to: call, polymorphic });

    i += 1;
    b += info.backEdgesPerCall;
    if (!pending) {
      if (tier === 0) {
        const why = tier3Reason(i, b);
        if (why) {
          const to = shape === "trivial" ? 1 : 3;
          pending = { to, readyAt: call + 1 + COMPILE_LAG[to] };
          events.push({ call, kind: "queued", tier: to, text: `Queued for ${tierName(to)}: ${why}` });
        }
      } else if (tier === 3) {
        const why = tier4Reason(i, b);
        if (why) {
          pending = { to: 4, readyAt: call + 1 + COMPILE_LAG[4] };
          events.push({ call, kind: "queued", tier: 4, text: `Queued for C2: ${why}` });
        }
      }
    }
  }

  return {
    calls,
    segments,
    events,
    totalCost,
    interpretedCost: calls * TIER_COST[0],
    steadyCost: calls * TIER_COST[4],
    finalTier: tier,
    counters: { invocations: i, backEdges: b },
    firstC2Call,
    deopted,
  };
}

export function tierName(tier: Tier): string {
  return { 0: "the interpreter", 1: "C1 (no profiling)", 3: "C1 (profiled)", 4: "C2" }[tier];
}

/** The tier a given call ran in (null if the run is shorter than `call`). */
export function tierOfCall(run: MethodRun, call: number): Tier | null {
  return run.segments.find((s) => s.from <= call && call <= s.to)?.tier ?? null;
}

/** Call counts the sim's slider offers: a logarithmic ladder around the thresholds. */
export const CALL_STEPS = [1, 10, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000] as const;

// ---------------------------------------------------------------------------------------------
// Class loading, linking, initialisation
// ---------------------------------------------------------------------------------------------

export type LoaderName = "bootstrap" | "platform" | "application" | "webapp";
/** Child to parent. The web-app loader exists only in the container setups. */
export const LOADER_ORDER: readonly LoaderName[] = ["webapp", "application", "platform", "bootstrap"];
export const LOADER_LABEL: Record<LoaderName, string> = {
  bootstrap: "Bootstrap",
  platform: "Platform",
  application: "Application",
  webapp: "Web app",
};

export type Setup = "plain" | "parent-first" | "child-first";
export const SETUPS: readonly Setup[] = ["plain", "parent-first", "child-first"];

export type ClassSpec = {
  name: string;
  /** Which loaders can find the bytes, and the version of the bytes they find. */
  foundBy: Partial<Record<LoaderName, string>>;
  superclass?: string;
  /** One static field: its default after preparation, and what the static initialiser assigns. */
  staticField?: { name: string; type: string; defaultValue: string; assigned: Partial<Record<LoaderName, string>> };
};

export const CLASSES: ClassSpec[] = [
  { name: "java.lang.String", foundBy: { bootstrap: "JDK" } },
  { name: "java.sql.Connection", foundBy: { platform: "JDK" } },
  {
    name: "com.example.Demo",
    foundBy: { application: "classpath" },
    superclass: "com.example.Base",
    staticField: { name: "LIMIT", type: "int", defaultValue: "0", assigned: { application: "5" } },
  },
  {
    name: "org.lib.Widget",
    foundBy: { application: "v1.0 (container's copy)", webapp: "v2.0 (WEB-INF/lib copy)" },
    staticField: { name: "VERSION", type: "String", defaultValue: "null", assigned: { application: "\"1.0\"", webapp: "\"2.0\"" } },
  },
  { name: "com.example.Ghost", foundBy: {} },
];

export function classNamed(name: string): ClassSpec {
  const spec = CLASSES.find((c) => c.name === name);
  if (!spec) throw new Error(`unknown class ${name}`);
  return spec;
}

/** Loaders in play, child to parent: the plain program starts at the Application loader. */
export function loaderChain(setup: Setup): LoaderName[] {
  return setup === "plain" ? LOADER_ORDER.filter((l) => l !== "webapp") : [...LOADER_ORDER];
}

export type TraceStep = {
  kind: "ask" | "miss" | "define" | "fail";
  loader: LoaderName;
  text: string;
};
export type LoadTrace = { steps: TraceStep[]; definedBy: LoaderName | null; version: string | null };

/**
 * `loadClass(name)` as the JDK runs it: a loader asks its parent first, and only when the parent
 * can't find the class does it call its own `findClass`. A child-first web-app loader (Tomcat's
 * default) checks its own `WEB-INF/lib` first, but still sends `java.*` to the parent.
 */
export function traceLoad(name: string, setup: Setup): LoadTrace {
  const spec = classNamed(name);
  const chain = loaderChain(setup);
  const steps: TraceStep[] = [];

  const tryOwn = (loader: LoaderName): boolean => {
    const version = spec.foundBy[loader];
    if (version === undefined) {
      steps.push({ kind: "miss", loader, text: `${LOADER_LABEL[loader]}.findClass: not on my path` });
      return false;
    }
    steps.push({ kind: "define", loader, text: `${LOADER_LABEL[loader]}.findClass: found it (${version}), defineClass` });
    return true;
  };

  const resolve = (index: number): LoaderName | null => {
    const loader = chain[index];
    const parent = index + 1 < chain.length ? index + 1 : null;
    const childFirst = loader === "webapp" && setup === "child-first" && !name.startsWith("java.");
    steps.push({
      kind: "ask",
      loader,
      text:
        parent === null
          ? `${LOADER_LABEL[loader]}.loadClass("${name}"): no parent, look here`
          : childFirst
            ? `${LOADER_LABEL[loader]}.loadClass("${name}"): child-first, try my own path before the parent`
            : `${LOADER_LABEL[loader]}.loadClass("${name}"): ask the parent first`,
    });
    if (childFirst) {
      if (tryOwn(loader)) return loader;
      return parent === null ? null : resolve(parent);
    }
    if (parent !== null) {
      const found = resolve(parent);
      if (found) return found;
    }
    return tryOwn(loader) ? loader : null;
  };

  const definedBy = resolve(0);
  if (!definedBy) steps.push({ kind: "fail", loader: chain[0], text: `ClassNotFoundException: ${name}` });
  return { steps, definedBy, version: definedBy ? (spec.foundBy[definedBy] ?? null) : null };
}

/** A class's identity: its name and the loader instance that defined it, not the name alone. */
export function classIdentity(name: string, loader: LoaderName): string {
  return `${name} @ ${LOADER_LABEL[loader]} loader`;
}

export type LoadPhase = "delegation" | "loading" | "linking" | "initialization" | "done" | "failed";
export type LoadFrame = {
  phase: LoadPhase;
  title: string;
  detail: string;
  /** What each loader has done so far in the delegation. */
  loaders: Partial<Record<LoaderName, "asking" | "missed" | "defined">>;
  /** The static field's value at this point (null: none worth showing). */
  staticValue: string | null;
};

/** Every step from `loadClass(name)` to an initialised class, one frame each. */
export function loadFrames(name: string, setup: Setup): LoadFrame[] {
  const spec = classNamed(name);
  const trace = traceLoad(name, setup);
  const frames: LoadFrame[] = [];
  const loaders: LoadFrame["loaders"] = {};
  const sf = spec.staticField;

  for (const step of trace.steps) {
    if (step.kind === "ask") loaders[step.loader] = "asking";
    if (step.kind === "miss") loaders[step.loader] = "missed";
    if (step.kind === "define") loaders[step.loader] = "defined";
    frames.push({
      phase: step.kind === "fail" ? "failed" : "delegation",
      title: step.kind === "fail" ? "Not found anywhere" : step.kind === "ask" ? "Delegate" : step.kind === "define" ? "Found" : "Not here",
      detail: step.text,
      loaders: { ...loaders },
      staticValue: null,
    });
  }
  const definer = trace.definedBy;
  if (!definer) return frames;

  const done = { ...loaders };
  const value = (v: string | null) => (sf ? v : null);
  frames.push({
    phase: "loading",
    title: "Loading",
    detail: `The bytes become a Class object, identity "${classIdentity(name, definer)}". The class is in metaspace; nothing has run yet.`,
    loaders: done,
    staticValue: null,
  });
  frames.push({
    phase: "linking",
    title: "Linking: verification",
    detail: "The bytecode verifier checks the structure and types: no stack under/overflow, no illegal casts, no jumps into the middle of an instruction.",
    loaders: done,
    staticValue: null,
  });
  frames.push({
    phase: "linking",
    title: "Linking: preparation",
    detail: sf
      ? `Static fields get memory and default values: ${sf.name} = ${sf.defaultValue}. No static initialiser code has run.`
      : "Static fields (if any) get memory and default values (0, false, null). No static initialiser code has run.",
    loaders: done,
    staticValue: value(sf?.defaultValue ?? null),
  });
  frames.push({
    phase: "linking",
    title: "Linking: resolution",
    detail: "Symbolic references in the constant pool (other classes, methods, fields) become direct references, often lazily, on first use.",
    loaders: done,
    staticValue: value(sf?.defaultValue ?? null),
  });
  const assigned = sf ? (sf.assigned[definer] ?? sf.defaultValue) : null;
  if (spec.superclass) {
    frames.push({
      phase: "initialization",
      title: "Initialization: superclass first",
      detail: `${spec.superclass} is initialised before ${name}, so its static initialisers run first.`,
      loaders: done,
      staticValue: value(sf?.defaultValue ?? null),
    });
  }
  frames.push({
    phase: "initialization",
    title: "Initialization",
    detail: sf
      ? `Static initialisers run once, in textual order, on first active use: ${sf.name} = ${assigned}.`
      : "Static initialisers run once, in textual order, on first active use (new, a static call, a static field).",
    loaders: done,
    staticValue: value(assigned),
  });
  frames.push({
    phase: "done",
    title: "Ready",
    detail: `${classIdentity(name, definer)} is loaded, linked and initialised.`,
    loaders: done,
    staticValue: value(assigned),
  });
  return frames;
}
