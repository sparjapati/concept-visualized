import { describe, expect, it } from "vitest";
import {
  ATTACKS,
  CEREMONIES,
  ORIGIN,
  PHISH_ORIGIN,
  PHISH_RP_ID,
  RP_ID,
  attacksFor,
  buildRun,
  clientDataJSON,
  createAssertion,
  digest,
  forgeSignature,
  generateKeyPair,
  rpIdAllowed,
  sign,
  signedMessage,
  verifyAssertion,
  verifyRegistration,
  verifySignature,
  type ServerState,
  type StoredCredential,
} from "@/lib/sim/passkeys";

const keys = generateKeyPair("k1");
const server: ServerState = { rpId: RP_ID, origin: ORIGIN, challenge: "c-now", requireUserVerification: true };
const credential: StoredCredential = { id: "cred", publicKey: keys.publicKey, signCount: 5 };
const good = (over: Partial<Parameters<typeof createAssertion>[2]> = {}, count = 6, uv = true) =>
  createAssertion(keys.privateKey, RP_ID, { type: "webauthn.get", challenge: "c-now", origin: ORIGIN, ...over }, { userVerified: uv }, count);
const names = (a = good(), c = credential) => verifyAssertion(server, c, a).map((r) => `${r.name}:${r.passed}`);

describe("symbolic signatures", () => {
  it("verifies only with the matching key and the exact message", () => {
    const sig = sign(keys.privateKey, "hello");
    expect(verifySignature(keys.publicKey, "hello", sig)).toBe(true);
    expect(verifySignature(keys.publicKey, "hello!", sig)).toBe(false);
    expect(verifySignature(generateKeyPair("k2").publicKey, "hello", sig)).toBe(false);
    expect(verifySignature(keys.publicKey, "hello", forgeSignature("hello"))).toBe(false);
  });

  it("covers the flags, the counter and the clientDataJSON", () => {
    const a = good();
    expect(signedMessage({ ...a.authData, userVerified: false }, a.clientDataJSON)).not.toBe(signedMessage(a.authData, a.clientDataJSON));
    expect(signedMessage({ ...a.authData, signCount: 99 }, a.clientDataJSON)).not.toBe(signedMessage(a.authData, a.clientDataJSON));
    expect(digest("a")).not.toBe(digest("b"));
    expect(digest("a")).toBe(digest("a"));
  });
});

describe("rpIdAllowed", () => {
  it("allows the host itself or a parent domain, and nothing else", () => {
    expect(rpIdAllowed("realbank.com", "https://realbank.com")).toBe(true);
    expect(rpIdAllowed("realbank.com", "https://login.realbank.com")).toBe(true);
    expect(rpIdAllowed("realbank.com", PHISH_ORIGIN)).toBe(false);
    expect(rpIdAllowed("realbank.com", "https://notrealbank.com")).toBe(false);
    expect(rpIdAllowed("realbank.com", "https://realbank.com.evil.example")).toBe(false);
    expect(rpIdAllowed(PHISH_RP_ID, PHISH_ORIGIN)).toBe(true);
  });
});

describe("verifyAssertion", () => {
  it("passes all six checks in order for an honest login", () => {
    expect(names()).toEqual(["challenge:true", "origin:true", "rpIdHash:true", "userVerified:true", "signature:true", "signCount:true"]);
  });

  it("stops at a wrong challenge", () => {
    expect(names(good({ challenge: "c-old" }))).toEqual(["challenge:false"]);
  });

  it("stops at a wrong origin, even if the challenge was relayed correctly", () => {
    expect(names(good({ origin: PHISH_ORIGIN }))).toEqual(["challenge:true", "origin:false"]);
  });

  it("stops at a wrong rpId hash", () => {
    const a = createAssertion(keys.privateKey, PHISH_RP_ID, { type: "webauthn.get", challenge: "c-now", origin: ORIGIN }, { userVerified: true }, 6);
    expect(names(a).at(-1)).toBe("rpIdHash:false");
  });

  it("rejects a response with no user verification when the server requires it", () => {
    expect(names(good({}, 6, false)).at(-1)).toBe("userVerified:false");
    expect(verifyAssertion({ ...server, requireUserVerification: false }, credential, good({}, 6, false)).every((r) => r.passed)).toBe(true);
  });

  it("rejects a forged signature after every forgeable field passes", () => {
    const a = good();
    const forged = { ...a, signature: forgeSignature(signedMessage(a.authData, a.clientDataJSON)) };
    expect(names(forged)).toEqual(["challenge:true", "origin:true", "rpIdHash:true", "userVerified:true", "signature:false"]);
  });

  it("rejects an edited clientDataJSON, because the signature covers its hash", () => {
    const old = good({ challenge: "c-old" });
    const patched = { ...old, clientDataJSON: clientDataJSON({ type: "webauthn.get", challenge: "c-now", origin: ORIGIN }) };
    expect(names(patched).at(-1)).toBe("signature:false");
  });

  it("flags a counter that did not go up, but skips the check when both are zero", () => {
    expect(names(good({}, 4)).at(-1)).toBe("signCount:false");
    expect(names(good({}, 5)).at(-1)).toBe("signCount:false");
    expect(names(good({}, 0), { ...credential, signCount: 0 }).at(-1)).toBe("signCount:true");
    expect(names(good({}, 0)).at(-1)).toBe("signCount:false");
  });
});

describe("verifyRegistration", () => {
  const reg = (origin: string, challenge: string) => ({
    clientDataJSON: clientDataJSON({ type: "webauthn.create", challenge, origin }),
    authData: { rpIdHash: digest(RP_ID), userPresent: true, userVerified: true, signCount: 0 },
    credentialId: "cred",
    publicKey: keys.publicKey,
  });
  it("accepts a fresh registration and rejects a replayed or wrong-origin one", () => {
    expect(verifyRegistration(server, reg(ORIGIN, "c-now")).every((r) => r.passed)).toBe(true);
    expect(verifyRegistration(server, reg(ORIGIN, "c-old")).at(-1)?.name).toBe("challenge");
    expect(verifyRegistration(server, reg(PHISH_ORIGIN, "c-now")).at(-1)?.name).toBe("origin");
  });
});

describe("buildRun", () => {
  it("accepts an honest login and registration", () => {
    for (const c of CEREMONIES) {
      const run = buildRun(c, "none");
      expect(run.verdict).toBe("accepted");
      expect(run.stoppedBy).toBeNull();
      expect(run.steps.at(-1)?.tone).toBe("success");
    }
  });

  it("stops each login attack at the check that is meant to stop it", () => {
    expect(buildRun("login", "phish")).toMatchObject({ verdict: "blocked", stoppedBy: "rpId binding" });
    expect(buildRun("login", "replay")).toMatchObject({ verdict: "blocked", stoppedBy: "challenge" });
    expect(buildRun("login", "breach")).toMatchObject({ verdict: "blocked", stoppedBy: "signature" });
    expect(buildRun("login", "locked")).toMatchObject({ verdict: "blocked", stoppedBy: "user verification" });
    expect(buildRun("login", "clone")).toMatchObject({ verdict: "blocked", stoppedBy: "signCount" });
  });

  it("is honest that a stolen session after a good login is not stopped", () => {
    const run = buildRun("login", "session");
    expect(run.verdict).toBe("breached");
    expect(run.steps.filter((s) => s.check).every((s) => s.check?.passed)).toBe(true);
  });

  it("backs up the phishing and locked-phone defences with a server-side check", () => {
    const phish = buildRun("login", "phish");
    expect(phish.steps.at(-1)?.check).toMatchObject({ name: "origin", passed: false });
    const locked = buildRun("login", "locked");
    expect(locked.steps.at(-1)?.check).toMatchObject({ name: "userVerified", passed: false });
  });

  it("blocks phishing and replay of a registration too", () => {
    expect(buildRun("register", "phish")).toMatchObject({ verdict: "blocked", stoppedBy: "rpId binding" });
    expect(buildRun("register", "replay")).toMatchObject({ verdict: "blocked", stoppedBy: "challenge" });
  });

  it("falls back to the honest run for an attack the ceremony has no version of", () => {
    expect(attacksFor("register")).not.toContain("breach");
    expect(buildRun("register", "breach")).toEqual(buildRun("register", "none"));
  });

  it("gives every run enough steps and a summary", () => {
    for (const c of CEREMONIES) {
      for (const a of attacksFor(c)) {
        const run = buildRun(c, a);
        expect(run.steps.length, `${c} ${a}`).toBeGreaterThan(3);
        expect(run.summary.length).toBeGreaterThan(20);
      }
    }
    expect(ATTACKS).toHaveLength(7);
  });
});
