import { describe, expect, it } from "vitest";
import {
  annotate, estimate, fanOut, initialChat, preset, receipt, reduce, type ChatAction, type ChatState,
} from "@/lib/sim/chat-app";

const run = (actions: ChatAction[], from: ChatState = initialChat) => actions.reduce(reduce, from);
const texts = (s: ChatState, id: string) => s.devices.find((d) => d.id === id)!.shown.map((m) => m.text);
const device = (s: ChatState, id: string) => s.devices.find((d) => d.id === id)!;

describe("store-then-forward", () => {
  it("stores a message with the next per-conversation sequence number and delivers it live", () => {
    const s = run([{ type: "send" }, { type: "send" }]);
    expect(s.store.map((m) => [m.seq, m.text])).toEqual([[1, "m1"], [2, "m2"]]);
    expect(texts(s, "bob-phone")).toEqual(["m1", "m2"]);
    expect(texts(s, "bob-laptop")).toEqual(["m1", "m2"]);
    expect(receipt(s, "m1")).toBe("delivered");
  });

  it("queues for an offline device and drains the queue in sequence order on reconnect", () => {
    let s = run([{ type: "toggleDevice", id: "bob-laptop" }, { type: "send" }, { type: "send" }, { type: "send" }]);
    expect(device(s, "bob-laptop").inbox.map((m) => m.seq)).toEqual([1, 2, 3]);
    expect(texts(s, "bob-laptop")).toEqual([]);
    // The phone is online, so the recipient (a person) already has it.
    expect(receipt(s, "m1")).toBe("delivered");
    s = reduce(s, { type: "toggleDevice", id: "bob-laptop" });
    expect(device(s, "bob-laptop").inbox).toEqual([]);
    expect(texts(s, "bob-laptop")).toEqual(["m1", "m2", "m3"]);
  });

  it("shows sent (one tick) while every device of the recipient is offline", () => {
    const s = run([{ type: "toggleDevice", id: "bob-laptop" }, { type: "toggleDevice", id: "bob-phone" }, { type: "send" }]);
    expect(receipt(s, "m1")).toBe("sent");
    expect(receipt(reduce(s, { type: "toggleDevice", id: "bob-phone" }), "m1")).toBe("delivered");
  });

  it("keeps messages pending in the sender's outbox while the sender is offline and flushes them in order", () => {
    let s = run([{ type: "toggleSender" }, { type: "send" }, { type: "send" }]);
    expect(s.store).toEqual([]);
    expect(receipt(s, "m1")).toBe("pending");
    s = reduce(s, { type: "toggleSender" });
    expect(s.store.map((m) => m.text)).toEqual(["m1", "m2"]);
    expect(texts(s, "bob-phone")).toEqual(["m1", "m2"]);
  });
});

describe("idempotent retry", () => {
  it("with client message ids, a retry after a lost ack is deduplicated", () => {
    const s = run([{ type: "dropNextAck" }, { type: "send" }]);
    expect(s.store).toHaveLength(1);
    expect(texts(s, "bob-phone")).toEqual(["m1"]);
    expect(s.dropAck).toBe(false);
    expect(s.stats.deduped).toBe(1);
  });

  it("without client message ids, the retry is stored twice and the recipient sees a duplicate", () => {
    const s = run([{ type: "settings", patch: { clientIds: false } }, { type: "dropNextAck" }, { type: "send" }]);
    expect(s.store.map((m) => [m.seq, m.text])).toEqual([[1, "m1"], [2, "m1"]]);
    expect(texts(s, "bob-phone")).toEqual(["m1", "m1"]);
    expect(annotate(device(s, "bob-phone").shown).map((m) => m.duplicate)).toEqual([false, true]);
  });
});

describe("ordering", () => {
  const race: ChatAction[] = [
    { type: "toggleDevice", id: "bob-laptop" }, { type: "send" }, { type: "send" }, { type: "send" },
    { type: "reconnectRace", id: "bob-laptop" },
  ];

  it("with sequence numbers, a live message that overtakes the drain is held until the gap fills", () => {
    const s = run(race);
    expect(texts(s, "bob-laptop")).toEqual(["m1", "m2", "m3", "m4"]);
    expect(device(s, "bob-laptop").lastSeq).toBe(4);
    expect(s.stats.held).toBe(1);
    expect(annotate(device(s, "bob-laptop").shown).some((m) => m.outOfOrder)).toBe(false);
  });

  it("without sequence numbers, the device shows messages in arrival order", () => {
    const s = run([{ type: "settings", patch: { sequencing: false } }, ...race]);
    expect(texts(s, "bob-laptop")).toEqual(["m4", "m1", "m2", "m3"]);
    expect(annotate(device(s, "bob-laptop").shown).map((m) => m.outOfOrder)).toEqual([false, true, true, true]);
  });

  it("a redelivered sequence number is dropped by the device", () => {
    const s = run([{ type: "send" }]);
    const phone = device(s, "bob-phone");
    const again = reduce(s, { type: "redeliver", id: "bob-phone" });
    expect(device(again, "bob-phone").shown).toEqual(phone.shown);
  });
});

describe("receipts", () => {
  it("marks read only once the recipient reads on some device", () => {
    let s = run([{ type: "send" }]);
    expect(receipt(s, "m1")).toBe("delivered");
    s = reduce(s, { type: "read" });
    expect(receipt(s, "m1")).toBe("read");
  });
});

describe("groups", () => {
  it("fans one stored message out to every other member's devices", () => {
    const s = run([{ type: "settings", patch: { mode: "group" } }, { type: "send" }]);
    expect(s.store).toHaveLength(1);
    expect(fanOut(s)).toEqual({ members: 3, devices: 4 });
    expect(s.stats.fanOutWrites).toBe(4);
  });

  it("is delivered only when every member has it on some device", () => {
    let s = run([{ type: "settings", patch: { mode: "group" } }, { type: "toggleDevice", id: "dan" }, { type: "send" }]);
    expect(receipt(s, "m1")).toBe("sent");
    s = reduce(s, { type: "toggleDevice", id: "dan" });
    expect(receipt(s, "m1")).toBe("delivered");
  });
});

describe("settings and presets", () => {
  it("a settings change starts a fresh chat but keeps the setting", () => {
    const s = run([{ type: "send" }, { type: "settings", patch: { sequencing: false } }]);
    expect(s.store).toEqual([]);
    expect(s.sequencing).toBe(false);
  });

  it("presets reproduce the duplicate and reorder demos", () => {
    expect(texts(reduce(initialChat, { type: "preset", name: "dupNoId" }), "bob-phone")).toEqual(["m1", "m1"]);
    expect(texts(reduce(initialChat, { type: "preset", name: "raceNoSeq" }), "bob-laptop")[0]).toBe("m4");
    expect(texts(preset("raceSeq"), "bob-laptop")).toEqual(["m1", "m2", "m3", "m4"]);
  });
});

describe("estimate", () => {
  it("computes throughput, gateways and storage from the inputs", () => {
    const e = estimate({ dau: 500e6, messagesPerUser: 40, peakFactor: 3, concurrentShare: 0.3, connectionsPerGateway: 500_000, bytesPerMessage: 200, retentionDays: 30, replicas: 3 });
    expect(e.messagesPerDay).toBe(20e9);
    expect(Math.round(e.avgPerSecond)).toBe(231_481);
    expect(Math.round(e.peakPerSecond)).toBe(694_444);
    expect(e.concurrentConnections).toBe(150e6);
    expect(e.gateways).toBe(300);
    expect(e.bytesPerDay).toBe(4e12);
    expect(e.storedBytes).toBe(4e12 * 30 * 3);
  });
});
