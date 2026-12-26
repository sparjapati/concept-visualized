/** Text and data for the TOTP page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DecisionRow } from "@/components/concept/decision-table";

export const ENROLMENT_URI = `otpauth://totp/Example:user@example.com
    ?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ
    &issuer=Example&algorithm=SHA1&digits=6&period=30`;

export const HOTP_CODE = `import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import java.nio.ByteBuffer

fun hotp(secret: ByteArray, counter: Long, digits: Int = 6): String {
    val mac = Mac.getInstance("HmacSHA1").apply { init(SecretKeySpec(secret, "HmacSHA1")) }
    val hash = mac.doFinal(ByteBuffer.allocate(8).putLong(counter).array())   // 20 bytes

    val offset = hash[19].toInt() and 0x0f                                    // low nibble of the last byte
    val binary = ((hash[offset].toInt() and 0x7f) shl 24) or                  // clear the top bit
        ((hash[offset + 1].toInt() and 0xff) shl 16) or
        ((hash[offset + 2].toInt() and 0xff) shl 8) or
        (hash[offset + 3].toInt() and 0xff)

    return (binary % Math.pow(10.0, digits.toDouble()).toInt()).toString().padStart(digits, '0')
}

fun totp(secret: ByteArray, unixSeconds: Long) = hotp(secret, unixSeconds / 30)`;
import type { Pitfall } from "@/components/concept/pitfall-list";

export const VERIFY_CODE = `fun verify(account: Account, submitted: String, nowSeconds: Long, window: Int = 1): Boolean {
    val step = nowSeconds / 30
    for (drift in -window..window) {
        val candidate = step + drift
        if (candidate <= account.lastAcceptedStep) continue          // a code is single-use
        if (hotp(account.secret, candidate) == submitted) {          // use a constant-time compare in real code
            account.lastAcceptedStep = candidate
            return true
        }
    }
    return false                                                     // and count the failure toward a lockout
}`;

export const DIAL_ANALOGY: AnalogyItem[] = [
  { analogy: "two people each own an identical combination-lock dial", stands_for: "the phone’s authenticator app and the server’s verifier" },
  { analogy: "built with the same secret gear ratio", stands_for: "the shared secret from enrolment" },
  { analogy: "and wired to the same wall clock", stands_for: "the current Unix time" },
  { analogy: "every 30 seconds the combination changes", stands_for: "the time step ticks over and a new code appears" },
  { analogy: "both dials land on the same combination without the people ever talking", stands_for: "both sides compute the code with no network call, even offline" },
  { analogy: "anyone who copies the gear ratio can build a working dial", stands_for: "a leaked secret database lets an attacker generate codes for ever" },
  { analogy: "a dial running a minute slow still opens a lock that also accepts the neighbouring combination", stands_for: "the ±1 step drift window" },
];

export const SECOND_FACTOR_OPTIONS = ["SMS code", "TOTP app", "Passkey"];

export const SECOND_FACTOR_ROWS: DecisionRow[] = [
  {
    question: "Must it resist real-time phishing?",
    answers: {
      "SMS code": "No: the code is just digits, valid wherever it is typed.",
      "TOTP app": "No: the same, inside a 30-second window.",
      Passkey: "Yes: the signature is bound to the real origin.",
    },
    examples: {
      "SMS code": "A fake bank page asks for the texted code and forwards it.",
      "TOTP app": "A reverse-proxy phishing kit forwards the six digits within a second.",
      Passkey: "A lookalike domain is never even offered your passkey.",
    },
  },
  {
    question: "Must it work with no signal or data?",
    answers: {
      "SMS code": "No: it needs a carrier.",
      "TOTP app": "Yes: the phone only needs a clock.",
      Passkey: "Yes: local unlock plus a signature.",
    },
    examples: {
      "SMS code": "Travelling abroad with roaming off.",
      "TOTP app": "A flight, or a basement server room.",
      Passkey: "Logging in over a captive-portal Wi-Fi.",
    },
  },
  {
    question: "How bad is a leak of the server’s database?",
    answers: {
      "SMS code": "Phone numbers only.",
      "TOTP app": "Severe: the stored secrets mint every user’s codes.",
      Passkey: "Harmless: only public keys are stored.",
    },
    examples: {
      "SMS code": "The leak exposes who to spam, not how to log in.",
      "TOTP app": "A leaked seed table lets an attacker pass 2FA for every account.",
      Passkey: "A dumped key table cannot sign anything.",
    },
  },
  {
    question: "Must it reach users with no smartphone or app?",
    answers: {
      "SMS code": "Yes: any phone receives a text.",
      "TOTP app": "No: it needs an authenticator app.",
      Passkey: "Needs a device with an authenticator, or a security key.",
    },
    examples: {
      "SMS code": "An older customer with a feature phone.",
      "TOTP app": "A field engineer on a locked-down device that cannot install apps.",
      Passkey: "A shared kiosk where staff carry a hardware key.",
    },
  },
  {
    question: "Is SIM-swap or carrier interception in your threat model?",
    answers: {
      "SMS code": "Exposed: whoever takes the number gets the codes.",
      "TOTP app": "Not applicable: no carrier is involved.",
      Passkey: "Not applicable: the phone number is irrelevant to the key.",
    },
    examples: {
      "SMS code": "An attacker ports the victim’s number to a new SIM.",
      "TOTP app": "A swapped SIM changes nothing about the app’s codes.",
      Passkey: "The number plays no part in the signature.",
    },
  },
];

export const TAKEAWAYS: React.ReactNode[] = [
  <>
    A TOTP code is <strong>HOTP with the clock as the counter</strong>: HMAC-SHA1 of <code>floor(unix / 30)</code> under the shared secret,
    truncated to 6 digits. No network call, so it works offline.
  </>,
  <>
    <strong>Dynamic truncation</strong> reads the last nibble of the HMAC as an offset, takes 4 bytes there and clears the top bit.
  </>,
  <>
    The server accepts the <strong>current step ± a small window</strong> to forgive clock drift. A wider window is more forgiving and
    easier to guess; each step adds one live code.
  </>,
  <>
    A code must be <strong>single-use</strong> and attempts <strong>rate-limited</strong>: 10⁶ possibilities is nothing without a lockout.
  </>,
  <>
    TOTP is <strong>not phishing-resistant</strong> (a relay proxy forwards the code in time) and its secret is <strong>symmetric</strong>,
    so a breach hands over every account. Passkeys fix both.
  </>,
  <>
    It still beats SMS: no carrier, no SIM-swap, works offline. Use it as the default second factor where passkeys are not available yet.
  </>,
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Turning 2FA on as soon as the QR code is shown",
    consequence:
      "If the scan failed or the user closed the page, the account now demands codes from an app that has no secret: a lockout on the first login. Keep the new secret pending until the user enters a valid code from the app.",
  },
  {
    mistake: "Showing the QR code again on the settings page",
    consequence:
      "Anyone who gets a moment in a logged-in session can photograph it and generate codes for ever. Show the secret once at enrolment; to move to a new phone, enrol a new secret and invalidate the old one.",
  },
  {
    mistake: "No recovery codes, or recovery codes stored in plain text",
    consequence:
      "A lost phone means a support ticket and a manual identity check, the path attackers target. Issue a set of single-use recovery codes at enrolment, and store them hashed like passwords, because each one is as good as a password and a code together.",
  },
  {
    mistake: "Letting a session alone turn 2FA off",
    consequence:
      "A stolen session cookie can remove the second factor and keep the account. Ask for a current TOTP code (or a recovery code) before disabling 2FA or changing the email it falls back to, and notify the user when it happens.",
  },
  {
    mistake: "Running the verifying server without clock sync",
    consequence:
      "The time step comes from the server’s clock too, so a server that drifts a minute rejects every user’s correct code at once. Keep servers on NTP and alert on clock offset rather than widening the window.",
  },
];
