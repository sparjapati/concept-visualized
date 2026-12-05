/**
 * Authentication, from passwords to passkeys: six ways of logging in, each attacked four ways. A
 * sniffed request, a server breach, a lookalike phishing site, and a theft followed by "log out
 * everywhere". For each pair, what the attacker ends up holding and for how long. Plus the window
 * a stolen token stays usable after logout, by access-token lifetime. Pure.
 */

export const MECHANISMS = ["basic", "session", "jwt", "jwt-refresh", "totp", "passkey"] as const;
export type Mechanism = (typeof MECHANISMS)[number];

export const ATTACKS = ["intercept", "breach", "phish", "revoke"] as const;
export type Attack = (typeof ATTACKS)[number];

/** safe: the attacker gets nothing usable. limited: something, but small or short-lived. owned: the account. */
export type Verdict = "safe" | "limited" | "owned";

export type Outcome = { gets: string; lasts: string; verdict: Verdict; why: string };

export type MechanismInfo = {
  /** What crosses the network on an ordinary request after login. */
  perRequest: string;
  /** What the server keeps that could be stolen. */
  serverKeeps: string;
};

export const MECHANISM_INFO: Record<Mechanism, MechanismInfo> = {
  basic: { perRequest: "the password, base64-encoded, on every request", serverKeeps: "password hashes" },
  session: { perRequest: "a random session ID in a cookie", serverKeeps: "password hashes and a session table" },
  jwt: { perRequest: "a signed token valid for a day", serverKeeps: "password hashes and the signing key" },
  "jwt-refresh": { perRequest: "a signed token valid for 15 minutes", serverKeeps: "password hashes, the signing key, revocable refresh tokens" },
  totp: { perRequest: "a session cookie (after password + 6-digit code)", serverKeeps: "password hashes and each user’s TOTP seed" },
  passkey: { perRequest: "a session cookie (after a signed challenge)", serverKeeps: "public keys only" },
};

const O = (gets: string, lasts: string, verdict: Verdict, why: string): Outcome => ({ gets, lasts, verdict, why });

const OUTCOMES: Record<Mechanism, Record<Attack, Outcome>> = {
  basic: {
    intercept: O("Your password", "Until you change it, on every site where you reused it", "owned", "Base64 is encoding, not encryption, and it’s sent on every request: hundreds of chances per session."),
    breach: O("Password hashes", "Weak and reused passwords crack offline", "limited", "Hashing slows cracking but doesn’t stop it for common passwords, which then work elsewhere too."),
    phish: O("Your password", "Until you change it", "owned", "A password is just a string; nothing in it knows which site it was meant for."),
    revoke: O("Your password", "Logging out does nothing: only a password change helps", "owned", "There’s no session to end. The password is the credential on every request."),
  },
  session: {
    intercept: O("A session ID", "Until it expires or you log out", "limited", "The password crossed the wire once, at login; a stolen cookie works as you, but not forever."),
    breach: O("Password hashes and live sessions", "Live sessions until they expire; weak passwords crack", "limited", "The session table is a list of bearer credentials; hashing passwords doesn’t protect it."),
    phish: O("Your password", "Until you change it", "owned", "You type the same password into the fake site; a real-time relay can grab the fresh session cookie too."),
    revoke: O("A session ID", "Dead the moment you log out", "safe", "Logout deletes the server-side record; the stolen ID now points at nothing."),
  },
  jwt: {
    intercept: O("A bearer token", "Until it expires, a day from now", "owned", "Anyone holding it is you, and every service accepts it without calling anyone."),
    breach: O("The signing key", "Until the key is rotated", "owned", "With the key, the attacker can mint a valid token for any user. Keep it in a KMS, not the database."),
    phish: O("Your password", "Until you change it", "owned", "Tokens don’t change the login step: the password is still phishable."),
    revoke: O("A bearer token", "Still valid for up to a day after logout", "owned", "Nothing was stored, so there’s nothing to delete. That’s the price of statelessness."),
  },
  "jwt-refresh": {
    intercept: O("An access token", "At most 15 minutes", "limited", "Short expiry shrinks the window; the long-lived refresh token is sent only to the auth server."),
    breach: O("The signing key, if it lives there", "Until it’s rotated", "limited", "Refresh tokens stored as hashes are useless; the signing key belongs in a KMS or HSM."),
    phish: O("Your password", "Until you change it", "owned", "Still a password at the front door."),
    revoke: O("An access token", "Up to 15 more minutes after logout", "limited", "Logout revokes the refresh token at once; the access token lives out its short life."),
  },
  totp: {
    intercept: O("A session ID (and one used 6-digit code)", "Until the session expires or you log out", "limited", "A TOTP code is good for about 30 seconds and only once; the session cookie is the real prize."),
    breach: O("Password hashes and every TOTP seed", "The second factor is gone for everyone", "owned", "TOTP is a shared secret too: the server stores the seed that generates your codes."),
    phish: O("Your password and a live code, relayed", "As long as the hijacked session lasts", "owned", "A real-time relay (Evilginx) forwards the code within its 30 seconds. TOTP isn’t phishing-resistant."),
    revoke: O("A session ID", "Dead the moment you log out", "safe", "Same server-side session as before: deleting it ends it."),
  },
  passkey: {
    intercept: O("A signature over one used challenge", "Worthless: it can’t be replayed", "safe", "Each login signs a fresh challenge. (The session cookie after login can still be stolen; that’s what device-bound sessions target.)"),
    breach: O("Public keys", "Nothing to use", "safe", "A public key verifies signatures but can’t make them. There’s no shared secret to steal."),
    phish: O("Nothing", "The browser won’t offer the passkey", "safe", "The passkey is bound to the real origin; a lookalike domain can’t even ask for it."),
    revoke: O("A session ID, if stolen after login", "Dead the moment you log out", "safe", "Delete the session, or the passkey’s public key, and access ends."),
  },
};

export function outcome(mechanism: Mechanism, attack: Attack): Outcome {
  return OUTCOMES[mechanism][attack];
}

/** How many of the four attacks leave the account owned. */
export function ownedCount(mechanism: Mechanism): number {
  return ATTACKS.filter((a) => OUTCOMES[mechanism][a].verdict === "owned").length;
}

/* ------------------------------------------------------------------------------------------------
 * Revocation: how long a stolen credential works after "log out everywhere"
 * --------------------------------------------------------------------------------------------- */

export const ACCESS_TTLS_MIN = [5, 15, 60, 24 * 60] as const;
/** The theft happens at minute 0; the user notices and logs out everywhere at this minute. */
export const LOGOUT_AT_MIN = 10;

export type RevocationResult = {
  /** Minutes after the theft each design stops working for the attacker. */
  sessionDiesAt: number;
  jwtDiesAt: number;
  refreshDiesAt: number;
  /** For the access + refresh design: the attacker refreshes right before logout, then rides that token. */
  worstWindowAfterLogout: number;
};

/**
 * Sessions die at logout. A lone JWT lives out its lifetime from when it was issued (at the theft).
 * With a refresh token, the attacker can keep refreshing until logout revokes it, so the last token
 * they hold was issued just before logout and lives one lifetime past it.
 */
export function revocation(accessTtlMin: number): RevocationResult {
  return {
    sessionDiesAt: LOGOUT_AT_MIN,
    jwtDiesAt: accessTtlMin,
    refreshDiesAt: LOGOUT_AT_MIN + accessTtlMin,
    worstWindowAfterLogout: accessTtlMin,
  };
}

export function formatMinutes(min: number): string {
  if (min < 60) return `${min} min`;
  const h = min / 60;
  return h < 24 ? `${+h.toFixed(1)} h` : `${+(h / 24).toFixed(1)} day${h === 24 ? "" : "s"}`;
}
