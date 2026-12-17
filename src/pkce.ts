/**
 * Portable RFC 7636 PKCE S256 implementation using the standard Web Crypto API.
 * Works identically across browsers, Node 22+, Bun, and Deno with zero dependencies.
 */

const BASE64URL_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

const PKCE_VERIFIER_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/;

export interface PkcePair {
  /** High-entropy RFC 7636 `code_verifier` (43..128 unreserved URL characters). */
  codeVerifier: string;
  /** Unpadded base64url(SHA-256(ASCII(codeVerifier))) `code_challenge`. */
  codeChallenge: string;
  /** RFC 7636 code challenge method (`"S256"`). */
  method: "S256";
}

/** Encode arbitrary bytes to unpadded RFC 4648 section 5 base64url. */
export function bytesToBase64Url(bytes: Uint8Array): string {
  let out = "";
  let i = 0;

  while (i + 2 < bytes.length) {
    const b0 = bytes[i]!;
    const b1 = bytes[i + 1]!;
    const b2 = bytes[i + 2]!;
    out +=
      BASE64URL_ALPHABET[b0 >> 2]! +
      BASE64URL_ALPHABET[((b0 & 0x03) << 4) | (b1 >> 4)]! +
      BASE64URL_ALPHABET[((b1 & 0x0f) << 2) | (b2 >> 6)]! +
      BASE64URL_ALPHABET[b2 & 0x3f]!;
    i += 3;
  }

  const remaining = bytes.length - i;
  if (remaining === 1) {
    const b0 = bytes[i]!;
    out +=
      BASE64URL_ALPHABET[b0 >> 2]! +
      BASE64URL_ALPHABET[(b0 & 0x03) << 4]!;
  } else if (remaining === 2) {
    const b0 = bytes[i]!;
    const b1 = bytes[i + 1]!;
    out +=
      BASE64URL_ALPHABET[b0 >> 2]! +
      BASE64URL_ALPHABET[((b0 & 0x03) << 4) | (b1 >> 4)]! +
      BASE64URL_ALPHABET[(b1 & 0x0f) << 2]!;
  }

  return out;
}

/**
 * Compute an RFC 7636 S256 `code_challenge` for a valid `code_verifier`.
 */
export async function computePkceChallenge(codeVerifier: string): Promise<string> {
  if (!PKCE_VERIFIER_PATTERN.test(codeVerifier)) {
    throw new RangeError(
      "codeVerifier must be 43 to 128 RFC 7636 unreserved characters ([A-Za-z0-9._~-])",
    );
  }
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.subtle) {
    throw new Error("Web Crypto API (crypto.subtle) is required for PKCE S256");
  }
  const encoded = new TextEncoder().encode(codeVerifier);
  const digest = await cryptoApi.subtle.digest("SHA-256", encoded);
  return bytesToBase64Url(new Uint8Array(digest));
}

/**
 * Generate a fresh RFC 7636 PKCE verifier and S256 challenge pair.
 *
 * @param byteLength Number of cryptographic random bytes (32..96, default 32 -> 43-char verifier).
 */
export async function generatePkcePair(byteLength = 32): Promise<PkcePair> {
  if (!Number.isInteger(byteLength) || byteLength < 32 || byteLength > 96) {
    throw new RangeError(
      "PKCE byteLength must be an integer between 32 and 96 bytes",
    );
  }
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.getRandomValues || !cryptoApi?.subtle) {
    throw new Error(
      "Web Crypto API (crypto.getRandomValues and crypto.subtle) is required for PKCE S256",
    );
  }

  const randomBytes = new Uint8Array(byteLength);
  cryptoApi.getRandomValues(randomBytes);
  const codeVerifier = bytesToBase64Url(randomBytes);
  const codeChallenge = await computePkceChallenge(codeVerifier);

  return {
    codeVerifier,
    codeChallenge,
    method: "S256",
  };
}

/**
 * Verify that `codeVerifier` hashes to `codeChallenge` under RFC 7636 S256.
 */
export async function verifyPkcePair(
  codeVerifier: string,
  codeChallenge: string,
): Promise<boolean> {
  if (!PKCE_VERIFIER_PATTERN.test(codeVerifier)) {
    return false;
  }
  const expected = await computePkceChallenge(codeVerifier);
  if (expected.length !== codeChallenge.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) {
    diff |= expected.charCodeAt(i) ^ codeChallenge.charCodeAt(i);
  }
  return diff === 0;
}
