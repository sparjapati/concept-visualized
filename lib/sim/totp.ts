/**
 * A real TOTP (RFC 6238) / HOTP (RFC 4226) implementation, small enough to trace byte by byte:
 * a synchronous SHA-1 and HMAC-SHA1, the 8-byte counter, dynamic truncation, and a verifier with a
 * drift window. Verified against the RFC test vectors in tests/sim/totp.test.ts.
 */

export const PERIOD_SECONDS = 30;
export const DIGITS = 6;

/** The secret used by the RFC 4226 / 6238 test vectors: the ASCII bytes of "12345678901234567890". */
export const DEMO_SECRET = new TextEncoder().encode("12345678901234567890");

/** A clock reading that sits exactly on a time-step boundary, so the sim's slider starts at the top of a step. */
export const BASE_UNIX = 1_700_000_010;

const rotl = (x: number, n: number) => ((x << n) | (x >>> (32 - n))) >>> 0;

export function sha1(message: Uint8Array): Uint8Array {
  const bits = message.length * 8;
  const padded = new Uint8Array(((message.length + 9 + 63) >> 6) << 6);
  padded.set(message);
  padded[message.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bits / 2 ** 32));
  view.setUint32(padded.length - 4, bits >>> 0);

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const w = new Uint32Array(80);
  for (let block = 0; block < padded.length; block += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(block + i * 4);
    for (let i = 16; i < 80; i++) w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    for (let i = 0; i < 80; i++) {
      let f: number;
      let k: number;
      if (i < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (i < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }
      const temp = (rotl(a, 5) + (f >>> 0) + e + k + w[i]) >>> 0;
      e = d;
      d = c;
      c = rotl(b, 30);
      b = a;
      a = temp;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }
  const out = new Uint8Array(20);
  const outView = new DataView(out.buffer);
  [h0, h1, h2, h3, h4].forEach((h, i) => outView.setUint32(i * 4, h));
  return out;
}

export function hmacSha1(key: Uint8Array, message: Uint8Array): Uint8Array {
  const BLOCK = 64;
  const k = new Uint8Array(BLOCK);
  k.set(key.length > BLOCK ? sha1(key) : key);
  const inner = new Uint8Array(BLOCK + message.length);
  const outer = new Uint8Array(BLOCK + 20);
  for (let i = 0; i < BLOCK; i++) {
    inner[i] = k[i] ^ 0x36;
    outer[i] = k[i] ^ 0x5c;
  }
  inner.set(message, BLOCK);
  outer.set(sha1(inner), BLOCK);
  return sha1(outer);
}

export const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/** Everything HOTP computes on the way to a code, so the UI can highlight each stage. */
export type OtpTrace = {
  counter: number;
  /** The counter as 8 big-endian bytes: the message that gets HMAC'd. */
  counterBytes: Uint8Array;
  /** HMAC-SHA1(secret, counterBytes): 20 bytes. */
  mac: Uint8Array;
  /** The low 4 bits of the last MAC byte: where the 4-byte chunk starts. */
  offset: number;
  /** The 4 bytes at mac[offset..offset+3]. */
  chunk: Uint8Array;
  /** The chunk as a 31-bit integer (top bit cleared so it is never negative). */
  masked: number;
  digits: number;
  code: string;
};

export function counterToBytes(counter: number): Uint8Array {
  const bytes = new Uint8Array(8);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, Math.floor(counter / 2 ** 32));
  view.setUint32(4, counter % 2 ** 32);
  return bytes;
}

export function hotpTrace(secret: Uint8Array, counter: number, digits = DIGITS): OtpTrace {
  const counterBytes = counterToBytes(counter);
  const mac = hmacSha1(secret, counterBytes);
  const offset = mac[19] & 0x0f;
  const chunk = mac.slice(offset, offset + 4);
  const masked = (((chunk[0] & 0x7f) << 24) | (chunk[1] << 16) | (chunk[2] << 8) | chunk[3]) >>> 0;
  const code = String(masked % 10 ** digits).padStart(digits, "0");
  return { counter, counterBytes, mac, offset, chunk, masked, digits, code };
}

export const hotp = (secret: Uint8Array, counter: number, digits = DIGITS) => hotpTrace(secret, counter, digits).code;

export const timeStep = (unix: number, period = PERIOD_SECONDS) => Math.floor(unix / period);

export const totpTrace = (secret: Uint8Array, unix: number, digits = DIGITS, period = PERIOD_SECONDS) =>
  hotpTrace(secret, timeStep(unix, period), digits);

export const totp = (secret: Uint8Array, unix: number, digits = DIGITS, period = PERIOD_SECONDS) =>
  totpTrace(secret, unix, digits, period).code;

export type VerifyOptions = {
  /** How many steps either side of the server's current step are accepted. */
  window: number;
  /** The last step this account already used successfully; a code from that step or earlier is a replay. */
  lastAcceptedStep?: number;
  digits?: number;
  period?: number;
};

export type VerifyResult =
  | { accepted: true; matchedStep: number; drift: number }
  | { accepted: false; reason: "wrong-code" | "replayed"; matchedStep: number | null; drift: number | null };

/** The server's check: does the submitted code match any step in [now - window, now + window], and is it unused? */
export function verifyTotp(secret: Uint8Array, submitted: string, serverUnix: number, opts: VerifyOptions): VerifyResult {
  const { window, lastAcceptedStep, digits = DIGITS, period = PERIOD_SECONDS } = opts;
  const now = timeStep(serverUnix, period);
  for (let drift = 0 - window; drift <= window; drift++) {
    if (hotp(secret, now + drift, digits) !== submitted) continue;
    if (lastAcceptedStep !== undefined && now + drift <= lastAcceptedStep) {
      return { accepted: false, reason: "replayed", matchedStep: now + drift, drift };
    }
    return { accepted: true, matchedStep: now + drift, drift };
  }
  return { accepted: false, reason: "wrong-code", matchedStep: null, drift: null };
}

/** The chance a blind guess of one 6-digit code is accepted, given the window (2w + 1 codes are live). */
export const guessOdds = (window: number, digits = DIGITS) => (2 * window + 1) / 10 ** digits;

/** Clock skew (seconds) that is always tolerated for this window: |skew| <= window * period. Beyond (window + 1) * period it never is. */
export const guaranteedSkewSeconds = (window: number, period = PERIOD_SECONDS) => window * period;

/** A phone whose clock is `skew` seconds ahead (positive) or behind of the server's. */
export const phoneUnix = (serverUnix: number, skew: number) => serverUnix + skew;

/**
 * A relayed code: the victim types the code from their step at `typedSecond` seconds into it, and a phishing
 * proxy submits it `delay` seconds later. Accepted while the server's window still covers the victim's step.
 */
export function relay(secret: Uint8Array, typedSecond: number, delay: number, window: number, period = PERIOD_SECONDS) {
  const victimStep = timeStep(BASE_UNIX + typedSecond, period);
  const code = hotp(secret, victimStep);
  const submitUnix = BASE_UNIX + typedSecond + delay;
  const result = verifyTotp(secret, code, submitUnix, { window, period });
  return {
    code,
    victimStep,
    serverStep: timeStep(submitUnix, period),
    accepted: result.accepted,
    /** The longest delay (seconds) that still gets accepted. */
    lastGoodDelay: (window + 1) * period - 1 - typedSecond,
  };
}

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Uint8Array {
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const ch of text.replace(/=+$/, "").toUpperCase()) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw new Error(`not base32: ${ch}`);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
      value &= (1 << bits) - 1;
    }
  }
  return Uint8Array.from(out);
}

/** The URI an enrolment QR code encodes; authenticator apps read the secret, digits and period from it. */
export function otpauthUri(issuer: string, account: string, secret: Uint8Array, digits = DIGITS, period = PERIOD_SECONDS) {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  return `otpauth://totp/${label}?secret=${base32Encode(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${digits}&period=${period}`;
}
