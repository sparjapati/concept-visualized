import { describe, expect, it } from "vitest";
import { evaluate, initial, lww, preset, route, rtt, update, USERS, type Config } from "@/lib/sim/multi-region";

const user = (id: string) => USERS.find((u) => u.id === id)!;
const userOf = (cfg: Config, id: string) => evaluate(cfg).users.find((u) => u.id === id)!;

describe("routing", () => {
  it("latency routing picks the lowest-RTT healthy region, then the next best", () => {
    expect(route("latency", user("mumbai"), () => true)).toBe("ap-south");
    expect(route("latency", user("mumbai"), (r) => r !== "ap-south")).toBe("eu-west");
    expect(route("latency", user("sao-paulo"), () => true)).toBe("us-east");
  });

  it("geolocation falls back from the location record to the Default record only", () => {
    // Mumbai's Asia record is unhealthy: Route 53 moves to the Default record (us-east), not to nearer eu-west.
    expect(route("geo", user("mumbai"), (r) => r !== "ap-south")).toBe("us-east");
    // São Paulo has no South America record, so it always uses Default.
    expect(route("geo", user("sao-paulo"), () => true)).toBe("us-east");
    // Every applicable record unhealthy: no working answer.
    expect(route("geo", user("new-york"), (r) => r !== "us-east")).toBeNull();
  });

  it("inter-region RTT is symmetric and zero inside a region", () => {
    expect(rtt("us-east", "eu-west")).toBe(rtt("eu-west", "us-east"));
    expect(rtt("ap-south", "ap-south")).toBe(0);
  });
});

describe("latency of reads and writes", () => {
  it("single primary: remote users pay the hop to the primary on writes, not reads", () => {
    const f = userOf(initial, "frankfurt");
    expect(f.readMs).toBe(25);
    expect(f.writeMs).toBe(25 + 75);
    expect(userOf(initial, "new-york").writeMs).toBe(10);
  });

  it("synchronous replication adds the RTT from the committing region to its nearest healthy peer", () => {
    const sync = { ...initial, replication: "sync" } as const;
    expect(userOf(sync, "new-york").writeMs).toBe(10 + 75);
    expect(userOf(sync, "mumbai").writeMs).toBe(10 + 185 + 75);
    // Losing the nearest peer makes the primary wait for a farther one.
    expect(userOf({ ...sync, failed: "eu-west" }, "new-york").writeMs).toBe(10 + 185);
  });

  it("multi-writer async writes locally; multi-writer sync waits for a quorum peer", () => {
    const multi = { ...initial, writers: "multi" } as const;
    expect(userOf(multi, "mumbai").writeMs).toBe(10);
    expect(userOf({ ...multi, replication: "sync" }, "mumbai").writeMs).toBe(10 + 115);
  });
});

describe("regional failover", () => {
  it("detection takes interval × threshold and clients keep the cached answer for the TTL", () => {
    const r = evaluate({ ...initial, failed: "ap-south" });
    expect(r.timing.detectS).toBe(30 * 3);
    expect(r.timing.readOutageS).toBe(30 * 3 + 60);
    expect(r.users.find((u) => u.id === "mumbai")).toMatchObject({ status: "rerouted", after: "eu-west", outageS: 150 });
    expect(r.users.find((u) => u.id === "new-york")).toMatchObject({ status: "ok", outageS: 0 });
  });

  it("losing the async primary puts the replication-lag window of writes at risk and blocks writes until promotion", () => {
    const r = evaluate({ ...initial, failed: "us-east" });
    expect(r.primaryAfter).toBe("eu-west");
    expect(r.atRiskWrites).toBe(4 * 50 * 1);
    expect(r.timing.writeOutageS).toBe(90 + 60 + 60);
    // Every user's writes stop while the primary is replaced, even users whose region is fine.
    expect(r.users.find((u) => u.id === "mumbai")!.writeOutageS).toBe(210);
    expect(evaluate({ ...initial, failed: "us-east", lagS: 10 }).atRiskWrites).toBe(4 * 50 * 10);
  });

  it("synchronous replication loses no acknowledged writes", () => {
    expect(evaluate({ ...initial, failed: "us-east", replication: "sync" }).atRiskWrites).toBe(0);
  });

  it("multi-writer async only risks the writes taken by the failed region, and needs no promotion", () => {
    const r = evaluate({ ...initial, writers: "multi", failed: "ap-south" });
    expect(r.atRiskWrites).toBe(50 * 1);
    expect(r.timing.writeOutageS).toBe(150);
    expect(r.users.find((u) => u.id === "new-york")!.writeOutageS).toBe(0);
  });

  it("geolocation without a healthy Default record leaves users with no answer", () => {
    const r = evaluate({ ...initial, routing: "geo", failed: "us-east" });
    expect(r.users.find((u) => u.id === "new-york")!.status).toBe("down");
    expect(r.users.find((u) => u.id === "sao-paulo")!.status).toBe("down");
    expect(r.users.find((u) => u.id === "frankfurt")!.status).toBe("ok");
  });

  it("counts writes rejected while failover runs", () => {
    const r = evaluate({ ...initial, writers: "multi", failed: "ap-south", ttlS: 5, intervalS: 10 });
    expect(r.rejectedWrites).toBe(50 * (10 * 3 + 5));
  });
});

describe("data residency", () => {
  it("keeps EU data only in eu-west with its own writer", () => {
    const r = evaluate({ ...initial, residency: true });
    expect(r.euDataRegions).toEqual(["eu-west"]);
    expect(r.users.find((u) => u.id === "frankfurt")!.writeMs).toBe(25);
    expect(evaluate(initial).euDataRegions).toEqual(["us-east", "eu-west", "ap-south"]);
  });

  it("blocks EU users when eu-west fails instead of serving them from another jurisdiction", () => {
    const r = evaluate({ ...initial, residency: true, failed: "eu-west" });
    expect(r.users.find((u) => u.id === "frankfurt")!.status).toBe("blocked");
    expect(r.atRiskWrites).toBe(0);
    expect(evaluate({ ...initial, failed: "eu-west" }).users.find((u) => u.id === "frankfurt")!.after).toBe("us-east");
  });

  it("excludes EU writes from the primary's at-risk window", () => {
    expect(evaluate({ ...initial, residency: true, failed: "us-east" }).atRiskWrites).toBe(3 * 50);
  });
});

describe("last-writer-wins", () => {
  it("drops the earlier of two writes made within the replication lag", () => {
    expect(lww(1.0, 1.4, 1)).toEqual({ conflict: true, winner: "eu-west", overwritten: "us-east" });
    expect(lww(2.0, 1.4, 1)).toEqual({ conflict: true, winner: "us-east", overwritten: "eu-west" });
  });
  it("is no conflict once the first write has replicated", () => {
    expect(lww(1.0, 2.5, 1)).toEqual({ conflict: false, winner: "eu-west", overwritten: null });
  });
  it("reports a tie without picking a winner", () => {
    expect(lww(1, 1, 1)).toEqual({ conflict: true, winner: null, overwritten: null });
  });
});

describe("presets", () => {
  it("applies a preset over the initial state and merges plain patches", () => {
    expect(preset("primaryLoss")).toMatchObject({ failed: "us-east", writers: "single", replication: "async" });
    expect(update(initial, { preset: "residency" })).toMatchObject({ residency: true, routing: "geo" });
    expect(update(initial, { ttlS: 5 }).ttlS).toBe(5);
  });
});
