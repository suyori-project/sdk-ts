/**
 * Redacted secret value container and safe file loader (`*_file` secrets).
 * Zero runtime dependencies; works across Node 22+, Bun, and Deno.
 */

const REDACTED_LABEL = "[REDACTED]";
const DEFAULT_MAX_SECRET_BYTES = 64 * 1024;

/**
 * Redacted secret string wrapper that prevents accidental leakage through
 * `toString()`, `toJSON()`, string interpolation, and `util.inspect`.
 */
export class SecretString {
  readonly #value: string;

  constructor(value: string) {
    this.#value = value;
  }

  /** Expose the raw secret string strictly at the point of use. */
  expose(): string {
    return this.#value;
  }

  isEmpty(): boolean {
    return this.#value.length === 0;
  }

  toString(): string {
    return REDACTED_LABEL;
  }

  toJSON(): string {
    return REDACTED_LABEL;
  }

  valueOf(): string {
    return REDACTED_LABEL;
  }

  [Symbol.for("nodejs.util.inspect.custom")](): string {
    return `SecretString(${REDACTED_LABEL})`;
  }
}

export interface ReadSecretFileOptions {
  /** Maximum permitted file size in bytes (default `65536`). */
  maxBytes?: number;
  /** Strip a single trailing `\r\n` or `\n` (default `true`). */
  trimTrailingNewline?: boolean;
  /** Permit an empty secret value after trimming (default `false`). */
  allowEmpty?: boolean;
}

interface NodeFsPromisesLike {
  stat(path: string): Promise<{ size: number; isFile(): boolean }>;
  readFile(path: string, encoding: "utf8"): Promise<string>;
}

interface DenoLike {
  stat(path: string): Promise<{ size: number; isFile: boolean }>;
  readTextFile(path: string): Promise<string>;
}

function stripTrailingNewline(value: string): string {
  if (value.endsWith("\r\n")) return value.slice(0, -2);
  if (value.endsWith("\n")) return value.slice(0, -1);
  return value;
}

/**
 * Read a secret from a mounted file path (e.g., `file:///run/secrets/api_token`
 * or `/run/secrets/api_token`) into a redacted `SecretString` with size bounds.
 * Error messages never include secret contents.
 */
export async function readSecretFile(
  pathOrFileUri: string,
  options: ReadSecretFileOptions = {},
): Promise<SecretString> {
  if (typeof pathOrFileUri !== "string" || pathOrFileUri.trim().length === 0) {
    throw new Error("Secret file path must be a non-empty string");
  }

  const maxBytes = options.maxBytes ?? DEFAULT_MAX_SECRET_BYTES;
  if (!Number.isInteger(maxBytes) || maxBytes < 1) {
    throw new RangeError("maxBytes must be a positive integer");
  }

  const filePath = pathOrFileUri.startsWith("file://")
    ? decodeURIComponent(new URL(pathOrFileUri).pathname)
    : pathOrFileUri;

  let raw: string;
  const denoApi = (globalThis as { Deno?: DenoLike }).Deno;
  if (denoApi && typeof denoApi.readTextFile === "function") {
    const info = await denoApi.stat(filePath);
    if (!info.isFile) throw new Error(`Secret path "${filePath}" is not a regular file`);
    if (info.size > maxBytes) {
      throw new Error(`Secret file "${filePath}" exceeds maxBytes (${maxBytes})`);
    }
    raw = await denoApi.readTextFile(filePath);
  } else {
    const specifier = "node:fs/promises";
    const fsPromises = (await import(/* @vite-ignore */ specifier)) as NodeFsPromisesLike;
    const info = await fsPromises.stat(filePath);
    if (!info.isFile()) throw new Error(`Secret path "${filePath}" is not a regular file`);
    if (info.size > maxBytes) {
      throw new Error(`Secret file "${filePath}" exceeds maxBytes (${maxBytes})`);
    }
    raw = await fsPromises.readFile(filePath, "utf8");
  }

  if (new TextEncoder().encode(raw).byteLength > maxBytes) {
    throw new Error(`Secret file "${filePath}" exceeds maxBytes (${maxBytes})`);
  }

  const value = options.trimTrailingNewline === false ? raw : stripTrailingNewline(raw);
  if (!options.allowEmpty && value.length === 0) {
    throw new Error(`Secret file "${filePath}" is empty`);
  }

  return new SecretString(value);
}
