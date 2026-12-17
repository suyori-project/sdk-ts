import { describe, expect, it } from "vitest";
import {
  computePkceChallenge,
  generatePkcePair,
  verifyPkcePair,
} from "../src/index.js";

describe("PKCE S256 (RFC 7636)", () => {
  it("matches the RFC 7636 Appendix B test vector", async () => {
    const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    const expectedChallenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

    const challenge = await computePkceChallenge(verifier);
    expect(challenge).toBe(expectedChallenge);
    expect(await verifyPkcePair(verifier, expectedChallenge)).toBe(true);
    expect(await verifyPkcePair(verifier, "wrong-challenge")).toBe(false);
  });

  it("generates high-entropy unpadded base64url pairs with S256 method", async () => {
    const a = await generatePkcePair();
    const b = await generatePkcePair();

    expect(a.method).toBe("S256");
    expect(a.codeVerifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.codeChallenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.codeVerifier).not.toBe(b.codeVerifier);
    expect(await verifyPkcePair(a.codeVerifier, a.codeChallenge)).toBe(true);

    const maxLen = await generatePkcePair(96);
    expect(maxLen.codeVerifier).toHaveLength(128);
    expect(await verifyPkcePair(maxLen.codeVerifier, maxLen.codeChallenge)).toBe(
      true,
    );
  });

  it("rejects out-of-range byteLength and invalid verifiers", async () => {
    await expect(generatePkcePair(16)).rejects.toThrow(RangeError);
    await expect(generatePkcePair(97)).rejects.toThrow(RangeError);
    await expect(computePkceChallenge("too-short")).rejects.toThrow(RangeError);
    await expect(computePkceChallenge("a".repeat(42) + "!")).rejects.toThrow(
      RangeError,
    );
    expect(await verifyPkcePair("too-short", "anything")).toBe(false);
  });
});
