import { describe, expect, it } from "vitest";
import { ACCESS_TTLS_MIN, ATTACKS, LOGOUT_AT_MIN, MECHANISMS, formatMinutes, outcome, ownedCount, revocation } from "@/lib/sim/auth";

describe("outcome", () => {
  it("has an outcome for every mechanism and attack", () => {
    for (const m of MECHANISMS) for (const a of ATTACKS) expect(outcome(m, a).why.length, `${m} ${a}`).toBeGreaterThan(0);
  });

  it("lets phishing own every password-based login, and nothing about a passkey", () => {
    for (const m of MECHANISMS.filter((x) => x !== "passkey")) expect(outcome(m, "phish").verdict, m).toBe("owned");
    expect(outcome("passkey", "phish").verdict).toBe("safe");
  });

  it("leaves a passkey safe against all four attacks", () => {
    expect(ownedCount("passkey")).toBe(0);
    for (const a of ATTACKS) expect(outcome("passkey", a).verdict).toBe("safe");
  });

  it("kills a session at logout, but not a lone JWT", () => {
    expect(outcome("session", "revoke").verdict).toBe("safe");
    expect(outcome("jwt", "revoke").verdict).toBe("owned");
    expect(outcome("jwt-refresh", "revoke").verdict).toBe("limited");
  });

  it("shows TOTP seeds are a shared secret a breach takes", () => {
    expect(outcome("totp", "breach").verdict).toBe("owned");
  });

  it("ranks a long-lived JWT worst (no revocation, a forgeable key), Basic auth close behind, and passkeys best", () => {
    expect(ownedCount("jwt")).toBe(4);
    expect(ownedCount("basic")).toBe(3);
    expect(ownedCount("jwt-refresh")).toBeLessThan(ownedCount("jwt"));
    expect(Math.min(...MECHANISMS.map(ownedCount))).toBe(ownedCount("passkey"));
  });
});

describe("revocation", () => {
  it("ends a session at logout whatever the token lifetime", () => {
    for (const t of ACCESS_TTLS_MIN) expect(revocation(t).sessionDiesAt).toBe(LOGOUT_AT_MIN);
  });

  it("keeps a refreshed access token alive one lifetime past logout", () => {
    expect(revocation(15)).toMatchObject({ refreshDiesAt: LOGOUT_AT_MIN + 15, worstWindowAfterLogout: 15 });
  });

  it("lets a day-long JWT outlive logout by almost a day", () => {
    expect(revocation(24 * 60).jwtDiesAt).toBe(24 * 60);
    expect(revocation(5).jwtDiesAt).toBe(5);
  });

  it("formats minutes, hours and days", () => {
    expect([formatMinutes(15), formatMinutes(90), formatMinutes(24 * 60), formatMinutes(48 * 60)]).toEqual(["15 min", "1.5 h", "1 day", "2 days"]);
  });
});
