/**
 * Proto3 lexical helpers, file discovery, comment stripper, and tokenizer.
 */

import fs from "node:fs";
import path from "node:path";

export const SCALARS = new Set([
  "double", "float", "int32", "int64", "uint32", "uint64",
  "sint32", "sint64", "fixed32", "fixed64", "sfixed32", "sfixed64",
  "bool", "string", "bytes",
]);
export const VARINT_SCALARS = new Set(["int32", "int64", "uint32", "uint64", "sint32", "sint64", "bool"]);
export const FIXED32_SCALARS = new Set(["fixed32", "sfixed32", "float"]);
export const FIXED64_SCALARS = new Set(["fixed64", "sfixed64", "double"]);
export const WELL_KNOWN = {
  "google.protobuf.Timestamp": { ts: "TimestampString", wire: "timestamp" },
  "google.protobuf.Struct": { ts: "ProtoStruct", wire: "struct" },
  "google.protobuf.FieldMask": { ts: "ProtoFieldMask", wire: "field_mask" },
};

export function collectProtoFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectProtoFiles(full));
    else if (entry.name.endsWith(".proto")) out.push(full);
  }
  return out;
}

export function toCamel(snake) {
  return snake.replace(/_([a-z0-9])/g, (_, ch) => ch.toUpperCase());
}

export function stripComments(src) {
  let out = "";
  let i = 0;
  while (i < src.length) {
    if (src[i] === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
    } else if (src[i] === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i++;
      i += 2;
    } else if (src[i] === '"' || src[i] === "'") {
      const quote = src[i];
      out += src[i++];
      while (i < src.length && src[i] !== quote) {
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

export function tokenize(src) {
  const clean = stripComments(src);
  const tokens = [];
  const re =
    /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|-?(?:0[xX][0-9a-fA-F]+|[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)|\.?[A-Za-z_][A-Za-z0-9_.]*|[{}[\]()<>;=,:./+-]/g;
  let m;
  while ((m = re.exec(clean)) !== null) tokens.push(m[0]);
  return tokens;
}

export function isStringLiteral(tok) {
  return typeof tok === "string" && tok.length >= 2 && (
    (tok.startsWith('"') && tok.endsWith('"')) ||
    (tok.startsWith("'") && tok.endsWith("'"))
  );
}

export function unquoteString(tok) {
  const inner = tok.slice(1, -1);
  return inner.replace(/\\(.)/g, (_, esc) => {
    switch (esc) {
      case "n": return "\n";
      case "r": return "\r";
      case "t": return "\t";
      case "\\": return "\\";
      case '"': return '"';
      case "'": return "'";
      default: return esc;
    }
  });
}

export function parseIntToken(tok, label, fileLabel) {
  if (typeof tok !== "string" || !/^-?(?:0[xX][0-9a-fA-F]+|[0-9]+)$/.test(tok)) {
    throw new Error(`${fileLabel}: expected integer for ${label}, got "${tok}"`);
  }
  return Number.parseInt(tok, 0);
}
