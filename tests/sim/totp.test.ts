import { describe, expect, it } from "vitest";
import {
  BASE_UNIX,
  DEMO_SECRET,
  base32Decode,
  base32Encode,
  guaranteedSkewSeconds,
  guessOdds,
  hmacSha1,
  hotp,
  hotpTrace,
  otpauthUri,
  relay,
  sha1,
  timeStep,
  toHex,
  totp,
  verifyTotp,
} from "@/lib/sim/totp";

const ascii = (s: string) => new TextEncoder().encode(s);

describe("sha1 and hmac", () => {
  it("matches the FIPS 180 vectors", () => {
    expect(toHex(sha1(ascii("abc")))).toBe("a9993e364706816aba3e25717850c26c9cd0d89d");
    expect(toHex(sha1(ascii("")))).toBe("da39a3ee5e6b4b0d3255bfef95601890afd80709");
    expect(toHex(sha1(ascii("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")))).toBe("84983e441c3bd26ebaae4aa1f95129e5e54670f1");
  });

  it("matches RFC 2202 HMAC-SHA1 vectors, including a key longer than the block", () => {
    expect(toHex(hmacSha1(new Uint8Array(20).fill(0x0b), ascii("Hi There")))).toBe("b617318655057264e28bc0b6fb378c8ef146be00");
    expect(toHex(hmacSha1(new Uint8Array(80).fill(0xaa), ascii("Test Using Larger Than Block-Size Key - Hash Key First")))).toBe(
      "aa4ae5e15272d00e95705637ce8a3b55ed402112",
    );
  });
});

describe("hotp (RFC 4226 appendix D)", () => {
  it("produces the ten published codes", () => {
    const expected = ["755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489"];
    expected.forEach((code, counter) => expect(hotp(DEMO_SECRET, counter)).toBe(code));
  });

  it("exposes the intermediate values for counter 0", () => {
    const t = hotpTrace(DEMO_SECRET, 0);
    expect(toHex(t.mac)).toBe("cc93cf18508d94934c64b65d8ba7667fb7cde4b0");
    expect(t.offset).toBe(0);
    expect(toHex(t.chunk)).toBe("cc93cf18");
    expect(t.masked).toBe(0x4c93cf18);
    expect(t.masked).toBe(1284755224);
    expect(t.code).toBe("755224");
    expect(toHex(t.counterBytes)).toBe("0000000000000000");
  });

  it("uses the last nibble of the MAC as the offset, and clears the top bit", () => {
    const t = hotpTrace(DEMO_SECRET, 1);
    expect(t.offset).toBe(t.mac[19] & 0xf);
    expect(t.offset).toBe(0xb);
    expect(toHex(t.mac)).toBe("75a48a19d4cbe100644e8ac1397eea747a2d33ab");
    expect(toHex(t.chunk)).toBe(toHex(t.mac.slice(0xb, 0xf)));
    expect(t.masked).toBeLessThan(2 ** 31);
  });
});

describe("totp (RFC 6238 appendix B, SHA-1, 8 digits)", () => {
  const vectors: [number, string][] = [
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"],
  ];
  it.each(vectors)("at unix %i gives %s", (unix, code) => {
    expect(totp(DEMO_SECRET, unix, 8)).toBe(code);
  });

  it("encodes counters above 2^32 across all 8 bytes", () => {
    expect(toHex(hotpTrace(DEMO_SECRET, 2 ** 32 + 5).counterBytes)).toBe("0000000100000005");
  });

  it("keeps the same code for the whole 30-second step and changes at the boundary", () => {
    expect(timeStep(BASE_UNIX)).toBe(timeStep(BASE_UNIX + 29));
    expect(timeStep(BASE_UNIX + 30)).toBe(timeStep(BASE_UNIX) + 1);
    expect(totp(DEMO_SECRET, BASE_UNIX)).toBe(totp(DEMO_SECRET, BASE_UNIX + 29));
    expect(totp(DEMO_SECRET, BASE_UNIX)).not.toBe(totp(DEMO_SECRET, BASE_UNIX + 30));
  });

  it("pads short codes with leading zeros", () => {
    expect(totp(DEMO_SECRET, 1111111109, 8)).toHaveLength(8);
    expect(totp(DEMO_SECRET, 1111111109, 8).startsWith("0")).toBe(true);
  });
});

describe("verifyTotp", () => {
  const server = BASE_UNIX + 12;
  const now = timeStep(server);

  it("accepts the current code with no window", () => {
    expect(verifyTotp(DEMO_SECRET, hotp(DEMO_SECRET, now), server, { window: 0 })).toEqual({ accepted: true, matchedStep: now, drift: 0 });
  });

  it("rejects the previous step with window 0 and accepts it with window 1", () => {
    const prev = hotp(DEMO_SECRET, now - 1);
    expect(verifyTotp(DEMO_SECRET, prev, server, { window: 0 }).accepted).toBe(false);
    expect(verifyTotp(DEMO_SECRET, prev, server, { window: 1 })).toEqual({ accepted: true, matchedStep: now - 1, drift: -1 });
  });

  it("rejects a step beyond the window", () => {
    const old = hotp(DEMO_SECRET, now - 2);
    expect(verifyTotp(DEMO_SECRET, old, server, { window: 1 })).toMatchObject({ accepted: false, reason: "wrong-code" });
  });

  it("rejects a code that was already used, even inside the window", () => {
    const code = hotp(DEMO_SECRET, now);
    expect(verifyTotp(DEMO_SECRET, code, server, { window: 1, lastAcceptedStep: now })).toMatchObject({ accepted: false, reason: "replayed" });
    expect(verifyTotp(DEMO_SECRET, code, server, { window: 1, lastAcceptedStep: now - 1 }).accepted).toBe(true);
  });

  it("tolerates skew up to window * 30 s and never beyond (window + 1) * 30 s", () => {
    for (const w of [0, 1, 2]) {
      for (let t = 0; t < 30; t++) {
        for (const sign of [1, -1]) {
          const ok = guaranteedSkewSeconds(w) * sign;
          const phoneOk = totp(DEMO_SECRET, BASE_UNIX + t + ok);
          expect(verifyTotp(DEMO_SECRET, phoneOk, BASE_UNIX + t, { window: w }).accepted, `w=${w} t=${t} skew=${ok}`).toBe(true);
          const bad = (w + 1) * 30 * sign;
          const phoneBad = totp(DEMO_SECRET, BASE_UNIX + t + bad);
          expect(verifyTotp(DEMO_SECRET, phoneBad, BASE_UNIX + t, { window: w }).accepted, `w=${w} t=${t} skew=${bad}`).toBe(false);
        }
      }
    }
  });

  it("makes blind guessing 2w + 1 times easier", () => {
    expect(guessOdds(0)).toBeCloseTo(1e-6);
    expect(guessOdds(1)).toBeCloseTo(3e-6);
  });
});

describe("relay", () => {
  it("lets a relayed code through only while the window still covers the victim's step", () => {
    expect(relay(DEMO_SECRET, 5, 10, 0).accepted).toBe(true);
    expect(relay(DEMO_SECRET, 5, 30, 0).accepted).toBe(false);
    expect(relay(DEMO_SECRET, 5, 30, 1).accepted).toBe(true);
  });

  it("reports the last delay that works", () => {
    for (const [typed, w] of [[0, 0], [5, 1], [29, 2]] as const) {
      const last = relay(DEMO_SECRET, typed, 0, w).lastGoodDelay;
      expect(relay(DEMO_SECRET, typed, last, w).accepted).toBe(true);
      expect(relay(DEMO_SECRET, typed, last + 1, w).accepted).toBe(false);
    }
  });
});

describe("base32 and the otpauth uri", () => {
  it("round-trips the RFC test secret", () => {
    expect(base32Encode(DEMO_SECRET)).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(toHex(base32Decode("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"))).toBe(toHex(DEMO_SECRET));
  });

  it("matches the RFC 4648 vectors", () => {
    expect(base32Encode(ascii("foobar"))).toBe("MZXW6YTBOI");
    expect(new TextDecoder().decode(base32Decode("MZXW6YTBOI======"))).toBe("foobar");
  });

  it("builds the enrolment uri", () => {
    expect(otpauthUri("Example", "user@example.com", DEMO_SECRET)).toBe(
      "otpauth://totp/Example:user%40example.com?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Example&algorithm=SHA1&digits=6&period=30",
    );
  });
});
