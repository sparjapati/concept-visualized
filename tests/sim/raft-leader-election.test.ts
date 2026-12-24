import { describe, expect, it } from "vitest";
import {
  ELECTION_MAX,
  createScenario,
  createWorld,
  currentLeader,
  forceTimeout,
  heal,
  isolateFollower,
  kill,
  partition,
  partitionLeader,
  restart,
  run,
  scriptDone,
  step,
  write,
  type World,
} from "@/lib/sim/raft-leader-election";

function until(w: World, pred: (w: World) => boolean, max = 600): World {
  let x = w;
  for (let i = 0; i < max && !pred(x); i++) x = step(x);
  if (!pred(x)) throw new Error("condition never held");
  return x;
}

const hasLeader = (w: World) => currentLeader(w) !== null;

/** Log Matching: if two logs hold an entry with the same index and term, the logs are identical up to it. */
function logMatching(w: World): boolean {
  for (const a of w.nodes)
    for (const b of w.nodes) {
      const len = Math.min(a.log.length, b.log.length);
      for (let i = len - 1; i >= 0; i--) {
        if (a.log[i].term === b.log[i].term) {
          for (let k = 0; k <= i; k++) if (a.log[k].term !== b.log[k].term || a.log[k].cmd !== b.log[k].cmd) return false;
          break;
        }
      }
    }
  return true;
}

/** A tiny seeded PRNG for the chaos test's own choices. */
function chaosRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe("elections", () => {
  it("elects exactly one leader from a cold start, with timeouts from the seed", () => {
    const w = until(createWorld({ nodes: 5, seed: 1 }), hasLeader);
    expect(w.nodes.filter((n) => n.role === "leader")).toHaveLength(1);
    const leader = currentLeader(w)!;
    expect(leader.term).toBeGreaterThanOrEqual(1);
    expect(leader.votes.length).toBeGreaterThanOrEqual(3);
  });

  it("is reproducible for a seed", () => {
    const a = run(createWorld({ seed: 42 }), 120);
    const b = run(createWorld({ seed: 42 }), 120);
    expect(a.nodes.map((n) => [n.role, n.term, n.votedFor])).toEqual(b.nodes.map((n) => [n.role, n.term, n.votedFor]));
  });

  it("refuses to elect a candidate whose log is behind", () => {
    let w = until(createWorld({ nodes: 3, seed: 3 }), hasLeader);
    const leader = currentLeader(w)!.id;
    w = write(w, leader);
    w = run(w, 20);
    // A node with an empty log asks for votes: the others refuse (log up-to-date check).
    w.nodes[(leader + 1) % 3].log = [];
    w = kill(w, leader);
    w = forceTimeout(w, (leader + 1) % 3);
    const lagging = w.nodes[(leader + 1) % 3];
    w = run(w, 10);
    expect(w.nodes[(leader + 1) % 3].role).not.toBe("leader");
    expect(lagging.term).toBeGreaterThan(0);
  });

  it("elects a new leader with a higher term after the leader crashes", () => {
    let w = until(createWorld({ seed: 5 }), hasLeader);
    const old = currentLeader(w)!;
    w = kill(w, old.id);
    w = until(w, (x) => hasLeader(x) && currentLeader(x)!.id !== old.id);
    expect(currentLeader(w)!.term).toBeGreaterThan(old.term);
  });

  it("has at most one leader per term across many seeded runs with random kills and partitions", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const rnd = chaosRng(seed * 7919);
      let w = createWorld({ nodes: seed % 2 ? 5 : 3, seed, preVote: seed % 3 === 0 });
      for (let t = 0; t < 900; t++) {
        const r = rnd();
        if (r < 0.01) w = partition(w, w.nodes.filter(() => rnd() < 0.5).map((n) => n.id));
        else if (r < 0.02) w = heal(w);
        else if (r < 0.027) w = kill(w, Math.floor(rnd() * w.nodes.length));
        else if (r < 0.04) {
          const dead = w.nodes.filter((n) => !n.alive);
          if (dead.length) w = restart(w, dead[0].id);
        } else if (r < 0.08) {
          const l = w.nodes.filter((n) => n.alive && n.role === "leader");
          if (l.length) w = write(w, l[Math.floor(rnd() * l.length)].id);
        }
        w = step(w);
      }
      for (const ids of Object.values(w.leadersByTerm)) expect(ids.length).toBeLessThanOrEqual(1);
      expect(w.violations).toEqual([]);
      expect(logMatching(w)).toBe(true);
    }
  }, 60_000);
});

describe("log replication", () => {
  it("commits a write once a majority has it, and followers learn the commit index", () => {
    let w = until(createWorld({ seed: 2 }), hasLeader);
    const l = currentLeader(w)!.id;
    w = write(w, l);
    w = run(w, 3 * ELECTION_MAX);
    expect(w.nodes[l].commitIndex).toBe(1);
    expect(w.nodes.every((n) => n.commitIndex === 1 && n.log[0].cmd === "A")).toBe(true);
  });

  it("a minority leader never commits, and its entries are overwritten after the heal", () => {
    let w = until(createWorld({ nodes: 5, seed: 11 }), hasLeader);
    const old = currentLeader(w)!.id;
    w = write(w, old);
    w = until(w, (x) => x.nodes.every((n) => n.commitIndex === 1));
    w = partitionLeader(w);
    w = write(w, old);
    w = write(w, old);
    w = run(w, 200);
    expect(w.nodes[old].commitIndex).toBe(1);
    expect(w.nodes[old].log).toHaveLength(3);
    const fresh = currentLeader(w)!;
    expect(w.minority).not.toContain(fresh.id);
    expect(fresh.term).toBeGreaterThan(w.nodes[old].term);
    w = write(w, fresh.id);
    w = run(w, 40);
    w = heal(w);
    w = run(w, 120);
    expect(w.nodes[old].role).toBe("follower");
    // The old leader's uncommitted B and C are gone; everyone has A then the new leader's write.
    for (const n of w.nodes) expect(n.log.map((e) => e.cmd)).toEqual(["A", "D"]);
    expect(w.violations).toEqual([]);
  });

  it("never loses a committed entry across leader changes", () => {
    let w = until(createWorld({ nodes: 5, seed: 9 }), hasLeader);
    const seen: string[] = [];
    for (let round = 0; round < 4; round++) {
      const l = currentLeader(w)!.id;
      w = write(w, l);
      w = until(w, (x) => x.nodes[l].commitIndex === x.nodes[l].log.length);
      seen.push(...w.committed.slice(seen.length).map((e) => e.cmd));
      w = kill(w, l);
      w = until(w, (x) => hasLeader(x) && currentLeader(x)!.id !== l);
      w = restart(w, l);
    }
    w = run(w, 100);
    for (const n of w.nodes) expect(n.log.slice(0, seen.length).map((e) => e.cmd)).toEqual(seen);
    expect(w.violations).toEqual([]);
  });

  it("a restarted node keeps its term and log but relearns its commit index", () => {
    let w = until(createWorld({ nodes: 3, seed: 4 }), hasLeader);
    const l = currentLeader(w)!.id;
    w = write(w, l);
    w = run(w, 30);
    const f = (l + 1) % 3;
    const term = w.nodes[f].term;
    w = kill(w, f);
    w = restart(w, f);
    expect(w.nodes[f].term).toBe(term);
    expect(w.nodes[f].log).toHaveLength(1);
    expect(w.nodes[f].commitIndex).toBe(0);
    w = run(w, 30);
    expect(w.nodes[f].commitIndex).toBe(1);
  });
});

describe("pre-vote and check-quorum", () => {
  it("without pre-vote, an isolated follower's term climbs and disrupts the leader when it returns", () => {
    let w = until(createWorld({ nodes: 5, seed: 6 }), hasLeader);
    const leader = currentLeader(w)!;
    w = isolateFollower(w);
    const iso = w.minority![0];
    w = run(w, 150);
    expect(w.nodes[iso].term).toBeGreaterThan(leader.term + 2);
    w = heal(w);
    w = run(w, 20);
    expect(w.nodes[leader.id].term).toBeGreaterThan(leader.term);
  });

  it("with pre-vote, the isolated follower's term stays put and the leader keeps leading", () => {
    let w = until(createWorld({ nodes: 5, seed: 6, preVote: true }), hasLeader);
    const leader = currentLeader(w)!;
    w = isolateFollower(w);
    const iso = w.minority![0];
    w = run(w, 150);
    expect(w.nodes[iso].term).toBe(leader.term);
    w = heal(w);
    w = run(w, 40);
    expect(currentLeader(w)!.id).toBe(leader.id);
    expect(currentLeader(w)!.term).toBe(leader.term);
  });

  it("with check-quorum, a leader cut off in the minority steps down", () => {
    let w = until(createWorld({ nodes: 5, seed: 8, preVote: true }), hasLeader);
    const old = currentLeader(w)!.id;
    w = partitionLeader(w);
    w = run(w, 3 * ELECTION_MAX);
    expect(w.nodes[old].role).not.toBe("leader");
  });
});

describe("scenarios", () => {
  it("Figure 8 with Raft's rule: the term-2 entry on a majority is not committed by counting, and its overwrite is safe", () => {
    let w = createScenario("figure8");
    let sawMajorityUncommitted = false;
    for (let i = 0; i < 800 && !scriptDone(w); i++) {
      w = step(w);
      const n1 = w.nodes[0];
      if (n1.alive && n1.role === "leader" && n1.term >= 4) {
        const copies = w.nodes.filter((n) => n.log[1]?.cmd === "B").length;
        if (copies >= 3) {
          sawMajorityUncommitted = true;
          expect(n1.commitIndex).toBeLessThan(2);
        }
      }
    }
    expect(scriptDone(w)).toBe(true);
    expect(sawMajorityUncommitted).toBe(true);
    expect(w.committed.map((e) => e.cmd)).toEqual(["A"]);
    expect(w.nodes.filter((n) => n.alive).every((n) => n.log[1]?.cmd === "C")).toBe(true);
    expect(w.violations).toEqual([]);
  });

  it("Figure 8 with the naive counting rule loses a committed entry", () => {
    let w = createScenario("figure8-unsafe");
    for (let i = 0; i < 800 && !scriptDone(w); i++) w = step(w);
    expect(scriptDone(w)).toBe(true);
    expect(w.violations.length).toBeGreaterThan(0);
    expect(w.violations.some((v) => v.includes("State Machine Safety") || v.includes("Leader Completeness") || v.includes("overwrote committed"))).toBe(true);
  });

  it("Figure 8 (e): a current-term entry commits the older one, and N5 can't win", () => {
    let w = createScenario("figure8-fixed");
    for (let i = 0; i < 800 && !scriptDone(w); i++) w = step(w);
    expect(scriptDone(w)).toBe(true);
    w = until(w, (x) => hasLeader(x) && currentLeader(x)!.id !== 4, 800);
    w = run(w, 60);
    expect(w.committed.map((e) => e.cmd)).toEqual(["A", "B", "D"]);
    expect(w.nodes[4].role).not.toBe("leader");
    expect(w.nodes.filter((n) => n.alive).every((n) => n.log.map((e) => e.cmd).join("") === "ABD")).toBe(true);
    expect(w.violations).toEqual([]);
  });

  it.each(["partition", "kill-leader", "isolate-follower"] as const)("the %s scenario finishes its script safely", (name) => {
    for (const preVote of [false, true]) {
      let w = createScenario(name, { preVote });
      for (let i = 0; i < 1500 && !scriptDone(w); i++) w = step(w);
      expect(scriptDone(w)).toBe(true);
      w = run(w, 150);
      expect(w.violations).toEqual([]);
      expect(hasLeader(w)).toBe(true);
    }
  });

  it("the partition scenario overwrites the old leader's two uncommitted writes", () => {
    let w = createScenario("partition");
    for (let i = 0; i < 1500 && !scriptDone(w); i++) w = step(w);
    w = run(w, 150);
    const logs = w.nodes.map((n) => n.log.map((e) => e.cmd).join(""));
    expect(new Set(logs).size).toBe(1);
    expect(logs[0]).toBe("ABE");
  });
});
