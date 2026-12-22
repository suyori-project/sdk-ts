/**
 * Zero-dependency Protobuf binary wire format primitives and well-known type codecs.
 * Works identically across browsers, Node 22+, Bun, and Deno.
 */

import {
  ProtoWireError,
  WIRE_BYTES,
  WIRE_FIXED32,
  WIRE_FIXED64,
  WIRE_VARINT,
  type ProtoInt64,
  type ProtoUint64,
  toBigInt,
} from "./types.js";

export * from "./types.js";

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder("utf-8", { fatal: true });
const MASK_64 = 0xffff_ffff_ffff_ffffn;
const MAX_VARINT_BYTES = 10;

export class ProtoWriter {
  private chunks: Uint8Array[] = [];
  private buf = new Uint8Array(64);
  private pos = 0;

  private ensure(needed: number): void {
    if (this.pos + needed <= this.buf.length) return;
    if (this.pos > 0) this.chunks.push(this.buf.subarray(0, this.pos));
    this.buf = new Uint8Array(Math.max(needed, this.buf.length * 2, 64));
    this.pos = 0;
  }

  tag(fieldNumber: number, wireType: number): this {
    return this.uint32(((fieldNumber << 3) | wireType) >>> 0);
  }

  uint32(value: number): this {
    let v = value >>> 0;
    this.ensure(5);
    while (v > 0x7f) {
      this.buf[this.pos++] = (v & 0x7f) | 0x80;
      v >>>= 7;
    }
    this.buf[this.pos++] = v;
    return this;
  }

  int32(value: number): this {
    return value < 0 ? this.int64(BigInt(Math.trunc(value))) : this.uint32(value);
  }

  sint32(value: number): this {
    const v = Math.trunc(value) | 0;
    return this.uint32(((v << 1) ^ (v >> 31)) >>> 0);
  }

  bool(value: boolean): this {
    return this.uint32(value ? 1 : 0);
  }

  uint64(value: ProtoUint64 | bigint): this {
    let v = toBigInt(value) & MASK_64;
    this.ensure(MAX_VARINT_BYTES);
    while (v > 0x7fn) {
      this.buf[this.pos++] = Number(v & 0x7fn) | 0x80;
      v >>= 7n;
    }
    this.buf[this.pos++] = Number(v);
    return this;
  }

  int64(value: ProtoInt64 | bigint): this {
    return this.uint64(BigInt.asUintN(64, toBigInt(value)));
  }

  sint64(value: ProtoInt64 | bigint): this {
    const v = BigInt.asIntN(64, toBigInt(value));
    return this.uint64((v << 1n) ^ (v >> 63n));
  }

  fixed32(value: number): this {
    this.ensure(4);
    new DataView(this.buf.buffer, this.buf.byteOffset + this.pos, 4).setUint32(0, value >>> 0, true);
    this.pos += 4;
    return this;
  }

  sfixed32(value: number): this {
    this.ensure(4);
    new DataView(this.buf.buffer, this.buf.byteOffset + this.pos, 4).setInt32(0, value | 0, true);
    this.pos += 4;
    return this;
  }

  float(value: number): this {
    this.ensure(4);
    new DataView(this.buf.buffer, this.buf.byteOffset + this.pos, 4).setFloat32(0, value, true);
    this.pos += 4;
    return this;
  }

  fixed64(value: ProtoUint64 | bigint): this {
    this.ensure(8);
    new DataView(this.buf.buffer, this.buf.byteOffset + this.pos, 8).setBigUint64(0, BigInt.asUintN(64, toBigInt(value)), true);
    this.pos += 8;
    return this;
  }

  sfixed64(value: ProtoInt64 | bigint): this {
    this.ensure(8);
    new DataView(this.buf.buffer, this.buf.byteOffset + this.pos, 8).setBigInt64(0, BigInt.asIntN(64, toBigInt(value)), true);
    this.pos += 8;
    return this;
  }

  double(value: number): this {
    this.ensure(8);
    new DataView(this.buf.buffer, this.buf.byteOffset + this.pos, 8).setFloat64(0, value, true);
    this.pos += 8;
    return this;
  }

  bytes(value: Uint8Array): this {
    this.uint32(value.byteLength);
    if (value.byteLength === 0) return this;
    if (this.pos > 0) {
      this.chunks.push(this.buf.subarray(0, this.pos));
      this.buf = new Uint8Array(64);
      this.pos = 0;
    }
    this.chunks.push(value);
    return this;
  }

  string(value: string): this {
    return this.bytes(TEXT_ENCODER.encode(value));
  }

  finish(): Uint8Array {
    if (this.chunks.length === 0) return this.buf.slice(0, this.pos);
    let total = this.pos;
    for (const c of this.chunks) total += c.byteLength;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of this.chunks) {
      out.set(c, offset);
      offset += c.byteLength;
    }
    if (this.pos > 0) out.set(this.buf.subarray(0, this.pos), offset);
    return out;
  }
}

export class ProtoReader {
  private readonly view: DataView;
  readonly length: number;
  pos = 0;

  constructor(private readonly data: Uint8Array) {
    this.length = data.byteLength;
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  }

  private assertAvailable(count: number): void {
    if (count < 0 || this.pos + count > this.length) {
      throw new ProtoWireError("Unexpected end of Protobuf input");
    }
  }

  tag(): { fieldNumber: number; wireType: number } {
    const t = this.uint32();
    const fieldNumber = t >>> 3;
    const wireType = t & 0x7;
    if (fieldNumber === 0) throw new ProtoWireError("Invalid Protobuf field number 0");
    return { fieldNumber, wireType };
  }

  uint64BigInt(): bigint {
    let result = 0n;
    let shift = 0n;
    for (let i = 0; i < MAX_VARINT_BYTES; i++) {
      this.assertAvailable(1);
      const byte = this.data[this.pos++]!;
      if (i === 9 && (byte & 0xfe) !== 0) {
        throw new ProtoWireError("Protobuf varint overflow");
      }
      result |= BigInt(byte & 0x7f) << shift;
      if ((byte & 0x80) === 0) return result;
      shift += 7n;
    }
    throw new ProtoWireError("Protobuf varint exceeds 10 bytes");
  }

  uint32(): number {
    return Number(BigInt.asUintN(32, this.uint64BigInt()));
  }

  int32(): number {
    return Number(BigInt.asIntN(32, this.uint64BigInt()));
  }

  sint32(): number {
    const n = this.uint32();
    return (n >>> 1) ^ -(n & 1);
  }

  bool(): boolean {
    return this.uint64BigInt() !== 0n;
  }

  uint64(): string {
    return BigInt.asUintN(64, this.uint64BigInt()).toString();
  }

  int64(): string {
    return BigInt.asIntN(64, this.uint64BigInt()).toString();
  }

  sint64(): string {
    const n = BigInt.asUintN(64, this.uint64BigInt());
    return ((n >> 1n) ^ -(n & 1n)).toString();
  }

  fixed32(): number {
    this.assertAvailable(4);
    const v = this.view.getUint32(this.pos, true);
    this.pos += 4;
    return v;
  }

  sfixed32(): number {
    this.assertAvailable(4);
    const v = this.view.getInt32(this.pos, true);
    this.pos += 4;
    return v;
  }

  float(): number {
    this.assertAvailable(4);
    const v = this.view.getFloat32(this.pos, true);
    this.pos += 4;
    return v;
  }

  fixed64(): string {
    this.assertAvailable(8);
    const v = this.view.getBigUint64(this.pos, true);
    this.pos += 8;
    return v.toString();
  }

  sfixed64(): string {
    this.assertAvailable(8);
    const v = this.view.getBigInt64(this.pos, true);
    this.pos += 8;
    return v.toString();
  }

  double(): number {
    this.assertAvailable(8);
    const v = this.view.getFloat64(this.pos, true);
    this.pos += 8;
    return v;
  }

  bytes(): Uint8Array {
    const len = this.uint32();
    this.assertAvailable(len);
    const slice = this.data.subarray(this.pos, this.pos + len);
    this.pos += len;
    return slice;
  }

  string(): string {
    try {
      return TEXT_DECODER.decode(this.bytes());
    } catch {
      throw new ProtoWireError("Invalid UTF-8 in Protobuf string field");
    }
  }

  skip(wireType: number): void {
    switch (wireType) {
      case WIRE_VARINT:
        this.uint64BigInt();
        return;
      case WIRE_FIXED64:
        this.assertAvailable(8);
        this.pos += 8;
        return;
      case WIRE_BYTES: {
        const len = this.uint32();
        this.assertAvailable(len);
        this.pos += len;
        return;
      }
      case WIRE_FIXED32:
        this.assertAvailable(4);
        this.pos += 4;
        return;
      default:
        throw new ProtoWireError(`Unsupported Protobuf wire type: ${wireType}`);
    }
  }
}

export {
  decodeEnumValue,
  decodeFieldMask,
  decodeStruct,
  decodeTimestamp,
  encodeEnumValue,
  encodeFieldMask,
  encodeStruct,
  encodeTimestamp,
  writePacked,
} from "./wkt.js";
