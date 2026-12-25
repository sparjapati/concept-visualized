import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CheckMatrix } from "@/components/concept/check-matrix";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { TermList } from "@/components/concept/term-list";
import { MfaSim } from "@/components/sims/mfa/mfa-sim";
import { MfaProvider, ShowMeMfa } from "@/components/sims/mfa/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { Attack, Method, RecoveryPath } from "@/lib/sim/mfa";
import {
  AAL_ROWS,
  ATM_ANALOGY,
  DECIDE_OPTIONS,
  DECIDE_ROWS,
  FACTOR_TERMS,
  MATRIX_OPTIONS,
  MATRIX_ROWS,
  METHOD_ROWS,
  PITFALLS,
  STEP_UP_CODE,
  TAKEAWAYS,
  TERMS_2FA,
  WEBAUTHN_OPTIONS,
} from "./content";

const SLUG = "mfa";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({
  method,
  attack,
  recovery = "helpdesk",
  children,
}: {
  method: Method;
  attack: Attack;
  recovery?: RecoveryPath;
  children: React.ReactNode;
}) {
  return <ShowMeMfa action={{ type: "setVariant", variant: { method, attack, recovery }, play: true }}>{children}</ShowMeMfa>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function MfaPage() {
  return (
    <ConceptPage slug={SLUG}>
      <MfaProvider>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <MfaSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="problem" title="What a password alone can’t do">
              <p>
                A password is one string, and whoever presents it is treated as you. Nothing ties it to your device, your person or the site it
                was meant for, which is why it fails in four ordinary ways:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Reuse and credential stuffing:</strong> one site’s breach publishes email and password pairs, and bots try them on
                    every other site.
                  </>,
                  <>
                    <strong>Phishing:</strong> a lookalike page asks for the password and you type it, because nothing in the password says
                    which site it belongs to.
                  </>,
                  <>
                    <strong>Breaches of the site itself:</strong> even hashed, a stolen password table can be cracked offline for weak
                    passwords.
                  </>,
                  <>
                    <strong>Guessing and spraying:</strong> a few common passwords tried against many accounts.
                  </>,
                ]}
              />
              <p>
                A <strong>second factor</strong> makes the attacker steal a second, different kind of thing: a leaked list or a guess no longer
                suffices on its own. CISA calls MFA an essential practice for exactly this reason. It also costs something: friction at every
                login, users locked out when a phone is lost, support time for resets, per-message fees for SMS, and a new door to defend,{" "}
                <a href="#design" className={link}>
                  account recovery
                </a>
                .
              </p>
              <Row>
                <Show method="password" attack="leak">
                  Show me: a leaked password, no second factor
                </Show>
                <Show method="totp" attack="leak">
                  Show me: the same leak against TOTP
                </Show>
              </Row>
            </Section>

            <Section id="factors" title="Factors: know, have, are">
              <TermList items={FACTOR_TERMS} />
              <Analogy items={ATM_ANALOGY} />
              <SubHeading>2FA, MFA and two-step verification</SubHeading>
              <TermList items={TERMS_2FA} />
              <Callout tone="side">
                <strong>Is an emailed code “something you have”?</strong> Only if getting into the inbox needs more than the password you just
                typed. If the inbox uses the same password (or a reused one), whoever phished or bought the password reads the code too: one
                factor, counted twice. If the inbox has its own phishing-resistant MFA, the code proves control of that separately protected
                account, which is closer to a real second factor, though NIST still rules email out as an authenticator because mail can be
                intercepted or rerouted.
              </Callout>
              <Row>
                <Show method="email" attack="leak">
                  Show me: an emailed code behind the same password
                </Show>
              </Row>
            </Section>

            <Section id="methods" title="The methods, side by side">
              <p>
                NIST SP 800-63B-4 (final, 2025) is the reference used here; section numbers are given in each row. The two that matter
                most in depth have their own pages:{" "}
                <Link href="/concepts/totp/" className={link}>
                  TOTP
                </Link>{" "}
                (how the six digits are computed) and{" "}
                <Link href="/concepts/passkeys/" className={link}>
                  passkeys
                </Link>{" "}
                (how a WebAuthn signature is bound to the site).
              </p>
              <DataTable columns={["Method", "How it works", "Phishing resistance and NIST status"]} rows={METHOD_ROWS} />
              <p>
                <strong>Biometrics are a local unlock, not a remote factor.</strong> When Face ID unlocks a passkey, the face never leaves the
                phone; it just lets the device use its key, and the server sees only the signature plus a “user verified” flag. Sending a face
                or fingerprint to a server to compare is a different and weaker design: a biometric is not a secret, and a leaked template
                cannot be changed like a password.
              </p>
            </Section>

            <Section id="attacks" title="Attacks, and which methods stop them">
              <p>
                The sim pits a login against one attack at a time. Each factor’s fate follows from how it works: typed values can be relayed,
                SMS follows the phone number, anything on the phone follows the phone, and only origin-bound factors check which site is asking.
              </p>

              <SubHeading>Real-time phishing proxy (adversary-in-the-middle)</SubHeading>
              <p>
                Tools such as Evilginx sit between you and the real site, relaying the genuine login page. You type the password and the code;
                the proxy uses them at once and keeps the <strong>session cookie</strong> the real site returns. Microsoft reported in July 2022
                that one such campaign had targeted over 10,000 organisations since September 2021. In the 2022 “0ktapus” campaign, texts sent
                employees of over a hundred companies to fake Okta pages that forwarded credentials and codes to the attackers; Cloudflare,
                targeted the same way, was not breached because its staff use FIDO2 keys, which, in its words, “implement origin binding”.
              </p>
              <Row>
                <Show method="totp" attack="aitm">
                  Show me: proxy vs TOTP
                </Show>
                <Show method="pushNumber" attack="aitm">
                  Show me: proxy vs number matching
                </Show>
                <Show method="securityKey" attack="aitm">
                  Show me: proxy vs a security key
                </Show>
              </Row>

              <SubHeading>SIM swap</SubHeading>
              <p>
                The attacker convinces the carrier to move your number to their SIM. CISA’s phishing-resistant MFA fact sheet (October 2022) ranks SMS
                and voice last, open to phishing, SS7 interception and SIM swaps. Codes then arrive on the attacker’s phone. TOTP, push and keys are untouched: they live in an app or a device, not in
                the number.
              </p>
              <Row>
                <Show method="sms" attack="simSwap">
                  Show me: SIM swap vs SMS
                </Show>
                <Show method="totp" attack="simSwap">
                  Show me: SIM swap vs TOTP
                </Show>
              </Row>

              <SubHeading>Push fatigue (MFA bombing)</SubHeading>
              <p>
                With the password in hand, the attacker logs in again and again until an approve-only prompt gets a tap. Uber’s September 2022
                update describes exactly this: repeated two-factor approval requests to a contractor, who eventually accepted one. Number
                matching breaks it, because the number to type is shown only on the attacker’s screen; it does not stop the attacker phoning you
                and asking for that number, which is social engineering rather than fatigue.
              </p>
              <Row>
                <Show method="push" attack="pushBombing">
                  Show me: fatigue vs approve-only
                </Show>
                <Show method="pushNumber" attack="pushBombing">
                  Show me: fatigue vs number matching
                </Show>
              </Row>

              <SubHeading>Stolen unlocked phone</SubHeading>
              <p>
                When the password is known and every second factor lives on the phone, the phone is the account. A security key on your keyring
                is not in the thief’s hand, and a passkey asks for your face, fingerprint or device PIN on each use.
              </p>
              <Row>
                <Show method="sms" attack="stolenPhone">
                  Show me: stolen phone vs SMS
                </Show>
                <Show method="passkey" attack="stolenPhone">
                  Show me: stolen phone vs a passkey
                </Show>
              </Row>

              <SubHeading>Session cookie stolen after login</SubHeading>
              <p>
                MFA guards the login; what follows is a session cookie, and whoever holds it is logged in. In January 2023 CircleCI reported that
                malware on an engineer’s laptop stole a “2FA-backed SSO session”. No factor, however strong, is asked for again, so the defences
                sit elsewhere: short sessions, step-up for risky actions and device-bound session credentials (which NIST mentions as emerging).
              </p>
              <Row>
                <Show method="passkey" attack="cookieTheft">
                  Show me: cookie theft vs a passkey login
                </Show>
              </Row>

              <SubHeading>Account recovery abuse</SubHeading>
              <p>
                Why phish a passkey when the “lost my phone” path asks for less? CISA’s advisory on Scattered Spider (November 2023, updated July
                2025) describes the group posing as employees to get helpdesk staff to move MFA to a device they control, and registering their
                own MFA tokens.
              </p>
              <Row>
                <Show method="passkey" attack="recovery" recovery="helpdesk">
                  Show me: passkey login, helpdesk reset
                </Show>
                <Show method="passkey" attack="recovery" recovery="codes">
                  Show me: saved recovery codes
                </Show>
              </Row>

              <Callout emphasis>
                Two phishable factors are still phishable; origin-bound factors stop the proxy; a stolen cookie skips every factor; recovery is
                only as strong as its weakest path.
              </Callout>
            </Section>
          </div>
        </div>

        <Section id="matrix" title="Every method against every attack">
          <p className="max-w-3xl">
            The same model as the sim, run for all 56 pairs: a tick means the attacker was stopped. Read down a column to see a method’s weak
            spots, across a row to see what stops an attack.
          </p>
          <CheckMatrix criterion="Attack" options={MATRIX_OPTIONS} rows={MATRIX_ROWS} />
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="design" title="The design around the factors">
            <SubHeading>Recovery codes and account recovery</SubHeading>
            <p>
              NIST treats recovery as its own process (§4.2). Saved recovery codes carry at least 64 random bits, are stored hashed, are
              throttled, and are single-use, with a new one issued after each use (§4.2.1.1). An account that can reach AAL2 recovers only with
              two recovery codes obtained by different methods, one code plus a factor still bound to the account, or repeated identity
              proofing (§4.2.2.2), and every recovery sends a notification (§4.2.3). A helpdesk is an allowed extra method only on a documented
              risk analysis (§4.2.1), which is exactly where social engineers aim.
            </p>

            <SubHeading>“Remember this device”</SubHeading>
            <p>
              A long-lived cookie that skips the second factor is convenient, but it is a bearer token: steal it and you skip MFA. NIST says
              cookies and “remember my browser” features must not replace authentication, with one exception: at AAL2, after an inactivity
              timeout but within the overall limit, a password or biometric plus the session secret may resume the session (§5.1, §2.2.3).
            </p>

            <SubHeading>Step-up authentication</SubHeading>
            <p>
              A session inherits the strength of the login that created it, never more (§5.1). Risky actions (changing the email, adding a
              payee, adding a factor) should ask again: recently, and with a factor strong enough for that action. This also limits a stolen
              cookie to the low-risk actions.
            </p>
            <CodeBlock language="kotlin" caption="A server-side step-up check (illustrative types)" code={STEP_UP_CODE} />
            <CodeBlock
              language="json"
              caption="Fragment: the publicKey options a server sends for a passkey step-up, in WebAuthn’s JSON form. userVerification “required” makes the device check face, fingerprint or PIN, so the response counts as multi-factor."
              code={WEBAUTHN_OPTIONS}
            />

            <SubHeading>Number matching</SubHeading>
            <p>
              NIST now requires an out-of-band approval to move a secret from the login screen to the device (§3.1.3.1); a plain Approve button
              no longer qualifies, and choosing from a short list of numbers is not enough (§3.1.3). Microsoft turned number matching on for all
              Authenticator push notifications from 8 May 2023, with no opt-out. It defeats fatigue, not phishing: a proxy simply shows you the
              real number.
            </p>

            <SubHeading>Rate limiting and lockout</SubHeading>
            <p>
              A 6-digit code has a million values, so guesses must be limited: no more than 100 consecutive failures per authenticator before it
              is disabled (§3.2.2), with delays, bot checks or risk signals to stop attackers locking real users out. Sending a new code must not
              reset the count (§3.1.3.2), and services sending push prompts should cap how many they send since the last successful login.
            </p>

            <SubHeading>Enrolment, including during a takeover</SubHeading>
            <p>
              The moment after an attacker gets in is when they add their own phone or key, so a lost password becomes permanent access. NIST
              requires adding any authenticator to need authentication at the account’s highest available level (or the new one’s, if lower),
              and a notification through a channel independent of that session (§4.1.2.1). It also says services should encourage two
              authenticators per person, so losing one is not a recovery event.
            </p>

            <SubHeading>Assurance levels (NIST AAL1 to AAL3)</SubHeading>
            <DataTable columns={["Level", "What it requires", "Phishing resistance", "Reauthentication"]} rows={AAL_ROWS} />
          </Section>
        </div>

        <Section id="how-to-decide" title="How to decide which factors to offer or require">
          <DecisionTable options={DECIDE_OPTIONS} rows={DECIDE_ROWS} />
          <p className="max-w-3xl">
            Most products mix the columns: offer passkeys to everyone, require MFA where money or data moves, and require phishing-resistant
            factors for staff and admins. CISA suggests starting phishing-resistant rollouts with helpdesk staff and IT administrators.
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
                  : the timeline from Basic auth to passkeys, and where sessions, JWTs and OAuth fit.
                </>,
                <>
                  <Link href="/concepts/totp/" className={link}>
                    TOTP
                  </Link>
                  : how an authenticator code is computed and checked, and its own SMS, TOTP or passkey decision.
                </>,
                <>
                  <Link href="/concepts/passkeys/" className={link}>
                    Passkeys
                  </Link>
                  : the WebAuthn ceremony and the checks that make it phishing-resistant.
                </>,
                <>
                  <Link href="/concepts/rate-limiters/" className={link}>
                    Rate limiters
                  </Link>
                  : the algorithms behind throttling login and code attempts.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </MfaProvider>
    </ConceptPage>
  );
}
