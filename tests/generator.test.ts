import { describe, expect, it } from "vitest";
import { generateCodecs } from "../scripts/emit-codecs.mjs";
import { generateTypes } from "../scripts/emit-types.mjs";
import { buildSchema, parseProtoSource } from "../scripts/proto-parser.mjs";

const EVOLVED_PROTO = `
syntax = "proto3";

package example.v1;

option go_package = "github.com/example/gen/example/v1;examplev1";
option java_multiple_files = true;
option (example.custom_file_opt) = {
  owner: "platform"
  tags: ["a", "b"]
};

enum TopStatus {
  option allow_alias = true;
  reserved 2, 10 to 12, 99 to max;
  reserved "TOP_STATUS_REMOVED", 'TOP_STATUS_LEGACY';

  TOP_STATUS_UNSPECIFIED = 0;
  TOP_STATUS_ACTIVE = 1;
  TOP_STATUS_LIVE = 1 [deprecated = true];
}

message Outer {
  option deprecated = false;
  option (example.msg_meta) = { version: 2, nested: { ok: true } };
  reserved 4, 9 to 11, 50 to max;
  reserved "old_field", "removed_name";

  enum State {
    reserved 3, 20 to 25;
    reserved "STATE_DROPPED";
    STATE_UNSPECIFIED = 0;
    STATE_READY = 1;
    STATE_LEGACY = 2 [deprecated = true];
  }

  message Inner {
    option (example.inner_opt) = "hello " "world";
    reserved 7;

    message Deep {
      string label = 1 [json_name = "displayLabel"];
    }

    State state = 1;
    Deep deep = 2;
    Outer.State qualified_state = 3 [deprecated = true];
    TopStatus top_status = 4;
  }

  State state = 1;
  Inner inner = 2;
  Inner.Deep deep = 3;
  string legacy_name = 5 [deprecated = true, json_name = "legacyAlias"];
  map<string, Inner> indexed = 6 [deprecated = true, (example.map_opt) = { key: "val" }];
  repeated State states = 7 [packed = true];

  oneof payload {
    option (example.oneof_opt) = true;
    Inner inner_choice = 12 [deprecated = true];
    string custom_text = 13 [json_name = "customTextOverride"];
  }
}

message Sibling {
  Outer.Inner inner = 1;
  Outer.State state = 2;
  Outer.Inner.Deep deep = 3;
  .example.v1.Outer.State rooted_state = 4;
  google.protobuf.Timestamp updated_at = 5;
}

service ExampleService {
  option deprecated = false;
  rpc GetOuter(Outer) returns (Sibling) {
    option deprecated = true;
    option idempotency_level = NO_SIDE_EFFECTS;
  }
}
`;

describe("Proto3 parser and generator hardening", () => {
  it("parses reserved statements, field options, file/message/rpc options, and nested types", () => {
    const file = parseProtoSource(EVOLVED_PROTO, "example/v1/evolved.proto");
    expect(file.pkg).toBe("example.v1");

    // 1. File-level options (including aggregate custom options)
    expect(file.options).toHaveLength(3);
    expect(file.options[0]).toEqual({
      name: "go_package",
      value: "github.com/example/gen/example/v1;examplev1",
    });
    expect(file.options[1]).toEqual({ name: "java_multiple_files", value: "true" });
    expect(file.options[2]?.name).toBe("(example.custom_file_opt)");

    // 2. Enum reserved + allow_alias + value options
    expect(file.enums).toHaveLength(1);
    const topEnum = file.enums[0]!;
    expect(topEnum.reserved).toEqual([
      {
        ranges: [
          { start: 2, end: 2 },
          { start: 10, end: 12 },
          { start: 99, end: "max" },
        ],
        names: [],
      },
      {
        ranges: [],
        names: ["TOP_STATUS_REMOVED", "TOP_STATUS_LEGACY"],
      },
    ]);
    expect(topEnum.values[2]?.deprecated).toBe(true);

    // 3. Message reserved + options + nested enum + nested messages (2 levels deep)
    const outer = file.messages.find((m) => m.name === "Outer")!;
    expect(outer.options).toHaveLength(2);
    expect(outer.reserved).toEqual([
      {
        ranges: [
          { start: 4, end: 4 },
          { start: 9, end: 11 },
          { start: 50, end: "max" },
        ],
        names: [],
      },
      { ranges: [], names: ["old_field", "removed_name"] },
    ]);
    expect(outer.nestedEnums).toHaveLength(1);
    expect(outer.nestedEnums[0]?.fullName).toBe("example.v1.Outer.State");
    expect(outer.nestedEnums[0]?.reserved).toHaveLength(2);
    expect(outer.nestedMessages).toHaveLength(1);
    const inner = outer.nestedMessages[0]!;
    expect(inner.fullName).toBe("example.v1.Outer.Inner");
    expect(inner.options[0]).toEqual({ name: "(example.inner_opt)", value: "hello world" });
    expect(inner.nestedMessages[0]?.fullName).toBe("example.v1.Outer.Inner.Deep");
    expect(inner.nestedMessages[0]?.fields[0]?.jsonName).toBe("displayLabel");

    // 4. Field options on regular, map, and oneof fields
    const legacyField = outer.fields.find((f) => f.name === "legacy_name")!;
    expect(legacyField.deprecated).toBe(true);
    expect(legacyField.jsonName).toBe("legacyAlias");

    const mapField = outer.fields.find((f) => f.name === "indexed")!;
    expect(mapField.isMap).toBe(true);
    expect(mapField.deprecated).toBe(true);
    expect(mapField.options).toHaveLength(2);

    const oneofInner = outer.fields.find((f) => f.name === "inner_choice")!;
    expect(oneofInner.oneof).toBe("payload");
    expect(oneofInner.deprecated).toBe(true);

    const oneofCustom = outer.fields.find((f) => f.name === "custom_text")!;
    expect(oneofCustom.oneof).toBe("payload");
    expect(oneofCustom.jsonName).toBe("customTextOverride");

    // 5. Service & RPC block options
    expect(file.services).toHaveLength(1);
    expect(file.services[0]?.methods[0]?.options).toHaveLength(2);
  });

  it("resolves nested lexical scopes and emits valid TS types and codecs", () => {
    const file = parseProtoSource(EVOLVED_PROTO, "example/v1/evolved.proto");
    const schema = buildSchema([file]);

    expect(schema.allEnums.map((e) => e.tsName)).toEqual(["TopStatus", "Outer_State"]);
    expect(schema.allMessages.map((m) => m.tsName)).toEqual([
      "Outer",
      "Outer_Inner",
      "Outer_Inner_Deep",
      "Sibling",
    ]);

    const typesOut = generateTypes(schema, {
      contractCommit: "test-commit",
      contractVersion: "v1",
    });
    expect(typesOut).toContain("export type Outer_State =");
    expect(typesOut).toContain("export interface Outer_Inner {");
    expect(typesOut).toContain("export interface Outer_Inner_Deep {");
    expect(typesOut).toContain("  displayLabel?: string;");
    expect(typesOut).toContain("  /** @deprecated */\n  legacyAlias?: string;");
    expect(typesOut).toContain("  /** @deprecated */\n  indexed?: Record<string, Outer_Inner>;");
    expect(typesOut).toContain("  customTextOverride?: string;");

    const codecsOut = generateCodecs(schema, { contractCommit: "test-commit" });
    // Enum alias deduplication prevents duplicate numeric keys in *_BY_NUMBER.
    const topByNumberBlock = codecsOut.slice(
      codecsOut.indexOf("const TopStatus_BY_NUMBER"),
      codecsOut.indexOf("const Outer_State_BY_NAME"),
    );
    expect(topByNumberBlock.match(/\b1:/g)).toHaveLength(1);
    expect(codecsOut).toContain("export const Outer_Inner_DeepCodec: MessageCodec<Outer_Inner_Deep>");
    expect(codecsOut).toContain("encodeOuter_Inner(v)");
    expect(codecsOut).toContain("decodeOuter_Inner_Deep(r.bytes())");
    expect(codecsOut).toContain('"/example.v1.ExampleService/GetOuter"');
  });

  it("rejects malformed reserved statements", () => {
    expect(() =>
      parseProtoSource(`syntax = "proto3"; message Bad { reserved ; }`, "bad.proto"),
    ).toThrow(/empty reserved/);
  });
});
