import { describe, expect, it } from "vitest";
import {
  GetManifestResponseCodec,
  HealthCheckResponseCodec,
  ImportUserDataRequestCodec,
  PluginManifestCodec,
  ProtoReader,
  ProtoWireError,
  ProtoWriter,
  ValidateConfigRequestCodec,
  WIRE_BYTES,
  WIRE_FIXED32,
  WIRE_FIXED64,
  WIRE_VARINT,
  decodeBase64,
  decodeFieldMask,
  decodeStruct,
  decodeTimestamp,
  encodeBase64,
  encodeFieldMask,
  encodeStruct,
  encodeTimestamp,
} from "../src/index.js";

function hex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

describe("Protobuf binary wire primitives", () => {
  it("matches official Protobuf wire encoding vectors", () => {
    // Official Protobuf docs example: int32 a = 1; value = 150 -> 08 96 01
    const w1 = new ProtoWriter().tag(1, WIRE_VARINT).int32(150).finish();
    expect(hex(w1)).toBe("089601");

    // Official Protobuf docs example: string b = 2; value = "testing" -> 12 07 74 65 73 74 69 6e 67
    const w2 = new ProtoWriter().tag(2, WIRE_BYTES).string("testing").finish();
    expect(hex(w2)).toBe("120774657374696e67");

    // Negative int32 uses 10-byte two's-complement varint
    const wNeg = new ProtoWriter().tag(1, WIRE_VARINT).int32(-1).finish();
    expect(hex(wNeg)).toBe("08ffffffffffffffffff01");
    const rNeg = new ProtoReader(wNeg);
    expect(rNeg.tag()).toEqual({ fieldNumber: 1, wireType: WIRE_VARINT });
    expect(rNeg.int32()).toBe(-1);

    // ZigZag sint32 / sint64
    const wz = new ProtoWriter()
      .tag(1, WIRE_VARINT).sint32(-1)
      .tag(2, WIRE_VARINT).sint32(2)
      .tag(3, WIRE_VARINT).sint64("-4294967296")
      .finish();
    const rz = new ProtoReader(wz);
    rz.tag(); expect(rz.sint32()).toBe(-1);
    rz.tag(); expect(rz.sint32()).toBe(2);
    rz.tag(); expect(rz.sint64()).toBe("-4294967296");

    // Fixed32 / Fixed64 / Float / Double
    const wf = new ProtoWriter()
      .tag(1, WIRE_FIXED32).fixed32(0x12345678)
      .tag(2, WIRE_FIXED32).sfixed32(-42)
      .tag(3, WIRE_FIXED32).float(1.5)
      .tag(4, WIRE_FIXED64).fixed64("18446744073709551615")
      .tag(5, WIRE_FIXED64).sfixed64("-9007199254740993")
      .tag(6, WIRE_FIXED64).double(3.141592653589793)
      .finish();
    const rf = new ProtoReader(wf);
    rf.tag(); expect(rf.fixed32()).toBe(0x12345678);
    rf.tag(); expect(rf.sfixed32()).toBe(-42);
    rf.tag(); expect(rf.float()).toBe(1.5);
    rf.tag(); expect(rf.fixed64()).toBe("18446744073709551615");
    rf.tag(); expect(rf.sfixed64()).toBe("-9007199254740993");
    rf.tag(); expect(rf.double()).toBe(3.141592653589793);
  });

  it("round-trips base64, Timestamp, FieldMask, and nested Struct", () => {
    const raw = new Uint8Array([0, 1, 2, 250, 254, 255]);
    expect(decodeBase64(encodeBase64(raw))).toEqual(raw);

    const tsIso = "2026-12-22T22:30:45.123456789Z";
    expect(decodeTimestamp(encodeTimestamp(tsIso))).toBe(tsIso);
    expect(decodeTimestamp(encodeTimestamp("1969-12-31T23:59:59.500Z"))).toBe("1969-12-31T23:59:59.500Z");

    expect(decodeFieldMask(encodeFieldMask("title,episodes.number"))).toBe("title,episodes.number");
    expect(decodeFieldMask(encodeFieldMask(["a.b", "c"]))).toBe("a.b,c");

    const struct = {
      enabled: true,
      count: 42,
      ratio: 0.75,
      label: "süper-日本語",
      empty: null,
      list: [1, "two", false, { nested: "ok" }],
      map: { k: "v" },
    };
    expect(decodeStruct(encodeStruct(struct))).toEqual(struct);
  });

  it("round-trips generated v1 messages including packed enums, maps, and oneofs", () => {
    const manifestBytes = PluginManifestCodec.encode({
      id: "demo-plugin",
      name: "Demo Plugin",
      version: "1.2.3",
      contractVersion: "v1",
      licenseSpdx: "MIT OR Apache-2.0",
      categories: ["PLUGIN_CATEGORY_METADATA", "PLUGIN_CATEGORY_SOURCE"],
      supportedDomains: ["MEDIA_DOMAIN_ANIME", "MEDIA_DOMAIN_MOVIE"],
      egressHostsHint: ["api.example.com"],
      supportsBatching: true,
    });
    const decodedManifest = PluginManifestCodec.decode(manifestBytes);
    expect(decodedManifest.id).toBe("demo-plugin");
    expect(decodedManifest.categories).toEqual(["PLUGIN_CATEGORY_METADATA", "PLUGIN_CATEGORY_SOURCE"]);
    expect(decodedManifest.supportedDomains).toEqual(["MEDIA_DOMAIN_ANIME", "MEDIA_DOMAIN_MOVIE"]);
    expect(decodedManifest.supportsBatching).toBe(true);

    // HealthCheckResponse with enum + Timestamp + map<string, string>
    const healthBytes = HealthCheckResponseCodec.encode({
      state: "HEALTH_STATE_HEALTHY",
      message: "ready",
      checkedAt: "2026-12-22T22:00:00.000Z",
      details: { region: "eu", mode: "direct" },
    });
    expect(HealthCheckResponseCodec.decode(healthBytes)).toEqual({
      state: "HEALTH_STATE_HEALTHY",
      message: "ready",
      checkedAt: "2026-12-22T22:00:00.000Z",
      details: { region: "eu", mode: "direct" },
    });

    // ValidateConfigRequest with Struct
    const cfgBytes = ValidateConfigRequestCodec.encode({
      config: { timeoutMs: 5000, hosts: ["a.example", "b.example"] },
    });
    expect(ValidateConfigRequestCodec.decode(cfgBytes)).toEqual({
      config: { timeoutMs: 5000, hosts: ["a.example", "b.example"] },
    });

    // oneof message with bytes
    const importBytes = ImportUserDataRequestCodec.encode({
      archiveChunk: new Uint8Array([10, 20, 30, 40]),
    });
    const decodedImport = ImportUserDataRequestCodec.decode(importBytes);
    expect(decodeBase64(decodedImport.archiveChunk as string)).toEqual(new Uint8Array([10, 20, 30, 40]));
  });

  it("skips unknown fields and rejects malformed/truncated payloads", () => {
    const withUnknown = new ProtoWriter()
      .tag(99, WIRE_VARINT).uint64(999n)
      .tag(98, WIRE_FIXED64).fixed64(123n)
      .tag(97, WIRE_BYTES).string("skip-me")
      .tag(96, WIRE_FIXED32).fixed32(456)
      .tag(1, WIRE_BYTES).bytes(PluginManifestCodec.encode({ id: "ok-plugin", name: "Ok" }))
      .finish();
    const res = GetManifestResponseCodec.decode(withUnknown);
    expect(res.manifest?.id).toBe("ok-plugin");

    expect(() => PluginManifestCodec.decode(new Uint8Array([0x0a, 0xff]))).toThrow(ProtoWireError);
    expect(() => PluginManifestCodec.decode(new Uint8Array([0x00]))).toThrow(ProtoWireError);
    expect(() => PluginManifestCodec.decode(new Uint8Array([0x0a, 0x02, 0xc3, 0x28]))).toThrow(ProtoWireError);
    expect(() => PluginManifestCodec.decode(new Uint8Array([0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x02]))).toThrow(ProtoWireError);
  });
});
