/**
 * Binary Protobuf wire codec & ConnectRPC method descriptor emitter
 * for `suyori-project/contracts`.
 */

import { FIXED32_SCALARS, FIXED64_SCALARS, VARINT_SCALARS } from "./proto-parser.mjs";
import { typeTs } from "./emit-types.mjs";

const VALID_IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

function propAccess(obj, prop) {
  return VALID_IDENT.test(prop) ? `${obj}.${prop}` : `${obj}[${JSON.stringify(prop)}]`;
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

function wktCodecName(wire, dir) {
  const prefix = dir === "encode" ? "encode" : "decode";
  if (wire === "timestamp") return `${prefix}Timestamp`;
  if (wire === "struct") return `${prefix}Struct`;
  return `${prefix}FieldMask`;
}

function isPackable(ref) {
  return (
    ref.kind === "enum" ||
    (ref.kind === "scalar" &&
      (VARINT_SCALARS.has(ref.name) || FIXED32_SCALARS.has(ref.name) || FIXED64_SCALARS.has(ref.name)))
  );
}

function emitEncoder(lines, m, resolveType) {
  const fnEnc = `encode${m.tsName}`;
  const paramName = m.fields.length === 0 ? "_msg" : "msg";
  lines.push(`function ${fnEnc}(${paramName}: ${m.tsName}): Uint8Array {`);
  lines.push("  const w = new ProtoWriter();");
  for (const f of m.fields) {
    const prop = propAccess("msg", f.jsonName);
    if (f.isMap) {
      const keyRef = resolveType(f.mapKey, m.pkg, m.scopeChain);
      const valRef = resolveType(f.mapValue, m.pkg, m.scopeChain);
      lines.push(`  if (${prop} !== undefined) {`);
      lines.push(`    for (const [k, v] of Object.entries(${prop})) {`);
      lines.push("      const e = new ProtoWriter();");
      lines.push(`      e.tag(1, ${wireTypeFor(keyRef)}); ${scalarWrite("e", keyRef.name, "k")};`);
      if (valRef.kind === "scalar") {
        lines.push(`      e.tag(2, ${wireTypeFor(valRef)}); ${scalarWrite("e", valRef.name, "v")};`);
      } else if (valRef.kind === "enum") {
        lines.push(`      e.tag(2, WIRE_VARINT).int32(encodeEnumValue(v, ${valRef.def.tsName}_BY_NAME));`);
      } else if (valRef.kind === "wkt") {
        lines.push(`      e.tag(2, WIRE_BYTES).bytes(${wktCodecName(valRef.wire, "encode")}(v));`);
      } else {
        lines.push(`      e.tag(2, WIRE_BYTES).bytes(encode${valRef.def.tsName}(v));`);
      }
      lines.push(`      w.tag(${f.number}, WIRE_BYTES).bytes(e.finish());`);
      lines.push("    }");
      lines.push("  }");
      continue;
    }

    const ref = resolveType(f.type, m.pkg, m.scopeChain);
    if (f.repeated) {
      lines.push(`  if (${prop} !== undefined && ${prop}.length > 0) {`);
      if (isPackable(ref)) {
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
        else if (ref.kind === "wkt") lines.push(`      w.tag(${f.number}, WIRE_BYTES).bytes(${wktCodecName(ref.wire, "encode")}(item));`);
        else lines.push(`      w.tag(${f.number}, WIRE_BYTES).bytes(encode${ref.def.tsName}(item));`);
        lines.push("    }");
      }
      lines.push("  }");
      continue;
    }

    const cond = f.optional || f.oneof ? `${prop} !== undefined` : isZeroCheck(ref, prop);
    if (ref.kind === "scalar") {
      lines.push(`  if (${cond}) { w.tag(${f.number}, ${wireTypeFor(ref)}); ${scalarWrite("w", ref.name, prop)}; }`);
    } else if (ref.kind === "enum") {
      lines.push(`  if (${cond}) { w.tag(${f.number}, WIRE_VARINT).int32(encodeEnumValue(${prop}!, ${ref.def.tsName}_BY_NAME)); }`);
    } else if (ref.kind === "wkt") {
      lines.push(`  if (${prop} !== undefined) { w.tag(${f.number}, WIRE_BYTES).bytes(${wktCodecName(ref.wire, "encode")}(${prop})); }`);
    } else {
      lines.push(`  if (${prop} !== undefined) { w.tag(${f.number}, WIRE_BYTES).bytes(encode${ref.def.tsName}(${prop})); }`);
    }
  }
  lines.push("  return w.finish();");
  lines.push("}");
}

function emitDecoder(lines, m, resolveType) {
  const fnDec = `decode${m.tsName}`;
  lines.push(`function ${fnDec}(bytes: Uint8Array): ${m.tsName} {`);
  lines.push("  const r = new ProtoReader(bytes);");
  lines.push(`  const out: ${m.tsName} = {};`);
  lines.push("  while (r.pos < r.length) {");
  lines.push("    const { fieldNumber, wireType } = r.tag();");
  lines.push("    switch (fieldNumber) {");
  for (const f of m.fields) {
    const target = propAccess("out", f.jsonName);
    lines.push(`      case ${f.number}:`);
    if (f.isMap) {
      const keyRef = resolveType(f.mapKey, m.pkg, m.scopeChain);
      const valRef = resolveType(f.mapValue, m.pkg, m.scopeChain);
      const valInit =
        valRef.kind === "scalar"
          ? scalarDefaultExpr(valRef.name)
          : valRef.kind === "enum"
            ? JSON.stringify(valRef.def.values.find((v) => v.number === 0)?.name ?? valRef.def.values[0].name)
            : valRef.kind === "wkt"
              ? (valRef.wire === "struct" ? "{}" : '""')
              : "{}";
      lines.push("        if (wireType === WIRE_BYTES) {");
      lines.push("          const er = new ProtoReader(r.bytes());");
      lines.push(`          let k = ${scalarDefaultExpr(keyRef.name)};`);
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
        lines.push(`            else if (et.fieldNumber === 2 && et.wireType === WIRE_BYTES) v = ${wktCodecName(valRef.wire, "decode")}(er.bytes());`);
      } else {
        lines.push(`            else if (et.fieldNumber === 2 && et.wireType === WIRE_BYTES) v = decode${valRef.def.tsName}(er.bytes());`);
      }
      lines.push("            else er.skip(et.wireType);");
      lines.push("          }");
      lines.push(`          (${target} ??= {})[String(k)] = v;`);
      lines.push("        } else r.skip(wireType);");
      lines.push("        break;");
      continue;
    }

    const ref = resolveType(f.type, m.pkg, m.scopeChain);
    if (f.repeated) {
      if (isPackable(ref)) {
        const wt = wireTypeFor(ref);
        const zeroName = ref.kind === "enum"
          ? JSON.stringify(ref.def.values.find((v) => v.number === 0)?.name ?? ref.def.values[0].name)
          : null;
        const itemExpr = ref.kind === "enum"
          ? `decodeEnumValue(pr.int32(), ${ref.def.tsName}_BY_NUMBER, ${zeroName})`
          : scalarRead("pr", ref.name);
        const singleExpr = ref.kind === "enum"
          ? `decodeEnumValue(r.int32(), ${ref.def.tsName}_BY_NUMBER, ${zeroName})`
          : scalarRead("r", ref.name);
        lines.push("        if (wireType === WIRE_BYTES) {");
        lines.push("          const pr = new ProtoReader(r.bytes());");
        lines.push(`          const arr = (${target} ??= []);`);
        lines.push(`          while (pr.pos < pr.length) arr.push(${itemExpr});`);
        lines.push(`        } else if (wireType === ${wt}) {`);
        lines.push(`          (${target} ??= []).push(${singleExpr});`);
        lines.push("        } else r.skip(wireType);");
      } else if (ref.kind === "scalar") {
        lines.push(`        if (wireType === WIRE_BYTES) (${target} ??= []).push(${scalarRead("r", ref.name)}); else r.skip(wireType);`);
      } else if (ref.kind === "wkt") {
        lines.push(`        if (wireType === WIRE_BYTES) (${target} ??= []).push(${wktCodecName(ref.wire, "decode")}(r.bytes())); else r.skip(wireType);`);
      } else {
        lines.push(`        if (wireType === WIRE_BYTES) (${target} ??= []).push(decode${ref.def.tsName}(r.bytes())); else r.skip(wireType);`);
      }
    } else if (ref.kind === "scalar") {
      lines.push(`        if (wireType === ${wireTypeFor(ref)}) ${target} = ${scalarRead("r", ref.name)}; else r.skip(wireType);`);
    } else if (ref.kind === "enum") {
      const z = ref.def.values.find((v) => v.number === 0)?.name ?? ref.def.values[0].name;
      lines.push(`        if (wireType === WIRE_VARINT) ${target} = decodeEnumValue(r.int32(), ${ref.def.tsName}_BY_NUMBER, ${JSON.stringify(z)}); else r.skip(wireType);`);
    } else if (ref.kind === "wkt") {
      lines.push(`        if (wireType === WIRE_BYTES) ${target} = ${wktCodecName(ref.wire, "decode")}(r.bytes()); else r.skip(wireType);`);
    } else {
      lines.push(`        if (wireType === WIRE_BYTES) ${target} = decode${ref.def.tsName}(r.bytes()); else r.skip(wireType);`);
    }
    lines.push("        break;");
  }
  lines.push("      default:");
  lines.push("        r.skip(wireType);");
  lines.push("    }");
  lines.push("  }");
  lines.push("  return out;");
  lines.push("}");
}

export function generateCodecs(schema, { contractCommit }) {
  const { allEnums, allMessages, allServices, resolveType } = schema;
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
    const seenNums = new Set();
    for (const v of e.values) {
      if (seenNums.has(v.number)) continue;
      seenNums.add(v.number);
      lines.push(`  ${v.number}: ${JSON.stringify(v.name)},`);
    }
    lines.push("};");
  }
  lines.push("");

  for (const m of allMessages) {
    emitEncoder(lines, m, resolveType);
    emitDecoder(lines, m, resolveType);
    lines.push(`export const ${m.tsName}Codec: MessageCodec<${m.tsName}> = { typeName: ${JSON.stringify(m.fullName)}, encode: encode${m.tsName}, decode: decode${m.tsName} };`);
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
