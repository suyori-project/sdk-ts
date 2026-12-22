/**
 * Shared Protobuf wire types, base64 helpers, and integer/byte conversion utilities.
 */

export const WIRE_VARINT = 0;
export const WIRE_FIXED64 = 1;
export const WIRE_BYTES = 2;
export const WIRE_FIXED32 = 5;

const BASE64_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** RFC 3339 UTC timestamp string (`google.protobuf.Timestamp`). */
export type TimestampString = string;

/** Standard base64-encoded binary payload (`bytes` in ProtoJSON). */
export type BytesBase64 = string;

/** 64-bit unsigned integer (decimal string on JSON wire, number accepted on input). */
export type ProtoUint64 = string | number;

/** 64-bit signed integer (decimal string on JSON wire, number accepted on input). */
export type ProtoInt64 = string | number;

/** JSON primitive value for `google.protobuf.Struct`. */
export type JsonPrimitive = string | number | boolean | null;

/** Recursive JSON value for `google.protobuf.Struct`. */
export type JsonValue =
  | JsonPrimitive
  | JsonValue[]
  | { [key: string]: JsonValue };

/** Dynamic structured object (`google.protobuf.Struct`). */
export type ProtoStruct = Record<string, JsonValue>;

/** `google.protobuf.FieldMask` represented as proto3 JSON comma-separated or list paths. */
export type ProtoFieldMask = string | string[];

/** Codec interface implemented by every generated Protobuf message. */
export interface MessageCodec<T> {
  readonly typeName: string;
  encode(value: T): Uint8Array;
  decode(bytes: Uint8Array): T;
}

/** Descriptor for a single ConnectRPC service method. */
export interface MethodDescriptor<TReq = unknown, TRes = unknown> {
  readonly service: string;
  readonly method: string;
  readonly path: string;
  readonly clientStreaming: boolean;
  readonly serverStreaming: boolean;
  readonly input: MessageCodec<TReq>;
  readonly output: MessageCodec<TRes>;
}

/** Error raised when decoding or encoding malformed Protobuf wire payloads. */
export class ProtoWireError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProtoWireError";
  }
}

export function encodeBase64(bytes: Uint8Array): string {
  let out = "";
  let i = 0;
  while (i + 2 < bytes.length) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    out +=
      BASE64_ALPHABET[(n >>> 18) & 63]! +
      BASE64_ALPHABET[(n >>> 12) & 63]! +
      BASE64_ALPHABET[(n >>> 6) & 63]! +
      BASE64_ALPHABET[n & 63]!;
    i += 3;
  }
  const rem = bytes.length - i;
  if (rem === 1) {
    const n = bytes[i]! << 16;
    out +=
      BASE64_ALPHABET[(n >>> 18) & 63]! +
      BASE64_ALPHABET[(n >>> 12) & 63]! +
      "==";
  } else if (rem === 2) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8);
    out +=
      BASE64_ALPHABET[(n >>> 18) & 63]! +
      BASE64_ALPHABET[(n >>> 12) & 63]! +
      BASE64_ALPHABET[(n >>> 6) & 63]! +
      "=";
  }
  return out;
}

export function decodeBase64(input: string): Uint8Array {
  const clean = input.replace(/[\r\n\s]/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (clean.length === 0) return new Uint8Array(0);
  const pad = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  if (clean.length % 4 !== 0) {
    throw new ProtoWireError("Invalid base64 length for bytes field");
  }
  const out = new Uint8Array((clean.length / 4) * 3 - pad);
  let pos = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = BASE64_ALPHABET.indexOf(clean[i]!);
    const c1 = BASE64_ALPHABET.indexOf(clean[i + 1]!);
    const c2 = clean[i + 2] === "=" ? 0 : BASE64_ALPHABET.indexOf(clean[i + 2]!);
    const c3 = clean[i + 3] === "=" ? 0 : BASE64_ALPHABET.indexOf(clean[i + 3]!);
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) {
      throw new ProtoWireError("Invalid base64 character in bytes field");
    }
    const n = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    out[pos++] = (n >>> 16) & 0xff;
    if (clean[i + 2] !== "=") out[pos++] = (n >>> 8) & 0xff;
    if (clean[i + 3] !== "=") out[pos++] = n & 0xff;
  }
  return out;
}

export function toBytes(value: Uint8Array | string): Uint8Array {
  return value instanceof Uint8Array ? value : decodeBase64(value);
}

export function toBigInt(value: ProtoInt64 | bigint): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new ProtoWireError("Non-finite integer");
    return BigInt(Math.trunc(value));
  }
  if (value.trim().length === 0) return 0n;
  try {
    return BigInt(value);
  } catch {
    throw new ProtoWireError(`Invalid integer string: ${value}`);
  }
}
