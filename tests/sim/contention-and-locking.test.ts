import { describe, expect, it } from "vitest";
import {
  ENGINES,
  MAX_ATTEMPTS,
  STRATEGIES,
  createWorld,
  isolationOf,
  latest,
  nextInTurn,
  outcome,
  raceStep,
  runInTurns,
  runRace,
  stepTxn,
  type ContentionConfig,
} from "@/lib/sim/contention-and-locking";

const base: ContentionConfig = {
  engine: "postgres",
  strategy: "naive",
  lockWait: "wait",
  buyers: 2,
  seats: 1,
};
const cfg = (patch: Partial<ContentionConfig>): ContentionConfig => ({
  ...base,
  ...patch,
});
const allText = (w: ReturnType<typeof runInTurns>, i: number) => w.txns[i].lines.map((l) => `${l.sql} ${l.result}`).join("\n");

describe("isolation levels", () => {
  it("uses each engine's default unless the strategy is serializable", () => {
    expect(isolationOf("postgres", "naive")).toBe("READ COMMITTED");
    expect(isolationOf("mysql", "naive")).toBe("REPEATABLE READ");
    expect(isolationOf("postgres", "serializable")).toBe("SERIALIZABLE");
    expect(isolationOf("mysql", "serializable")).toBe("SERIALIZABLE");
  });
});

describe("two buyers, one seat, in strict turns (A, B, A, B…)", () => {
  it.each(ENGINES)("naive read-then-write oversells and loses an update on %s", (engine) => {
    const w = runInTurns(cfg({ engine }));
    const o = outcome(w);
    expect(o.booked).toBe(2);
    expect(o.seatsLeft).toBe(0);
    expect(o.oversold).toBe(1);
    expect(o.lostUpdates).toBe(1);
    // B's UPDATE waited for A's row lock, then overwrote A's committed value.
    expect(w.txns[1].waitTotal).toBeGreaterThan(0);
    expect(allText(w, 1)).toContain("A’s update is lost");
  });

  it.each(ENGINES)("an atomic conditional UPDATE books once; B's waits, then matches 0 rows on %s", (engine) => {
    const w = runInTurns(cfg({ engine, strategy: "atomic" }));
    const o = outcome(w);
    expect(o).toMatchObject({
      booked: 1,
      seatsLeft: 0,
      oversold: 0,
      lostUpdates: 0,
      retries: 0,
      soldOut: 1,
    });
    expect(w.txns[1].waitTotal).toBeGreaterThan(0);
    expect(allText(w, 1)).toContain("UPDATE 0");
  });

  it("SELECT … FOR UPDATE makes B wait, then read the committed 0", () => {
    const w = runInTurns(cfg({ strategy: "for-update" }));
    expect(outcome(w)).toMatchObject({
      booked: 1,
      oversold: 0,
      soldOut: 1,
      retries: 0,
    });
    expect(w.txns[1].waitTotal).toBeGreaterThan(0);
    expect(allText(w, 1)).toMatch(/seats 0 → sold out/);
  });

  it("FOR UPDATE NOWAIT fails at once instead of waiting, and B retries", () => {
    const w = runInTurns(cfg({ strategy: "for-update", lockWait: "nowait" }));
    const o = outcome(w);
    expect(o.booked).toBe(1);
    expect(o.retries).toBeGreaterThan(0);
    expect(w.txns[1].waitTotal).toBe(0);
    expect(allText(w, 1)).toContain("could not obtain lock");
  });

  it("an optimistic version check makes B's UPDATE match 0 rows; B retries and finds it sold out", () => {
    const w = runInTurns(cfg({ strategy: "optimistic" }));
    expect(outcome(w)).toMatchObject({
      booked: 1,
      oversold: 0,
      lostUpdates: 0,
      retries: 1,
      soldOut: 1,
    });
    expect(latest(w).version).toBe(2);
    expect(allText(w, 1)).toContain("version is now 2");
  });

  it("PostgreSQL SERIALIZABLE: B's UPDATE fails with 40001 when A commits; the retry sees 0", () => {
    const w = runInTurns(cfg({ strategy: "serializable" }));
    expect(outcome(w)).toMatchObject({
      booked: 1,
      oversold: 0,
      retries: 1,
      deadlocks: 0,
      soldOut: 1,
    });
    expect(allText(w, 1)).toContain("could not serialize access due to concurrent update");
  });

  it("MySQL SERIALIZABLE: both reads take shared locks, both upgrades deadlock, InnoDB rolls one back", () => {
    const w = runInTurns(cfg({ engine: "mysql", strategy: "serializable" }));
    expect(outcome(w)).toMatchObject({
      booked: 1,
      oversold: 0,
      deadlocks: 1,
      retries: 1,
      soldOut: 1,
    });
    expect(allText(w, 1)).toContain("1213");
  });

  it("with no overlap (A finishes before B starts) even the naive code is correct", () => {
    let w = createWorld(base);
    for (let k = 0; k < 3; k++) w = stepTxn(w, 0);
    for (let k = 0; k < 3; k++) w = stepTxn(w, 1);
    expect(outcome(w)).toMatchObject({
      booked: 1,
      oversold: 0,
      lostUpdates: 0,
      soldOut: 1,
    });
  });
});

describe("stepping", () => {
  it("doesn't mutate the world it is given", () => {
    const w = createWorld(base);
    const snapshot = JSON.stringify(w);
    stepTxn(w, 0);
    expect(JSON.stringify(w)).toBe(snapshot);
  });

  it("returns the same world for a transaction that is waiting or finished", () => {
    let w = createWorld(cfg({ strategy: "for-update" }));
    w = stepTxn(w, 0); // A locks
    w = stepTxn(w, 1); // B waits
    expect(w.txns[1].status).toBe("waiting");
    expect(stepTxn(w, 1)).toBe(w);
    expect(nextInTurn(w)).toBe(0);
  });

  it("counts a wait in steps run by others while blocked", () => {
    let w = createWorld(cfg({ strategy: "for-update" }));
    w = stepTxn(w, 0);
    w = stepTxn(w, 1);
    w = stepTxn(w, 0); // A's UPDATE
    w = stepTxn(w, 0); // A commits; B's SELECT returns
    expect(w.txns[1].status).toBe("sold-out");
    expect(w.txns[1].waitTotal).toBe(2);
  });

  it("raceStep is deterministic for a seed", () => {
    const c = cfg({ buyers: 10, seats: 3 });
    let a = createWorld(c);
    let b = createWorld(c);
    for (let k = 0; k < 12; k++) {
      a = raceStep(a, 7);
      b = raceStep(b, 7);
    }
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe("races with many buyers", () => {
  const seeds = [1, 2, 3, 4, 5];

  it("naive read-then-write oversells in a crowd", () => {
    const o = outcome(runRace(cfg({ buyers: 10, seats: 3 }), 1));
    expect(o.done).toBe(true);
    expect(o.oversold).toBeGreaterThan(0);
    expect(o.lostUpdates).toBeGreaterThan(0);
  });

  for (const engine of ENGINES) {
    for (const strategy of STRATEGIES.filter((s) => s !== "naive")) {
      it(`${strategy} on ${engine} never oversells or loses an update`, () => {
        for (const seed of seeds) {
          for (const [buyers, seats] of [
            [10, 3],
            [50, 5],
            [2, 1],
          ]) {
            const w = runRace(cfg({ engine, strategy, buyers, seats }), seed);
            const o = outcome(w);
            expect(o.done).toBe(true);
            expect(o.oversold).toBe(0);
            expect(o.lostUpdates).toBe(0);
            expect(o.seatsLeft).toBe(seats - o.booked);
            expect(o.booked + o.soldOut + o.gaveUp).toBe(buyers);
            expect(w.lock).toBeNull();
            expect(w.queue).toHaveLength(0);
          }
        }
      });
    }
  }

  it("pessimistic locking makes a crowd queue: someone waits many steps", () => {
    const o = outcome(runRace(cfg({ strategy: "for-update", buyers: 10, seats: 3 }), 1));
    expect(o.booked).toBe(3);
    expect(o.maxWait).toBeGreaterThan(5);
    expect(o.retries).toBe(0);
  });

  it("optimistic locking under heavy contention retries, and buyers can give up while seats remain", () => {
    const outs = seeds.map((s) => outcome(runRace(cfg({ strategy: "optimistic", buyers: 50, seats: 5 }), s)));
    expect(outs.every((o) => o.retries > 0)).toBe(true);
    expect(outs.every((o) => o.maxWait >= 0)).toBe(true);
    // Every attempt that loses a version race costs a retry; MAX_ATTEMPTS bounds them.
    expect(outs.every((o) => o.retries <= 50 * (MAX_ATTEMPTS - 1))).toBe(true);
  });

  it("MySQL SERIALIZABLE turns a crowd into deadlocks", () => {
    const o = outcome(
      runRace(
        cfg({
          engine: "mysql",
          strategy: "serializable",
          buyers: 10,
          seats: 3,
        }),
        1,
      ),
    );
    expect(o.deadlocks).toBeGreaterThan(0);
    expect(o.oversold).toBe(0);
  });
});

describe("the sim's reducer", () => {
  it("plays two buyers in turns on the clock and stops when both finish", async () => {
    const { contentionReducer, initialContentionState, TURN_MS } = await import("@/components/sims/contention-and-locking/state");
    let s = contentionReducer(initialContentionState(), {
      type: "demo",
      patch: { strategy: "atomic" },
    });
    expect(s.running).toBe(true);
    for (let k = 0; k < 40 && s.running; k++) s = contentionReducer(s, { type: "tick", dtMs: TURN_MS / 4 });
    expect(s.running).toBe(false);
    expect(outcome(s.world)).toMatchObject({
      booked: 1,
      soldOut: 1,
      done: true,
    });
  });

  it("a hand step pauses auto-play; a changed setting starts a fresh run", async () => {
    const { contentionReducer, initialContentionState } = await import("@/components/sims/contention-and-locking/state");
    let s = contentionReducer(initialContentionState(), {
      type: "setRunning",
      on: true,
    });
    s = contentionReducer(s, { type: "step", txn: 1 });
    expect(s.running).toBe(false);
    expect(s.world.txns[1].pc).toBe(1);
    s = contentionReducer(s, {
      type: "set",
      patch: { mode: "race", raceBuyers: 50 },
    });
    expect(s.world.txns).toHaveLength(50);
    expect(s.world.tick).toBe(0);
  });

  it("a race on the clock runs many statements and ends", async () => {
    const { contentionReducer, initialContentionState, RACE_MS } = await import("@/components/sims/contention-and-locking/state");
    let s = contentionReducer(initialContentionState(), {
      type: "demo",
      patch: { mode: "race", strategy: "for-update", seats: 2 },
    });
    for (let k = 0; k < 2000 && s.running; k++) s = contentionReducer(s, { type: "tick", dtMs: RACE_MS });
    expect(outcome(s.world)).toMatchObject({
      booked: 2,
      oversold: 0,
      done: true,
    });
  });
});
