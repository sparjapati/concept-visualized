import { describe, expect, it } from "vitest";
import {
  ATTACKS,
  FACTOR_INFO,
  METHODS,
  METHOD_FACTORS,
  RECOVERY_PATHS,
  attackerStart,
  buildRun,
  categoriesOf,
  outcome,
  tryFactor,
  type Attack,
  type Method,
} from "@/lib/sim/mfa";

const TWO_FACTOR: Method[] = ["sms", "email", "totp", "push", "pushNumber", "securityKey", "passkey"];

function expectOutcome(attack: Attack, method: Method, verdict: "breached" | "stopped", stoppedBy: string | null = null) {
  const o = outcome(method, attack, "codes");
  expect({ method, attack, verdict: o.verdict }).toEqual({ method, attack, verdict });
  if (verdict === "stopped") expect(o.stoppedBy).toBe(stoppedBy);
}

describe("methods and factor categories", () => {
  it("every method but password-only combines two different factor categories", () => {
    for (const m of METHODS) {
      const cats = categoriesOf(m);
      if (m === "password") expect(cats).toEqual(["know"]);
      else expect(cats.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("a passkey is two factors in one gesture: the device and the local unlock", () => {
    expect(METHOD_FACTORS.passkey).toEqual(["passkeyDevice", "localUnlock"]);
    expect(FACTOR_INFO.passkeyDevice.category).toBe("have");
  });

  it("only WebAuthn factors are origin-bound", () => {
    const bound = Object.entries(FACTOR_INFO)
      .filter(([, f]) => f.originBound)
      .map(([id]) => id);
    expect(bound.sort()).toEqual(["passkeyDevice", "securityKey"]);
  });
});

describe("tryFactor", () => {
  it("a phishing proxy relays every typed value, password and code alike", () => {
    const cap = attackerStart("aitm");
    expect(tryFactor("password", cap).result).toBe("obtained");
    expect(tryFactor("totpCode", cap).result).toBe("obtained");
    expect(tryFactor("smsCode", cap).result).toBe("obtained");
  });

  it("a phishing proxy cannot get an origin-bound signature", () => {
    const cap = attackerStart("aitm");
    expect(tryFactor("securityKey", cap).result).toBe("blocked");
    expect(tryFactor("passkeyDevice", cap).result).toBe("blocked");
  });

  it("explains every result", () => {
    for (const a of ATTACKS) {
      const cap = attackerStart(a);
      for (const f of Object.keys(FACTOR_INFO) as (keyof typeof FACTOR_INFO)[]) expect(tryFactor(f, cap).why.length).toBeGreaterThan(10);
    }
  });
});

describe("leaked password (credential stuffing)", () => {
  it("takes a password-only account", () => expectOutcome("leak", "password", "breached"));
  it("is stopped by any real second factor", () => {
    expectOutcome("leak", "sms", "stopped", "smsCode");
    expectOutcome("leak", "totp", "stopped", "totpCode");
    expectOutcome("leak", "push", "stopped", "pushApprove");
    expectOutcome("leak", "pushNumber", "stopped", "pushNumber");
    expectOutcome("leak", "securityKey", "stopped", "securityKey");
    expectOutcome("leak", "passkey", "stopped", "passkeyDevice");
  });
  it("an emailed code fails when the inbox shares the leaked password", () => expectOutcome("leak", "email", "breached"));
});

describe("real-time phishing proxy (AitM)", () => {
  it("two phishable factors still fall", () => {
    for (const m of ["password", "sms", "email", "totp", "push", "pushNumber"] as Method[]) expectOutcome("aitm", m, "breached");
  });
  it("origin-bound factors stop it", () => {
    expectOutcome("aitm", "securityKey", "stopped", "securityKey");
    expectOutcome("aitm", "passkey", "stopped", "passkeyDevice");
  });
  it("a successful proxy run ends with the session cookie in the attacker's hands", () => {
    const run = buildRun("totp", "aitm", "codes");
    expect(run.steps.at(-1)!.detail.toLowerCase()).toContain("cookie");
  });
});

describe("SIM swap", () => {
  it("takes SMS codes", () => expectOutcome("simSwap", "sms", "breached"));
  it("does not reach factors tied to an app, a device or a key", () => {
    expectOutcome("simSwap", "totp", "stopped", "totpCode");
    expectOutcome("simSwap", "push", "stopped", "pushApprove");
    expectOutcome("simSwap", "pushNumber", "stopped", "pushNumber");
    expectOutcome("simSwap", "securityKey", "stopped", "securityKey");
    expectOutcome("simSwap", "passkey", "stopped", "passkeyDevice");
  });
});

describe("push fatigue", () => {
  it("wears down an approve-only prompt", () => expectOutcome("pushBombing", "push", "breached"));
  it("number matching stops it: the victim cannot type a number they never saw", () =>
    expectOutcome("pushBombing", "pushNumber", "stopped", "pushNumber"));
  it("a password-only account needs no spamming", () => expectOutcome("pushBombing", "password", "breached"));
});

describe("stolen unlocked phone (password known)", () => {
  it("takes every factor that lives on the phone", () => {
    for (const m of ["sms", "totp", "push", "pushNumber"] as Method[]) expectOutcome("stolenPhone", m, "breached");
  });
  it("a separate key, or a passkey's per-use local unlock, still holds", () => {
    expectOutcome("stolenPhone", "securityKey", "stopped", "securityKey");
    expectOutcome("stolenPhone", "passkey", "stopped", "localUnlock");
  });
});

describe("session cookie stolen after login", () => {
  it("bypasses every factor", () => {
    for (const m of METHODS) {
      const o = outcome(m, "cookieTheft", "codes");
      expect(o.verdict).toBe("breached");
      expect(o.stoppedBy).toBeNull();
    }
  });
});

describe("account recovery abuse", () => {
  it("is only as strong as the recovery path, whatever the login asks for", () => {
    for (const m of METHODS) {
      expect(outcome(m, "recovery", "codes")).toEqual({ verdict: "stopped", stoppedBy: "codes" });
      expect(outcome(m, "recovery", "smsReset").verdict).toBe("breached");
      expect(outcome(m, "recovery", "helpdesk").verdict).toBe("breached");
      expect(outcome(m, "recovery", "helpdeskVerify")).toEqual({ verdict: "stopped", stoppedBy: "helpdeskVerify" });
    }
  });
  it("a successful takeover enrolls the attacker's own factor", () => {
    const run = buildRun("passkey", "recovery", "helpdesk");
    expect(run.steps.some((s) => /enrol/i.test(s.title))).toBe(true);
  });
});

describe("buildRun", () => {
  it("stops at the first factor that blocks and never shows later factors", () => {
    const run = buildRun("securityKey", "leak", "codes");
    const checked = run.steps.flatMap((s) => (s.factor ? [s.factor.id] : []));
    expect(checked).toEqual(["password", "securityKey"]);
    expect(run.verdict).toBe("stopped");
  });

  it("every run has a setup, at least one decision and an outcome, and its last step's tone matches the verdict", () => {
    for (const m of METHODS)
      for (const a of ATTACKS)
        for (const r of RECOVERY_PATHS) {
          const run = buildRun(m, a, r);
          expect(run.steps.length).toBeGreaterThanOrEqual(3);
          for (const s of run.steps) expect(s.title.length).toBeGreaterThan(0);
          expect(run.steps.at(-1)!.tone).toBe(run.verdict === "breached" ? "failure" : "success");
          expect(run.summary.length).toBeGreaterThan(20);
        }
  });

  it("two-factor methods all stop the plain leaked password", () => {
    for (const m of TWO_FACTOR) if (m !== "email") expect(outcome(m, "leak", "codes").verdict).toBe("stopped");
  });
});
