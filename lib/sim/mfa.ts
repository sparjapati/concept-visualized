/**
 * An account takeover attempt against a login that asks for a chosen set of factors. Each factor is
 * described by its properties (is it typed by the user, which channel delivers it, does it live on
 * the phone, is it bound to the site's origin), each attack by what the attacker holds or can do,
 * and `tryFactor` derives from those two whether the attacker obtains that factor. A run walks the
 * factors in the order the server asks for them and stops at the first one the attacker cannot get.
 *
 * Two attacks skip the login factors entirely, as they do in practice: stealing the session cookie
 * after a real login, and abusing account recovery.
 */

export const METHODS = ["password", "sms", "email", "totp", "push", "pushNumber", "securityKey", "passkey"] as const;
export type Method = (typeof METHODS)[number];

export const METHOD_LABELS: Record<Method, string> = {
  password: "Password only",
  sms: "Password + SMS code",
  email: "Password + emailed code",
  totp: "Password + authenticator code",
  push: "Password + push (approve)",
  pushNumber: "Password + push with number match",
  securityKey: "Password + security key",
  passkey: "Passkey (device + local unlock)",
};

/** Short names, e.g. for table headers. */
export const METHOD_SHORT: Record<Method, string> = {
  password: "Password",
  sms: "+ SMS",
  email: "+ Email",
  totp: "+ TOTP",
  push: "+ Push",
  pushNumber: "+ Number match",
  securityKey: "+ Key",
  passkey: "Passkey",
};

export const FACTORS = [
  "password",
  "smsCode",
  "emailCode",
  "totpCode",
  "pushApprove",
  "pushNumber",
  "securityKey",
  "passkeyDevice",
  "localUnlock",
] as const;
export type FactorId = (typeof FACTORS)[number];

export type Category = "know" | "have" | "are";

export const CATEGORY_LABELS: Record<Category, string> = { know: "something you know", have: "something you have", are: "something you are" };

export type FactorInfo = {
  label: string;
  category: Category;
  /** The user types or enters this value on the login page, so whatever page they are on receives it. */
  typed: boolean;
  /** How the value reaches the user. */
  delivery: "memory" | "phoneNumber" | "inbox" | "app" | "hardware";
  /** It lives on (or arrives at) the user's phone. */
  onPhone: boolean;
  /** WebAuthn: the browser binds the signature to the origin it is really on. */
  originBound: boolean;
  /** Approving needs only a tap, no value moved between screens. */
  approvalOnly: boolean;
  /** A per-use unlock (biometric or device PIN) checked on the device itself. */
  localUnlock: boolean;
};

const factor = (label: string, category: Category, over: Partial<FactorInfo>): FactorInfo => ({
  label,
  category,
  typed: false,
  delivery: "app",
  onPhone: false,
  originBound: false,
  approvalOnly: false,
  localUnlock: false,
  ...over,
});

export const FACTOR_INFO: Record<FactorId, FactorInfo> = {
  password: factor("Password", "know", { typed: true, delivery: "memory" }),
  smsCode: factor("SMS code", "have", { typed: true, delivery: "phoneNumber", onPhone: true }),
  emailCode: factor("Emailed code", "have", { typed: true, delivery: "inbox" }),
  totpCode: factor("Authenticator code", "have", { typed: true, delivery: "app", onPhone: true }),
  pushApprove: factor("Push: approve", "have", { delivery: "app", onPhone: true, approvalOnly: true }),
  pushNumber: factor("Push: type the number", "have", { typed: true, delivery: "app", onPhone: true }),
  securityKey: factor("Security key", "have", { delivery: "hardware", originBound: true }),
  passkeyDevice: factor("Passkey on your phone", "have", { delivery: "hardware", onPhone: true, originBound: true }),
  localUnlock: factor("Face, fingerprint or device PIN", "are", { localUnlock: true }),
};

export const METHOD_FACTORS: Record<Method, FactorId[]> = {
  password: ["password"],
  sms: ["password", "smsCode"],
  email: ["password", "emailCode"],
  totp: ["password", "totpCode"],
  push: ["password", "pushApprove"],
  pushNumber: ["password", "pushNumber"],
  securityKey: ["password", "securityKey"],
  passkey: ["passkeyDevice", "localUnlock"],
};

/** The distinct factor categories a method asks for, in first-seen order. */
export function categoriesOf(method: Method): Category[] {
  return [...new Set(METHOD_FACTORS[method].map((f) => FACTOR_INFO[f].category))];
}

export const ATTACKS = ["leak", "aitm", "simSwap", "pushBombing", "stolenPhone", "cookieTheft", "recovery"] as const;
export type Attack = (typeof ATTACKS)[number];

export const ATTACK_LABELS: Record<Attack, string> = {
  leak: "Leaked, reused password",
  aitm: "Real-time phishing proxy",
  simSwap: "SIM swap",
  pushBombing: "Push fatigue (MFA bombing)",
  stolenPhone: "Stolen unlocked phone",
  cookieTheft: "Cookie stolen after login",
  recovery: "Account recovery abuse",
};

export const RECOVERY_PATHS = ["codes", "smsReset", "helpdesk", "helpdeskVerify"] as const;
export type RecoveryPath = (typeof RECOVERY_PATHS)[number];

export const RECOVERY_LABELS: Record<RecoveryPath, string> = {
  codes: "Saved codes",
  smsReset: "SMS",
  helpdesk: "Helpdesk",
  helpdeskVerify: "Helpdesk + ID",
};

/** Illustrative: the prompt on which a tired user taps Approve just to make it stop. */
export const PUSH_GIVE_IN_AT = 7;

/** What the attacker holds or can do before the login starts. */
export type Capabilities = {
  /** Has the password already (a breach of another site where it was reused). */
  knowsPassword: boolean;
  /** The victim is on the attacker's lookalike site, which relays to the real one in real time. */
  proxy: boolean;
  /** The victim's phone number now rings on the attacker's SIM. */
  controlsNumber: boolean;
  /** Triggers login after login so prompts keep arriving. */
  spamsPrompts: boolean;
  /** Holds the victim's unlocked phone, but not their face, fingerprint or device PIN. */
  holdsPhone: boolean;
};

const NONE: Capabilities = { knowsPassword: false, proxy: false, controlsNumber: false, spamsPrompts: false, holdsPhone: false };

export function attackerStart(attack: Attack): Capabilities {
  switch (attack) {
    case "leak":
    case "cookieTheft":
      return { ...NONE, knowsPassword: attack === "leak" };
    case "aitm":
      return { ...NONE, proxy: true };
    case "simSwap":
    case "recovery":
      return { ...NONE, knowsPassword: true, controlsNumber: true };
    case "pushBombing":
      return { ...NONE, knowsPassword: true, spamsPrompts: true };
    case "stolenPhone":
      return { ...NONE, knowsPassword: true, holdsPhone: true };
  }
}

export type AttemptResult = "obtained" | "blocked";
export type Attempt = { result: AttemptResult; why: string };

const got = (why: string): Attempt => ({ result: "obtained", why });
const blocked = (why: string): Attempt => ({ result: "blocked", why });

/** Whether an attacker with these capabilities gets this factor, derived from the factor's properties. */
export function tryFactor(id: FactorId, cap: Capabilities): Attempt {
  const f = FACTOR_INFO[id];

  if (f.originBound) {
    if (cap.proxy)
      return blocked(
        "The browser is on the lookalike domain, so it will not use the credential made for the real site; a signature it did make would name the wrong origin, and the real server rejects it.",
      );
    if (cap.holdsPhone && f.onPhone) return got("The passkey lives on the phone the attacker is holding.");
    return blocked(
      id === "securityKey"
        ? "The key is on your keyring. Nothing about it leaked, and it has no phone number to steal."
        : "The private key never left your devices: there is nothing to leak, relay or port.",
    );
  }

  if (f.localUnlock)
    return blocked("The phone asks for your face, fingerprint or device PIN on every use, and the thief has none of them.");

  if (id === "password") {
    if (cap.proxy) return got("You typed it into the lookalike page, which passed it straight to the real site.");
    if (cap.knowsPassword) return got("It was reused on a site that was breached; the attacker bought the leaked list.");
    return blocked("The attacker never learned it.");
  }

  if (f.typed && cap.proxy)
    return got(
      id === "pushNumber"
        ? "The proxy shows you the number the real site displayed; you type it into your app, approving the attacker's session."
        : "You typed the code into the lookalike page, which used it on the real site within seconds, while it was still valid.",
    );

  if (f.delivery === "phoneNumber" && cap.controlsNumber) return got("The carrier moved your number to the attacker's SIM, so the code arrives on their phone.");

  if (f.delivery === "inbox" && (cap.knowsPassword || cap.proxy))
    return got("The inbox is protected by the same password, so the attacker signs in to it and reads the code. Two passwords make one factor.");

  if (f.onPhone && cap.holdsPhone)
    return got(
      id === "smsCode"
        ? "The text arrives on the phone in the thief's hand."
        : id === "totpCode"
          ? "The authenticator app opens on the unlocked phone (no separate app lock here)."
          : id === "pushNumber"
            ? "The thief sees the number on their own login screen and types it into your phone."
            : "The prompt appears on the phone in the thief's hand; they tap Approve.",
    );

  if (f.approvalOnly && cap.proxy) return got("The proxy logged in to the real site, so a real prompt arrives just as you expect one. You approve it.");

  if (f.approvalOnly && cap.spamsPrompts)
    return got(`Prompt after prompt arrives. On prompt ${PUSH_GIVE_IN_AT} you tap Approve to make it stop (illustrative count).`);

  if (id === "pushNumber" && cap.spamsPrompts)
    return blocked("Each prompt asks for the number shown on the login screen. That screen is the attacker's, so there is nothing to type and nothing to tap.");

  if (cap.controlsNumber && f.delivery === "app")
    return blocked("It goes to an app registered on your phone, not to your number, so the swapped SIM receives nothing.");

  if (f.approvalOnly) return blocked("One unexpected prompt arrives and you deny it.");

  return blocked(
    cap.spamsPrompts
      ? "There is no prompt to spam: the code reaches you, and you don't hand it over."
      : "The code goes to your phone or app, which the attacker does not have.",
  );
}

/** Whether the attacker gets through this recovery path. */
export function tryRecovery(path: RecoveryPath, cap: Capabilities): Attempt {
  switch (path) {
    case "codes":
      return blocked("Recovery asks for one of the codes you printed at sign-up. They are random, single-use and stored hashed; guessing is throttled.");
    case "smsReset":
      return cap.controlsNumber
        ? got("The reset code goes to your phone number, which the attacker has already SIM-swapped.")
        : blocked("The reset code goes to your number, which the attacker does not control.");
    case "helpdesk":
      return got("The caller knows your name, employee ID and manager from social media and a data broker. The agent resets your MFA.");
    case "helpdeskVerify":
      return blocked("The agent requires a factor still bound to the account, or a fresh identity check, before resetting anything. The caller has neither.");
  }
}

export type Actor = "attacker" | "victim" | "server";
export type StepTone = "primary" | "side" | "success" | "failure";

export type Step = {
  actor: Actor;
  title: string;
  detail: string;
  tone: StepTone;
  /** A login factor decided in this step. */
  factor?: { id: FactorId; result: AttemptResult };
};

export type Verdict = "breached" | "stopped";

export type Run = {
  method: Method;
  attack: Attack;
  steps: Step[];
  verdict: Verdict;
  /** The factor or recovery path that stopped the attacker, or null when nothing did. */
  stoppedBy: FactorId | RecoveryPath | null;
  summary: string;
};

const SETUP: Record<Attack, string> = {
  leak: "The password was reused on a site that was breached. A bot tries the leaked email and password pair here (credential stuffing).",
  aitm: "A text says your account is locked and links to a lookalike domain. That site is a reverse proxy: it shows you the real login page and relays every request and response in real time.",
  simSwap: "The attacker has your leaked password and talks your carrier into moving your number to their SIM.",
  pushBombing: "The attacker has your leaked password and logs in again and again, late at night.",
  stolenPhone: "Your phone is snatched while unlocked. The thief also has your password (reused and leaked).",
  cookieTheft: "Infostealer malware is already running on your laptop, waiting for you to log in.",
  recovery: "The attacker has your leaked password, can SIM-swap your number, and clicks “Can’t access your device?” instead of logging in.",
};

const LESSON: Record<Attack, { breached: string; stopped: string }> = {
  leak: {
    breached: "A password alone, or a second ‘factor’ that the same password unlocks, falls to one leaked list.",
    stopped: "Any genuine second factor defeats a leaked password on its own: the attacker has to steal a second, different thing.",
  },
  aitm: {
    breached: "Every factor the user types or approves can be relayed. Two phishable factors are still phishable, and the proxy also keeps the session cookie.",
    stopped: "Origin binding: the browser, not the user, checks which site is asking, so a lookalike domain gets nothing usable. The password was still captured: change it.",
  },
  simSwap: {
    breached: "SMS trusts the phone number, and a number can be moved by the carrier without touching your phone.",
    stopped: "Factors tied to an app, a device or a key do not follow the phone number.",
  },
  pushBombing: {
    breached: "An approve-only prompt asks a tired person to decide; eventually one tap says yes.",
    stopped: "The prompt needs something only the person at the real login screen has, so spamming it achieves nothing.",
  },
  stolenPhone: {
    breached: "When every second factor lives on the phone, the phone plus a leaked password is the whole account.",
    stopped: "A factor off the phone, or a per-use local unlock, keeps a stolen phone from being enough.",
  },
  cookieTheft: {
    breached: "MFA protects the login, not the session after it. Device-bound sessions, short lifetimes and step-up for risky actions are the next layer.",
    stopped: "",
  },
  recovery: {
    breached: "Account recovery is a second way in. Its weakest path sets the account’s real strength, whatever the login asks for.",
    stopped: "Recovery held because its path asks for something the attacker cannot get. The login factors were never tested.",
  },
};

function finish(method: Method, attack: Attack, steps: Step[], verdict: Verdict, stoppedBy: Run["stoppedBy"]): Run {
  return { method, attack, steps, verdict, stoppedBy, summary: LESSON[attack][verdict] };
}

/** The whole attempt, step by step. `recovery` matters only for the recovery attack. */
export function buildRun(method: Method, attack: Attack, recovery: RecoveryPath): Run {
  const cap = attackerStart(attack);
  const factors = METHOD_FACTORS[method];
  const names = factors.map((f) => FACTOR_INFO[f].label.toLowerCase()).join(" + ");
  const steps: Step[] = [{ actor: "attacker", title: `Attack: ${ATTACK_LABELS[attack].toLowerCase()}`, detail: SETUP[attack], tone: "side" }];

  if (attack === "cookieTheft") {
    steps.push(
      { actor: "victim", title: "You log in, passing every factor", detail: `You complete ${names} yourself. The server issues a session cookie.`, tone: "primary" },
      { actor: "attacker", title: "The malware copies the session cookie", detail: "It reads the browser’s cookie store and sends the cookie to the attacker.", tone: "side" },
      {
        actor: "server",
        title: "A valid cookie arrives from a new browser",
        detail: "The server sees a session that already passed MFA and lets it in. No factor is asked for again.",
        tone: "failure",
      },
    );
    return finish(method, attack, steps, "breached", null);
  }

  if (attack === "recovery") {
    steps.push({ actor: "server", title: "Login factors skipped", detail: `Recovery does not ask for ${names}; it has its own path: ${RECOVERY_LABELS[recovery].toLowerCase()}.`, tone: "primary" });
    const r = tryRecovery(recovery, cap);
    if (r.result === "blocked") {
      steps.push({ actor: "server", title: `Recovery refused: ${RECOVERY_LABELS[recovery].toLowerCase()}`, detail: r.why, tone: "success" });
      return finish(method, attack, steps, "stopped", recovery);
    }
    steps.push(
      { actor: "attacker", title: `Recovery passed: ${RECOVERY_LABELS[recovery].toLowerCase()}`, detail: r.why, tone: "side" },
      {
        actor: "attacker",
        title: "The attacker enrols their own factor",
        detail: "They register their own phone or passkey and remove yours. A notification goes to you, but the account is already theirs.",
        tone: "failure",
      },
    );
    return finish(method, attack, steps, "breached", null);
  }

  for (const id of factors) {
    const a = tryFactor(id, cap);
    const label = FACTOR_INFO[id].label;
    if (a.result === "blocked") {
      steps.push(
        { actor: "server", title: `${label}: attacker can’t get it`, detail: a.why, tone: "primary", factor: { id, result: "blocked" } },
        { actor: "server", title: "Login refused", detail: `The server never got a valid ${label.toLowerCase()}, so no session is issued.`, tone: "success" },
      );
      return finish(method, attack, steps, "stopped", id);
    }
    steps.push({ actor: "attacker", title: `${label}: attacker has it`, detail: a.why, tone: "side", factor: { id, result: "obtained" } });
  }

  steps.push({
    actor: "server",
    title: "Every factor checked out: session issued",
    detail: cap.proxy
      ? "The real site sends the session cookie to the proxy, which keeps it and logs in as you from anywhere."
      : "The server cannot tell the attacker from you and issues them a session cookie.",
    tone: "failure",
  });
  return finish(method, attack, steps, "breached", null);
}

/** Just the result of a run. */
export function outcome(method: Method, attack: Attack, recovery: RecoveryPath): { verdict: Verdict; stoppedBy: Run["stoppedBy"] } {
  const { verdict, stoppedBy } = buildRun(method, attack, recovery);
  return { verdict, stoppedBy };
}
