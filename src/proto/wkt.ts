/**
 * Protobuf well-known type codecs (`Timestamp`, `FieldMask`, `Struct`)
 * and enum / packed-field helpers built on `ProtoWriter`/`ProtoReader`.
 */

import {
  ProtoWireError,
  WIRE_BYTES,
  WIRE_FIXED64,
  WIRE_VARINT,
  type JsonValue,
  type ProtoFieldMask,
  type ProtoStruct,
  type TimestampString,
} from "./types.js";
import { ProtoReader, ProtoWriter } from "./wire.js";

export function encodeTimestamp(iso: TimestampString): Uint8Array {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) {
    throw new ProtoWireError(`Invalid RFC 3339 timestamp: ${iso}`);
  }
  const match = iso.match(/\.(\d+)(?:Z|[+-]\d{2}:\d{2})$/i);
  const sub = match ? match[1]!.padEnd(9, "0").slice(0, 9) : "000000000";
  const seconds = BigInt(Math.floor(ms / 1000));
  let nanos = Number(sub);
  if (nanos < 0 || nanos >= 1_000_000_000) {
    nanos = (((ms % 1000) + 1000) % 1000) * 1_000_000;
  }
  const w = new ProtoWriter();
  if (seconds !== 0n) w.tag(1, WIRE_VARINT).int64(seconds);
  if (nanos !== 0) w.tag(2, WIRE_VARINT).int32(nanos);
  return w.finish();
}

export function decodeTimestamp(bytes: Uint8Array): TimestampString {
  const r = new ProtoReader(bytes);
  let seconds = 0n;
  let nanos = 0;
  while (r.pos < r.length) {
    const { fieldNumber, wireType } = r.tag();
    if (fieldNumber === 1 && wireType === WIRE_VARINT) {
      seconds = BigInt.asIntN(64, r.uint64BigInt());
    } else if (fieldNumber === 2 && wireType === WIRE_VARINT) {
      nanos = r.int32();
    } else {
      r.skip(wireType);
    }
  }
  if (nanos < 0 || nanos >= 1_000_000_000) {
    throw new ProtoWireError(`Timestamp nanos out of range: ${nanos}`);
  }
  const baseMs = Number(seconds) * 1000 + Math.floor(nanos / 1_000_000);
  const d = new Date(baseMs);
  if (!Number.isFinite(d.getTime())) {
    throw new ProtoWireError(`Timestamp seconds out of Date range: ${seconds}`);
  }
  if (nanos % 1_000_000 === 0) return d.toISOString();
  const frac = String(nanos).padStart(9, "0").replace(/0+$/, "");
  return `${d.toISOString().slice(0, 19)}.${frac}Z`;
}

function camelSegmentToSnake(segment: string): string {
  return segment.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`);
}

function snakeSegmentToCamel(segment: string): string {
  return segment.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

function fieldMaskPathToProto(path: string): string {
  return path.split(".").map(camelSegmentToSnake).join(".");
}

function fieldMaskPathToJson(path: string): string {
  return path.split(".").map(snakeSegmentToCamel).join(".");
}

export function encodeFieldMask(mask: ProtoFieldMask): Uint8Array {
  const paths = (Array.isArray(mask) ? mask : mask.split(","))
    .map((p) => p.trim())
    .filter(Boolean);
  const w = new ProtoWriter();
  for (const p of paths) {
    w.tag(1, WIRE_BYTES).string(fieldMaskPathToProto(p));
  }
  return w.finish();
}

export function decodeFieldMask(bytes: Uint8Array): string {
  const r = new ProtoReader(bytes);
  const paths: string[] = [];
  while (r.pos < r.length) {
    const { fieldNumber, wireType } = r.tag();
    if (fieldNumber === 1 && wireType === WIRE_BYTES) {
      paths.push(fieldMaskPathToJson(r.string()));
    } else {
      r.skip(wireType);
    }
  }
  return paths.join(",");
}

function encodeValue(value: JsonValue): Uint8Array {
  const w = new ProtoWriter();
  if (value === null) w.tag(1, WIRE_VARINT).int32(0);
  else if (typeof value === "number") w.tag(2, WIRE_FIXED64).double(value);
  else if (typeof value === "string") w.tag(3, WIRE_BYTES).string(value);
  else if (typeof value === "boolean") w.tag(4, WIRE_VARINT).bool(value);
  else if (Array.isArray(value)) {
    const lw = new ProtoWriter();
    for (const item of value) lw.tag(1, WIRE_BYTES).bytes(encodeValue(item));
    w.tag(6, WIRE_BYTES).bytes(lw.finish());
  } else {
    w.tag(5, WIRE_BYTES).bytes(encodeStruct(value));
  }
  return w.finish();
}

function decodeValue(bytes: Uint8Array): JsonValue {
  const r = new ProtoReader(bytes);
  let out: JsonValue = null;
  while (r.pos < r.length) {
    const { fieldNumber, wireType } = r.tag();
    if (fieldNumber === 1 && wireType === WIRE_VARINT) {
      r.int32();
      out = null;
    } else if (fieldNumber === 2 && wireType === WIRE_FIXED64) {
      out = r.double();
    } else if (fieldNumber === 3 && wireType === WIRE_BYTES) {
      out = r.string();
    } else if (fieldNumber === 4 && wireType === WIRE_VARINT) {
      out = r.bool();
    } else if (fieldNumber === 5 && wireType === WIRE_BYTES) {
      out = decodeStruct(r.bytes());
    } else if (fieldNumber === 6 && wireType === WIRE_BYTES) {
      const lr = new ProtoReader(r.bytes());
      const items: JsonValue[] = [];
      while (lr.pos < lr.length) {
        const lt = lr.tag();
        if (lt.fieldNumber === 1 && lt.wireType === WIRE_BYTES) {
          items.push(decodeValue(lr.bytes()));
        } else {
          lr.skip(lt.wireType);
        }
      }
      out = items;
    } else {
      r.skip(wireType);
    }
  }
  return out;
}

export function encodeStruct(struct: ProtoStruct): Uint8Array {
  const w = new ProtoWriter();
  for (const [k, v] of Object.entries(struct)) {
    const entry = new ProtoWriter();
    entry.tag(1, WIRE_BYTES).string(k);
    entry.tag(2, WIRE_BYTES).bytes(encodeValue(v));
    w.tag(1, WIRE_BYTES).bytes(entry.finish());
  }
  return w.finish();
}

export function decodeStruct(bytes: Uint8Array): ProtoStruct {
  const r = new ProtoReader(bytes);
  const out: ProtoStruct = {};
  while (r.pos < r.length) {
    const { fieldNumber, wireType } = r.tag();
    if (fieldNumber === 1 && wireType === WIRE_BYTES) {
      const er = new ProtoReader(r.bytes());
      let key = "";
      let value: JsonValue = null;
      while (er.pos < er.length) {
        const et = er.tag();
        if (et.fieldNumber === 1 && et.wireType === WIRE_BYTES) key = er.string();
        else if (et.fieldNumber === 2 && et.wireType === WIRE_BYTES) value = decodeValue(er.bytes());
        else er.skip(et.wireType);
      }
      out[key] = value;
    } else {
      r.skip(wireType);
    }
  }
  return out;
}

export function decodeEnumValue<T extends string>(
  raw: number,
  byNumber: Readonly<Record<number, T>>,
  fallback: T,
): T {
  return byNumber[raw] ?? fallback;
}

export function encodeEnumValue<T extends string>(
  value: T | number,
  byName: Readonly<Record<string, number>>,
): number {
  if (typeof value === "number") return Math.trunc(value);
  return byName[value] ?? 0;
}

export function writePacked(
  w: ProtoWriter,
  fieldNumber: number,
  encodeItem: (pw: ProtoWriter) => void,
): void {
  const pw = new ProtoWriter();
  encodeItem(pw);
  const payload = pw.finish();
  if (payload.byteLength > 0) w.tag(fieldNumber, WIRE_BYTES).bytes(payload);
}
