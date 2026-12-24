import { describe, expect, it } from "vitest";
import { esReducer, initialEsState, isRunning, type Demo } from "@/components/sims/event-sourcing-cqrs/state";
import {
  ACCOUNT_ID,
  EMPTY_ACCOUNT,
  REBUILD_MS,
  advance,
  apply,
  createWorld,
  decide,
  fold,
  handleCommand,
  loadAggregate,
  projectionStatus,
  readModelView,
  staleCommand,
  startRebuild,
  stateAt,
  takeSnapshot,
  type World,
} from "@/lib/sim/event-sourcing-cqrs";

const LAG = 1000;
const on = { lagMs: LAG, running: true };

/** Runs the projector for `ms` of sim time in small frames. */
function run(world: World, ms: number, opts = on): World {
  let w = world;
  for (let t = 0; t < ms; t += 50) w = advance(w, 50, opts);
  return w;
}

function cmd(world: World, c: Parameters<typeof handleCommand>[1]): World {
  return handleCommand(world, c).world;
}

describe("fold: state is a left fold over the events", () => {
  it("starts with an opened account holding 100, caught up", () => {
    const w = createWorld();
    expect(w.events.map((e) => e.type)).toEqual(["AccountOpened", "Deposited"]);
    expect(w.events.map((e) => e.version)).toEqual([1, 2]);
    expect(fold(w.events)).toEqual({ exists: true, owner: "Asha", balance: 100, version: 2 });
    expect(w.projection.position).toBe(2);
    expect(readModelView(w).balance).toBe(100);
  });

  it("applies each event type", () => {
    let s = apply(EMPTY_ACCOUNT, { version: 1, type: "AccountOpened", owner: "Ravi", at: 0, by: "A" });
    s = apply(s, { version: 2, type: "Deposited", amount: 70, at: 0, by: "A" });
    s = apply(s, { version: 3, type: "Withdrawn", amount: 20, at: 0, by: "A" });
    s = apply(s, { version: 4, type: "OwnerRenamed", owner: "Ravi K", at: 0, by: "A" });
    expect(s).toEqual({ exists: true, owner: "Ravi K", balance: 50, version: 4 });
  });

  it("time-travels: the state at event N folds only the first N events", () => {
    let w = cmd(createWorld(), { type: "deposit", amount: 50 });
    w = cmd(w, { type: "withdraw", amount: 80 });
    expect(stateAt(w.events, 2).balance).toBe(100);
    expect(stateAt(w.events, 3).balance).toBe(150);
    expect(stateAt(w.events, 4).balance).toBe(70);
    expect(stateAt(w.events, 0)).toEqual(EMPTY_ACCOUNT);
  });
});

describe("commands: decided against current state, may be rejected", () => {
  it("rejects a withdrawal larger than the balance, with no event", () => {
    const d = decide({ exists: true, owner: "Asha", balance: 30, version: 5 }, { type: "withdraw", amount: 80 });
    expect(d.ok).toBe(false);
    const w = createWorld();
    const r = handleCommand(w, { type: "withdraw", amount: 500 });
    expect(r.result.kind).toBe("rejected");
    expect(r.world.events).toHaveLength(2);
  });

  it("appends one event with the next version and stamps it with the sim time", () => {
    const w = advance(createWorld(), 300, on);
    const r = handleCommand(w, { type: "deposit", amount: 50 });
    expect(r.result).toMatchObject({ kind: "appended", version: 3 });
    expect(r.world.events[2]).toMatchObject({ version: 3, type: "Deposited", amount: 50, by: "A" });
    expect(r.world.lastWrite).toBe(3);
  });

  it("renames toggle between two names", () => {
    const w1 = cmd(createWorld(), { type: "rename" });
    expect(fold(w1.events).owner).not.toBe("Asha");
    const w2 = cmd(w1, { type: "rename" });
    expect(fold(w2.events).owner).toBe("Asha");
  });

  it("uses the account id in the stream name", () => {
    expect(createWorld().streamId).toBe(`account-${ACCOUNT_ID}`);
  });
});

describe("loading the aggregate: replay cost and snapshots", () => {
  it("replays the whole stream without a snapshot", () => {
    let w = createWorld();
    for (let i = 0; i < 6; i++) w = cmd(w, { type: "deposit", amount: 50 });
    expect(loadAggregate(w)).toMatchObject({ replayed: 8, fromSnapshot: null });
    expect(loadAggregate(w).state.balance).toBe(400);
  });

  it("replays only the events after the snapshot, to the same state", () => {
    let w = createWorld();
    for (let i = 0; i < 6; i++) w = cmd(w, { type: "deposit", amount: 50 });
    w = takeSnapshot(w);
    expect(w.snapshot?.version).toBe(8);
    expect(loadAggregate(w)).toMatchObject({ replayed: 0, fromSnapshot: 8 });
    w = cmd(w, { type: "withdraw", amount: 80 });
    const load = loadAggregate(w);
    expect(load).toMatchObject({ replayed: 1, fromSnapshot: 8 });
    expect(load.state).toEqual(fold(w.events));
  });

  it("counts events replayed by each command's load", () => {
    let w = createWorld();
    const r = handleCommand(w, { type: "deposit", amount: 50 });
    expect(r.result).toMatchObject({ replayed: 2 });
    w = r.world;
    expect(w.stats.aggregateReplayed).toBe(2);
    w = cmd(w, { type: "deposit", amount: 50 });
    expect(w.stats.aggregateReplayed).toBe(5);
    w = takeSnapshot(w);
    w = cmd(w, { type: "deposit", amount: 50 });
    expect(w.stats.aggregateReplayed).toBe(5);
  });
});

describe("optimistic concurrency: expected version", () => {
  it("rejects client B's append when the stream moved past the version it loaded", () => {
    let w = cmd(createWorld(), { type: "withdraw", amount: 80 }); // A: 100 → 20, v3
    const r = staleCommand(w, { type: "withdraw", amount: 80 });
    expect(r.result.kind).toBe("conflict");
    if (r.result.kind !== "conflict") throw new Error();
    expect(r.result.expected).toBe(2);
    expect(r.result.actual).toBe(3);
    expect(r.result.staleBalance).toBe(100);
    // B reloads and re-runs the rule on the real balance: insufficient funds.
    expect(r.result.retry.kind).toBe("rejected");
    w = r.world;
    expect(fold(w.events).balance).toBe(20);
    expect(w.events).toHaveLength(3);
  });

  it("lets B's retry succeed when the rule still holds", () => {
    const w = cmd(createWorld(), { type: "deposit", amount: 50 }); // 150, v3
    const r = staleCommand(w, { type: "withdraw", amount: 80 });
    if (r.result.kind !== "conflict") throw new Error();
    expect(r.result.retry).toMatchObject({ kind: "appended", version: 4 });
    expect(r.world.events[3]).toMatchObject({ by: "B", type: "Withdrawn" });
    expect(fold(r.world.events).balance).toBe(70);
  });

  it("rejects B locally when even its stale view fails the rule", () => {
    let w = cmd(createWorld(), { type: "withdraw", amount: 80 }); // 20, v3
    w = cmd(w, { type: "deposit", amount: 50 }); // 70, v4; B loaded at v3 (20)
    const r = staleCommand(w, { type: "withdraw", amount: 80 });
    expect(r.result.kind).toBe("rejected");
    expect(r.world.events).toHaveLength(4);
  });

  it("handleCommand with a matching expected version appends", () => {
    const w = createWorld();
    const r = handleCommand(w, { type: "deposit", amount: 50 }, { expectedVersion: 2 });
    expect(r.result.kind).toBe("appended");
    const r2 = handleCommand(r.world, { type: "deposit", amount: 50 }, { expectedVersion: 2 });
    expect(r2.result).toMatchObject({ kind: "conflict", expected: 2, actual: 3 });
  });
});

describe("the projection (read model) is eventually consistent", () => {
  it("lags behind the write side by the projector's lag", () => {
    let w = cmd(createWorld(), { type: "deposit", amount: 50 });
    expect(fold(w.events).balance).toBe(150);
    expect(readModelView(w).balance).toBe(100);
    expect(projectionStatus(w, false)).toMatchObject({ kind: "stale", behind: 1 });
    w = run(w, LAG - 100);
    expect(readModelView(w).balance).toBe(100);
    w = run(w, 200);
    expect(readModelView(w).balance).toBe(150);
    expect(projectionStatus(w, false).kind).toBe("fresh");
  });

  it("applies nothing while the projector is stopped, and does not advance time", () => {
    let w = cmd(createWorld(), { type: "deposit", amount: 50 });
    const before = w.now;
    w = run(w, 5000, { lagMs: LAG, running: false });
    expect(w.now).toBe(before);
    expect(w.projection.position).toBe(2);
  });

  it("applies events in order, each once", () => {
    let w = createWorld();
    w = cmd(w, { type: "deposit", amount: 50 });
    w = cmd(w, { type: "withdraw", amount: 80 });
    w = cmd(w, { type: "rename" });
    w = run(w, LAG + 200);
    expect(w.projection.position).toBe(5);
    expect(readModelView(w)).toMatchObject({ balance: 70, transactions: 3 });
  });

  it("read-your-writes: the UI waits for the version it just wrote", () => {
    let w = cmd(createWorld(), { type: "deposit", amount: 50 });
    expect(projectionStatus(w, true)).toMatchObject({ kind: "waiting", forVersion: 3 });
    w = run(w, LAG + 100);
    expect(projectionStatus(w, true).kind).toBe("fresh");
  });

  it("rebuilds from scratch by replaying every event at the rebuild rate", () => {
    let w = createWorld();
    for (let i = 0; i < 4; i++) w = cmd(w, { type: "deposit", amount: 50 });
    w = run(w, LAG + 100);
    const appliedBefore = w.stats.projectionApplied;
    w = startRebuild(w);
    expect(w.projection.position).toBe(0);
    expect(w.projection.rebuilding).toBe(true);
    expect(projectionStatus(w, false).kind).toBe("rebuilding");
    w = run(w, REBUILD_MS * 3 + 10);
    expect(w.projection.position).toBe(3);
    w = run(w, REBUILD_MS * 4);
    expect(w.projection.position).toBe(6);
    expect(w.projection.rebuilding).toBe(false);
    expect(readModelView(w).balance).toBe(300);
    expect(w.stats.projectionApplied - appliedBefore).toBe(6);
  });
});

describe("the sim's presets (reducer)", () => {
  const DEPOSIT = { type: "command", command: { type: "deposit", amount: 50 } } as const;
  const WITHDRAW = { type: "command", command: { type: "withdraw", amount: 80 } } as const;
  const LONG = Array.from({ length: 6 }, () => DEPOSIT);
  const demo = (d: Demo) => esReducer(initialEsState(), { type: "demo", demo: d });

  it("double spend: B's stale append conflicts, its retry is refused by the rule", () => {
    const s = demo({ steps: [WITHDRAW, { type: "stale" }], settleBeforeLast: true });
    expect(s.last?.kind).toBe("command");
    if (s.last?.kind !== "command" || s.last.result.kind !== "conflict") throw new Error();
    expect(s.last.result.retry.kind).toBe("rejected");
    expect(s.world.projection.position).toBe(3);
  });

  it("snapshot: the same withdrawal replays 8 events without one and 0 with one", () => {
    const without = demo({ steps: [...LONG, WITHDRAW] });
    const withSnap = demo({ steps: [...LONG, { type: "snapshot" }, WITHDRAW] });
    if (without.last?.kind !== "command" || withSnap.last?.kind !== "command") throw new Error();
    expect(without.last.result).toMatchObject({ kind: "appended", replayed: 8, fromSnapshot: null });
    expect(withSnap.last.result).toMatchObject({ kind: "appended", replayed: 0, fromSnapshot: 8 });
  });

  it("time travel: a preset can open at an earlier version, and a new command returns to latest", () => {
    const s = demo({ steps: [DEPOSIT, WITHDRAW, DEPOSIT], travel: 3 });
    expect(s.travel).toBe(3);
    expect(stateAt(s.world.events, s.travel ?? 0).balance).toBe(150);
    expect(esReducer(s, { type: "command", command: { type: "rename" } }).travel).toBeNull();
  });

  it("stale read: the read model trails the write side until the lag passes", () => {
    let s = demo({ lagMs: 5000, steps: [DEPOSIT] });
    expect(isRunning(s)).toBe(true);
    expect(readModelView(s.world).balance).toBe(100);
    for (let t = 0; t < 5100; t += 100) s = esReducer(s, { type: "tick", dtMs: 100 });
    expect(readModelView(s.world).balance).toBe(150);
    expect(isRunning(s)).toBe(false);
  });

  it("pausing the projector stops the clock (what leaving the page does)", () => {
    let s = demo({ lagMs: 500, steps: [DEPOSIT] });
    s = esReducer(s, { type: "setProjector", on: false });
    expect(isRunning(s)).toBe(false);
    s = esReducer(s, { type: "tick", dtMs: 250 });
    expect(s.world.now).toBe(0);
  });
});
