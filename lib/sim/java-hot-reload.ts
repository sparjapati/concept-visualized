/**
 * Which code changes each reload mechanism can apply to a running JVM, and what happens to a
 * thread paused at a breakpoint and to the objects already in memory.
 *
 * Rules, from the specs:
 * - Standard HotSwap is JVMTI RedefineClasses (driven over JDWP by the IDE): the redefinition "may
 *   change method bodies, the constant pool and attributes" and "must not add, remove or rename
 *   fields or methods, change the signatures of methods, change modifiers, or change inheritance".
 *   Active frames "continue to run the bytecodes of the original method version"; PopFrame resets
 *   them. Initialisers are not re-run; static values stay as they were.
 * - Enhanced redefinition (JetBrains Runtime, `-XX:+AllowEnhancedClassRedefinition`, DCEVM) allows
 *   almost any structural change except a hierarchy change (superclass). Per the JDI spec for
 *   redefinitions that add fields, "any new fields will have their default values; no instance
 *   initializers or constructors are run".
 * - Spring Boot DevTools restarts: throws away the restart classloader, loads fresh classes into a
 *   new one and relaunches main on a new thread in the same JVM. Any change applies; state is lost.
 * - A full restart starts a new JVM: any change applies; state, the paused frame and the debugger
 *   connection are all gone.
 */

export const CHANGES = ["body", "addMethod", "addField", "signature", "initValue", "lambda"] as const;
export type Change = (typeof CHANGES)[number];

export const MECHANISMS = ["hotswap", "enhanced", "devtools", "restart"] as const;
export type Mechanism = (typeof MECHANISMS)[number];

/** Where the paused thread stands after the reload. */
export type FrameFate =
  /** The paused method was redefined: its frame is obsolete and keeps running the old bytecode until it returns. */
  | "old-code"
  /** The paused method didn't change (or the redefinition was rejected). */
  | "untouched"
  /** DevTools: the thread belongs to the old application context, which is being closed; new requests run in the new one. */
  | "old-app"
  /** The JVM exited. */
  | "gone";

export type RedefinitionError = { jvmti: string; jdwp: string; why: string };

export type Outcome = {
  accepted: boolean;
  error?: RedefinitionError;
  frame: FrameFate;
  state: "kept" | "lost";
  /** Whether "Reset Frame" (JDWP PopFrames) would re-enter the paused method with the new code. */
  canResetFrame: boolean;
  /** Whether the same JVM, and so the same JDWP connection, carries on. */
  debuggerKept: boolean;
  /** Illustrative wall-clock cost of the reload, not a measurement. */
  illustrativeMs: number;
};

/** In-memory state before any reload: the cache map's count for "/home", and the companion's LIMIT. */
export const BASE_HITS = 41;
export const BASE_LIMIT = 100;
export const NEW_LIMIT = 500;

/** Does the change touch `record()`, the method the thread is paused in? */
export const TOUCHES_PAUSED: Record<Change, boolean> = {
  body: true,
  addMethod: false,
  addField: false,
  signature: true,
  initValue: false,
  lambda: true,
};

const ERRORS: Partial<Record<Change, RedefinitionError>> = {
  addMethod: {
    jvmti: "JVMTI_ERROR_UNSUPPORTED_REDEFINITION_METHOD_ADDED",
    jdwp: "ADD_METHOD_NOT_IMPLEMENTED",
    why: "reset() is a new method",
  },
  addField: {
    jvmti: "JVMTI_ERROR_UNSUPPORTED_REDEFINITION_SCHEMA_CHANGED",
    jdwp: "SCHEMA_CHANGE_NOT_IMPLEMENTED",
    why: "a new field changes the object layout",
  },
  signature: {
    jvmti: "JVMTI_ERROR_UNSUPPORTED_REDEFINITION_METHOD_DELETED or _METHOD_ADDED",
    jdwp: "DELETE_METHOD_NOT_IMPLEMENTED or ADD_METHOD_NOT_IMPLEMENTED",
    why: "a new signature is a different method: one deleted, one added",
  },
  lambda: {
    jvmti: "JVMTI_ERROR_UNSUPPORTED_REDEFINITION_METHOD_ADDED",
    jdwp: "ADD_METHOD_NOT_IMPLEMENTED",
    why: "the lambda compiles to a new synthetic method",
  },
};

/** Illustrative costs: compile one file + redefine, the same with a heavier redefinition, a DevTools restart, a cold start. */
export const ILLUSTRATIVE_MS: Record<Mechanism, number> = {
  hotswap: 1000,
  enhanced: 2000,
  devtools: 4000,
  restart: 20 * 1000,
};

export function outcome(change: Change, mechanism: Mechanism): Outcome {
  const illustrativeMs = ILLUSTRATIVE_MS[mechanism];
  if (mechanism === "devtools") {
    return { accepted: true, frame: "old-app", state: "lost", canResetFrame: false, debuggerKept: true, illustrativeMs };
  }
  if (mechanism === "restart") {
    return { accepted: true, frame: "gone", state: "lost", canResetFrame: false, debuggerKept: false, illustrativeMs };
  }
  const error = mechanism === "hotswap" ? ERRORS[change] : undefined;
  if (error) {
    return { accepted: false, error, frame: "untouched", state: "kept", canResetFrame: false, debuggerKept: true, illustrativeMs };
  }
  const touches = TOUCHES_PAUSED[change];
  return {
    accepted: true,
    frame: touches ? "old-code" : "untouched",
    state: "kept",
    // A changed signature leaves the paused frame in a method that no longer exists: re-entering
    // it re-runs the caller's old call instruction, so let it return instead.
    canResetFrame: touches && change !== "signature",
    debuggerKept: true,
    illustrativeMs,
  };
}

/** How much one call to record("/home") adds, in the old code and after the change. */
const increment = (change: Change, code: "old" | "new") => (code === "new" && change === "body" ? 2 : 1);

export type AfterReload = {
  /** What hits["/home"] holds after the paused call (or, after a restart, the next call) finishes. */
  hits: number;
  /** Which version of record() produced it. */
  code: "old" | "new";
  limit: number;
  /** The added field's value in the existing object, or null when there's no such field. */
  newField: string | null;
};

/** The visible result once the thread resumes (or the next request arrives after a restart). */
export function resultAfter(change: Change, mechanism: Mechanism, frameReset: boolean): AfterReload {
  const o = outcome(change, mechanism);
  const fieldExists = change === "addField" && o.accepted;
  if (o.state === "lost") {
    return {
      hits: increment(change, "new"),
      code: "new",
      limit: change === "initValue" ? NEW_LIMIT : BASE_LIMIT,
      // A fresh object runs its constructor, so the field initialiser runs.
      newField: fieldExists ? '"v2"' : null,
    };
  }
  const code = o.canResetFrame && frameReset ? "new" : "old";
  return {
    hits: BASE_HITS + increment(change, code),
    code,
    limit: BASE_LIMIT,
    // Added to an existing object: default value, no constructor or initialiser runs.
    newField: fieldExists ? "null" : null,
  };
}

// ---------------------------------------------------------------------------------------------
// The sim's state: pick a change and a mechanism, apply it, watch the (scaled) reload, then
// optionally reset the paused frame.

/** Reloads play back this many times faster than their illustrative cost. */
export const PLAYBACK_SPEEDUP = 5;
export const playbackMs = (o: Outcome) => o.illustrativeMs / PLAYBACK_SPEEDUP;

export type HotReloadState = {
  change: Change;
  mechanism: Mechanism;
  phase: "idle" | "working" | "done";
  /** Playback time spent in "working". */
  elapsedMs: number;
  /** A reload frozen half-way because the reader left the tab. */
  frozen: boolean;
  frameReset: boolean;
};

export type HotReloadAction =
  | { type: "setChange"; change: Change }
  | { type: "setMechanism"; mechanism: Mechanism }
  | { type: "apply" }
  | { type: "tick"; dtMs: number }
  /** Jumps a running reload to its end (leaving the tab with the resume setting off). */
  | { type: "settle" }
  /** Freezes a running reload half-way (leaving the tab) ... */
  | { type: "freeze" }
  /** ... and carries on from there (coming back with the resume setting on). */
  | { type: "unfreeze" }
  | { type: "resetFrame" }
  | { type: "reset" }
  /** Sets up what a paragraph describes and applies it. */
  | { type: "demo"; change: Change; mechanism: Mechanism };

export const initialHotReload = (): HotReloadState => ({
  change: "body",
  mechanism: "hotswap",
  phase: "idle",
  elapsedMs: 0,
  frozen: false,
  frameReset: false,
});

const fresh = (s: HotReloadState): HotReloadState => ({ ...s, phase: "idle", elapsedMs: 0, frozen: false, frameReset: false });

export function hotReloadReducer(state: HotReloadState, action: HotReloadAction): HotReloadState {
  switch (action.type) {
    case "setChange":
      return fresh({ ...state, change: action.change });
    case "setMechanism":
      return fresh({ ...state, mechanism: action.mechanism });
    case "apply":
      return { ...fresh(state), phase: "working" };
    case "demo":
      return { ...fresh({ ...state, change: action.change, mechanism: action.mechanism }), phase: "working" };
    case "tick": {
      if (state.phase !== "working" || state.frozen) return state;
      const elapsedMs = state.elapsedMs + Math.max(0, action.dtMs);
      const total = playbackMs(outcome(state.change, state.mechanism));
      return elapsedMs >= total ? { ...state, phase: "done", elapsedMs: total } : { ...state, elapsedMs };
    }
    case "settle":
      return state.phase === "working" ? { ...state, phase: "done", frozen: false, elapsedMs: playbackMs(outcome(state.change, state.mechanism)) } : state;
    case "freeze":
      return state.phase === "working" ? { ...state, frozen: true } : state;
    case "unfreeze":
      return { ...state, frozen: false };
    case "resetFrame":
      return state.phase === "done" && outcome(state.change, state.mechanism).canResetFrame ? { ...state, frameReset: true } : state;
    case "reset":
      return fresh(state);
  }
}
