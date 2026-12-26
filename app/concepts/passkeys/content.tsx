/** Text and data for the passkeys page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const CHECKS: DataTableRow[] = [
  row("challenge", <strong key="s">Challenge</strong>, "A recorded login replayed later", "The server, fresh and single-use"),
  row("origin", <strong key="s">Origin</strong>, "A lookalike site relaying the ceremony", "The browser, never page code"),
  row("rpIdHash", <strong key="s">rpId hash</strong>, "A signature made for a different site", "The authenticator, from what the browser asked"),
  row("flags", <strong key="s">User-verified flag</strong>, "A stolen device used without the unlock", "The authenticator, after the local unlock"),
  row("signature", <strong key="s">Signature</strong>, "Anyone forging the request without the private key", "The authenticator, covering all of the above"),
  row("counter", <strong key="s">Sign counter</strong>, "A copied key that lags the original (best effort)", "The authenticator; synced passkeys report 0"),
];

export const VERIFY_CODE = `fun verifyLogin(session: LoginSession, credential: StoredCredential, r: AssertionResponse): Boolean {
    val client = Json.decode<ClientData>(r.clientDataJSON)
    val signed = r.authenticatorData + sha256(r.clientDataJSON)           // what the signature covers

    return client.type == "webauthn.get" &&
        client.challenge == session.takeChallenge() &&                    // single use: remove it as you read it
        client.origin in ALLOWED_ORIGINS &&                               // written by the browser
        r.authenticatorData.rpIdHash.contentEquals(sha256(RP_ID)) &&      // signed for this site
        r.authenticatorData.userVerified &&                               // local unlock happened
        verifySignature(credential.publicKey, signed, r.signature) &&     // proves the private key signed it
        counterOk(credential.signCount, r.authenticatorData.signCount)    // 0 and 0 means "unsupported"
}`;

export const KEYCHAIN_ANALOGY: AnalogyItem[] = [
  { analogy: "a password is a secret word whispered to a bouncer", stands_for: "a shared secret typed at login" },
  { analogy: "the venue keeps that same word on its guest list", stands_for: "the server storing the password, even hashed" },
  { analogy: "a leaked guest list, or whispering it to a fake doorman next door", stands_for: "a server breach, or phishing" },
  { analogy: "the same word opens every venue where you reused it", stands_for: "credential reuse" },
  { analogy: "a passkey is a lock cut for one building's door", stands_for: "a key pair created for one site and one account" },
  { analogy: "the building keeps only the lock's design, which opens nothing on its own", stands_for: "the public key" },
  { analogy: "your key physically won't fit a lookalike door next door", stands_for: "the browser binding the signature to the real origin" },
  { analogy: "the keychain only opens for your fingerprint", stands_for: "local unlock with biometrics or a PIN, which never leaves the device" },
];

export const SYNC_OPTIONS = ["Synced passkey", "Device-bound key"];

export const SYNC_ROWS: DecisionRow[] = [
  {
    question: "What happens when the user loses their only device?",
    answers: {
      "Synced passkey": "Nothing: the passkey is on their other devices and restores on a new one.",
      "Device-bound key": "The credential is gone; a second registered key or a recovery process is needed.",
    },
    examples: {
      "Synced passkey": "A consumer drops a phone in a lake and signs back in from the laptop.",
      "Device-bound key": "An engineer registers two keys and keeps one in a safe.",
    },
  },
  {
    question: "Must you control exactly which authenticator is used?",
    answers: {
      "Synced passkey": "No: the site cannot tell which device made it.",
      "Device-bound key": "Yes: attestation can require a certified hardware key.",
    },
    examples: {
      "Synced passkey": "A retailer happy to accept any phone.",
      "Device-bound key": "A bank’s admin console that allows only approved FIDO keys.",
    },
  },
  {
    question: "How much do you trust the user’s platform account?",
    answers: {
      "Synced passkey": "You inherit it: whoever controls the iCloud or Google account can reach the passkeys.",
      "Device-bound key": "It is independent of any cloud account; the key is one physical chip.",
    },
    examples: {
      "Synced passkey": "A family tablet signed in to one shared account.",
      "Device-bound key": "A sysadmin whose access must not hang on a personal Google login.",
    },
  },
  {
    question: "Does the user need it on many devices?",
    answers: {
      "Synced passkey": "Yes: it follows them across devices.",
      "Device-bound key": "Only where the key is plugged in or tapped.",
    },
    examples: {
      "Synced passkey": "A shopper on phone, laptop and tablet.",
      "Device-bound key": "A shared workstation where staff bring their own key.",
    },
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  <>
    A passkey is a <strong>key pair per site and account</strong>. The private key never leaves the device and the server stores only the
    public key, so there is no shared secret to phish, reuse or leak.
  </>,
  <>
    Logging in is <strong>signing a fresh challenge</strong>. The signature covers the authenticator data and the hash of{" "}
    <code>clientDataJSON</code>, which holds the challenge and the origin the browser is really on.
  </>,
  <>
    Phishing fails <strong>twice</strong>: the browser will not use your passkey on the wrong domain, and the real server rejects any
    signature whose origin or rpId hash is not its own.
  </>,
  <>
    A recorded login fails because the challenge is <strong>random and single-use</strong>, and editing it breaks the signature.
  </>,
  <>
    A stolen server database is a list of <strong>public keys</strong>: it can verify signatures but never make one.
  </>,
  <>
    Passkeys protect the <strong>ceremony</strong>, not the session after it or a weak recovery path. Malware that steals the cookie, or
    an SMS fallback, is where attackers go next.
  </>,
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Picking the rpId without thinking about every domain that will log in",
    consequence:
      "A passkey works only on its rpId and that domain’s subdomains, and the rpId can’t be changed later without everyone creating new passkeys. Registering on login.example.com leaves example.com and shop.example.com unable to use them. Use the broadest domain you control, usually the registrable one (example.com).",
  },
  {
    mistake: "Putting the email or username in the user handle",
    consequence:
      "The WebAuthn spec says user.id must not contain personally identifying information, because it is stored on the authenticator and returned on login. Use random bytes (the spec recommends 64) stored against the account.",
  },
  {
    mistake: "Registering without excludeCredentials",
    consequence:
      "The same user can create a second passkey for the same account on the same device or password manager, and ends up with duplicates they can’t tell apart. Send the account’s existing credential ids so the authenticator refuses a duplicate.",
  },
  {
    mistake: "Allowing one passkey per account, with no way to manage them",
    consequence:
      "A user who loses the one device falls back to recovery, the weakest path. Let users add several passkeys, name them, see when each was last used, and revoke one without touching the others.",
  },
  {
    mistake: "Still requiring the password before the passkey",
    consequence:
      "The password can still be phished and stuffed, so the account is only as strong as before plus a step. A passkey with user verification is already two factors (the device and the local unlock); let it sign in on its own and retire the password once the user has one.",
  },
];
