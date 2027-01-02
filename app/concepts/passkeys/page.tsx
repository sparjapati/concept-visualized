import type { Metadata } from "next";
import Link from "@/components/navigation-link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { PitfallList } from "@/components/concept/pitfall-list";
import { Section } from "@/components/concept/section";
import { Takeaways } from "@/components/concept/takeaways";
import { PasskeySim } from "@/components/sims/passkeys/passkey-sim";
import { PasskeyProvider, ShowMePasskey } from "@/components/sims/passkeys/store";
import { StickySim } from "@/components/viz/sticky-sim";
import type { Attack, Ceremony } from "@/lib/sim/passkeys";
import { conceptMetadata } from "@/lib/metadata";
import { CHECKS, KEYCHAIN_ANALOGY, PITFALLS, SYNC_OPTIONS, SYNC_ROWS, TAKEAWAYS, VERIFY_CODE } from "./content";

const SLUG = "passkeys";

export const metadata: Metadata = conceptMetadata(SLUG);

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ ceremony, attack, children }: { ceremony: Ceremony; attack: Attack; children: React.ReactNode }) {
  return (
    <ShowMePasskey action={{ type: "setVariant", variant: { ceremony, attack }, play: true }}>{children}</ShowMePasskey>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function PasskeysPage() {
  return (
    <ConceptPage slug={SLUG}>
      <PasskeyProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">“The only secure password is the one you can’t remember.”</p>
          <p className="mt-2 text-sm italic text-pretty">
            Troy Hunt. Passkeys take that to its conclusion: there is no password at all.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <PasskeySim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="problem" title="What problem they solve">
              <p>
                Passwords have a structural flaw: they are a <strong>shared secret</strong>. The same string has to exist in your head and on
                the server, and that string alone is the whole proof of identity. That one fact opens several attacks at once (the{" "}
                <Link href="/concepts/authentication/" className={link}>
                  authentication
                </Link>{" "}
                page traces how each fix tried to shrink it):
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Phishing:</strong> a password is just a string and carries no hint of which site it was meant for, so you can be
                    tricked into typing it into a fake one.
                  </>,
                  <>
                    <strong>Credential reuse:</strong> one site’s breach lets attackers try the same password everywhere else (credential
                    stuffing).
                  </>,
                  <>
                    <strong>Server breaches:</strong> even hashed, a stolen password database is a target for offline cracking.
                  </>,
                  <>
                    <strong>Guessing:</strong> a fixed secret can simply be guessed or tried repeatedly.
                  </>,
                  <>
                    <strong>Weak second factors:</strong> an SMS code, or an authenticator app’s code (see{" "}
                    <Link href="/concepts/totp/" className={link}>
                      TOTP
                    </Link>
                    ), can be relayed by a fake site in real time, and SMS also falls to SIM-swaps.
                  </>,
                ]}
              />
              <Callout emphasis>Passkeys remove the shared secret, so there is nothing to phish, reuse, leak from a breach or brute-force.</Callout>
            </Section>

            <Section id="how-it-works" title="How they work: a key pair, not a secret">
              <p>
                Instead of a shared secret, a passkey is a <strong>key pair</strong> (WebAuthn / FIDO2). The <strong>private key</strong> never
                leaves your device, usually generated inside a hardware-backed secure enclave. The <strong>public key</strong> goes to the
                website. Logging in means proving you hold the private key by signing a server-issued challenge; the private key itself is
                never transmitted.
              </p>
              <Analogy items={KEYCHAIN_ANALOGY} />
            </Section>

            <Section id="registration" title="Registration: creating a passkey">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>1. Challenge.</strong> The site (the “relying party”) sends the browser a random challenge plus its own identity,
                    the <strong>rpId</strong> (its domain, such as <code>realbank.com</code>).
                  </>,
                  <>
                    <strong>2. Browser check.</strong> The browser confirms the page’s origin may use that rpId (its own domain or a parent of
                    it), then calls the WebAuthn API, which hands off to an authenticator: the secure enclave (Face ID, Touch ID, Windows
                    Hello) or an external key.
                  </>,
                  <>
                    <strong>3. New key pair.</strong> After a local unlock, the authenticator generates a brand-new key pair for this rpId and
                    account and returns the public key and a credential ID. The browser adds <code>clientDataJSON</code>: the challenge and
                    the real origin, written by the browser.
                  </>,
                  <>
                    <strong>4. Server stores the public key.</strong> It checks the challenge, origin, rpId hash and user verification, then
                    stores the key against the account. Nothing secret crossed the network, and a public key is safe in plaintext: it verifies
                    signatures but cannot make them. Most sites ask for no <em>attestation</em>, so the server does not learn what kind of
                    authenticator made the key.
                  </>,
                ]}
              />
              <Row>
                <Show ceremony="register" attack="none">
                  Show me: registering
                </Show>
                <Show ceremony="register" attack="replay">
                  Show me: replaying a registration
                </Show>
              </Row>
            </Section>

            <Section id="login" title="Login: signing a fresh challenge">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>1.</strong> The server sends a fresh random challenge.
                  </>,
                  <>
                    <strong>2.</strong> The browser asks the OS for a passkey matching this exact domain; the OS prompts you to unlock it
                    locally with a fingerprint, face or PIN. The unlock never leaves the device.
                  </>,
                  <>
                    <strong>3.</strong> The authenticator signs the <strong>authenticator data</strong> (an rpId hash, flags saying the user
                    was present and verified, and a sign counter) followed by the hash of <code>clientDataJSON</code> (the challenge and the
                    origin).
                  </>,
                  <>
                    <strong>4.</strong> The server runs its checks and, if all pass, the login is accepted.
                  </>,
                ]}
              />
              <DataTable columns={["Server check", "What it stops", "Who writes the value"]} rows={CHECKS} />
              <CodeBlock language="kotlin" caption="The server's side of a login" code={VERIFY_CODE} />
              <p>
                When the passkey lives on a phone and you log in on a laptop, the browser uses the <strong>hybrid</strong> transport: a QR
                code plus a Bluetooth proximity check, so a remote phisher cannot relay the prompt to someone who is not physically near the
                screen.
              </p>
              <Row>
                <Show ceremony="login" attack="none">
                  Show me: a normal login
                </Show>
                <Show ceremony="login" attack="replay">
                  Show me: replaying a recorded login
                </Show>
                <Show ceremony="login" attack="breach">
                  Show me: a stolen server database
                </Show>
              </Row>
            </Section>

            <Section id="phishing" title="Why this resists phishing specifically">
              <p>
                The browser, not the website’s own code, fills the true origin into the data being signed, and the OS’s passkey lookup is itself
                scoped to that origin. A fake site at <code>realbank-login.com</code> mimicking <code>realbank.com</code> cannot even get the
                browser to offer your <code>realbank.com</code> passkey: the mechanism that finds “which key applies here” is bound to the real
                domain, not to anything the page can influence. That is a structural difference from a password, which you can always be tricked
                into typing anywhere.
              </p>
              <p>
                It also fails a second time on the server. Even if a signature for the wrong site existed, the real server would reject it: the
                signed data contains the origin and the rpId hash, and the server compares both with its own.
              </p>
              <Row>
                <Show ceremony="login" attack="phish">
                  Show me: phishing a login
                </Show>
                <Show ceremony="register" attack="phish">
                  Show me: phishing a registration
                </Show>
                <Show ceremony="login" attack="locked">
                  Show me: a stolen, locked phone
                </Show>
              </Row>
            </Section>

            <Section id="not-stopped" title="What passkeys do not stop">
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Malware or a stolen session after login.</strong> The passkey protects the ceremony, not the session cookie that
                    follows; an infostealer that lifts the cookie needs no passkey. Short-lived or device-bound sessions are the next layer.
                  </>,
                  <>
                    <strong>A weak recovery path.</strong> If “I lost my device” falls back to an emailed link or an SMS code, that fallback is
                    now the weakest link.
                  </>,
                  <>
                    <strong>A cloned or extracted private key</strong> (a software authenticator, a compromised sync account). The sign counter
                    can reveal a copy that lags the original, but only where the authenticator reports one, and it cannot catch a copy that
                    signs ahead.
                  </>,
                ]}
              />
              <Row>
                <Show ceremony="login" attack="session">
                  Show me: a stolen session cookie
                </Show>
                <Show ceremony="login" attack="clone">
                  Show me: a cloned key
                </Show>
              </Row>
            </Section>

            <Section id="synced" title="Synced vs. device-bound passkeys">
              <p>
                A hardware security key keeps the private key on one physical chip for ever: the most secure option, but losing it means losing
                that credential unless a backup authenticator is registered too. Most consumer passkeys are <strong>synced</strong>: encrypted
                and synced across your own devices through your platform account (iCloud Keychain, Google Password Manager), so losing one device
                does not lock you out, while the sync itself stays end-to-end encrypted so even the cloud provider cannot read the key.
              </p>
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide: synced or device-bound?">
          <DecisionTable options={SYNC_OPTIONS} rows={SYNC_ROWS} />
          <p className="max-w-3xl">
            Most consumer sites should accept synced passkeys; reserve device-bound keys, with a backup key registered, for high-assurance
            accounts.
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
                  : the full timeline from Basic auth to passkeys, and where sessions, JWTs and OAuth fit.
                </>,
                <>
                  <Link href="/concepts/totp/" className={link}>
                    TOTP
                  </Link>
                  : the shared-secret second factor passkeys replace, and why it can be relayed.
                </>,
                <>
                  <Link href="/concepts/http-headers/" className={link}>
                    HTTP headers
                  </Link>
                  : where the session cookie that follows a passkey login lives, and what protects it.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </PasskeyProvider>
    </ConceptPage>
  );
}
