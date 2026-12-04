import { describe, expect, it } from "vitest";
import {
  GB,
  KB,
  MB,
  OPS,
  PHOTO_BYTES,
  PLACES,
  REPLICAS,
  UPLOAD_RUNS,
  formatBytes,
  formatDuration,
  isVisible,
  runOp,
  uploadFrames,
} from "@/lib/sim/blob-storage";

describe("formatBytes", () => {
  it("uses decimal units and drops trailing zeros", () => {
    expect([formatBytes(200), formatBytes(4 * KB), formatBytes(40.004 * MB), formatBytes(200.02 * GB)]).toEqual(["200 B", "4 KB", "40 MB", "200 GB"]);
  });
});

describe("formatDuration", () => {
  it("shows seconds under a minute, minutes after", () => {
    expect([formatDuration(0.2), formatDuration(2000.2)]).toEqual(["0.2 s", "33 min"]);
  });
});

describe("runOp", () => {
  it("keeps the database cheaper in object storage for every operation", () => {
    for (const op of OPS) {
      const row = runOp("row", op);
      const object = runOp("object", op);
      expect(object.dbBytes, op).toBeLessThan(row.dbBytes);
      expect(row.fit, op).toBe("costly");
      expect(object.fit, op).toBe("fits");
    }
  });

  it("reads 40 MB for a 20-row list with BLOBs, 4 KB without, from the same query", () => {
    const row = runOp("row", "list");
    const object = runOp("object", "list");
    expect(row.request).toBe(object.request);
    expect(formatBytes(row.dbBytes)).toBe("40 MB");
    expect(formatBytes(object.dbBytes)).toBe("4 KB");
  });

  it("ships an uploaded BLOB to every replica, and never through the app in object storage", () => {
    const row = runOp("row", "upload");
    expect(row.hops.find((h) => h.to === "replicas")!.bytes).toBe(REPLICAS * (PHOTO_BYTES + 200));
    const object = runOp("object", "upload");
    expect(object.appBytes).toBeLessThan(10 * KB);
    expect(object.hops.find((h) => h.to === "storage")).toMatchObject({ from: "client", bytes: PHOTO_BYTES });
  });

  it("serves 1,000 views through the app with BLOBs, from the CDN otherwise", () => {
    expect(formatBytes(runOp("row", "download").appBytes)).toBe("4 GB");
    const object = runOp("object", "download");
    expect(object.hops.find((h) => h.from === "storage")!.bytes).toBe(PHOTO_BYTES);
    expect(formatBytes(object.dbBytes)).toBe("200 KB");
  });

  it("backs up 200 GB in 33 minutes with BLOBs and 20 MB in 0.2 s without: 10,000× apart", () => {
    const row = runOp("row", "backup");
    const object = runOp("object", "backup");
    expect([formatBytes(row.dbBytes), formatDuration(row.restoreSeconds!)]).toEqual(["200 GB", "33 min"]);
    expect([formatBytes(object.dbBytes), formatDuration(object.restoreSeconds!)]).toEqual(["20 MB", "0.2 s"]);
    expect(Math.round(row.dbBytes / object.dbBytes)).toBe(10_001);
  });

  it("names every placement and operation", () => {
    for (const place of PLACES) for (const op of OPS) expect(runOp(place, op).caption.length).toBeGreaterThan(0);
  });
});

describe("uploadFrames", () => {
  const last = (run: (typeof UPLOAD_RUNS)[number]) => uploadFrames(run).at(-1)!;

  it("shows the photo only once the row is READY", () => {
    for (const run of UPLOAD_RUNS) for (const f of uploadFrames(run)) expect(isVisible(f)).toBe(f.row === "ready");
    expect(uploadFrames("ok").filter(isVisible)).toHaveLength(2);
  });

  it("ends each run in the state its cleanup leaves", () => {
    expect(last("ok")).toMatchObject({ row: "ready", object: "stored" });
    expect(last("abandoned")).toMatchObject({ row: "deleted", object: "none", url: "expired" });
    expect(last("unconfirmed")).toMatchObject({ row: "ready", object: "stored" });
    expect(last("oversized")).toMatchObject({ row: "rejected", object: "deleted" });
  });

  it("starts every run from nothing, then a PENDING row and a signed URL", () => {
    for (const run of UPLOAD_RUNS) {
      const [start, requested] = uploadFrames(run);
      expect(start).toMatchObject({ row: "none", object: "none", url: "none" });
      expect(requested).toMatchObject({ row: "pending", url: "valid" });
    }
  });
});
