/** Text and data for the 2FA and MFA page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { CheckMatrixOption, CheckMatrixRow } from "@/components/concept/check-matrix";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";
import type { Term } from "@/components/concept/term-list";
import { ATTACKS, ATTACK_LABELS, METHODS, METHOD_SHORT, outcome } from "@/lib/sim/mfa";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const ATM_ANALOGY: AnalogyItem[] = [
  { analogy: "a cash machine wants your card", stands_for: "something you have: a possession factor" },
  { analogy: "and your PIN", stands_for: "something you know: a knowledge factor" },
  { analogy: "a thief needs a skimmer for the card and a hidden camera for the PIN", stands_for: "two different kinds of theft, which is what makes a second factor worth having" },
  { analogy: "a machine asking for two PINs gains nothing: the same camera films both", stands_for: "two knowledge factors are one category, and one phishing page collects both" },
  { analogy: "a fake front glued over the slot reads the card and records the PIN as you use them", stands_for: "a real-time phishing proxy, which takes whatever you hand over" },
  { analogy: "a branch that issues a new card to anyone who knows your date of birth", stands_for: "a weak account-recovery path, which bypasses both factors" },
];

export const FACTOR_TERMS: Term[] = [
  {
    term: "Something you know",
    detail: "A password, PIN or the answer to a security question. Can be guessed, reused, phished or leaked in a breach.",
  },
  {
    term: "Something you have",
    detail: "A phone (receiving a code or a push), an authenticator app’s secret, a security key, a device holding a passkey. Proven by a value only that thing can produce.",
  },
  {
    term: "Something you are",
    detail: "A fingerprint or face. Not a secret (you leave fingerprints everywhere), so NIST accepts it only alongside a physical authenticator, ideally compared on the device itself.",
  },
];

export const TERMS_2FA: Term[] = [
  { term: "MFA (multi-factor authentication)", detail: "Proof from two or more different categories. NIST calls it “two distinct authentication factors” at AAL2." },
  { term: "2FA", detail: "MFA with exactly two factors: the common case, such as a password plus an authenticator code." },
  {
    term: "Two-step verification",
    detail: "A product name (Google calls its version 2-Step Verification) for a second step after the password. It is 2FA only when that step is a different category: a second password is two steps but one factor.",
  },
];

const nist = (s: string) => <span className="whitespace-nowrap font-mono text-xs">§{s}</span>;

/** One method: its name and factor, how it works, and its phishing resistance plus NIST status in one cell. */
const mrow = (key: string, name: React.ReactNode, factorText: string, how: string, phishingResistant: string, status: React.ReactNode): DataTableRow =>
  row(
    key,
    <>
      {name}
      <span className="mt-1 block text-xs font-normal text-muted-foreground">{factorText}</span>
    </>,
    how,
    <>
      <span className="block text-xs">
        Phishing-resistant: <strong>{phishingResistant}</strong>
      </span>
      <span className="mt-1 block">{status}</span>
    </>,
  );

export const METHOD_ROWS: DataTableRow[] = [
  mrow(
    "sms",
    <strong key="m">SMS or voice code</strong>,
    "Have (the phone number)",
    "The server texts or reads out a code; you type it in.",
    "No",
    <>
      <strong>Restricted</strong> {nist("3.1.3.3")}, {nist("3.2.9")}: still allowed, but the service must offer an unrestricted alternative, warn
      users of the risk and plan to migrate away.
    </>,
  ),
  mrow(
    "email",
    <strong key="m">Emailed code or magic link</strong>,
    "Have, only if the inbox is independently protected",
    "A code or a one-time link goes to your inbox.",
    "No",
    <>
      <strong>Not allowed</strong> for out-of-band authentication {nist("3.1.3.1")}: an inbox can be opened with a password alone, intercepted or
      rerouted. Codes that confirm an address or recover an account are not authentication and are allowed.
    </>,
  ),
  mrow(
    "totp",
    <strong key="m">Authenticator code (TOTP)</strong>,
    "Have (the app’s secret)",
    "An app computes a 6-digit code from a shared secret and the clock; you type it in.",
    "No",
    <>
      Single-factor OTP {nist("3.1.4")}; with a password it reaches AAL2. Typed codes are named as not phishing-resistant {nist("3.2.5")}.
    </>,
  ),
  mrow(
    "push",
    <strong key="m">Push: tap Approve</strong>,
    "Have (the registered phone)",
    "The app shows “Is this you?” with Approve and Deny.",
    "No",
    <>
      <strong>No longer acceptable</strong> {nist("3.1.3")}: approving without moving a secret between screens invites fatigue attacks.
    </>,
  ),
  mrow(
    "pushNumber",
    <strong key="m">Push with number matching</strong>,
    "Have (the registered phone)",
    "The login screen shows a number; you type it into the app to approve.",
    "No",
    <>
      Acceptable out-of-band {nist("3.1.3.1")}: the secret moves from the login screen to the device. Picking from a short list of numbers is not
      enough {nist("3.1.3")}.
    </>,
  ),
  mrow(
    "key",
    <strong key="m">Hardware security key (FIDO U2F, FIDO2)</strong>,
    "Have; with a PIN or fingerprint on the key, also know or are",
    "The key signs the server’s challenge for this exact site; you touch it.",
    "Yes",
    <>
      Single-factor {nist("3.1.6")} or multi-factor cryptographic {nist("3.1.7")}; phishing-resistant by verifier name binding {nist("3.2.5.2")}.
      Can reach AAL3.
    </>,
  ),
  mrow(
    "passkey",
    <strong key="m">Passkey</strong>,
    "Have (the device) + are or know (the local unlock)",
    "A WebAuthn key pair on your phone or laptop, unlocked with your face, fingerprint or PIN.",
    "Yes",
    <>
      Multi-factor cryptographic {nist("3.1.7")}. Synced passkeys are allowed at AAL2 but not AAL3, because syncing means the key is exportable
      {" "}{nist("3.1.7.4")}, Appendix B. Device-bound ones can reach AAL3.
    </>,
  ),
  mrow(
    "bio",
    <strong key="m">Biometrics</strong>,
    "Are",
    "A face or fingerprint match, normally on the device, unlocking a key or app.",
    "Only as part of a key or passkey",
    <>
      Not an authenticator on its own {nist("2.2.1")}, {nist("3.2.3")}: only with a physical authenticator, local comparison preferred, false match rate
      1 in 10,000 or better, and a non-biometric alternative always offered.
    </>,
  ),
];

export const AAL_ROWS: DataTableRow[] = [
  row(
    "aal1",
    <strong key="l">AAL1</strong>,
    <>Any one permitted authenticator, single- or multi-factor; MFA should be offered {nist("2.1")}.</>,
    "Not required",
    <>Overall timeout should be no more than 30 days; inactivity timeout optional {nist("2.1.3")}.</>,
  ),
  row(
    "aal2",
    <strong key="l">AAL2</strong>,
    <>
      Two distinct factors: a multi-factor authenticator, or a password or biometric plus a physical authenticator. At least one must be
      replay-resistant {nist("2.2.1")}, {nist("2.2.2")}.
    </>,
    <>Must be <strong>offered</strong>; required for federal staff {nist("2.2.2")}.</>,
    <>Overall 24 hours, inactivity 1 hour (both “should”); after inactivity a password or biometric plus the session secret may do {nist("2.2.3")}.</>,
  ),
  row(
    "aal3",
    <strong key="l">AAL3</strong>,
    <>A cryptographic authenticator with a non-exportable private key, plus an activation factor or a password {nist("2.3.1")}. Synced passkeys do not qualify {nist("2.3.2")}.</>,
    <><strong>Required</strong> {nist("2.3.2")}.</>,
    <>Overall 12 hours (“shall”), inactivity 15 minutes (“should”); reauthentication is a full AAL3 login {nist("2.3.3")}.</>,
  ),
];

/** Which methods stop which attacks, computed by the same model the sim runs. */
export const MATRIX_OPTIONS: CheckMatrixOption[] = METHODS.map((m) => ({ key: m, label: METHOD_SHORT[m] }));

export const MATRIX_ROWS: CheckMatrixRow[] = ATTACKS.map((a) => ({
  label: ATTACK_LABELS[a],
  note: a === "recovery" ? "With a helpdesk that resets MFA after personal questions. Saved recovery codes would stop it for every method." : undefined,
  values: Object.fromEntries(METHODS.map((m) => [m, outcome(m, a, "helpdesk").verdict === "stopped"])),
}));

export const STEP_UP_CODE = `enum class Strength { ONE_FACTOR, MULTI_FACTOR, PHISHING_RESISTANT }

data class Session(val userId: Long, val strength: Strength, val authenticatedAt: Instant)

val STEP_UP_MAX_AGE: Duration = Duration.ofMinutes(5)

/** Null when the action may go ahead; otherwise what the user must do first. */
fun stepUpFor(action: Action, session: Session, now: Instant): StepUp? {
    if (!action.sensitive) return null                       // reading a statement: the login is enough
    val fresh = Duration.between(session.authenticatedAt, now) <= STEP_UP_MAX_AGE
    return when {
        session.strength < Strength.PHISHING_RESISTANT -> StepUp.PASSKEY_OR_SECURITY_KEY
        !fresh -> StepUp.REAUTHENTICATE                      // strong, but not recent
        else -> null
    }
}`;

export const WEBAUTHN_OPTIONS = `{
  "challenge": "<at least 16 random bytes, base64url, single use>",
  "rpId": "bank.example",
  "userVerification": "required",
  "timeout": 60000
}`;

export const DECIDE_OPTIONS = ["Offer MFA, passkey-first", "Require MFA, with step-up", "Phishing-resistant only"];

const O = DECIDE_OPTIONS[0];
const R = DECIDE_OPTIONS[1];
const P = DECIDE_OPTIONS[2];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "What does one taken account cost, and who pays?",
    answers: {
      [O]: "Mostly the user’s own data; little resale value.",
      [R]: "Money moves or sensitive data leaks, and you carry the fraud losses.",
      [P]: "One account opens many others: admin rights, payroll, source code, production.",
    },
    examples: {
      [O]: "A recipe site or a hobby forum.",
      [R]: "A retail bank or brokerage app.",
      [P]: "The SSO admin console or the cloud root account.",
    },
  },
  {
    question: "Can you put hardware or managed devices in users’ hands?",
    answers: {
      [O]: "No: users bring whatever phone they have; synced passkeys where supported.",
      [R]: "Customers use their own phones; keys only for those who ask.",
      [P]: "Yes: issue two security keys per person, or managed laptops with platform passkeys.",
    },
    examples: {
      [O]: "Shoppers on any browser and phone.",
      [R]: "A bank app offering passkeys, with SMS kept as a fallback.",
      [P]: "Cloudflare, which gives every employee FIDO2 keys required for every app.",
    },
  },
  {
    question: "Are you a named target for phishing kits and social engineers?",
    answers: {
      [O]: "Mostly opportunistic bots replaying leaked passwords; any second factor stops them.",
      [R]: "Yes, at scale: fraud rings text customers links to lookalike sites.",
      [P]: "Yes, by name: attackers text your staff and phone your helpdesk.",
    },
    examples: {
      [O]: "A game account hit by credential-stuffing lists.",
      [R]: "“Your account is locked” texts pointing at a fake bank login.",
      [P]: "The 0ktapus campaign texting employees fake Okta pages.",
    },
  },
  {
    question: "Who can’t use your preferred factor, and what do they get instead?",
    answers: {
      [O]: "Keep fallbacks (TOTP, SMS) and nudge towards passkeys; never lock anyone out.",
      [R]: "If SMS stays, offer an unrestricted alternative and warn of its risks, as NIST requires.",
      [P]: "Nobody is exempt: an exception gets a key, not a weaker path.",
    },
    examples: {
      [O]: "A user on an old phone keeps SMS codes.",
      [R]: "An older customer is offered a passkey on their next visit.",
      [P]: "A contractor without a company phone gets a USB key.",
    },
  },
  {
    question: "How does a locked-out user get back in, without handing attackers the same door?",
    answers: {
      [O]: "Saved recovery codes at sign-up, throttled, with a notification on use.",
      [R]: "Two proofs (two recovery codes from different methods, or one code plus a factor still bound), a delay and a notification.",
      [P]: "A second registered key; the helpdesk re-proves identity and never resets on a phone call alone.",
    },
    examples: {
      [O]: "A social app shows ten backup codes when 2FA is turned on.",
      [R]: "A bank asks for an in-app ID re-check before replacing a lost phone.",
      [P]: "An IT desk confirming a reset with the manager and a live ID check.",
    },
  },
  {
    question: "Which actions need fresher, stronger proof than the login?",
    answers: {
      [O]: "Changing the email, password or MFA settings.",
      [R]: "New payees, higher limits, adding a device.",
      [P]: "Every privileged action, with short sessions (AAL3: 12 hours at most, 15 minutes idle).",
    },
    examples: {
      [O]: "Re-entering the passkey before the account email changes.",
      [R]: "A first payment to a new payee asks for a passkey or a number-matched push.",
      [P]: "Production access asking for a key tap per session.",
    },
  },
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Counting a password plus a security question as 2FA",
    consequence: "Both are something you know; one phishing page collects both, and the answers are often on social media.",
  },
  {
    mistake: "Emailing codes to an inbox protected by the same password",
    consequence: "Whoever has the password opens the inbox too: one factor counted twice. NIST rules email out for out-of-band authentication.",
  },
  {
    mistake: "Approve-only push prompts",
    consequence: "Push fatigue: in Uber’s 2022 breach, a contractor accepted one of repeated approval requests. Use number matching and cap how many prompts are sent.",
  },
  {
    mistake: "Calling TOTP or SMS phishing-resistant",
    consequence: "A real-time proxy relays any typed code. Only origin-bound (WebAuthn) or PKI-based authentication resists phishing.",
  },
  {
    mistake: "A strong login with a weak recovery path",
    consequence: "Attackers skip the login and use the SMS reset or talk the helpdesk into resetting MFA, as CISA describes Scattered Spider doing.",
  },
  {
    mistake: "Letting a new factor be added with only the current session",
    consequence: "Whoever gets in once enrols their own phone and stays. Require authentication at the account’s highest level and notify through another channel.",
  },
  {
    mistake: "Treating a long-lived “remember this device” cookie as a factor",
    consequence: "Stealing the cookie then skips MFA entirely; NIST says cookies must not replace authentication.",
  },
  {
    mistake: "Resetting the failed-attempt count each time a new code is sent",
    consequence: "Six digits become guessable by asking for code after code. NIST says a new secret must not reset the count.",
  },
  {
    mistake: "Registering a single security key with no backup",
    consequence: "Losing it means account recovery, the weakest path. Encourage at least two authenticators.",
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  <>
    A second factor helps because an attacker must steal <strong>two different kinds of thing</strong>. Two passwords, or a code sent to an inbox
    behind the same password, is one factor twice.
  </>,
  <>
    <strong>Phishable stays phishable.</strong> Password plus SMS, email, TOTP or push all fall to a real-time proxy; only origin-bound
    WebAuthn factors (security keys, passkeys) stop it.
  </>,
  <>
    Each method has its own weak spot: SMS follows the phone number (SIM swap), approve-only push follows the user’s patience (fatigue), anything
    on the phone follows the phone.
  </>,
  <>
    MFA protects the <strong>login, not the session</strong>. A cookie stolen afterwards skips every factor, so keep sessions short and ask
    again (step-up) for risky actions.
  </>,
  <>
    <strong>Recovery and enrolment are part of the login.</strong> The account is only as strong as the weakest way to get into it or add a
    factor to it.
  </>,
  <>
    NIST SP 800-63B-4 (2025): SMS is restricted, email is out, approve-only push is out, AAL2 must offer a phishing-resistant option and AAL3
    requires one with a non-exportable key.
  </>,
];
