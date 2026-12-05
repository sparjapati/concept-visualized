import { describe, expect, it } from "vitest";
import {
  BASE_HANDLE,
  GADGET_PAYLOADS,
  FILTER_PRESETS,
  LEGIT_PAYLOAD,
  baseClasses,
  baseGraph,
  checkClass,
  classUid,
  deserialize,
  evolve,
  identity,
  parseFilter,
  readJson,
  readStream,
  referenceStats,
  roundTrip,
  rewriteDemo,
  serializeGraph,
  serializedFields,
  writeJson,
  type Change,
  type ReadResult,
} from "@/lib/sim/serialization";

const classes = (over: Partial<Parameters<typeof baseClasses>[0]> = {}) => baseClasses({ passwordTransient: true, uidMode: "explicit", ...over });
const graph = (over: Partial<Parameters<typeof baseGraph>[0]> = {}) => baseGraph({ sharedAddress: true, cycle: true, ...over });

function readAfter(change: Change, uidMode: "explicit" | "auto"): ReadResult {
  const stream = serializeGraph(classes({ uidMode }), graph());
  return readStream(stream, evolve(classes({ uidMode }), change));
}

describe("field order", () => {
  it("writes primitives first, then references, each alphabetical, and skips transient", () => {
    expect(serializedFields(classes().User).map((f) => f.name)).toEqual(["age", "address", "friend", "name"]);
    expect(serializedFields(classes({ passwordTransient: false }).User).map((f) => f.name)).toEqual(["age", "address", "friend", "name", "password"]);
  });
});

describe("handles", () => {
  it("numbers handles from 0x7E0000 in order of first appearance", () => {
    const stream = serializeGraph(classes(), graph());
    const handles = stream.entries.filter((e) => e.handle !== undefined).map((e) => e.handle as number);
    // the object's own handle is assigned after its class descriptor and type strings, so entry order is not handle order
    expect([...handles].sort((a, b) => a - b)).toEqual(handles.map((_, i) => BASE_HANDLE + i));
  });

  it("writes a shared Address once and a back-reference the second time (5 bytes)", () => {
    const shared = serializeGraph(classes(), graph({ cycle: false }));
    const separate = serializeGraph(classes(), graph({ cycle: false, sharedAddress: false }));
    expect(shared.entries.filter((e) => e.label.startsWith("address: TC_REFERENCE") || e.label.startsWith("home: TC_REFERENCE")).length).toBe(1);
    expect(shared.bytes).toBeLessThan(separate.bytes);
  });

  it("terminates on a cycle by writing a reference back to the first user", () => {
    const stream = serializeGraph(classes(), graph({ sharedAddress: false }));
    expect(stream.entries.some((e) => e.kind === "reference" && e.label.startsWith("alice:"))).toBe(true);
    expect(referenceStats(stream).bytes).toBe(referenceStats(stream).count * 5);
  });

  it("writes each class descriptor once", () => {
    const stream = serializeGraph(classes(), graph());
    expect(stream.entries.filter((e) => e.kind === "classdesc").map((e) => e.label.split(",")[0])).toEqual(["TC_CLASSDESC User", "TC_CLASSDESC Address"]);
  });
});

describe("round trip", () => {
  it("rebuilds a copy: shared address and the cycle survive, the transient password does not", () => {
    const r = readAfter("none", "explicit");
    if (!r.ok) throw new Error("should read");
    expect(identity(r.objects, r.roots)).toEqual({ sharedAddress: true, cycle: true, addressObjects: 1 });
    expect(r.objects[r.roots[0]].values.password).toBeNull();
    expect(r.objects[r.roots[0]].values.name).toBe("alice");
    expect(r.roots.every((id) => /^n\d+$/.test(id))).toBe(true);
  });

  it("keeps two Address objects when they were two before", () => {
    const stream = serializeGraph(classes(), graph({ sharedAddress: false }));
    const r = readStream(stream, classes());
    if (!r.ok) throw new Error("should read");
    expect(identity(r.objects, r.roots)).toMatchObject({ sharedAddress: false, addressObjects: 2 });
  });
});

describe("class evolution", () => {
  it("with an explicit UID: adds, removes and renames of fields read fine, with defaults", () => {
    const add = readAfter("add-field", "explicit");
    if (!add.ok) throw new Error("add");
    expect(add.objects[add.roots[0]].values.email).toBeNull();
    expect(add.defaulted.some((d) => d.field === "email" && d.detail.includes("initializer"))).toBe(true);

    const remove = readAfter("remove-field", "explicit");
    expect(remove.ok && remove.ignored.map((i) => i.field)).toContain("age");

    const rename = readAfter("rename-field", "explicit");
    if (!rename.ok) throw new Error("rename");
    expect(rename.objects[rename.roots[0]].values.years).toBe(0); // alice's 30 was silently lost
  });

  it("with an explicit UID: a changed field type and a renamed class are fatal", () => {
    const type = readAfter("change-type", "explicit");
    expect(type).toMatchObject({ ok: false, exception: "InvalidClassException" });
    expect(!type.ok && type.message).toContain("incompatible types for field age");
    expect(readAfter("rename-class", "explicit")).toMatchObject({ ok: false, exception: "ClassNotFoundException", message: "User" });
  });

  it("with an auto UID: even adding a method breaks old bytes", () => {
    const r = readAfter("add-method", "auto");
    expect(r).toMatchObject({ ok: false, exception: "InvalidClassException" });
    expect(!r.ok && r.message).toContain("local class incompatible");
    expect(readAfter("none", "auto").ok).toBe(true);
    expect(readAfter("add-method", "explicit").ok).toBe(true);
  });

  it("derives the auto UID from structure, not declaration order", () => {
    const a = classes({ uidMode: "auto" }).User;
    const shuffled = { ...a, fields: [...a.fields].reverse() };
    expect(classUid(shuffled)).toBe(classUid(a));
    expect(classUid(evolve(classes({ uidMode: "auto" }), "add-field").User)).not.toBe(classUid(a));
    expect(classUid(classes().User)).toBe("0000000000000001");
  });
});

describe("JSON", () => {
  it("duplicates a shared Address and cannot express the sharing", () => {
    const w = writeJson(graph({ cycle: false }), { identity: false });
    if (!w.ok) throw new Error("json");
    const r = readJson(w.text, classes({ passwordTransient: false }), { identity: false });
    if (!r.ok) throw new Error("read");
    expect(identity(r.objects, r.roots)).toMatchObject({ sharedAddress: false, addressObjects: 2 });
  });

  it("fails on a cycle until identity is enabled, then restores sharing and the cycle", () => {
    expect(writeJson(graph(), { identity: false })).toMatchObject({ ok: false, exception: "JsonMappingException" });
    const w = writeJson(graph(), { identity: true });
    if (!w.ok) throw new Error("json");
    const r = readJson(w.text, classes({ passwordTransient: false }), { identity: true });
    if (!r.ok) throw new Error("read");
    expect(identity(r.objects, r.roots)).toEqual({ sharedAddress: true, cycle: true, addressObjects: 1 });
  });

  it("writes a transient password anyway, and tolerates every class change the JDK rejects", () => {
    const w = writeJson(graph({ cycle: false }), { identity: false });
    if (!w.ok) throw new Error("json");
    expect(w.text).toContain("hunter2");
    for (const c of ["change-type", "rename-class", "add-method"] as Change[]) {
      expect(readJson(w.text, evolve(classes({ passwordTransient: false }), c), { identity: false }).ok, c).toBe(true);
    }
    const added = readJson(w.text, evolve(classes({ passwordTransient: false }), "add-field"), { identity: false });
    expect(added.ok && added.objects[added.roots[0]].values.email).toBe("");
  });
});

describe("ObjectInputFilter", () => {
  it("lets the first matching pattern decide and treats no match as undecided", () => {
    expect(checkClass("com.myapp.dto.*;!*", "com.myapp.dto.User")).toBe("ALLOWED");
    expect(checkClass("com.myapp.dto.*;!*", "java.util.HashMap")).toBe("REJECTED");
    expect(checkClass("com.myapp.dto.*", "java.util.HashMap")).toBe("UNDECIDED");
    expect(checkClass("!a.b.Bad;a.b.*", "a.b.Bad")).toBe("REJECTED");
  });

  it("distinguishes pkg.* from pkg.**", () => {
    expect(checkClass("a.b.*", "a.b.c.D")).toBe("UNDECIDED");
    expect(checkClass("a.b.**", "a.b.c.D")).toBe("ALLOWED");
    expect(parseFilter("maxdepth=10;a.b.*;!*")).toMatchObject({ limits: ["maxdepth=10"] });
  });

  it("lets a gadget chain run with no filter, and with an allowlist that forgot the final !*", () => {
    expect(deserialize(GADGET_PAYLOADS.invoker, null).codeExecuted).toBe(true);
    expect(deserialize(GADGET_PAYLOADS.invoker, FILTER_PRESETS["allowlist-no-reject"]).codeExecuted).toBe(true);
  });

  it("blocks the chain at its first rejected class, before later classes load", () => {
    const out = deserialize(GADGET_PAYLOADS.invoker, FILTER_PRESETS.allowlist);
    expect(out.blockedAt).toBe(0);
    expect(out.codeExecuted).toBe(false);
    expect(out.steps.filter((s) => s.loaded)).toHaveLength(0);
  });

  it("shows a denylist stopping one chain but not a sibling chain", () => {
    expect(deserialize(GADGET_PAYLOADS.invoker, FILTER_PRESETS.denylist).codeExecuted).toBe(false);
    expect(deserialize(GADGET_PAYLOADS.instantiate, FILTER_PRESETS.denylist).codeExecuted).toBe(true);
  });

  it("passes the legitimate payload through the allowlist", () => {
    const out = deserialize(LEGIT_PAYLOAD, FILTER_PRESETS.allowlist);
    expect(out.blockedAt).toBeNull();
    expect(out.codeExecuted).toBe(false);
  });
});

describe("writing a mutated object twice", () => {
  it("sends only a 5-byte back-reference, so the receiver sees the old state", () => {
    const d = rewriteDemo("plain");
    expect(d).toMatchObject({ firstRead: "PENDING", secondRead: "PENDING", sameInstance: true, secondWriteWasReference: true });
  });

  it("is fixed by reset() or writeUnshared", () => {
    for (const mode of ["reset", "unshared"] as const) {
      const d = rewriteDemo(mode);
      expect(d, mode).toMatchObject({ secondRead: "SHIPPED", sameInstance: false, secondWriteWasReference: false });
    }
  });

  it("restarts handle numbering after reset", () => {
    const handles = rewriteDemo("reset").stream.entries.filter((e) => e.handle !== undefined).map((e) => e.handle);
    expect(handles.filter((h) => h === BASE_HANDLE)).toHaveLength(2);
  });
});

describe("roundTrip pipeline", () => {
  const cfg = { sharedAddress: true, cycle: true, passwordTransient: true, uidMode: "explicit", change: "none", format: "jdk", jsonIdentity: false } as const;

  it("reports what survived for each format", () => {
    const jdk = roundTrip(cfg);
    expect(jdk.after).toEqual({ sharedAddress: true, cycle: true, addressObjects: 1 });
    const json = roundTrip({ ...cfg, format: "json" });
    expect(json.json).toMatchObject({ ok: false });
    expect(json.read).toBeUndefined();
    const flat = roundTrip({ ...cfg, format: "json", cycle: false });
    expect(flat.after).toMatchObject({ sharedAddress: false, addressObjects: 2 });
    expect(roundTrip({ ...cfg, format: "json", jsonIdentity: true }).after).toEqual({ sharedAddress: true, cycle: true, addressObjects: 1 });
  });

  it("carries a class change through to the read", () => {
    expect(roundTrip({ ...cfg, change: "change-type" }).read).toMatchObject({ ok: false, exception: "InvalidClassException" });
    expect(roundTrip({ ...cfg, format: "json", cycle: false, change: "change-type" }).read?.ok).toBe(true);
  });
});
