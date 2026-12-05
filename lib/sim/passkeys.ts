/**
 * A WebAuthn registration and login ceremony, step by step, with the cryptography modelled
 * symbolically: a signature is `sig(<key id>, <digest of the message>)`, which verifies only against
 * the matching public key and the exact message. The checks the server runs, the order it runs them,
 * and what each one stops are the real ones.
 */

export const RP_ID = "realbank.com";
export const ORIGIN = "https://realbank.com";
export const PHISH_ORIGIN = "https://realbank-login.com";
export const PHISH_RP_ID = "realbank-login.com";

export const CEREMONIES = ["register", "login"] as const;
export type Ceremony = (typeof CEREMONIES)[number];

export const ATTACKS = ["none", "phish", "replay", "breach", "locked", "clone", "session"] as const;
export type Attack = (typeof ATTACKS)[number];

/** Registration has no stored credential to breach, steal or clone, and no session yet to hijack. */
export const attacksFor = (ceremony: Ceremony): readonly Attack[] => (ceremony === "register" ? ["none", "phish", "replay"] : ATTACKS);

/** A short, stable stand-in for SHA-256: FNV-1a over the text, as 8 hex digits. */
export function digest(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export type PrivateKey = { kind: "private"; id: string };
export type PublicKey = { kind: "public"; id: string };

export function generateKeyPair(id: string): { privateKey: PrivateKey; publicKey: PublicKey } {
  return { privateKey: { kind: "private", id }, publicKey: { kind: "public", id } };
}

/** Only a private key can produce a signature that a matching public key accepts. */
export const sign = (key: PrivateKey, message: string) => `sig(${key.id}, ${digest(message)})`;
export const verifySignature = (key: PublicKey, message: string, signature: string) => signature === `sig(${key.id}, ${digest(message)})`;
/** What someone without the private key can write: a signature-shaped string that nothing verifies. */
export const forgeSignature = (message: string) => `sig(?, ${digest(message)})`;

export type ClientData = { type: "webauthn.get" | "webauthn.create"; challenge: string; origin: string };
export const clientDataJSON = (c: ClientData) => JSON.stringify(c);

export type AuthData = { rpIdHash: string; userPresent: boolean; userVerified: boolean; signCount: number };
const authDataText = (a: AuthData) => `${a.rpIdHash}|up=${Number(a.userPresent)}|uv=${Number(a.userVerified)}|n=${a.signCount}`;

/** What the signature covers: the authenticator data and the hash of clientDataJSON, as in the spec. */
export const signedMessage = (authData: AuthData, clientJSON: string) => `${authDataText(authData)}||${digest(clientJSON)}`;

export type Assertion = { clientDataJSON: string; authData: AuthData; signature: string };

export function createAssertion(key: PrivateKey, rpId: string, client: ClientData, flags: { userVerified: boolean }, signCount: number): Assertion {
  const json = clientDataJSON(client);
  const authData: AuthData = { rpIdHash: digest(rpId), userPresent: true, userVerified: flags.userVerified, signCount };
  return { clientDataJSON: json, authData, signature: sign(key, signedMessage(authData, json)) };
}

/** The browser's rule: a page may only use an rpId that is its own host or a parent domain of it (simplified: no public-suffix list). */
export function rpIdAllowed(rpId: string, origin: string): boolean {
  const host = new URL(origin).hostname;
  return host === rpId || host.endsWith(`.${rpId}`);
}

export type CheckName = "challenge" | "origin" | "rpIdHash" | "userVerified" | "signature" | "signCount";

export const CHECK_LABELS: Record<CheckName, string> = {
  challenge: "Challenge is the one I issued",
  origin: "Origin is mine",
  rpIdHash: "rpId hash is mine",
  userVerified: "User was verified",
  signature: "Signature verifies",
  signCount: "Sign counter went up",
};

export type CheckResult = { name: CheckName; passed: boolean; expected: string; actual: string; why: string };

export type StoredCredential = { id: string; publicKey: PublicKey; signCount: number };

export type ServerState = {
  rpId: string;
  origin: string;
  /** The single-use challenge the server issued for this ceremony. */
  challenge: string;
  requireUserVerification: boolean;
};

function parseClientData(json: string): Partial<ClientData> {
  try {
    return JSON.parse(json) as Partial<ClientData>;
  } catch {
    return {};
  }
}

/** The checks both ceremonies share, in the order the spec lists them. Stops at the first failure. */
function commonChecks(server: ServerState, json: string, authData: AuthData): CheckResult[] {
  const client = parseClientData(json);
  const checks: (() => CheckResult)[] = [
    () => ({
      name: "challenge",
      passed: client.challenge === server.challenge,
      expected: server.challenge,
      actual: String(client.challenge),
      why: "A challenge is random and used once, so an old response can never match a new one.",
    }),
    () => ({
      name: "origin",
      passed: client.origin === server.origin,
      expected: server.origin,
      actual: String(client.origin),
      why: "The browser wrote this origin, not the page, so a lookalike site cannot claim to be yours.",
    }),
    () => ({
      name: "rpIdHash",
      passed: authData.rpIdHash === digest(server.rpId),
      expected: digest(server.rpId),
      actual: authData.rpIdHash,
      why: "The authenticator signed for the site it was asked about; it must be this one.",
    }),
    () => ({
      name: "userVerified",
      passed: authData.userPresent && (!server.requireUserVerification || authData.userVerified),
      expected: server.requireUserVerification ? "present and verified" : "present",
      actual: `${authData.userPresent ? "present" : "absent"}, ${authData.userVerified ? "verified" : "not verified"}`,
      why: "The server insists on a local fingerprint, face or PIN, not just a touch.",
    }),
  ];
  const results: CheckResult[] = [];
  for (const check of checks) {
    const result = check();
    results.push(result);
    if (!result.passed) break;
  }
  return results;
}

export const allPassed = (results: CheckResult[]) => results.length > 0 && results.every((r) => r.passed);

/** Login: the common checks, then the signature over authData + hash(clientDataJSON), then the counter. */
export function verifyAssertion(server: ServerState, credential: StoredCredential, assertion: Assertion): CheckResult[] {
  const results = commonChecks(server, assertion.clientDataJSON, assertion.authData);
  if (!allPassed(results) || results.length < 4) return results;
  const message = signedMessage(assertion.authData, assertion.clientDataJSON);
  results.push({
    name: "signature",
    passed: verifySignature(credential.publicKey, message, assertion.signature),
    expected: sign({ kind: "private", id: credential.publicKey.id }, message),
    actual: assertion.signature,
    why: "Only the private key can sign this exact challenge, origin and flags, and it never left the device.",
  });
  if (!results[results.length - 1].passed) return results;
  const { signCount: stored } = credential;
  const got = assertion.authData.signCount;
  results.push({
    name: "signCount",
    passed: (stored === 0 && got === 0) || got > stored,
    expected: stored === 0 ? "0 (unsupported) or higher" : `more than ${stored}`,
    actual: String(got),
    why: "A copied key that signs behind the real one's counter exposes the copy. Synced passkeys report 0, so the check is skipped for them.",
  });
  return results;
}

export type RegistrationResponse = { clientDataJSON: string; authData: AuthData; credentialId: string; publicKey: PublicKey };

/** Registration: the common checks, then the server stores the public key (attestation "none"). */
export const verifyRegistration = (server: ServerState, response: RegistrationResponse): CheckResult[] =>
  commonChecks(server, response.clientDataJSON, response.authData);

// --- the step-by-step run ---------------------------------------------------------------------

export type Actor = "server" | "browser" | "authenticator" | "attacker";
export type StepTone = "primary" | "success" | "failure" | "side";
export type Field = { label: string; value: string; flag?: "ok" | "bad" };
export type Step = { actor: Actor; title: string; detail: string; tone: StepTone; fields: Field[]; check?: CheckResult };

export type Verdict = "accepted" | "blocked" | "breached";
export type StoppedBy = "rpId binding" | "no credential" | "user verification" | CheckName | null;
export type Run = { steps: Step[]; verdict: Verdict; stoppedBy: StoppedBy; summary: string };

const CHALLENGE = "kV3x9Qa2";
const OLD_CHALLENGE = "Tz81mWb7";
const CREDENTIAL_ID = "cred-7f3a";
const KEYS = generateKeyPair("k1");
const STORED_COUNT = 5;
const CLONE_STORED_COUNT = 8;

const f = (label: string, value: string, flag?: Field["flag"]): Field => ({ label, value, flag });
const flagOf = (b: boolean): Field["flag"] => (b ? "ok" : "bad");

const server: ServerState = { rpId: RP_ID, origin: ORIGIN, challenge: CHALLENGE, requireUserVerification: true };

function checkSteps(results: CheckResult[], tone: StepTone = "primary"): Step[] {
  return results.map((r) => ({
    actor: "server" as const,
    title: `Server checks: ${CHECK_LABELS[r.name]}`,
    detail: r.passed ? r.why : `Rejected. ${r.why}`,
    tone: r.passed ? tone : "failure",
    fields: [f("expected", r.expected), f("got", r.actual, flagOf(r.passed))],
    check: r,
  }));
}

const challengeStep = (ceremony: Ceremony, challenge = CHALLENGE): Step => ({
  actor: "server",
  title: ceremony === "register" ? "Server starts registration" : "Server issues a login challenge",
  detail: `A fresh random challenge, good for one ceremony, plus the site's identity (rpId). ${ceremony === "register" ? "No password and no secret is involved." : "It will be signed, never reused."}`,
  tone: "primary",
  fields: [f("challenge", challenge), f("rpId", RP_ID)],
});

const rpIdStep = (origin: string, rpId: string): Step => {
  const allowed = rpIdAllowed(rpId, origin);
  return {
    actor: "browser",
    title: allowed ? "Browser lets the page use this rpId" : "Browser refuses: rpId does not belong to this page",
    detail: allowed
      ? "A page may only ask for its own domain or a parent of it."
      : "A page on one domain cannot ask for another domain's passkeys. This is enforced by the browser, not by anything the page's code can change.",
    tone: allowed ? "primary" : "failure",
    fields: [f("page origin", origin), f("requested rpId", rpId, flagOf(allowed))],
  };
};

const clientDataStep = (type: ClientData["type"], challenge: string, origin: string): Step => ({
  actor: "browser",
  title: "Browser writes clientDataJSON",
  detail: "The browser, not the page, fills in the origin it is really on, and it will be covered by the signature.",
  tone: "primary",
  fields: [f("type", type), f("challenge", challenge), f("origin", origin)],
});

function loginHappyPath(count: number, challenge = CHALLENGE): { steps: Step[]; assertion: Assertion } {
  const assertion = createAssertion(KEYS.privateKey, RP_ID, { type: "webauthn.get", challenge, origin: ORIGIN }, { userVerified: true }, count);
  return {
    assertion,
    steps: [
      challengeStep("login", challenge),
      rpIdStep(ORIGIN, RP_ID),
      clientDataStep("webauthn.get", challenge, ORIGIN),
      {
        actor: "authenticator",
        title: "Authenticator finds the passkey and asks you to unlock",
        detail: "It looks up a credential for this rpId only, then requires your fingerprint, face or PIN. The unlock never leaves the device.",
        tone: "primary",
        fields: [f("credential for rpId", `${CREDENTIAL_ID} found`, "ok"), f("user verification", "passed", "ok")],
      },
      {
        actor: "authenticator",
        title: "Authenticator signs",
        detail: "The signature covers the authenticator data (rpId hash, flags, counter) and the hash of clientDataJSON, so changing any of them breaks it.",
        tone: "primary",
        fields: [f("rpIdHash", assertion.authData.rpIdHash), f("flags", "up=1 uv=1"), f("signCount", String(count)), f("signature", assertion.signature)],
      },
    ],
  };
}

function checkAndFinish(steps: Step[], results: CheckResult[], acceptedText: string, failText: string, stoppedBy: StoppedBy, tone: StepTone = "primary"): Run {
  const ok = allPassed(results) && (results.length === 6 || results.length === 4);
  const all = [...steps, ...checkSteps(results, tone)];
  return ok
    ? { steps: all, verdict: "accepted", stoppedBy: null, summary: acceptedText }
    : { steps: all, verdict: "blocked", stoppedBy, summary: failText };
}

const failedName = (results: CheckResult[]): CheckName => (results.find((r) => !r.passed) ?? results[results.length - 1]).name;

function login(attack: Attack): Run {
  const loginServer = { ...server };
  const credential: StoredCredential = { id: CREDENTIAL_ID, publicKey: KEYS.publicKey, signCount: STORED_COUNT };
  const happy = loginHappyPath(STORED_COUNT + 1);
  const happyResults = verifyAssertion(loginServer, credential, happy.assertion);

  if (attack === "none" || attack === "session") {
    const run = checkAndFinish(happy.steps, happyResults, "Every check passed, so the server knows the holder of the private key just approved this exact login on the real site.", "", null, "success");
    run.steps.push({
      actor: "server",
      title: "Server accepts and stores the new counter",
      detail: `The stored counter moves from ${STORED_COUNT} to ${STORED_COUNT + 1}. A session cookie is issued.`,
      tone: "success",
      fields: [f("signCount", `${STORED_COUNT} → ${STORED_COUNT + 1}`, "ok"), f("session", "cookie issued")],
    });
    if (attack === "session") {
      run.steps.push({
        actor: "attacker",
        title: "Malware on the device copies the session cookie",
        detail: "The passkey protected the login, not what comes after it. A stolen session cookie is just a bearer token, and the attacker never needed the passkey at all.",
        tone: "failure",
        fields: [f("stolen", "session cookie", "bad"), f("passkey needed", "no", "bad")],
      });
      return {
        ...run,
        verdict: "breached",
        stoppedBy: null,
        summary: "The login ceremony worked perfectly and the account is still taken over: passkeys stop phishing and database theft, not malware that steals the session afterwards. Short-lived or device-bound sessions are the next layer.",
      };
    }
    return run;
  }

  if (attack === "phish") {
    const steps: Step[] = [
      challengeStep("login"),
      { actor: "attacker", title: "User lands on a lookalike site", detail: "A phishing proxy shows a copy of the real login page and relays the real server's challenge.", tone: "side", fields: [f("page origin", PHISH_ORIGIN, "bad")] },
      rpIdStep(PHISH_ORIGIN, RP_ID),
      { actor: "attacker", title: "Attacker retries with its own rpId", detail: "The only rpId the browser will allow on this page is the phishing site's own.", tone: "side", fields: [f("requested rpId", PHISH_RP_ID)] },
      {
        actor: "authenticator",
        title: "Authenticator has no passkey for that rpId",
        detail: "Passkeys are filed under the site they were created for. Nothing is offered to the user, and nothing is signed.",
        tone: "failure",
        fields: [f("credential for rpId", "none", "bad"), f("signed", "nothing")],
      },
    ];
    const hypothetical = createAssertion(generateKeyPair("evil").privateKey, PHISH_RP_ID, { type: "webauthn.get", challenge: CHALLENGE, origin: PHISH_ORIGIN }, { userVerified: true }, 1);
    const backstop = verifyAssertion(loginServer, credential, hypothetical);
    steps.push({
      actor: "attacker",
      title: "Backstop: suppose it had a signature anyway",
      detail: "Say the user had earlier made a passkey on the phishing site. The attacker relays that assertion to the real server.",
      tone: "side",
      fields: [f("origin in clientDataJSON", PHISH_ORIGIN), f("signed for rpId", PHISH_RP_ID)],
    });
    return {
      steps: [...steps, ...checkSteps(backstop, "side")],
      verdict: "blocked",
      stoppedBy: "rpId binding",
      summary: "The browser would not even ask your realbank.com passkey for a signature on the wrong site. And if a signature for the phishing site existed, the real server would reject its origin. A password or a TOTP code has no such binding.",
    };
  }

  if (attack === "replay") {
    const old = createAssertion(KEYS.privateKey, RP_ID, { type: "webauthn.get", challenge: OLD_CHALLENGE, origin: ORIGIN }, { userVerified: true }, STORED_COUNT);
    const first = verifyAssertion(loginServer, credential, old);
    const patchedJSON = clientDataJSON({ type: "webauthn.get", challenge: CHALLENGE, origin: ORIGIN });
    const patched: Assertion = { ...old, clientDataJSON: patchedJSON };
    const second = verifyAssertion(loginServer, credential, patched);
    const steps: Step[] = [
      { actor: "attacker", title: "Earlier: the attacker captured a valid login", detail: "A log, a proxy or a shoulder-surfed network trace. The assertion was genuine, for a previous challenge.", tone: "side", fields: [f("old challenge", OLD_CHALLENGE), f("signature", old.signature)] },
      challengeStep("login"),
      { actor: "attacker", title: "Attacker submits the captured assertion", detail: "Byte for byte what the real device once sent.", tone: "side", fields: [f("challenge inside", OLD_CHALLENGE, "bad"), f("signature", old.signature)] },
      ...checkSteps(first),
      { actor: "attacker", title: "Attacker edits the challenge in clientDataJSON", detail: "Swap in the new challenge so the first check passes. The signature was made over the hash of the old JSON.", tone: "side", fields: [f("challenge inside", CHALLENGE), f("signature", "unchanged", "bad")] },
      ...checkSteps(second, "side"),
    ];
    return {
      steps,
      verdict: "blocked",
      stoppedBy: failedName(first),
      summary: "The challenge is random and single-use, so a recorded login is useless on the next attempt. Editing the challenge in the recorded data fails one check later, because the signature covers the hash of exactly what was signed.",
    };
  }

  if (attack === "breach") {
    const forged: Assertion = {
      clientDataJSON: clientDataJSON({ type: "webauthn.get", challenge: CHALLENGE, origin: ORIGIN }),
      authData: { rpIdHash: digest(RP_ID), userPresent: true, userVerified: true, signCount: STORED_COUNT + 1 },
      signature: "",
    };
    forged.signature = forgeSignature(signedMessage(forged.authData, forged.clientDataJSON));
    const results = verifyAssertion(loginServer, credential, forged);
    return {
      steps: [
        { actor: "attacker", title: "Attacker dumps the server's database", detail: "There is no password, no hash to crack and no secret key: only the public half of each pair.", tone: "side", fields: [f("credentialId", CREDENTIAL_ID), f("publicKey", KEYS.publicKey.id), f("signCount", String(STORED_COUNT))] },
        challengeStep("login"),
        { actor: "attacker", title: "Attacker forges every field it can", detail: "The challenge, origin, rpId hash and flags are all public or guessable, so all of them can be written by hand. The signature cannot.", tone: "side", fields: [f("clientDataJSON", "correct", "ok"), f("authData", "correct", "ok"), f("signature", forged.signature, "bad")] },
        ...checkSteps(results, "side"),
      ],
      verdict: "blocked",
      stoppedBy: failedName(results),
      summary: "Everything in the request can be forged except the signature, and a public key verifies signatures without being able to make one. A stolen passkey database is a list of locks, not keys.",
    };
  }

  if (attack === "locked") {
    const noUv = createAssertion(KEYS.privateKey, RP_ID, { type: "webauthn.get", challenge: CHALLENGE, origin: ORIGIN }, { userVerified: false }, STORED_COUNT + 1);
    const backstop = verifyAssertion(loginServer, credential, noUv);
    return {
      steps: [
        challengeStep("login"),
        { actor: "attacker", title: "Attacker holds the stolen, locked phone", detail: "Right site, right device, right passkey, but no fingerprint, face or PIN.", tone: "side", fields: [f("device", "stolen"), f("unlock", "unknown", "bad")] },
        rpIdStep(ORIGIN, RP_ID),
        { actor: "authenticator", title: "Authenticator demands user verification and gets none", detail: "The private key only signs after a local unlock. The attempt is refused on the device.", tone: "failure", fields: [f("user verification", "failed", "bad"), f("signed", "nothing")] },
        { actor: "attacker", title: "Backstop: an authenticator that skips the unlock", detail: "A weaker authenticator signs on a mere touch. It cannot hide this: the user-verified flag is inside the signed data.", tone: "side", fields: [f("flags", "up=1 uv=0", "bad")] },
        ...checkSteps(backstop, "side"),
      ],
      verdict: "blocked",
      stoppedBy: "user verification",
      summary: "The key will not sign without a local unlock, and the server independently refuses a response that says the user was not verified. A stolen keychain is no good in someone else's hand.",
    };
  }

  // clone
  const cloneCredential: StoredCredential = { ...credential, signCount: CLONE_STORED_COUNT };
  const stale = createAssertion(KEYS.privateKey, RP_ID, { type: "webauthn.get", challenge: CHALLENGE, origin: ORIGIN }, { userVerified: true }, STORED_COUNT + 1);
  const results = verifyAssertion(loginServer, cloneCredential, stale);
  return {
    steps: [
      { actor: "attacker", title: "Attacker copied the private key earlier", detail: `It was lifted from a software authenticator when the counter read ${STORED_COUNT}. A hardware key makes this far harder.`, tone: "side", fields: [f("copied at count", String(STORED_COUNT))] },
      { actor: "server", title: "Meanwhile the real user keeps logging in", detail: `Each login raises the stored counter. It now reads ${CLONE_STORED_COUNT}.`, tone: "primary", fields: [f("stored signCount", String(CLONE_STORED_COUNT))] },
      challengeStep("login"),
      { actor: "attacker", title: "Attacker signs with the copied key", detail: "A perfectly valid signature, because it is the real key. Its counter lags the original's.", tone: "side", fields: [f("signature", stale.signature, "ok"), f("signCount", String(STORED_COUNT + 1))] },
      ...checkSteps(results, "side"),
    ],
    verdict: "blocked",
    stoppedBy: failedName(results),
    summary: "The signature is genuine, so only the counter gives the copy away. This is detection, not prevention: a clone that signs ahead of the real device is not caught, and synced passkeys report 0, so servers skip the check for them.",
  };
}

function register(attack: Attack): Run {
  const response = (origin: string, rpId: string, challenge: string): RegistrationResponse => ({
    clientDataJSON: clientDataJSON({ type: "webauthn.create", challenge, origin }),
    authData: { rpIdHash: digest(rpId), userPresent: true, userVerified: true, signCount: 0 },
    credentialId: CREDENTIAL_ID,
    publicKey: KEYS.publicKey,
  });
  const authenticatorSteps = (rpId: string): Step[] => [
    {
      actor: "authenticator",
      title: "Authenticator makes a brand-new key pair for this site",
      detail: "After a local unlock it generates a key pair scoped to this rpId and this account. The private key stays inside the device.",
      tone: "primary",
      fields: [f("rpIdHash", digest(rpId)), f("user verification", "passed", "ok"), f("private key", "stays on device", "ok")],
    },
    {
      actor: "authenticator",
      title: "Authenticator returns the public key",
      detail: "Only the public key and the credential id leave the device. Most sites ask for no attestation, so the server just learns the key.",
      tone: "primary",
      fields: [f("credentialId", CREDENTIAL_ID), f("publicKey", KEYS.publicKey.id), f("signCount", "0")],
    },
  ];

  if (attack === "phish") {
    const results = verifyRegistration(server, response(PHISH_ORIGIN, PHISH_RP_ID, CHALLENGE));
    return {
      steps: [
        challengeStep("register"),
        { actor: "attacker", title: "User is on a lookalike site", detail: "The phishing page asks the user to create a passkey 'for realbank.com'.", tone: "side", fields: [f("page origin", PHISH_ORIGIN, "bad")] },
        rpIdStep(PHISH_ORIGIN, RP_ID),
        { actor: "attacker", title: "Attacker retries with its own rpId", detail: "The browser allows only the phishing site's own domain. Any key created is scoped to it, not to the real bank.", tone: "side", fields: [f("requested rpId", PHISH_RP_ID)] },
        ...authenticatorSteps(PHISH_RP_ID),
        { actor: "attacker", title: "Attacker relays that registration to the real server", detail: "It hopes the real site will store a key the attacker controls.", tone: "side", fields: [f("origin in clientDataJSON", PHISH_ORIGIN, "bad")] },
        ...checkSteps(results, "side"),
      ],
      verdict: "blocked",
      stoppedBy: "rpId binding",
      summary: "The browser will not let the phishing page register for your domain, and the real server rejects a registration whose origin is not its own.",
    };
  }

  if (attack === "replay") {
    const old = response(ORIGIN, RP_ID, OLD_CHALLENGE);
    const results = verifyRegistration(server, old);
    return {
      steps: [
        { actor: "attacker", title: "Earlier: the attacker captured a registration response", detail: "It was genuine, for a previous challenge.", tone: "side", fields: [f("old challenge", OLD_CHALLENGE)] },
        challengeStep("register"),
        { actor: "attacker", title: "Attacker replays the captured response", detail: "Hoping to bind its copy of someone's public key to a fresh account.", tone: "side", fields: [f("challenge inside", OLD_CHALLENGE, "bad")] },
        ...checkSteps(results, "side"),
      ],
      verdict: "blocked",
      stoppedBy: failedName(results),
      summary: "A registration response is only good for the challenge it answered. Replaying it later fails the first check.",
    };
  }

  const good = response(ORIGIN, RP_ID, CHALLENGE);
  const results = verifyRegistration(server, good);
  const run = checkAndFinish(
    [challengeStep("register"), rpIdStep(ORIGIN, RP_ID), clientDataStep("webauthn.create", CHALLENGE, ORIGIN), ...authenticatorSteps(RP_ID)],
    results,
    "The server stored a public key. Nothing secret crossed the network, and nothing secret is stored: a public key can verify signatures but not make them.",
    "",
    null,
    "success",
  );
  run.steps.push({
    actor: "server",
    title: "Server stores the public key against the account",
    detail: "Safe to keep in plain text: it can verify, never sign.",
    tone: "success",
    fields: [f("credentialId", CREDENTIAL_ID), f("publicKey", KEYS.publicKey.id, "ok"), f("signCount", "0")],
  });
  return run;
}

export function buildRun(ceremony: Ceremony, attack: Attack): Run {
  const a = attacksFor(ceremony).includes(attack) ? attack : "none";
  return ceremony === "register" ? register(a) : login(a);
}

export const stepCount = (ceremony: Ceremony, attack: Attack) => buildRun(ceremony, attack).steps.length;
