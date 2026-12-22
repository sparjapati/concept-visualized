import { describe, expect, it } from "vitest";
import {
  BASE_HITS,
  BASE_LIMIT,
  CHANGES,
  MECHANISMS,
  NEW_LIMIT,
  hotReloadReducer,
  initialHotReload,
  outcome,
  playbackMs,
  resultAfter,
  type Change,
  type Mechanism,
} from "@/lib/sim/java-hot-reload";

const all = (fn: (c: Change, m: Mechanism) => void) => CHANGES.forEach((c) => MECHANISMS.forEach((m) => fn(c, m)));

describe("standard HotSwap (JVMTI RedefineClasses restrictions)", () => {
  it("accepts a method-body edit, and the paused frame keeps the old code", () => {
    const o = outcome("body", "hotswap");
    expect(o.accepted).toBe(true);
    expect(o.frame).toBe("old-code");
    expect(o.state).toBe("kept");
    expect(o.canResetFrame).toBe(true);
  });

  it.each([
    ["addMethod", "JVMTI_ERROR_UNSUPPORTED_REDEFINITION_METHOD_ADDED", "ADD_METHOD_NOT_IMPLEMENTED"],
    ["addField", "JVMTI_ERROR_UNSUPPORTED_REDEFINITION_SCHEMA_CHANGED", "SCHEMA_CHANGE_NOT_IMPLEMENTED"],
    ["lambda", "JVMTI_ERROR_UNSUPPORTED_REDEFINITION_METHOD_ADDED", "ADD_METHOD_NOT_IMPLEMENTED"],
  ] as const)("rejects %s with %s", (change, jvmti, jdwp) => {
    const o = outcome(change, "hotswap");
    expect(o.accepted).toBe(false);
    expect(o.error?.jvmti).toBe(jvmti);
    expect(o.error?.jdwp).toBe(jdwp);
    expect(o.state).toBe("kept");
  });

  it("rejects a signature change as a deleted plus an added method", () => {
    const o = outcome("signature", "hotswap");
    expect(o.accepted).toBe(false);
    expect(o.error?.jvmti).toContain("METHOD_DELETED");
    expect(o.error?.jvmti).toContain("METHOD_ADDED");
  });

  it("accepts a changed static initial value but doesn't re-run the initialiser", () => {
    const o = outcome("initValue", "hotswap");
    expect(o.accepted).toBe(true);
    expect(o.frame).toBe("untouched");
    expect(resultAfter("initValue", "hotswap", false).limit).toBe(BASE_LIMIT);
  });

  it("a rejected redefinition changes nothing: the paused call still returns the old result", () => {
    for (const c of ["addMethod", "addField", "signature", "lambda"] as const) {
      const r = resultAfter(c, "hotswap", false);
      expect(r.hits).toBe(BASE_HITS + 1);
      expect(r.code).toBe("old");
    }
  });
});

describe("enhanced redefinition (JBR -XX:+AllowEnhancedClassRedefinition)", () => {
  it("accepts every change in the sim (none changes the superclass)", () => {
    CHANGES.forEach((c) => expect(outcome(c, "enhanced").accepted).toBe(true));
  });

  it("keeps state, and a new field starts at its default value, not its initialiser", () => {
    expect(outcome("addField", "enhanced").state).toBe("kept");
    expect(resultAfter("addField", "enhanced", false).newField).toBe("null");
  });

  it("still doesn't re-run static initialisers", () => {
    expect(resultAfter("initValue", "enhanced", false).limit).toBe(BASE_LIMIT);
  });
});

describe("restarts", () => {
  it("DevTools and a full restart apply every change but lose in-memory state", () => {
    for (const m of ["devtools", "restart"] as const) {
      CHANGES.forEach((c) => {
        const o = outcome(c, m);
        expect(o.accepted).toBe(true);
        expect(o.state).toBe("lost");
        expect(o.canResetFrame).toBe(false);
      });
    }
  });

  it("re-runs initialisers, so the new static value and field initialiser show up", () => {
    expect(resultAfter("initValue", "devtools", false).limit).toBe(NEW_LIMIT);
    expect(resultAfter("addField", "restart", false).newField).toBe('"v2"');
  });

  it("the next call starts from empty state", () => {
    expect(resultAfter("body", "devtools", false).hits).toBe(2);
    expect(resultAfter("addMethod", "restart", false).hits).toBe(1);
  });

  it("DevTools keeps the JVM (and the debugger connection); a full restart doesn't", () => {
    expect(outcome("body", "devtools").frame).toBe("old-app");
    expect(outcome("body", "devtools").debuggerKept).toBe(true);
    expect(outcome("body", "restart").frame).toBe("gone");
    expect(outcome("body", "restart").debuggerKept).toBe(false);
  });
});

describe("the paused frame", () => {
  it("resuming finishes with the old code; Reset Frame re-enters with the new code", () => {
    expect(resultAfter("body", "hotswap", false)).toMatchObject({ hits: BASE_HITS + 1, code: "old" });
    expect(resultAfter("body", "hotswap", true)).toMatchObject({ hits: BASE_HITS + 2, code: "new" });
  });

  it("Reset Frame is only offered when the paused method itself changed and was redefined in place", () => {
    all((c, m) => {
      const o = outcome(c, m);
      if (o.canResetFrame) {
        expect(o.accepted).toBe(true);
        expect(o.frame).toBe("old-code");
        expect(["hotswap", "enhanced"]).toContain(m);
      }
    });
    expect(outcome("addMethod", "enhanced").canResetFrame).toBe(false);
  });
});

describe("timing and the reducer", () => {
  it("a frozen reload doesn't advance until it's unfrozen", () => {
    let s = hotReloadReducer(initialHotReload(), { type: "apply" });
    s = hotReloadReducer(s, { type: "freeze" });
    s = hotReloadReducer(s, { type: "tick", dtMs: 10 * 1000 });
    expect(s.phase).toBe("working");
    s = hotReloadReducer(s, { type: "unfreeze" });
    s = hotReloadReducer(s, { type: "tick", dtMs: 10 * 1000 });
    expect(s.phase).toBe("done");
  });

  it("restarts cost more than redefinition (illustrative)", () => {
    CHANGES.forEach((c) => {
      expect(outcome(c, "hotswap").illustrativeMs).toBeLessThan(outcome(c, "devtools").illustrativeMs);
      expect(outcome(c, "devtools").illustrativeMs).toBeLessThan(outcome(c, "restart").illustrativeMs);
    });
  });

  it("applies after the playback time and then offers Reset Frame", () => {
    let s = initialHotReload();
    s = hotReloadReducer(s, { type: "apply" });
    expect(s.phase).toBe("working");
    s = hotReloadReducer(s, { type: "tick", dtMs: playbackMs(outcome(s.change, s.mechanism)) + 1 });
    expect(s.phase).toBe("done");
    s = hotReloadReducer(s, { type: "resetFrame" });
    expect(s.frameReset).toBe(true);
  });

  it("ignores Reset Frame where it doesn't apply, and picking a new option starts over", () => {
    let s = hotReloadReducer(initialHotReload(), { type: "setMechanism", mechanism: "restart" });
    s = hotReloadReducer(s, { type: "apply" });
    s = hotReloadReducer(s, { type: "settle" });
    expect(s.phase).toBe("done");
    expect(hotReloadReducer(s, { type: "resetFrame" }).frameReset).toBe(false);
    s = hotReloadReducer(s, { type: "setChange", change: "addField" });
    expect(s.phase).toBe("idle");
  });
});
