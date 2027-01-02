import type { Metadata } from "next";
import Link from "@/components/navigation-link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { Takeaways } from "@/components/concept/takeaways";
import { RelaySim } from "@/components/sims/totp/relay-sim";
import { ClockProvider, ShowMeClock } from "@/components/sims/totp/store";
import { TotpSim } from "@/components/sims/totp/totp-sim";
import { StickySim } from "@/components/viz/sticky-sim";
import { conceptMetadata } from "@/lib/metadata";
import { DIAL_ANALOGY, ENROLMENT_URI, HOTP_CODE, PITFALLS, SECOND_FACTOR_OPTIONS, SECOND_FACTOR_ROWS, TAKEAWAYS, VERIFY_CODE } from "./content";

const SLUG = "totp";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function TotpPage() {
  return (
    <ConceptPage slug={SLUG}>
      <ClockProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“Something you know, something you have, something you are.”</p>
          <p className="mt-2 text-sm italic text-pretty">
            The classic three factors of authentication. TOTP is the “something you have”, which is why it complements a password rather
            than replacing it.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <TotpSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="what-it-is" title="A code from a secret and the clock">
              <p>
                TOTP (RFC 6238) is the algorithm behind the rotating 6-digit codes in Google Authenticator, Authy or 1Password. Unlike a
                passkey it is still built on a <strong>shared secret</strong>: your phone and the server hold the exact same key. What makes a
                code usable as a one-time credential is combining that secret with the <strong>current time</strong>.
              </p>
              <p>
                <strong>Enrolment.</strong> When you turn on 2FA, the server generates a random secret (RFC 4226 recommends 160 bits, from a
                cryptographically secure random source) and shows it as a QR code encoding a URI. Your app scans it and stores the same secret;
                from then on both sides hold an identical copy.
              </p>
              <CodeBlock language="uri" caption="What the QR code encodes" code={ENROLMENT_URI} />
              <p>
                Many apps ignore <code>algorithm</code>, <code>digits</code> and <code>period</code> and always use SHA-1, 6 digits and 30
                seconds, so changing them risks codes that never match.
              </p>
            </Section>

            <Section id="time-steps" title="Time steps: the counter both sides share">
              <p>
                Time is cut into fixed 30-second intervals. The current <strong>time step</strong> is{" "}
                <code>floor(unix_time / 30)</code>: an integer both sides can compute on their own, as long as their clocks roughly agree.
                Drag <em>Real time</em> in the sim and watch the counter tick over exactly every 30 seconds, and the code with it.
              </p>
              <Row>
                <ShowMeClock action={{ type: "set", patch: { elapsed: 28, skew: 0 } }}>Show me: 2 s before a step boundary</ShowMeClock>
                <ShowMeClock action={{ type: "set", patch: { elapsed: 30, skew: 0 } }}>Show me: just after it</ShowMeClock>
              </Row>
            </Section>

            <Section id="algorithm" title="The algorithm: HOTP underneath">
              <p>
                TOTP is literally <strong>HOTP</strong> (HMAC-based OTP, RFC 4226) with the usual incrementing counter replaced by the time
                step. The steps, each highlighted in the sim:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Counter bytes.</strong> Write the time step as an <strong>8-byte big-endian</strong> integer.
                  </>,
                  <>
                    <strong>HMAC.</strong> <code>HMAC-SHA1(secret, counter)</code> gives a 20-byte hash.
                  </>,
                  <>
                    <strong>Offset.</strong> The <strong>low 4 bits of the last byte</strong> give an offset from 0 to 15 (the orange byte).
                  </>,
                  <>
                    <strong>Extract.</strong> Take the 4 bytes starting at that offset (the blue bytes), and <strong>clear the top bit</strong> so
                    the number is never negative.
                  </>,
                  <>
                    <strong>Reduce.</strong> Take it mod 10⁶ and zero-pad to 6 digits.
                  </>,
                ]}
              />
              <CodeBlock language="kotlin" caption="HOTP and TOTP in full" code={HOTP_CODE} />
              <p>
                SHA-1 is broken for collisions, but <strong>HMAC-SHA1 is not affected</strong>, which is why it is still the default. RFC 6238
                also defines SHA-256 and SHA-512 variants, though many apps ignore the choice.
              </p>
              <Analogy items={DIAL_ANALOGY} />
              <Callout>
                Because the secret and the time step are the only inputs and both sides already have both, the phone and the server each
                compute the same code <strong>entirely on their own</strong>: that is exactly why the app works with no internet connection.
                Where that secret’s randomness comes from matters; a predictable secret defeats TOTP entirely.
              </Callout>
            </Section>

            <Section id="verification" title="Verification: drift, replay and guessing">
              <p>
                Device clocks drift, and a user takes a few seconds to type. So the server checks the submitted code against the current
                step <strong>and usually one step either side</strong>, tolerating roughly ±30 seconds. RFC 6238 only requires allowing for
                network delay, so keep the window small: every extra step is one more live code, so a blind guess lands{" "}
                <strong>3 times in 1,000,000</strong> with ±1, not once.
              </p>
              <Row>
                <ShowMeClock action={{ type: "set", patch: { skew: 25, window: 1, elapsed: 7 } }}>Show me: a phone 25 s fast</ShowMeClock>
                <ShowMeClock action={{ type: "set", patch: { skew: 75, window: 1, elapsed: 7 } }}>Show me: a phone 75 s fast</ShowMeClock>
                <ShowMeClock action={{ type: "set", patch: { skew: 75, window: 2, elapsed: 7 } }}>Show me: widening to ±2</ShowMeClock>
              </Row>
              <p>
                Two more rules turn a bare comparison into something safe. A code must be <strong>single-use</strong>: store the last accepted
                step per account and reject any code from that step or earlier. And attempts must be <strong>rate-limited</strong>, because
                10⁶ possibilities are easy to brute-force without a lockout.
              </p>
              <Row>
                <ShowMeClock action={{ type: "set", patch: { skew: 0, window: 1, used: true } }}>Show me: submitting a code twice</ShowMeClock>
              </Row>
              <CodeBlock language="kotlin" caption="The server's check" code={VERIFY_CODE} />
            </Section>

            <Section id="phishing" title="Why TOTP is not phishing-resistant">
              <p>
                A TOTP code is just a string of digits, exactly like a password. A phishing site can ask for it and{" "}
                <strong>relay it to the real site</strong> within its validity window. In practice a reverse-proxy toolkit such as Evilginx
                sits between you and the real site, forwards your password and code, and then steals the resulting session cookie, so even
                the login that follows is hijacked. Passkeys are immune: the browser binds the signature to the real origin, so a phishing
                site can never obtain a usable one, whereas a TOTP code carries no such binding.
              </p>
              <RelaySim />
              <p>
                There is also a <strong>breach-blast-radius</strong> difference. The secret is symmetric and must be stored in a form the
                server can use (encrypted at rest at best, never hashed), so if the secret database leaks, an attacker can generate valid codes
                for every affected account indefinitely. A passkey server only stores a public key, which is useless for producing a signature
                even if leaked. See{" "}
                <Link href="/concepts/passkeys/" className={link}>
                  passkeys
                </Link>{" "}
                for the mechanism that closes both gaps.
              </p>
            </Section>

            <Section id="still-worth-it" title="Why it is still worth using">
              <p>
                TOTP sits in a useful middle tier: far better than SMS-based codes (no carrier in the loop, so it is immune to SIM-swap
                attacks and cellular interception, and it works fully offline), even though it is weaker than passkeys against real-time
                phishing.
              </p>
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide: SMS, TOTP or passkey?">
          <DecisionTable options={SECOND_FACTOR_OPTIONS} rows={SECOND_FACTOR_ROWS} />
          <p className="max-w-3xl">
            TOTP is the sensible default second factor while passkeys are not yet an option; keep SMS as a last-resort fallback only, and
            prefer passkeys wherever the user’s devices allow.
          </p>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <PitfallList items={PITFALLS} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <Link href="/concepts/authentication/" className={link}>
                    Authentication
                  </Link>
                  : where TOTP sits in the timeline from passwords to passkeys, and what replaced it.
                </>,
                <>
                  <Link href="/concepts/passkeys/" className={link}>
                    Passkeys
                  </Link>
                  : the asymmetric alternative, with no shared secret to leak or relay.
                </>,
                <>
                  <Link href="/concepts/rate-limiters/" className={link}>
                    Rate limiters
                  </Link>
                  : the lockout that makes a 6-digit code safe against guessing.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </ClockProvider>
    </ConceptPage>
  );
}
