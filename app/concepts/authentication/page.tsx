import type { Metadata } from "next";
import Link from "next/link";
import { Analogy } from "@/components/concept/analogy";
import { BulletList } from "@/components/concept/bullet-list";
import { Callout } from "@/components/concept/callout";
import { CodeBlock } from "@/components/concept/code-block";
import { ConceptPage } from "@/components/concept/concept-page";
import { DataTable } from "@/components/concept/data-table";
import { DecisionTable } from "@/components/concept/decision-table";
import { Section } from "@/components/concept/section";
import { SubHeading } from "@/components/concept/sub-heading";
import { Takeaways } from "@/components/concept/takeaways";
import { AttackSim } from "@/components/sims/auth/attack-sim";
import { RevocationWindow } from "@/components/sims/auth/revocation-window";
import { AttackProvider, ShowMeAttack } from "@/components/sims/auth/store";
import { StickySim } from "@/components/viz/sticky-sim";
import { getConcept } from "@/lib/concepts";
import type { Attack, Mechanism } from "@/lib/sim/auth";
import {
  BASIC_REQUEST,
  BEARER_REQUEST,
  CLIENT_CREDENTIALS,
  CLOAKROOM_ANALOGY,
  FACTORS,
  HMAC_CODE,
  LOCK_ANALOGY,
  MISTAKES,
  PASSPORT_ANALOGY,
  SERVICE_CREDENTIALS,
  SESSION_OPTIONS,
  SESSION_ROWS,
  SESSION_VS_JWT_CODE,
  SSO_OPTIONS,
  SSO_ROWS,
  TAKEAWAYS,
  TOKEN_KINDS,
  VALET_ANALOGY,
  WEAKNESSES,
  WRISTBAND_ANALOGY,
} from "./content";

const SLUG = "authentication";
const concept = getConcept(SLUG);

export const metadata: Metadata = {
  title: concept.title,
  description: concept.tagline,
};

const link = "underline underline-offset-4 hover:text-flow-primary";

function Show({ mechanism, attack, children }: { mechanism: Mechanism; attack: Attack; children: React.ReactNode }) {
  return <ShowMeAttack action={{ type: "set", mechanism, attack }}>{children}</ShowMeAttack>;
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

export default function AuthenticationPage() {
  return (
    <ConceptPage slug={SLUG}>
      <AttackProvider>
        <blockquote className="max-w-2xl border-l-2 pl-4 text-muted-foreground">
          <p className="text-pretty">
            “Every authentication mechanism is an answer to one question: how do I prove who I am without handing over something that can
            be stolen and reused?”
          </p>
          <p className="mt-2 text-sm italic text-pretty">
            The history of auth is the history of shrinking what a thief gets: from the password itself, to a session ID, to a
            short-lived token, to a signature worthless anywhere but the one site it was made for.
          </p>
        </blockquote>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <div className="lg:order-2">
            <StickySim>
              <AttackSim />
            </StickySim>
          </div>

          <div className="space-y-14 lg:order-1">
            <Section id="one-thing" title="The one thing they all do">
              <p>
                <strong>Authentication</strong> answers “who are you?”; <strong>authorization</strong> answers “what may you do?”. They’re
                constantly confused because one protocol often carries both: OAuth 2.0 is an authorization protocol the industry spent a
                decade misusing for login, which is why OIDC had to be invented.
              </p>
              <p>Every mechanism presents a credential, and the whole history is driven by three weaknesses of whichever credential was current:</p>
              <DataTable columns={["Weakness", "The question it raises", "What it eventually forced"]} rows={WEAKNESSES} />
              <p>The sim attacks six ways of logging in four ways. Watch which weakness each attack exploits.</p>
              <Row>
                <Show mechanism="basic" attack="intercept">
                  Show me: sniffing Basic auth
                </Show>
                <Show mechanism="passkey" attack="phish">
                  Show me: phishing a passkey
                </Show>
              </Row>
            </Section>

            <Section id="passwords" title="Passwords on the wire: Basic and Digest">
              <p>
                <strong>HTTP Basic auth</strong> (1996) sends <code>base64(user:password)</code> on <strong>every request</strong>. Base64
                is encoding, not encryption: the password in plain text for anyone on the path, hundreds of times a session. It survives
                for internal tools behind TLS, where simplicity wins.
              </p>
              <CodeBlock language="http" code={BASIC_REQUEST} />
              <p>
                <strong>Digest auth</strong> (1997) sent <code>MD5(password + server nonce + request)</code> instead: the first mainstream
                “prove you know the secret without sending it”. It fixed replay but not sharing (the server still stores the password),
                and MD5 is long dead; the idea resurfaces in HMAC signing.
              </p>
            </Section>

            <Section id="sessions" title="Form login and server-side sessions">
              <p>
                The default for two decades, and still right for a classic web app: POST the password <strong>once</strong>, the server
                stores a session record (memory, Redis, a database) and returns a random session ID in a cookie, and every later request
                carries only the cookie.
              </p>
              <Analogy items={CLOAKROOM_ANALOGY} />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Scaling:</strong> the session lives on one server, so you need sticky sessions or a shared store.
                  </>,
                  <>
                    <strong>CSRF:</strong> the browser attaches the cookie automatically, even to a request forged by another site.
                    Mitigated by <code>SameSite</code> cookies and CSRF tokens.
                  </>,
                  <>
                    <strong>Non-browser clients and third parties</strong> don’t fit a cookie scoped to one domain, which the next two steps
                    solve.
                  </>,
                ]}
              />
              <Row>
                <Show mechanism="session" attack="revoke">
                  Show me: logging out a session
                </Show>
              </Row>
            </Section>

            <Section id="tokens" title="Tokens: opaque, then JWTs">
              <p>The credential moves out of the cookie jar into a header the client controls:</p>
              <CodeBlock language="http" code={BEARER_REQUEST} />
              <DataTable columns={["", "Opaque token", "JWT (self-contained)"]} rows={TOKEN_KINDS} />
              <Analogy items={WRISTBAND_ANALOGY} />
              <p>
                That’s the trade everyone argues about: no session lookup, paid for with <strong>no revocation</strong>. The standard patch
                is a <strong>short-lived access token</strong> (5–15 minutes) plus a <strong>long-lived, revocable refresh token</strong>{" "}
                held server-side, which quietly brings the session store back, but only on the refresh path.
              </p>
              <CodeBlock language="kotlin" code={SESSION_VS_JWT_CODE} />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>A JWT isn’t encrypted.</strong> Anyone can read the payload; the signature only proves it wasn’t altered.
                  </>,
                  <>
                    <strong>
                      <code>alg: none</code> and algorithm confusion.
                    </strong>{" "}
                    Early libraries trusted the token’s own header to say how to verify it. Pin the expected algorithm on the server.
                  </>,
                ]}
              />
              <RevocationWindow />
              <Row>
                <Show mechanism="jwt" attack="revoke">
                  Show me: logging out a 1-day JWT
                </Show>
                <Show mechanism="jwt-refresh" attack="intercept">
                  Show me: a stolen 15-minute token
                </Show>
              </Row>
            </Section>

            <Section id="oauth" title="Delegation: OAuth, then OIDC">
              <p>
                OAuth exists for a problem that <strong>isn’t login</strong>: how does a photo-printing site fetch your photos without your
                password? It splits the parties (you, the client, the authorization server, the API), you log in to the authorization
                server directly, and the client gets a <strong>scoped, expiring access token</strong>.
              </p>
              <Analogy items={VALET_ANALOGY} />
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>OAuth 1.0</strong> signed every request; 2.0 dropped signing and leaned on TLS, trading rigour for ubiquity.
                  </>,
                  <>
                    <strong>The implicit grant</strong> returned tokens in the URL fragment, leaking them into history and logs; it’s now
                    discouraged by the OAuth security best practice (RFC 9700).
                  </>,
                  <>
                    <strong>PKCE</strong> replaced it: the client sends a hash of a random verifier up front and must present the original
                    to redeem the code, so an intercepted code is useless. Now recommended for every client.
                  </>,
                  <>
                    <strong>The password grant</strong> recreated the anti-pattern OAuth was built to kill; RFC 9700 says not to use it,
                    and the OAuth 2.1 draft drops it.
                  </>,
                ]}
              />
              <Callout emphasis>The surviving default is authorization code + PKCE.</Callout>
              <p>
                OAuth returns access, not identity, and calling a <code>/me</code> endpoint with someone else’s token is replayable across
                apps. <strong>OpenID Connect</strong> adds an <strong>ID token</strong>: a JWT about the user, with an audience naming the
                app it was minted for. It’s behind every “Sign in with Google/Apple/Microsoft” button.
              </p>
              <Analogy items={PASSPORT_ANALOGY} />
              <p>
                In parallel, the enterprise lineage: <strong>Kerberos</strong> (1980s) introduced tickets from a central authority, still
                inside Active Directory; <strong>SAML 2.0</strong> (2005) carried it to the browser with XML assertions between an identity
                provider and the apps. SAML and OIDC solve the same problem in different eras’ technology.
              </p>
            </Section>

            <Section id="mfa" title="Second factors, and why most can be phished">
              <p>Everything so far relies on something you know, which a phisher can get you to type. Multi-factor adds something you have:</p>
              <DataTable columns={["Factor", "How it broke"]} rows={FACTORS} />
              <Row>
                <Show mechanism="totp" attack="phish">
                  Show me: phishing past TOTP
                </Show>
                <Show mechanism="totp" attack="breach">
                  Show me: a breach and TOTP seeds
                </Show>
              </Row>
            </Section>

            <Section id="passkeys" title="Passkeys: all three weaknesses fixed">
              <p>
                A passkey is a <strong>key pair</strong>: the private key never leaves your device (usually a hardware-backed enclave), and
                the site stores only the public key. WebAuthn does the rest:
              </p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Registration:</strong> the site sends a challenge; the authenticator (Face ID, Windows Hello, a security key)
                    creates a new key pair for this site and account, and the browser sends back the public key.
                  </>,
                  <>
                    <strong>Login:</strong> the site sends a fresh challenge; you unlock the key locally with a fingerprint, face or PIN;
                    the authenticator signs the challenge; the site verifies it with the stored public key.
                  </>,
                  <>
                    <strong>Why it resists phishing:</strong> the browser, not the page, writes the real origin into what gets signed, and
                    only offers passkeys for that origin. A lookalike domain can’t even ask for yours.
                  </>,
                  <>
                    <strong>Synced or device-bound:</strong> most consumer passkeys sync end-to-end encrypted across your devices (iCloud
                    Keychain, Google Password Manager); a hardware key keeps it on one chip, so register a backup.
                  </>,
                ]}
              />
              <Analogy items={LOCK_ANALOGY} />
              <Row>
                <Show mechanism="passkey" attack="breach">
                  Show me: breaching a passkey site
                </Show>
              </Row>
              <p>
                Next: <strong>sender-constrained tokens</strong> (DPoP, RFC 9449, and mTLS-bound tokens) make a stolen token useless
                without its private key; <strong>device-bound sessions</strong> do the same for cookies; and{" "}
                <strong>continuous, risk-based auth</strong> re-checks when the device, location or privileges change.
              </p>
            </Section>

            <Section id="services" title="How services authenticate to each other">
              <p>No human, no browser, no phishing, but secrets sit in config files, CI logs and images for years. The same three weaknesses, solved in the same order:</p>
              <BulletList
                spacing="relaxed"
                items={[
                  <>
                    <strong>Static API keys:</strong> one long string per caller, like a master key photocopied for every contractor.
                    Replayable, shared, long-lived and usually all-or-nothing, but trivial.
                  </>,
                  <>
                    <strong>HMAC request signing</strong> (AWS SigV4 style): sign the method, path, timestamp and body hash, and send the
                    signature, not the secret. Valid for one request for a few minutes; still symmetric.
                  </>,
                  <>
                    <strong>OAuth client credentials:</strong> the long-lived secret is used only at the token endpoint; everything else
                    sees a scoped token that expires in minutes.
                  </>,
                  <>
                    <strong>mTLS and workload identity:</strong> both sides present certificates, so the connection itself authenticates.
                    SPIFFE issues short-lived identities from what a workload is, not a pasted secret; a service mesh rotates them.
                  </>,
                  <>
                    <strong>Federated, zero-secret credentials:</strong> a workload exchanges a platform-signed OIDC token for short-lived
                    cloud credentials, as GitHub Actions does with AWS.
                  </>,
                ]}
              />
              <CodeBlock language="kotlin" caption="HMAC signing" code={HMAC_CODE} />
              <CodeBlock language="http" caption="Client credentials" code={CLIENT_CREDENTIALS} />
            </Section>
          </div>
        </div>

        <Section id="how-to-decide" title="How to decide">
          <SubHeading>Server-side sessions or stateless JWTs?</SubHeading>
          <DecisionTable options={SESSION_OPTIONS} rows={SESSION_ROWS} />
          <p className="max-w-3xl">
            The honest answer for most products is <strong>both</strong>: a revocable refresh credential on the server, and short-lived
            self-contained access tokens on the request path.
          </p>
          <SubHeading>OIDC or SAML for single sign-on?</SubHeading>
          <DecisionTable options={SSO_OPTIONS} rows={SSO_ROWS} />
          <SubHeading>Service to service: which credential?</SubHeading>
          <div className="max-w-3xl">
            <DataTable columns={["If…", "Use", "Real-life example"]} rows={SERVICE_CREDENTIALS} />
          </div>
        </Section>

        <div className="max-w-3xl space-y-14">
          <Section id="mistakes" title="Common mistakes">
            <BulletList spacing="relaxed" items={MISTAKES} />
          </Section>

          <Section id="connections" title="Where this connects">
            <BulletList
              spacing="relaxed"
              items={[
                <>
                  <Link href="/concepts/http-headers/" className={link}>
                    HTTP headers
                  </Link>
                  : where Authorization, Cookie and Set-Cookie sit, and why Authorization triggers a CORS preflight.
                </>,
                <>
                  <Link href="/concepts/forward-reverse-proxy-vpn/" className={link}>
                    Forward proxy, reverse proxy and VPN
                  </Link>
                  : identity-aware proxies, the Zero Trust replacement for “on the VPN means trusted”.
                </>,
                <>
                  <Link href="/concepts/rate-limiters/" className={link}>
                    Rate limiters
                  </Link>
                  : the defence against password guessing and credential stuffing at the login endpoint.
                </>,
              ]}
            />
          </Section>

          <Section id="key-takeaways" title="Key takeaways">
            <Takeaways items={TAKEAWAYS} />
          </Section>
        </div>
      </AttackProvider>
    </ConceptPage>
  );
}
