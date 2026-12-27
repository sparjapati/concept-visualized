import { describe, expect, it } from "vitest";
import {
  RESTORE_GB_PER_HOUR,
  STEPS,
  backupTimes,
  evaluate,
  initial,
  preset,
  recoveryPoint,
  update,
} from "@/lib/sim/disaster-recovery";

const minutes = (steps: { minutes: number }[]) => steps.reduce((sum, s) => sum + s.minutes, 0);

describe("recovery point", () => {
  it("is the last backup taken at or before the disaster", () => {
    expect(recoveryPoint(1380, 1440)).toBe(0);
    expect(recoveryPoint(1380, 240)).toBe(1200);
    expect(recoveryPoint(1200, 240)).toBe(1200);
    expect(recoveryPoint(1382, 5)).toBe(1380);
  });
  it("lists the day's backups for the timeline", () => {
    expect(backupTimes(240)).toEqual([0, 240, 480, 720, 960, 1200]);
    expect(backupTimes(1440)).toEqual([0]);
  });
});

describe("region loss", () => {
  it("loses everything since the nightly backup with backup and restore", () => {
    const r = evaluate(preset("nightly"));
    expect(r.recoveryPoint).toBe(0);
    expect(r.dataLost).toBe(1380);
    expect(r.meetsRpo).toBe(false);
  });
  it("adds detection, decision, rebuild, restore and traffic switch into downtime", () => {
    const s = { ...initial, strategy: "backup" as const, sizeGb: 500 };
    const r = evaluate(s);
    const restore = (500 / RESTORE_GB_PER_HOUR) * 60;
    expect(r.steps.find(step => step.key === "restore")?.minutes).toBe(restore);
    const p = STEPS.backup;
    expect(r.downtime).toBe(p.detect + p.decide + p.provision + restore + p.switch);
    expect(r.downtime).toBe(minutes(r.steps));
    expect(r.recoveredAt).toBe(s.disasterAt + r.downtime);
  });
  it("restore time grows with the data size only when data must be restored", () => {
    const small = evaluate({ ...initial, strategy: "backup", sizeGb: 100 });
    const big = evaluate({ ...initial, strategy: "backup", sizeGb: 2000 });
    expect(big.downtime - small.downtime).toBe((1900 / RESTORE_GB_PER_HOUR) * 60);
    const warmSmall = evaluate({ ...initial, strategy: "warm", sizeGb: 100 });
    const warmBig = evaluate({ ...initial, strategy: "warm", sizeGb: 2000 });
    expect(warmBig.downtime).toBe(warmSmall.downtime);
  });
  it("cuts the recovery point to minutes with continuous log archiving", () => {
    const r = evaluate({ ...preset("nightly"), backupEvery: 5, disasterAt: 1382 });
    expect(r.dataLost).toBe(2);
    expect(r.dataLost).toBeLessThanOrEqual(5);
  });
  it("loses only the replication lag with a live replica", () => {
    for (const strategy of ["pilot", "warm", "active"] as const) {
      const r = evaluate({ ...initial, strategy, lagSeconds: 30 });
      expect(r.dataLost).toBe(0.5);
      expect(r.recoveryPoint).toBe(initial.disasterAt - 0.5);
    }
  });
  it("orders downtime and standby cost along the successor chain", () => {
    const order = (["backup", "pilot", "warm", "active"] as const).map(strategy => evaluate({ ...initial, strategy }));
    for (let i = 1; i < order.length; i++) {
      expect(order[i].downtime).toBeLessThan(order[i - 1].downtime);
      expect(order[i].standbyCost).toBeGreaterThan(order[i - 1].standbyCost);
    }
  });
  it("keeps illustrative downtimes inside the AWS ranges for each strategy", () => {
    expect(evaluate({ ...initial, strategy: "backup" }).downtime).toBeLessThanOrEqual(24 * 60);
    const pilot = evaluate({ ...initial, strategy: "pilot" }).downtime;
    expect(pilot).toBeGreaterThanOrEqual(10);
    expect(pilot).toBeLessThan(60);
    expect(evaluate({ ...initial, strategy: "warm" }).downtime).toBeLessThan(pilot);
    expect(evaluate({ ...initial, strategy: "active" }).downtime).toBeLessThanOrEqual(2);
  });
  it("checks achieved values against the targets", () => {
    const r = evaluate({ ...initial, strategy: "warm", targetRpo: 1, targetRto: 60 });
    expect(r.meetsRpo).toBe(true);
    expect(r.meetsRto).toBe(true);
    expect(evaluate({ ...initial, strategy: "warm", targetRto: 15 }).meetsRto).toBe(r.downtime <= 15);
    expect(evaluate({ ...initial, strategy: "pilot", lagSeconds: 300, targetRpo: 1 }).meetsRpo).toBe(false);
  });
});

describe("data corruption", () => {
  it("replicas copy the damage, so every strategy falls back to its backups", () => {
    const r = evaluate(preset("corrupt-active"));
    expect(r.replicaCorrupted).toBe(true);
    expect(r.recoveryPoint).toBe(0);
    expect(r.dataLost).toBe(initial.disasterAt);
    expect(r.steps.some(step => step.key === "restore" && step.minutes > 0)).toBe(true);
  });
  it("needs no rebuild because the site is still up", () => {
    const r = evaluate({ ...initial, strategy: "backup", disaster: "corruption" });
    expect(r.steps.find(step => step.key === "provision")?.minutes ?? 0).toBe(0);
  });
  it("point-in-time recovery restores to the moment before the corruption", () => {
    const r = evaluate(preset("corrupt-pitr"));
    expect(r.recoveryPoint).toBe(r.disasterAt);
    expect(r.dataLost).toBe(0);
    expect(r.writesToReconcile).toBeGreaterThan(0);
  });
  it("reports no writes to reconcile after a region loss", () => {
    expect(evaluate(initial).writesToReconcile).toBe(0);
  });
});

describe("update", () => {
  it("merges changes and applies presets", () => {
    expect(update(initial, { strategy: "warm" }).strategy).toBe("warm");
    expect(update({ ...initial, strategy: "warm" }, { preset: "nightly" }).strategy).toBe("backup");
  });
});
