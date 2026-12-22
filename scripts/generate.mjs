#!/usr/bin/env node
/**
 * Zero-dependency deterministic Proto3 -> TypeScript types & binary wire codec generator
 * for `suyori-project/contracts`.
 *
 * Usage:
 *   node scripts/generate.mjs [--contracts-dir <path>] [--check]
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
const checkMode = args.includes("--check");
const dirFlagIdx = args.indexOf("--contracts-dir");
const lockText = fs.readFileSync(path.join(repoRoot, "contracts.lock"), "utf8");

function readLockField(name) {
  const match = lockText.match(new RegExp(`^${name}\\s*=\\s*"([^"]+)"`, "m"));
  if (!match) throw new Error(`Missing "${name}" in contracts.lock`);
  return match[1];
}

const contractCommit = readLockField("commit");
const contractVersion = readLockField("contract_version");
const contractsDir = path.resolve(
  dirFlagIdx >= 0 && args[dirFlagIdx + 1]
    ? args[dirFlagIdx + 1]
    : process.env.CONTRACTS_DIR ?? path.join(repoRoot, "..", "contracts"),
);
const protoRoot = path.join(contractsDir, "proto");
if (!fs.existsSync(protoRoot)) {
  throw new Error(`Contracts proto directory not found: ${protoRoot}`);
}

const SCALARS = new Set([
  "double", "float", "int32", "int64", "uint32", "uint64",
  "sint32", "sint64", "fixed32", "fixed64", "sfixed32", "sfixed64",
  "bool", "string", "bytes",
]);
const VARINT_SCALARS = new Set(["int32", "int64", "uint32", "uint64", "sint32", "sint64", "bool"]);
const FIXED32_SCALARS = new Set(["fixed32", "sfixed32", "float"]);
const FIXED64_SCALARS = new Set(["fixed64", "sfixed64", "double"]);
const WELL_KNOWN = {
  "google.protobuf.Timestamp": { ts: "TimestampString", wire: "timestamp" },
  "google.protobuf.Struct": { ts: "ProtoStruct", wire: "struct" },
  "google.protobuf.FieldMask": { ts: "ProtoFieldMask", wire: "field_mask" },
};

function collectProtoFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectProtoFiles(full));
    else if (entry.name.endsWith(".proto")) out.push(full);
  }
  return out;
}

function stripComments(src) {
  let out = "";
  let i = 0;
  while (i < src.length) {
    if (src[i] === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
    } else if (src[i] === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i++;
      i += 2;
    } else if (src[i] === '"') {
      out += src[i++];
      while (i < src.length && src[i] !== '"') {
        if (src[i] === "\\") out += src[i++];
        if (i < src.length) out += src[i++];
      }
      if (i < src.length) out += src[i++];
    } else {
      out += src[i++];
    }
  }
  return out;
}

function tokenize(src) {
  const clean = stripComments(src);
  const tokens = [];
  const re = /"(?:\\.|[^"\\])*"|[A-Za-z_][A-Za-z0-9_.]*|-?[0-9]+|[{};=(),<>]/g;
  let m;
  while ((m = re.exec(clean)) !== null) tokens.push(m[0]);
  return tokens;
}

function parseProtoFile(filePath) {
  const tokens = tokenize(fs.readFileSync(filePath, "utf8"));
  let i = 0;
  const peek = () => tokens[i];
  const next = () => tokens[i++];
  const expect = (tok) => {
    const got = next();
    if (got !== tok) throw new Error(`${filePath}: expected "${tok}", got "${got}" at token ${i - 1}`);
  };

  const file = {
    relPath: path.relative(protoRoot, filePath).replace(/\\/g, "/"),
    pkg: "",
    enums: [],
    messages: [],
    services: [],
  };

  while (i < tokens.length) {
    const kw = next();
    if (kw === "syntax") {
      expect("="); next(); expect(";");
    } else if (kw === "package") {
      file.pkg = next(); expect(";");
    } else if (kw === "import") {
      if (peek() === "public" || peek() === "weak") next();
      next(); expect(";");
    } else if (kw === "enum") {
      const name = next();
      expect("{");
      const values = [];
      while (peek() !== "}") {
        if (peek() === "option") { while (next() !== ";"); continue; }
        const vName = next();
        expect("=");
        const vNum = Number(next());
        if (peek() === "[") { while (next() !== "]"); }
        expect(";");
        values.push({ name: vName, number: vNum });
      }
      expect("}");
      file.enums.push({ pkg: file.pkg, name, fullName: `${file.pkg}.${name}`, values });
    } else if (kw === "message") {
      const name = next();
      expect("{");
      const fields = [];
      const oneofs = [];
      while (peek() !== "}") {
        if (peek() === "oneof") {
          next();
          const oneofName = next();
          expect("{");
          const variants = [];
          while (peek() !== "}") {
            const fType = next();
            const fName = next();
            expect("=");
            const fNum = Number(next());
            expect(";");
            const field = { name: fName, jsonName: toCamel(fName), type: fType, number: fNum, repeated: false, optional: false, isMap: false, oneof: oneofName };
            fields.push(field);
            variants.push(field);
          }
          expect("}");
          oneofs.push({ name: oneofName, jsonName: toCamel(oneofName), variants });
          continue;
        }
        let repeated = false;
        let optional = false;
        if (peek() === "repeated") { repeated = true; next(); }
        else if (peek() === "optional") { optional = true; next(); }
        let fType = next();
        let isMap = false;
        let mapKey = null;
        let mapValue = null;
        if (fType === "map") {
          isMap = true;
          expect("<");
          mapKey = next();
          expect(",");
          mapValue = next();
          expect(">");
          fType = "map";
        }
        const fName = next();
        expect("=");
        const fNum = Number(next());
        expect(";");
        fields.push({ name: fName, jsonName: toCamel(fName), type: fType, number: fNum, repeated, optional, isMap, mapKey, mapValue, oneof: null });
      }
      expect("}");
      file.messages.push({ pkg: file.pkg, name, fullName: `${file.pkg}.${name}`, fields, oneofs });
    } else if (kw === "service") {
      const name = next();
      expect("{");
      const methods = [];
      while (peek() !== "}") {
        expect("rpc");
        const mName = next();
        expect("(");
        let clientStreaming = false;
        if (peek() === "stream") { clientStreaming = true; next(); }
        const inputType = next();
        expect(")");
        expect("returns");
        expect("(");
        let serverStreaming = false;
        if (peek() === "stream") { serverStreaming = true; next(); }
        const outputType = next();
        expect(")");
        if (peek() === "{") { expect("{"); expect("}"); } else { expect(";"); }
        methods.push({ name: mName, inputType, outputType, clientStreaming, serverStreaming });
      }
      expect("}");
      file.services.push({ pkg: file.pkg, name, fullName: `${file.pkg}.${name}`, methods });
    } else {
      throw new Error(`${filePath}: unexpected token "${kw}"`);
    }
  }
  return file;
}

function toCamel(snake) {
  return snake.replace(/_([a-z0-9])/g, (_, ch) => ch.toUpperCase());
}

function toScreamingPlural(name) {
  const words = name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toUpperCase();
  if (words.endsWith("Y") && !/[AEIOU]Y$/.test(words)) return `${words.slice(0, -1)}IES`;
  if (words.endsWith("S")) return `${words}ES`;
  return `${words}S`;
}

function pluginServiceKey(serviceName) {
  if (serviceName === "PluginService") return "plugin";
  const base = serviceName.replace(/PluginService$/, "").replace(/Service$/, "");
  return base.charAt(0).toLowerCase() + base.slice(1);
}

const files = collectProtoFiles(protoRoot).map(parseProtoFile);
const enumByFull = new Map();
const msgByFull = new Map();
const allEnums = [];
const allMessages = [];
const allServices = [];

for (const f of files) {
  for (const e of f.enums) {
    enumByFull.set(e.fullName, e);
    allEnums.push(e);
  }
  for (const m of f.messages) {
    msgByFull.set(m.fullName, m);
    allMessages.push(m);
  }
  for (const s of f.services) allServices.push(s);
}

// Assign deterministic unique TypeScript identifiers when a simple name collides across packages.
const nameCounts = new Map();
for (const e of allEnums) nameCounts.set(e.name, (nameCounts.get(e.name) ?? 0) + 1);
for (const m of allMessages) nameCounts.set(m.name, (nameCounts.get(m.name) ?? 0) + 1);

function pkgPrefix(pkg) {
  const parts = pkg.split(".").filter((p) => p !== "suyori" && !/^v\d+$/.test(p));
  return parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join("");
}

for (const e of allEnums) {
  e.tsName = nameCounts.get(e.name) > 1 ? `${pkgPrefix(e.pkg)}${e.name}` : e.name;
}
for (const m of allMessages) {
  m.tsName = nameCounts.get(m.name) > 1 ? `${pkgPrefix(m.pkg)}${m.name}` : m.name;
}

function resolveType(raw, pkg) {
  if (SCALARS.has(raw)) return { kind: "scalar", name: raw };
  if (WELL_KNOWN[raw]) return { kind: "wkt", name: raw, ...WELL_KNOWN[raw] };
  const stripped = raw.startsWith(".") ? raw.slice(1) : raw;
  const candidates = pkg ? [`${pkg}.${stripped}`, stripped] : [stripped];
  for (const c of candidates) {
    if (enumByFull.has(c)) return { kind: "enum", def: enumByFull.get(c) };
    if (msgByFull.has(c)) return { kind: "message", def: msgByFull.get(c) };
  }
  throw new Error(`Unresolved protobuf type "${raw}" in package "${pkg}"`);
}

function scalarTs(s) {
  if (s === "bool") return "boolean";
  if (s === "string") return "string";
  if (s === "bytes") return "BytesBase64 | Uint8Array";
  if (s === "uint64" || s === "fixed64") return "ProtoUint64";
  if (s === "int64" || s === "sint64" || s === "sfixed64") return "ProtoInt64";
  return "number";
}

function typeTs(ref) {
  if (ref.kind === "scalar") return scalarTs(ref.name);
  if (ref.kind === "wkt") return ref.ts;
  if (ref.kind === "enum") return ref.def.tsName;
  return ref.def.tsName;
}

function wireTypeFor(ref) {
  if (ref.kind === "enum") return "WIRE_VARINT";
  if (ref.kind === "scalar") {
    if (VARINT_SCALARS.has(ref.name)) return "WIRE_VARINT";
    if (FIXED32_SCALARS.has(ref.name)) return "WIRE_FIXED32";
    if (FIXED64_SCALARS.has(ref.name)) return "WIRE_FIXED64";
    return "WIRE_BYTES";
  }
  return "WIRE_BYTES";
}

function scalarWrite(wVar, scalar, expr) {
  switch (scalar) {
    case "bool": return `${wVar}.bool(${expr})`;
    case "string": return `${wVar}.string(${expr})`;
    case "bytes": return `${wVar}.bytes(toBytes(${expr}))`;
    case "int32": return `${wVar}.int32(${expr})`;
    case "uint32": return `${wVar}.uint32(${expr})`;
    case "sint32": return `${wVar}.sint32(${expr})`;
    case "int64": return `${wVar}.int64(${expr})`;
    case "uint64": return `${wVar}.uint64(${expr})`;
    case "sint64": return `${wVar}.sint64(${expr})`;
    case "fixed32": return `${wVar}.fixed32(${expr})`;
    case "sfixed32": return `${wVar}.sfixed32(${expr})`;
    case "float": return `${wVar}.float(${expr})`;
    case "fixed64": return `${wVar}.fixed64(${expr})`;
    case "sfixed64": return `${wVar}.sfixed64(${expr})`;
    case "double": return `${wVar}.double(${expr})`;
    default: throw new Error(`Unknown scalar ${scalar}`);
  }
}

function scalarRead(rVar, scalar) {
  if (scalar === "bytes") return `encodeBase64(${rVar}.bytes())`;
  return `${rVar}.${scalar}()`;
}

function scalarDefaultExpr(scalar) {
  if (scalar === "bool") return "false";
  if (scalar === "string" || scalar === "bytes") return '""';
  if (scalar.endsWith("64")) return '"0"';
  return "0";
}

function isZeroCheck(ref, expr) {
  if (ref.kind === "enum") {
    const z = ref.def.values.find((v) => v.number === 0)?.name;
    return `${expr} !== undefined && ${expr} !== ${JSON.stringify(z)}`;
  }
  if (ref.kind === "scalar") {
    if (ref.name === "bool") return `${expr} === true`;
    if (ref.name === "string") return `${expr} !== undefined && ${expr}.length > 0`;
    if (ref.name === "bytes") return `${expr} !== undefined && (${expr} instanceof Uint8Array ? ${expr}.byteLength > 0 : ${expr}.length > 0)`;
    if (ref.name.endsWith("64")) return `${expr} !== undefined && toBigInt(${expr}) !== 0n`;
    return `${expr} !== undefined && ${expr} !== 0`;
  }
  return `${expr} !== undefined`;
}

function generateTypes() {
  const usedWireTypes = new Set();
  const bodyLines = [];

  for (const e of allEnums) {
    const nonZero = e.values.filter((v) => v.number !== 0).map((v) => v.name);
    const allNames = e.values.map((v) => v.name);
    const constName = toScreamingPlural(e.tsName);
    const zeroVal = e.values.find((v) => v.number === 0)?.name;
    bodyLines.push(`export const ${constName} = [`);
    for (const v of nonZero) bodyLines.push(`  ${JSON.stringify(v)},`);
    bodyLines.push("] as const;");
    bodyLines.push(`export type Concrete${e.tsName} = (typeof ${constName})[number];`);
    if (zeroVal) {
      bodyLines.push(`export type ${e.tsName} = ${JSON.stringify(zeroVal)} | Concrete${e.tsName};`);
    } else {
      bodyLines.push(`export type ${e.tsName} = ${allNames.map((n) => JSON.stringify(n)).join(" | ")};`);
    }
    bodyLines.push("");
  }

  for (const m of allMessages) {
    bodyLines.push(`export interface ${m.tsName} {`);
    for (const f of m.fields) {
      if (f.isMap) {
        const valRef = resolveType(f.mapValue, m.pkg);
        const ts = typeTs(valRef);
        if (valRef.kind === "wkt") usedWireTypes.add(ts);
        if (valRef.kind === "scalar" && valRef.name === "bytes") usedWireTypes.add("BytesBase64");
        if (valRef.kind === "scalar" && (valRef.name === "uint64" || valRef.name === "fixed64")) usedWireTypes.add("ProtoUint64");
        if (valRef.kind === "scalar" && (valRef.name === "int64" || valRef.name === "sint64" || valRef.name === "sfixed64")) usedWireTypes.add("ProtoInt64");
        bodyLines.push(`  ${f.jsonName}?: Record<string, ${ts}>;`);
      } else {
        const ref = resolveType(f.type, m.pkg);
        const ts = typeTs(ref);
        if (ref.kind === "wkt") usedWireTypes.add(ts);
        if (ref.kind === "scalar" && ref.name === "bytes") usedWireTypes.add("BytesBase64");
        if (ref.kind === "scalar" && (ref.name === "uint64" || ref.name === "fixed64")) usedWireTypes.add("ProtoUint64");
        if (valRefIsInt64(ref)) usedWireTypes.add("ProtoInt64");
        bodyLines.push(`  ${f.jsonName}?: ${f.repeated ? `Array<${ts}>` : ts};`);
      }
    }
    bodyLines.push("}");
    bodyLines.push("");
  }

  const pluginServices = allServices.filter((s) => s.pkg === "suyori.plugin.v1");
  const publicServices = allServices.filter((s) => s.pkg === "suyori.api.v1");
  const opsService = allServices.find((s) => s.fullName === "suyori.ops.v1.OpsService");

  for (const s of pluginServices) {
    if (s.name === "PluginService") continue;
    bodyLines.push(`export interface ${s.name}Contract<TCtx = unknown> {`);
    for (const method of s.methods) {
      const inRef = resolveType(method.inputType, s.pkg);
      const outRef = resolveType(method.outputType, s.pkg);
      bodyLines.push(`  ${method.name}: UnaryRpcSignature<${typeTs(inRef)}, ${typeTs(outRef)}, TCtx>;`);
    }
    bodyLines.push("}");
    bodyLines.push("");
  }

  bodyLines.push("export const PLUGIN_SERVICE_NAMES = {");
  for (const s of pluginServices) {
    bodyLines.push(`  ${pluginServiceKey(s.name)}: ${JSON.stringify(s.fullName)},`);
  }
  bodyLines.push("} as const;");
  bodyLines.push("");

  bodyLines.push("export const PUBLIC_API_SERVICES = [");
  for (const s of publicServices) bodyLines.push(`  ${JSON.stringify(s.fullName)},`);
  bodyLines.push("] as const;");
  bodyLines.push("export type PublicApiServiceFullName = (typeof PUBLIC_API_SERVICES)[number];");
  bodyLines.push("");

  bodyLines.push(`export const OPS_SERVICE_NAME = ${JSON.stringify(opsService.fullName)} as const;`);
  bodyLines.push("export const READ_ONLY_OPS_METHODS = [");
  for (const method of opsService.methods) bodyLines.push(`  ${JSON.stringify(method.name)},`);
  bodyLines.push("] as const;");
  bodyLines.push("export type OpsMethodName = (typeof READ_ONLY_OPS_METHODS)[number];");
  bodyLines.push("");

  const importList = [...usedWireTypes].sort();
  const lines = [
    "// Code generated by scripts/generate.mjs. DO NOT EDIT.",
    `// Source: suyori-project/contracts @ ${contractCommit}`,
    "",
    ...(importList.length > 0 ? [`import type { ${importList.join(", ")} } from "../proto/wire.js";`] : []),
    'export type { BytesBase64, JsonPrimitive, JsonValue, ProtoFieldMask, ProtoInt64, ProtoStruct, ProtoUint64, TimestampString } from "../proto/wire.js";',
    "",
    `export const CONTRACT_VERSION = ${JSON.stringify(contractVersion)} as const;`,
    `export const CONTRACTS_COMMIT = ${JSON.stringify(contractCommit)} as const;`,
    "",
    "export type UnaryRpcSignature<TReq, TRes, TCtx = unknown> = (request: TReq, context: TCtx) => TRes | Promise<TRes>;",
    "",
    ...bodyLines,
  ];

  return `${lines.join("\n")}\n`;
}

function valRefIsInt64(ref) {
  return ref.kind === "scalar" && (ref.name === "int64" || ref.name === "sint64" || ref.name === "sfixed64");
}

function generateCodecs() {
  const lines = [
    "// Code generated by scripts/generate.mjs. DO NOT EDIT.",
    `// Source: suyori-project/contracts @ ${contractCommit}`,
    "",
    "import {",
    "  ProtoReader,",
    "  ProtoWriter,",
    "  WIRE_BYTES,",
    "  WIRE_FIXED32,",
    "  WIRE_FIXED64,",
    "  WIRE_VARINT,",
    "  decodeEnumValue,",
    "  decodeFieldMask,",
    "  decodeStruct,",
    "  decodeTimestamp,",
    "  encodeBase64,",
    "  encodeEnumValue,",
    "  encodeFieldMask,",
    "  encodeStruct,",
    "  encodeTimestamp,",
    "  toBigInt,",
    "  toBytes,",
    "  writePacked,",
    "  type MessageCodec,",
    "  type MethodDescriptor,",
    '} from "../proto/wire.js";',
    "import type {",
    ...allEnums.map((e) => `  ${e.tsName},`),
    ...allMessages.map((m) => `  ${m.tsName},`),
    '} from "./v1.types.js";',
    "",
    "void toBigInt;",
    "void writePacked;",
    "",
  ];

  for (const e of allEnums) {
    lines.push(`const ${e.tsName}_BY_NAME: Readonly<Record<string, number>> = {`);
    for (const v of e.values) lines.push(`  ${JSON.stringify(v.name)}: ${v.number},`);
    lines.push("};");
    lines.push(`const ${e.tsName}_BY_NUMBER: Readonly<Record<number, ${e.tsName}>> = {`);
    for (const v of e.values) lines.push(`  ${v.number}: ${JSON.stringify(v.name)},`);
    lines.push("};");
  }
  lines.push("");

  for (const m of allMessages) {
    const fnEnc = `encode${m.tsName}`;
    const fnDec = `decode${m.tsName}`;
    const paramName = m.fields.length === 0 ? "_msg" : "msg";
    lines.push(`function ${fnEnc}(${paramName}: ${m.tsName}): Uint8Array {`);
    lines.push("  const w = new ProtoWriter();");
    for (const f of m.fields) {
      const prop = `msg.${f.jsonName}`;
      if (f.isMap) {
        const keyRef = resolveType(f.mapKey, m.pkg);
        const valRef = resolveType(f.mapValue, m.pkg);
        lines.push(`  if (${prop} !== undefined) {`);
        lines.push(`    for (const [k, v] of Object.entries(${prop})) {`);
        lines.push("      const e = new ProtoWriter();");
        lines.push(`      e.tag(1, ${wireTypeFor(keyRef)}); ${scalarWrite("e", keyRef.name, "k")};`);
        if (valRef.kind === "scalar") {
          lines.push(`      e.tag(2, ${wireTypeFor(valRef)}); ${scalarWrite("e", valRef.name, "v")};`);
        } else if (valRef.kind === "enum") {
          lines.push(`      e.tag(2, WIRE_VARINT).int32(encodeEnumValue(v, ${valRef.def.tsName}_BY_NAME));`);
        } else if (valRef.kind === "wkt") {
          const encFn = valRef.wire === "timestamp" ? "encodeTimestamp" : valRef.wire === "struct" ? "encodeStruct" : "encodeFieldMask";
          lines.push(`      e.tag(2, WIRE_BYTES).bytes(${encFn}(v));`);
        } else {
          lines.push(`      e.tag(2, WIRE_BYTES).bytes(encode${valRef.def.tsName}(v));`);
        }
        lines.push(`      w.tag(${f.number}, WIRE_BYTES).bytes(e.finish());`);
        lines.push("    }");
        lines.push("  }");
      } else {
        const ref = resolveType(f.type, m.pkg);
        if (f.repeated) {
          lines.push(`  if (${prop} !== undefined && ${prop}.length > 0) {`);
          const packable = (ref.kind === "enum") || (ref.kind === "scalar" && (VARINT_SCALARS.has(ref.name) || FIXED32_SCALARS.has(ref.name) || FIXED64_SCALARS.has(ref.name)));
          if (packable) {
            lines.push(`    const items = ${prop};`);
            lines.push(`    writePacked(w, ${f.number}, (pw) => {`);
            lines.push("      for (const item of items) {");
            if (ref.kind === "enum") lines.push(`        pw.int32(encodeEnumValue(item, ${ref.def.tsName}_BY_NAME));`);
            else lines.push(`        ${scalarWrite("pw", ref.name, "item")};`);
            lines.push("      }");
            lines.push("    });");
          } else {
            lines.push(`    for (const item of ${prop}) {`);
            if (ref.kind === "scalar") lines.push(`      w.tag(${f.number}, WIRE_BYTES); ${scalarWrite("w", ref.name, "item")};`);
            else if (ref.kind === "wkt") {
              const encFn = ref.wire === "timestamp" ? "encodeTimestamp" : ref.wire === "struct" ? "encodeStruct" : "encodeFieldMask";
              lines.push(`      w.tag(${f.number}, WIRE_BYTES).bytes(${encFn}(item));`);
            } else lines.push(`      w.tag(${f.number}, WIRE_BYTES).bytes(encode${ref.def.tsName}(item));`);
            lines.push("    }");
          }
          lines.push("  }");
        } else {
          const cond = f.optional || f.oneof ? `${prop} !== undefined` : isZeroCheck(ref, prop);
          if (ref.kind === "scalar") {
            lines.push(`  if (${cond}) { w.tag(${f.number}, ${wireTypeFor(ref)}); ${scalarWrite("w", ref.name, prop)}; }`);
          } else if (ref.kind === "enum") {
            lines.push(`  if (${cond}) { w.tag(${f.number}, WIRE_VARINT).int32(encodeEnumValue(${prop}!, ${ref.def.tsName}_BY_NAME)); }`);
          } else if (ref.kind === "wkt") {
            const encFn = ref.wire === "timestamp" ? "encodeTimestamp" : ref.wire === "struct" ? "encodeStruct" : "encodeFieldMask";
            lines.push(`  if (${prop} !== undefined) { w.tag(${f.number}, WIRE_BYTES).bytes(${encFn}(${prop})); }`);
          } else {
            lines.push(`  if (${prop} !== undefined) { w.tag(${f.number}, WIRE_BYTES).bytes(encode${ref.def.tsName}(${prop})); }`);
          }
        }
      }
    }
    lines.push("  return w.finish();");
    lines.push("}");

    lines.push(`function ${fnDec}(bytes: Uint8Array): ${m.tsName} {`);
    lines.push("  const r = new ProtoReader(bytes);");
    lines.push(`  const out: ${m.tsName} = {};`);
    lines.push("  while (r.pos < r.length) {");
    lines.push("    const { fieldNumber, wireType } = r.tag();");
    lines.push("    switch (fieldNumber) {");
    for (const f of m.fields) {
      lines.push(`      case ${f.number}:`);
      if (f.isMap) {
        const keyRef = resolveType(f.mapKey, m.pkg);
        const valRef = resolveType(f.mapValue, m.pkg);
        lines.push("        if (wireType === WIRE_BYTES) {");
        lines.push("          const er = new ProtoReader(r.bytes());");
        lines.push(`          let k = ${scalarDefaultExpr(keyRef.name)};`);
        const valInit = valRef.kind === "scalar" ? scalarDefaultExpr(valRef.name) : valRef.kind === "enum" ? JSON.stringify(valRef.def.values.find((v) => v.number === 0)?.name ?? valRef.def.values[0].name) : valRef.kind === "wkt" ? (valRef.wire === "struct" ? "{}" : '""') : "{}";
        lines.push(`          let v: ${typeTs(valRef)} = ${valInit};`);
        lines.push("          while (er.pos < er.length) {");
        lines.push("            const et = er.tag();");
        lines.push(`            if (et.fieldNumber === 1 && et.wireType === ${wireTypeFor(keyRef)}) k = ${scalarRead("er", keyRef.name)};`);
        if (valRef.kind === "scalar") {
          lines.push(`            else if (et.fieldNumber === 2 && et.wireType === ${wireTypeFor(valRef)}) v = ${scalarRead("er", valRef.name)};`);
        } else if (valRef.kind === "enum") {
          const z = valRef.def.values.find((v) => v.number === 0)?.name ?? valRef.def.values[0].name;
          lines.push(`            else if (et.fieldNumber === 2 && et.wireType === WIRE_VARINT) v = decodeEnumValue(er.int32(), ${valRef.def.tsName}_BY_NUMBER, ${JSON.stringify(z)});`);
        } else if (valRef.kind === "wkt") {
          const decFn = valRef.wire === "timestamp" ? "decodeTimestamp" : valRef.wire === "struct" ? "decodeStruct" : "decodeFieldMask";
          lines.push(`            else if (et.fieldNumber === 2 && et.wireType === WIRE_BYTES) v = ${decFn}(er.bytes());`);
        } else {
          lines.push(`            else if (et.fieldNumber === 2 && et.wireType === WIRE_BYTES) v = decode${valRef.def.tsName}(er.bytes());`);
        }
        lines.push("            else er.skip(et.wireType);");
        lines.push("          }");
        lines.push(`          (out.${f.jsonName} ??= {})[String(k)] = v;`);
        lines.push("        } else r.skip(wireType);");
      } else {
        const ref = resolveType(f.type, m.pkg);
        if (f.repeated) {
          const packable = (ref.kind === "enum") || (ref.kind === "scalar" && (VARINT_SCALARS.has(ref.name) || FIXED32_SCALARS.has(ref.name) || FIXED64_SCALARS.has(ref.name)));
          if (packable) {
            const wt = wireTypeFor(ref);
            const itemExpr = ref.kind === "enum"
              ? `decodeEnumValue(pr.int32(), ${ref.def.tsName}_BY_NUMBER, ${JSON.stringify(ref.def.values.find((v) => v.number === 0)?.name ?? ref.def.values[0].name)})`
              : scalarRead("pr", ref.name);
            const singleExpr = ref.kind === "enum"
              ? `decodeEnumValue(r.int32(), ${ref.def.tsName}_BY_NUMBER, ${JSON.stringify(ref.def.values.find((v) => v.number === 0)?.name ?? ref.def.values[0].name)})`
              : scalarRead("r", ref.name);
            lines.push(`        if (wireType === WIRE_BYTES) {`);
            lines.push(`          const pr = new ProtoReader(r.bytes());`);
            lines.push(`          const arr = (out.${f.jsonName} ??= []);`);
            lines.push(`          while (pr.pos < pr.length) arr.push(${itemExpr});`);
            lines.push(`        } else if (wireType === ${wt}) {`);
            lines.push(`          (out.${f.jsonName} ??= []).push(${singleExpr});`);
            lines.push("        } else r.skip(wireType);");
          } else if (ref.kind === "scalar") {
            lines.push(`        if (wireType === WIRE_BYTES) (out.${f.jsonName} ??= []).push(${scalarRead("r", ref.name)}); else r.skip(wireType);`);
          } else if (ref.kind === "wkt") {
            const decFn = ref.wire === "timestamp" ? "decodeTimestamp" : ref.wire === "struct" ? "decodeStruct" : "decodeFieldMask";
            lines.push(`        if (wireType === WIRE_BYTES) (out.${f.jsonName} ??= []).push(${decFn}(r.bytes())); else r.skip(wireType);`);
          } else {
            lines.push(`        if (wireType === WIRE_BYTES) (out.${f.jsonName} ??= []).push(decode${ref.def.tsName}(r.bytes())); else r.skip(wireType);`);
          }
        } else if (ref.kind === "scalar") {
          lines.push(`        if (wireType === ${wireTypeFor(ref)}) out.${f.jsonName} = ${scalarRead("r", ref.name)}; else r.skip(wireType);`);
        } else if (ref.kind === "enum") {
          const z = ref.def.values.find((v) => v.number === 0)?.name ?? ref.def.values[0].name;
          lines.push(`        if (wireType === WIRE_VARINT) out.${f.jsonName} = decodeEnumValue(r.int32(), ${ref.def.tsName}_BY_NUMBER, ${JSON.stringify(z)}); else r.skip(wireType);`);
        } else if (ref.kind === "wkt") {
          const decFn = ref.wire === "timestamp" ? "decodeTimestamp" : ref.wire === "struct" ? "decodeStruct" : "decodeFieldMask";
          lines.push(`        if (wireType === WIRE_BYTES) out.${f.jsonName} = ${decFn}(r.bytes()); else r.skip(wireType);`);
        } else {
          lines.push(`        if (wireType === WIRE_BYTES) out.${f.jsonName} = decode${ref.def.tsName}(r.bytes()); else r.skip(wireType);`);
        }
      }
      lines.push("        break;");
    }
    lines.push("      default:");
    lines.push("        r.skip(wireType);");
    lines.push("    }");
    lines.push("  }");
    lines.push("  return out;");
    lines.push("}");
    lines.push(`export const ${m.tsName}Codec: MessageCodec<${m.tsName}> = { typeName: ${JSON.stringify(m.fullName)}, encode: ${fnEnc}, decode: ${fnDec} };`);
    lines.push("");
  }

  lines.push("export const METHOD_DESCRIPTORS: Readonly<Record<string, MethodDescriptor>> = {");
  for (const s of allServices) {
    for (const method of s.methods) {
      const inRef = resolveType(method.inputType, s.pkg);
      const outRef = resolveType(method.outputType, s.pkg);
      const procPath = `/${s.fullName}/${method.name}`;
      lines.push(`  ${JSON.stringify(procPath)}: { service: ${JSON.stringify(s.fullName)}, method: ${JSON.stringify(method.name)}, path: ${JSON.stringify(procPath)}, clientStreaming: ${method.clientStreaming}, serverStreaming: ${method.serverStreaming}, input: ${inRef.def.tsName}Codec as MessageCodec<unknown>, output: ${outRef.def.tsName}Codec as MessageCodec<unknown> },`);
    }
  }
  lines.push("};");
  lines.push("");

  return `${lines.join("\n")}\n`;
}

function generateBarrel() {
  return [
    "// Code generated by scripts/generate.mjs. DO NOT EDIT.",
    `// Source: suyori-project/contracts @ ${contractCommit}`,
    'export * from "./v1.types.js";',
    'export * from "./v1.codecs.js";',
    "",
  ].join("\n");
}

const outputs = [
  ["src/contracts/v1.ts", generateBarrel()],
  ["src/contracts/v1.types.ts", generateTypes()],
  ["src/contracts/v1.codecs.ts", generateCodecs()],
];

let drifted = false;
for (const [relPath, content] of outputs) {
  const fullPath = path.join(repoRoot, relPath);
  if (checkMode) {
    const existing = fs.existsSync(fullPath) ? fs.readFileSync(fullPath, "utf8") : null;
    if (existing !== content) {
      console.error(`Generated file out of date: ${relPath}`);
      drifted = true;
    }
  } else {
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content, "utf8");
    console.log(`Generated ${relPath} (${content.split("\n").length} lines)`);
  }
}

if (drifted) {
  console.error("Run `npm run generate` to update generated contract files.");
  process.exit(1);
}
if (checkMode) {
  console.log(`All generated contract files match contracts @ ${contractCommit}`);
}
