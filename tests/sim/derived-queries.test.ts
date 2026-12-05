import { describe, expect, it } from "vitest";
import { PRESETS, deleteStatementCount, editDistance, parseMethodName, type Parsed, type ParseFailure } from "@/lib/sim/derived-queries";

function ok(name: string): Parsed {
  const r = parseMethodName(name);
  if (!r.ok) throw new Error(`${name} failed: ${r.message}`);
  return r;
}
function bad(name: string): ParseFailure {
  const r = parseMethodName(name);
  if (r.ok) throw new Error(`${name} should have failed`);
  return r;
}

describe("parseMethodName: subject", () => {
  it("reads find, read, get, query, search and stream as selects", () => {
    for (const v of ["find", "read", "get", "query", "search", "stream"]) expect(ok(`${v}ByEmail`).kind).toBe("find");
  });

  it("reads count, exists and delete/remove", () => {
    expect(ok("countByStatus").kind).toBe("count");
    expect(ok("existsByEmail").kind).toBe("exists");
    expect(ok("deleteByStatus").kind).toBe("delete");
    expect(ok("removeByStatus").kind).toBe("delete");
  });

  it("ignores free subject words between the verb and By", () => {
    const a = ok("findUserByEmail");
    expect(a.jpql).toBe(ok("findByEmail").jpql);
    expect(a.tokens.find((t) => t.role === "subject")?.text).toBe("User");
  });

  it("reads Distinct and First/Top limits, with a bare First meaning 1", () => {
    expect(ok("findDistinctByStatus").distinct).toBe(true);
    expect(ok("findTop3ByAge").limit).toBe(3);
    expect(ok("findFirst10ByAge").limit).toBe(10);
    expect(ok("findFirstByAge").limit).toBe(1);
    expect(ok("findByAge").limit).toBeNull();
  });

  it("drops a limit on count and exists, and says so", () => {
    const r = ok("countTop3ByStatus");
    expect(r.limit).toBeNull();
    expect(r.notes.join(" ")).toContain("ignored");
  });
});

describe("parseMethodName: predicate", () => {
  it("builds the JPQL and SQL for two properties joined by And", () => {
    const r = ok("findByEmailAndStatus");
    expect(r.jpql).toBe("select u from User u where u.email = ?1 and u.status = ?2");
    expect(r.statements[0].sql).toContain("from users u1_0 where u1_0.email=? and u1_0.status=?");
    expect(r.signature).toBe("fun findByEmailAndStatus(email: String, status: String): List<User>");
  });

  it("binds And tighter than Or", () => {
    const r = ok("findByEmailOrNameAndActiveTrue");
    expect(r.groups.map((g) => g.map((p) => p.path))).toEqual([["email"], ["name", "active"]]);
    expect(r.jpql).toBe("select u from User u where u.email = ?1 or u.name = ?2 and u.active = true");
  });

  it("does not split on Or or And inside a property name", () => {
    expect(ok("findByCreatedAt").groups[0][0].path).toBe("createdAt");
    expect(parseMethodName("findByOrderId").ok).toBe(false); // no 'orderId' on User, and not split at Or
  });

  it("numbers parameters across the whole predicate, Between taking two", () => {
    const r = ok("findByAgeBetweenAndStatus");
    expect(r.groups[0][0].params).toEqual([0, 1]);
    expect(r.groups[0][1].params).toEqual([2]);
    expect(r.jpql).toContain("u.age between ?1 and ?2 and u.status = ?3");
    expect(r.params.map((p) => p.name)).toEqual(["ageFrom", "ageTo", "status"]);
  });

  it("takes no argument for IsNull, True and False", () => {
    const r = ok("findByDeletedAtIsNullAndActiveTrue");
    expect(r.params).toEqual([]);
    expect(r.jpql).toContain("u.deletedAt is null and u.active = true");
  });

  it("maps comparison keywords", () => {
    expect(ok("findByAgeLessThan").jpql).toContain("u.age < ?1");
    expect(ok("findByAgeLessThanEqual").jpql).toContain("u.age <= ?1");
    expect(ok("findByAgeGreaterThan").jpql).toContain("u.age > ?1");
    expect(ok("findByAgeGreaterThanEqual").jpql).toContain("u.age >= ?1");
    expect(ok("findByCreatedAtAfter").jpql).toContain("u.createdAt > ?1");
    expect(ok("findByCreatedAtBefore").jpql).toContain("u.createdAt < ?1");
    expect(ok("findByStatusNot").jpql).toContain("u.status <> ?1");
  });

  it("matches the longest keyword (NotIn is not Not + In, LessThanEqual is not LessThan)", () => {
    expect(ok("findByStatusNotIn").groups[0][0].op).toBe("notin");
    expect(ok("findByStatusIn").groups[0][0].op).toBe("in");
    expect(ok("findByAgeLessThanEqual").groups[0][0].op).toBe("lte");
    expect(ok("findByDeletedAtIsNotNull").groups[0][0].op).toBe("notnull");
  });

  it("takes a collection for In", () => {
    const r = ok("countByStatusIn");
    expect(r.signature).toBe("fun countByStatusIn(statusList: Collection<String>): Long");
    expect(r.jpql).toBe("select count(u) from User u where u.status in ?1");
  });

  it("wraps IgnoreCase in upper() on both sides", () => {
    const r = ok("findByEmailIgnoreCase");
    expect(r.jpql).toContain("upper(u.email) = upper(?1)");
    expect(r.statements[0].sql).toContain("upper(u1_0.email)=upper(?)");
  });

  it("applies AllIgnoreCase to every String property but leaves numbers alone", () => {
    const r = ok("findByEmailAndAgeAllIgnoreCase");
    expect(r.groups[0].map((p) => p.ignoreCase)).toEqual([true, false]);
  });

  it("rejects IgnoreCase on a non-String property", () => {
    const r = bad("findByAgeIgnoreCase");
    expect(r.exception).toBe("IllegalArgumentException");
    expect(r.message).toContain("Unable to ignore case of Int");
  });

  it("treats Like as raw but Containing/StartingWith/EndingWith as wildcarded and escaped", () => {
    expect(ok("findByNameLike").statements[0].sql).not.toContain("escape");
    expect(ok("findByNameContaining").statements[0].sql).toContain("escape");
    expect(ok("findByNameStartingWith").groups[0][0].op).toBe("starting");
    expect(ok("findByNameEndsWith").groups[0][0].op).toBe("ending");
  });

  it("rejects a string operator on a number", () => {
    expect(bad("findByAgeContaining").message).toContain("needs a String property");
  });

  it("rejects True on a non-Boolean", () => {
    expect(bad("findByEmailTrue").message).toContain("needs a Boolean property");
  });
});

describe("parseMethodName: nested paths", () => {
  it("walks into an embedded type, implicit and explicit", () => {
    for (const n of ["findByAddressCity", "findByAddress_City"]) {
      const r = ok(n);
      expect(r.groups[0][0].path).toBe("address.city");
      expect(r.jpql).toContain("u.address.city = ?1");
      expect(r.statements[0].sql).toContain("u1_0.city=?");
    }
  });

  it("resolves a camelCase leaf inside the embedded type", () => {
    expect(ok("findByAddressPinCode").groups[0][0].column).toBe("pin_code");
  });

  it("reports the traversed path when the leaf is missing", () => {
    const r = bad("findByAddressZip");
    expect(r.message).toBe("No property 'zip' found for type 'Address'; Traversed path: User.address");
  });
});

describe("parseMethodName: OrderBy", () => {
  it("reads a sort with a direction", () => {
    const r = ok("findByStatusOrderByCreatedAtDesc");
    expect(r.orderBy).toEqual([{ path: "createdAt", column: "created_at", direction: "desc" }]);
    expect(r.jpql).toBe("select u from User u where u.status = ?1 order by u.createdAt desc");
  });

  it("defaults to ascending and chains keys with no And", () => {
    const r = ok("findByStatusOrderByAgeDescName");
    expect(r.orderBy.map((o) => [o.path, o.direction])).toEqual([
      ["age", "desc"],
      ["name", "asc"],
    ]);
  });

  it("allows no predicate at all", () => {
    const r = ok("findFirstByOrderByCreatedAtDesc");
    expect(r.groups).toEqual([]);
    expect(r.limit).toBe(1);
    expect(r.signature).toContain("User?");
    expect(r.jpql).toBe("select u from User u order by u.createdAt desc");
  });

  it("fails on an unknown sort property", () => {
    expect(bad("findByStatusOrderByNmae").message).toContain("No property 'nmae'");
  });
});

describe("parseMethodName: the SQL", () => {
  it("adds limit ? for Top3 and keeps JPQL free of it", () => {
    const r = ok("findTop3ByAgeGreaterThanOrderByNameDesc");
    expect(r.jpql).toBe("select u from User u where u.age > ?1 order by u.name desc");
    expect(r.statements[0].sql).toMatch(/where u1_0\.age>\? order by u1_0\.name desc limit \?$/);
    expect(r.statements[0].note).toBe("limit 3");
  });

  it("counts with count(id), checks existence with a limit of 1", () => {
    expect(ok("countByStatus").statements[0].sql).toBe("select count(u1_0.id) from users u1_0 where u1_0.status=?");
    const e = ok("existsByEmail");
    expect(e.statements[0].sql).toBe("select u1_0.id from users u1_0 where u1_0.email=? limit ?");
    expect(e.signature).toContain("Boolean");
  });

  it("makes a derived delete a select plus one delete per row", () => {
    const r = ok("deleteByStatus");
    expect(r.statements.map((s) => s.kind)).toEqual(["select", "delete"]);
    expect(r.statements[1].sql).toBe("delete from users where id=?");
    expect(deleteStatementCount(5, "derived")).toBe(6);
    expect(deleteStatementCount(5, "bulk")).toBe(1);
    expect(deleteStatementCount(0, "derived")).toBe(1);
  });

  it("selects distinct", () => {
    expect(ok("findDistinctByStatus").jpql).toBe("select distinct u from User u where u.status = ?1");
    expect(ok("findDistinctByStatus").statements[0].sql).toMatch(/^select distinct /);
  });

  it("flattens the embedded address columns into the select list", () => {
    expect(ok("findByEmail").statements[0].sql).toContain("u1_0.city,u1_0.pin_code");
  });
});

describe("parseMethodName: startup errors", () => {
  it("fails on an unknown property with a Did you mean hint", () => {
    const r = bad("findByEmialAndStatus");
    expect(r.exception).toBe("PropertyReferenceException");
    expect(r.message).toBe("No property 'emial' found for type 'User'");
    expect(r.hint).toBe("Did you mean 'email'?");
  });

  it("marks the failing token and leaves the rest unparsed", () => {
    const r = bad("findByEmialAndStatus");
    expect(r.tokens.map((t) => [t.text, t.role])).toEqual([
      ["find", "prefix"],
      ["By", "by"],
      ["Emial", "unknown"],
      ["AndStatus", "unparsed"],
    ]);
  });

  it("offers no hint when nothing is close", () => {
    expect(bad("findByZzzzzz").hint).toBeUndefined();
  });

  it("explains a name with no recognised prefix", () => {
    const r = bad("lookupByEmail");
    expect(r.hint).toContain("find, read, get");
  });

  it("fails when the second part is the bad one, keeping the first", () => {
    const r = bad("findByEmailAndStaus");
    const props = r.tokens.filter((t) => t.role === "property").map((t) => t.text);
    expect(props).toEqual(["Email"]);
    expect(r.tokens.find((t) => t.role === "unknown")?.text).toBe("Staus");
  });
});

describe("tokens", () => {
  it("covers the whole name, in order, with no gaps", () => {
    for (const p of PRESETS) {
      const r = parseMethodName(p.name);
      expect(r.tokens.map((t) => t.text).join(""), p.name).toBe(p.name);
      let at = 0;
      for (const t of r.tokens) {
        expect(t.start, p.name).toBe(at);
        at += t.text.length;
      }
    }
  });

  it("labels each role in a full example", () => {
    const r = ok("findTop3ByAgeGreaterThanOrderByNameDesc");
    expect(r.tokens.map((t) => [t.text, t.role])).toEqual([
      ["find", "prefix"],
      ["Top3", "modifier"],
      ["By", "by"],
      ["Age", "property"],
      ["GreaterThan", "operator"],
      ["OrderBy", "order-by"],
      ["Name", "property"],
      ["Desc", "direction"],
    ]);
  });

  it("every preset parses except the deliberate typo", () => {
    for (const p of PRESETS) expect(parseMethodName(p.name).ok, p.name).toBe(p.name !== "findByEmialAndStatus");
  });
});

describe("editDistance", () => {
  it("counts single edits", () => {
    expect(editDistance("email", "email")).toBe(0);
    expect(editDistance("emial", "email")).toBe(2);
    expect(editDistance("emal", "email")).toBe(1);
  });
});
