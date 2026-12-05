/** Text and data for the authentication page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DataTableRow } from "@/components/concept/data-table";
import type { DecisionRow } from "@/components/concept/decision-table";

const row = (key: string, ...cells: React.ReactNode[]): DataTableRow => ({ key, cells });

export const WEAKNESSES: DataTableRow[] = [
  row("replay", <strong key="s">Replayable</strong>, "Is the proof tied to this request?", "Digest auth, HMAC signing, DPoP"),
  row("shared", <strong key="s">Shared</strong>, "Does a server breach hand over every account?", "Asymmetric keys: passkeys, mTLS, signed JWTs"),
  row("unbound", <strong key="s">Unbound</strong>, "Does the proof know which site it was made for?", "WebAuthn origin binding: phishing resistance"),
];

export const BASIC_REQUEST = `GET /account HTTP/1.1
Host: example.com
Authorization: Basic YWxpY2U6aHVudGVyMg==`;

export const CLOAKROOM_ANALOGY: AnalogyItem[] = [
  { analogy: "you hand over your coat once", stands_for: "the password, presented a single time" },
  { analogy: "and get a numbered ticket", stands_for: "the session ID cookie" },
  { analogy: "all the real information sits in the cloakroom’s ledger", stands_for: "the server-side session store" },
  { analogy: "the attendant can strike your number out instantly", stands_for: "server-side revocation" },
  { analogy: "and the ticket tells a pickpocket nothing about you", stands_for: "an opaque identifier, no data inside" },
];

export const BEARER_REQUEST = `GET /api/orders HTTP/1.1
Host: api.example.com
Authorization: Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...`;

export const TOKEN_KINDS: DataTableRow[] = [
  row("what", "What it is", "A random string", "Base64url header.payload.signature"),
  row("validate", "To validate", "Look it up in the issuer’s store", "Verify the signature locally"),
  row("revoke", "Revocation", "Immediate: delete the row", "Hard: valid until it expires"),
  row("cost", "Network cost", "A lookup per request", "None"),
];

export const WRISTBAND_ANALOGY: AnalogyItem[] = [
  { analogy: "a festival wristband with your name and tier printed on it", stands_for: "a JWT’s claims" },
  { analogy: "and a tamper-evident seal", stands_for: "the signature" },
  { analogy: "any bartender can check the seal without calling the box office", stands_for: "local verification with the public key" },
  { analogy: "but if you’re thrown out, every bar keeps honouring it until it expires", stands_for: "no revocation without adding state back" },
  { analogy: "and the seal proves the festival issued it, not that it’s yours", stands_for: "a bearer token: whoever holds it is you" },
];

export const SESSION_VS_JWT_CODE = `// Session model: every request costs a lookup, but logout is instant.
fun authenticate(sessionId: String): User? =
    sessionStore.find(sessionId)?.takeIf { it.expiresAt > now() }?.user

// JWT model: no lookup at all, and no way to say "this one is cancelled".
fun authenticate(token: String): User? =
    Jwts.parser().verifyWith(issuerPublicKey).build()
        .parseSignedClaims(token).payload
        .let { User(id = it.subject, roles = it["roles"] as List<String>) }`;

export const VALET_ANALOGY: AnalogyItem[] = [
  { analogy: "you hand the parking attendant a valet key", stands_for: "an access token given to a third-party client" },
  { analogy: "it starts the engine but won’t open the boot or the glovebox", stands_for: "scopes" },
  { analogy: "and stops working at the end of the day", stands_for: "token expiry" },
  { analogy: "your real key never leaves your pocket", stands_for: "your password never reaches the client" },
  { analogy: "and the dealer can void the valet key without re-cutting yours", stands_for: "revocation without a password reset" },
];

export const PASSPORT_ANALOGY: AnalogyItem[] = [
  { analogy: "an access token is a visa: what you may do at this border", stands_for: "authorization" },
  { analogy: "an ID token is a passport: who you are, from an authority both sides trust", stands_for: "OIDC’s identity layer" },
  { analogy: "stamped with the country that requested it", stands_for: "the aud claim, so it can’t be reused elsewhere" },
];

export const FACTORS: DataTableRow[] = [
  row("sms", <strong key="s">SMS OTP</strong>, "SIM swaps, SS7 interception, carrier social engineering; deprecated for high-value accounts"),
  row("totp", <strong key="s">TOTP</strong>, "No carrier and works offline, but the code is still a string you can be tricked into typing: real-time relay phishing defeats it"),
  row("push", <strong key="s">Push approval</strong>, "Removed typing, introduced MFA fatigue: spam the prompt until someone taps approve. Patched with number matching"),
  row("webauthn", <strong key="s">Hardware key, passkey</strong>, "The first factor bound to the site’s origin"),
];

export const LOCK_ANALOGY: AnalogyItem[] = [
  { analogy: "a lock cut for one building’s door", stands_for: "a key pair created for one site and account" },
  { analogy: "the building keeps only the lock’s design", stands_for: "the server stores only the public key" },
  { analogy: "your key won’t fit the lookalike door next door", stands_for: "the browser binds the signature to the real origin" },
  { analogy: "the keychain only opens for your fingerprint", stands_for: "local unlock with a biometric or PIN, which never leaves the device" },
];

export const HMAC_CODE = `val canonical = "$method\\n$path\\n$timestamp\\n\${sha256(body)}"
val signature = hmacSha256(key = secret, data = canonical).toHex()
// Header: Authorization: HMAC-SHA256 Credential=<id>, Signature=<signature>`;

export const CLIENT_CREDENTIALS = `POST /oauth2/token HTTP/1.1
Host: auth.example.com
Content-Type: application/x-www-form-urlencoded

grant_type=client_credentials&client_id=billing-service&client_secret=s3cr3t&scope=orders.read`;

export const SESSIONS = "Lean sessions";
export const JWTS = "Lean JWTs";
export const SESSION_OPTIONS = [SESSIONS, JWTS];

export const SESSION_ROWS: DecisionRow[] = [
  {
    question: "Must “log out everywhere” be instant?",
    answers: { [SESSIONS]: "Yes: delete the record", [JWTS]: "A short window is tolerable" },
    examples: {
      [SESSIONS]: "A bank’s portal, where a fraud report must kill every live session now",
      [JWTS]: "A news site’s reading session; ten more minutes of a valid token hurts no one",
    },
  },
  {
    question: "Who validates the credential?",
    answers: { [SESSIONS]: "One app, or a few sharing a store", [JWTS]: "Many independent services" },
    examples: {
      [SESSIONS]: "A Spring Boot monolith with Spring Session and Redis",
      [JWTS]: "A payments service that must check a caller without calling the auth service each time",
    },
  },
  {
    question: "Is it a browser-only app?",
    answers: { [SESSIONS]: "Yes: HttpOnly cookies come free", [JWTS]: "No: mobile, SPA, CLI or third-party clients" },
    examples: { [SESSIONS]: "A server-rendered admin dashboard", [JWTS]: "A mobile banking app and a partner API on one backend" },
  },
  {
    question: "What’s the per-request latency budget?",
    answers: { [SESSIONS]: "A store lookup is fine", [JWTS]: "No network hop per request" },
    examples: { [SESSIONS]: "An internal HR tool at a few hundred requests a second", [JWTS]: "An ad-serving API at 50,000 requests a second" },
  },
  {
    question: "How large is the claim set?",
    answers: { [SESSIONS]: "Any size: it stays on the server", [JWTS]: "Small and stable" },
    examples: { [SESSIONS]: "A user with 200 fine-grained permissions", [JWTS]: "sub, roles and tenant: a few hundred bytes" },
  },
];

export const OIDC = "Lean OIDC";
export const SAML = "Lean SAML";
export const SSO_OPTIONS = [OIDC, SAML];

export const SSO_ROWS: DecisionRow[] = [
  {
    question: "Who are the users?",
    answers: { [OIDC]: "Consumers, or a modern workforce IdP", [SAML]: "An enterprise workforce behind an existing IdP" },
    examples: { [OIDC]: "A consumer app with “Sign in with Google”", [SAML]: "Selling to a bank that runs AD FS and won’t add a protocol for you" },
  },
  {
    question: "What are the clients?",
    answers: { [OIDC]: "Mobile apps, SPAs, APIs", [SAML]: "Browser web apps only" },
    examples: { [OIDC]: "A React app and an iOS app sharing one identity provider", [SAML]: "An internal HR tool used only from a corporate laptop’s browser" },
  },
  {
    question: "What does the buyer’s security team mandate?",
    answers: { [OIDC]: "Nothing in particular", [SAML]: "A checklist that literally says “SAML 2.0”" },
    examples: { [OIDC]: "A startup choosing Auth0, Cognito or Keycloak freely", [SAML]: "An enterprise deal where SAML support blocks the contract" },
  },
  {
    question: "Greenfield, or integrating with what exists?",
    answers: { [OIDC]: "Greenfield", [SAML]: "Integration" },
    examples: { [OIDC]: "A new consumer product, with no reason to write XML", [SAML]: "Onboarding a 50,000-employee customer whose IdP dates from 2009" },
  },
];

export const SERVICE_CREDENTIALS: DataTableRow[] = [
  row("key", "Public-ish API, low blast radius, must be trivial to adopt", <strong key="s">API key</strong>, "A weather API, where a leaked key costs rate-limit abuse"),
  row("hmac", "Untrusted path, and payload integrity matters", <strong key="s">HMAC signing</strong>, "Payment-gateway webhooks, where the receiver must prove the body wasn’t altered"),
  row("cc", "Many internal services needing scopes and expiry", <strong key="s">OAuth client credentials</strong>, "Each service getting orders.read-style scopes from Keycloak"),
  row("mtls", "Same trust domain, no app-level secrets wanted", <strong key="s">mTLS / SPIFFE</strong>, "Pod-to-pod calls in a Kubernetes cluster running Istio"),
  row("fed", "Crossing a platform boundary with no stored secret at all", <strong key="s">OIDC federation</strong>, "GitHub Actions assuming an AWS role with its OIDC token"),
];

export const MISTAKES = [
  <>
    <strong>Using OAuth 2.0 as a login protocol.</strong> An access token proves someone granted access, not who is there. Use OIDC and
    validate the ID token’s <code>aud</code>, <code>iss</code> and <code>exp</code>.
  </>,
  <>
    <strong>Putting secrets in a JWT.</strong> It’s signed, not encrypted: treat the payload as public text.
  </>,
  <>
    <strong>Trusting the JWT’s own alg header.</strong> Pin the algorithm and key on the server, or alg: none and RS256→HS256
    confusion let an attacker forge tokens.
  </>,
  <>
    <strong>Long-lived access tokens because revocation was hard.</strong> That widens the theft window; short expiry plus a revocable
    refresh token is the point.
  </>,
  <>
    <strong>Tokens in localStorage “because cookies have CSRF”.</strong> That trades CSRF for XSS token theft. Use HttpOnly, SameSite
    cookies, or keep the token in memory.
  </>,
  <>
    <strong>Treating MFA as binary.</strong> SMS codes and passkeys are both “MFA” and differ by orders of magnitude against phishing.
  </>,
  <>
    <strong>Rolling your own session or token format.</strong> Every mechanism here exists because an earlier homemade scheme broke in a
    way nobody noticed for years.
  </>,
];

export const TAKEAWAYS = [
  <>
    <strong>Authentication asks who you are; authorization asks what you may do.</strong> OAuth is authorization; OIDC adds identity.
  </>,
  <>
    <strong>Every step fixed one weakness of the credential before it:</strong> replayable, shared, or unbound to the site.
  </>,
  <>
    <strong>Sessions revoke instantly; JWTs verify without a lookup.</strong> Most products use both: a revocable refresh token and
    short-lived access tokens.
  </>,
  <>
    <strong>The surviving OAuth flow is authorization code + PKCE</strong>, for every kind of client.
  </>,
  <>
    <strong>Passkeys fix all three weaknesses at once:</strong> no shared secret, a fresh signature per login, and bound to the real
    origin, so phishing yields nothing.
  </>,
  <>
    <strong>Between services, the trend is the same:</strong> from static keys to short-lived, scoped, and finally secret-less
    workload identity.
  </>,
];
