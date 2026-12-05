import { describe, expect, it } from "vitest";
import {
  CALL_STEPS,
  COMPILE_LAG,
  POLYMORPHIC_C2_COST,
  TIER_COST,
  classIdentity,
  loadFrames,
  runMethod,
  tier3Reason,
  tier4Reason,
  tierOfCall,
  traceLoad,
} from "@/lib/sim/java-execution";

describe("tier thresholds", () => {
  it("promotes a plain method to C1 at 200 invocations, not before", () => {
    expect(tier3Reason(199, 0)).toBeNull();
    expect(tier3Reason(200, 0)).toContain("invocations 200 ≥ 200");
  });

  it("promotes a method with loops earlier: 100 invocations and 2000 combined", () => {
    expect(tier3Reason(100, 1900)).not.toBeNull();
    expect(tier3Reason(99, 5000)).toBeNull();
    expect(tier3Reason(10, 60_000)).toContain("back-edges");
  });

  it("sends a profiled method to C2 at 5000 invocations, or 600 plus 15000 combined, or 40000 back-edges", () => {
    expect(tier4Reason(4999, 0)).toBeNull();
    expect(tier4Reason(5000, 0)).not.toBeNull();
    expect(tier4Reason(600, 14_400)).not.toBeNull();
    expect(tier4Reason(599, 14_401)).toBeNull();
    expect(tier4Reason(1, 40_000)).not.toBeNull();
  });
});

describe("runMethod", () => {
  it("keeps a method interpreted until it qualifies, then runs it in C1 after the compile lag", () => {
    const run = runMethod({ shape: "plain", calls: 1000, deoptAfter: null });
    expect(tierOfCall(run, 1)).toBe(0);
    expect(tierOfCall(run, 200)).toBe(0); // queued at call 200, still interpreted
    expect(tierOfCall(run, 200 + 1 + COMPILE_LAG[3])).toBe(3);
  });

  it("reaches C2 only after 5000 invocations of profiled code plus the longer C2 compile", () => {
    const run = runMethod({ shape: "plain", calls: 100_000, deoptAfter: null });
    // C1 code installs at call 211 and its counters start at 0, so the 5000th profiled call is call 5210.
    expect(run.firstC2Call).toBe(211 + 5000 - 1 + 1 + COMPILE_LAG[4]);
    expect(run.finalTier).toBe(4);
  });

  it("gets a loop-heavy method to C2 far sooner, on its back-edges", () => {
    const plain = runMethod({ shape: "plain", calls: 10_000, deoptAfter: null });
    const loopy = runMethod({ shape: "loopy", calls: 10_000, deoptAfter: null });
    expect(loopy.firstC2Call!).toBeLessThan(plain.firstC2Call!);
    expect(loopy.events.find((e) => e.kind === "queued" && e.tier === 3)?.call).toBe(100);
  });

  it("compiles a trivial getter with C1 and no profiling, and never sends it to C2", () => {
    const run = runMethod({ shape: "trivial", calls: 100_000, deoptAfter: null });
    expect(run.finalTier).toBe(1);
    expect(run.firstC2Call).toBeNull();
  });

  it("costs a short run almost as much as interpreting it, and a long one close to C2", () => {
    const short = runMethod({ shape: "plain", calls: 100, deoptAfter: null });
    expect(short.totalCost).toBe(short.interpretedCost);
    const long = runMethod({ shape: "plain", calls: 100_000, deoptAfter: null });
    expect(long.totalCost / long.calls).toBeLessThan(TIER_COST[3]);
    expect(long.totalCost / long.calls).toBeGreaterThan(TIER_COST[4]);
  });

  it("deoptimises C2 code when a second implementation loads, then climbs the tiers again", () => {
    const run = runMethod({ shape: "plain", calls: 50_000, deoptAfter: 20_000 });
    expect(run.deopted).toBe(true);
    expect(tierOfCall(run, 20_000)).toBe(4);
    expect(tierOfCall(run, 20_001)).toBe(0);
    expect(run.events.some((e) => e.kind === "deopt" && e.call === 20_001)).toBe(true);
    expect(run.finalTier).toBe(4);
    const last = run.segments.at(-1)!;
    expect(last.polymorphic).toBe(true);
    expect(run.totalCost).toBeGreaterThan(runMethod({ shape: "plain", calls: 50_000, deoptAfter: null }).totalCost);
    expect(POLYMORPHIC_C2_COST).toBeGreaterThan(TIER_COST[4]);
  });

  it("has nothing to undo when the second implementation loads while still interpreted", () => {
    const run = runMethod({ shape: "plain", calls: 1000, deoptAfter: 50 });
    expect(run.deopted).toBe(false);
    expect(run.events.find((e) => e.kind === "second-impl")?.call).toBe(51);
  });

  it("discards a C2 compile that was in flight when the assumption broke", () => {
    const run = runMethod({ shape: "plain", calls: 20_000, deoptAfter: 5300 });
    // C2 was queued at call 5210 and would install at 5411: the new class lands in between.
    expect(run.events.some((e) => e.kind === "discarded")).toBe(true);
  });

  it("leaves a trivial getter alone when a second implementation loads", () => {
    const run = runMethod({ shape: "trivial", calls: 1000, deoptAfter: 500 });
    expect(run.deopted).toBe(false);
    expect(run.finalTier).toBe(1);
  });

  it("ignores a deopt that would happen after the last call", () => {
    const run = runMethod({ shape: "plain", calls: 1000, deoptAfter: 1000 });
    expect(run.events.some((e) => e.kind === "deopt" || e.kind === "second-impl")).toBe(false);
  });

  it("offers a call ladder that crosses every threshold", () => {
    expect(CALL_STEPS).toContain(200);
    expect(CALL_STEPS).toContain(5000);
    expect([...CALL_STEPS]).toEqual([...CALL_STEPS].sort((a, b) => a - b));
  });
});

describe("class loading", () => {
  it("asks parents first, so the Bootstrap loader defines java.lang.String even when the Application loader is asked", () => {
    const t = traceLoad("java.lang.String", "plain");
    expect(t.definedBy).toBe("bootstrap");
    expect(t.steps.map((s) => `${s.kind}:${s.loader}`)).toEqual(["ask:application", "ask:platform", "ask:bootstrap", "define:bootstrap"]);
  });

  it("walks back down on a miss, so the Platform loader defines java.sql.Connection", () => {
    const t = traceLoad("java.sql.Connection", "plain");
    expect(t.steps.map((s) => `${s.kind}:${s.loader}`)).toEqual([
      "ask:application",
      "ask:platform",
      "ask:bootstrap",
      "miss:bootstrap",
      "define:platform",
    ]);
  });

  it("lets only the Application loader find your own class", () => {
    expect(traceLoad("com.example.Demo", "plain").definedBy).toBe("application");
  });

  it("reports ClassNotFoundException when no loader finds the class", () => {
    const t = traceLoad("com.example.Ghost", "plain");
    expect(t.definedBy).toBeNull();
    expect(t.steps.at(-1)).toMatchObject({ kind: "fail" });
    expect(loadFrames("com.example.Ghost", "plain").at(-1)?.phase).toBe("failed");
  });

  it("loads the container's copy of a library with parent-first, and the web app's own with child-first", () => {
    const parentFirst = traceLoad("org.lib.Widget", "parent-first");
    const childFirst = traceLoad("org.lib.Widget", "child-first");
    expect(parentFirst).toMatchObject({ definedBy: "application", version: "v1.0 (container's copy)" });
    expect(childFirst).toMatchObject({ definedBy: "webapp", version: "v2.0 (WEB-INF/lib copy)" });
    expect(childFirst.steps).toHaveLength(2); // asks itself, finds it: the parents are never consulted
  });

  it("keeps java.* parent-first even for a child-first loader, so a web app can't shadow String", () => {
    const t = traceLoad("java.lang.String", "child-first");
    expect(t.definedBy).toBe("bootstrap");
    expect(t.steps[0].text).toContain("ask the parent first");
  });

  it("gives the same name two identities under two loaders", () => {
    expect(classIdentity("org.lib.Widget", "application")).not.toBe(classIdentity("org.lib.Widget", "webapp"));
  });

  it("prepares a static field with its default, then assigns it in initialisation", () => {
    const frames = loadFrames("com.example.Demo", "plain");
    const prep = frames.find((f) => f.title === "Linking: preparation")!;
    const init = frames.find((f) => f.title === "Initialization")!;
    expect(prep.staticValue).toBe("0");
    expect(init.staticValue).toBe("5");
    expect(frames.findIndex((f) => f.title === "Initialization: superclass first")).toBe(frames.indexOf(init) - 1);
    expect(frames.at(-1)?.phase).toBe("done");
  });

  it("initialises Widget's VERSION differently depending on who defined it", () => {
    const v = (setup: "parent-first" | "child-first") => loadFrames("org.lib.Widget", setup).at(-1)?.staticValue;
    expect(v("parent-first")).toBe('"1.0"');
    expect(v("child-first")).toBe('"2.0"');
  });
});

describe("a deopt while C1 is still compiling", () => {
  it("discards the in-flight compile", () => {
    const run = runMethod({ shape: "plain", calls: 400, deoptAfter: 205 });
    expect(run.events.find((e) => e.kind === "discarded")?.call).toBe(206);
    expect(run.deopted).toBe(false);
  });
});
