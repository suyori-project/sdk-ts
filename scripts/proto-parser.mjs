/**
 * Zero-dependency Proto3 recursive-descent parser for `suyori-project/contracts`.
 *
 * Supports `reserved` statements (messages and enums), `[...]` field/enum-value
 * options (`deprecated`, `json_name`, custom options), file/message/enum/oneof/
 * service/rpc `option` statements, and nested `message` and `enum` definitions.
 */

import fs from "node:fs";
import path from "node:path";
import {
  isStringLiteral,
  parseIntToken,
  toCamel,
  tokenize,
  unquoteString,
} from "./proto-lexer.mjs";

export {
  FIXED32_SCALARS,
  FIXED64_SCALARS,
  SCALARS,
  VARINT_SCALARS,
  WELL_KNOWN,
  collectProtoFiles,
  stripComments,
  toCamel,
  tokenize,
} from "./proto-lexer.mjs";
export { buildSchema } from "./proto-schema.mjs";

export function parseProtoSource(src, relPath = "<memory>") {
  const tokens = tokenize(src);
  let i = 0;
  const peek = () => tokens[i];
  const next = () => tokens[i++];
  const expect = (tok) => {
    const got = next();
    if (got !== tok) throw new Error(`${relPath}: expected "${tok}", got "${got}" at token ${i - 1}`);
  };

  function parseOptionName() {
    const parts = [];
    while (peek() !== undefined && !["=", ";", "]", ","].includes(peek())) {
      const tok = next();
      if (tok === "(") {
        const inner = next();
        if (inner === undefined) throw new Error(`${relPath}: unterminated option name`);
        expect(")");
        parts.push(`(${inner})`);
      } else {
        parts.push(tok);
      }
    }
    if (parts.length === 0) throw new Error(`${relPath}: expected option name at token ${i}`);
    return parts.join("");
  }

  function skipBalanced(openTok, closeTok) {
    expect(openTok);
    const out = [openTok];
    let depth = 1;
    while (depth > 0) {
      const tok = next();
      if (tok === undefined) throw new Error(`${relPath}: unterminated "${openTok}"`);
      if (tok === openTok) depth++;
      else if (tok === closeTok) depth--;
      out.push(tok);
    }
    return out.join(" ");
  }

  function parseOptionValue() {
    const tok = peek();
    if (tok === undefined) throw new Error(`${relPath}: expected option value at EOF`);
    if (tok === "{") return skipBalanced("{", "}");
    if (tok === "[") return skipBalanced("[", "]");
    if (isStringLiteral(tok)) {
      let combined = "";
      while (isStringLiteral(peek())) combined += unquoteString(next());
      return combined;
    }
    if (tok === "-" || tok === "+") {
      const sign = next();
      const rhs = next();
      if (rhs === undefined) throw new Error(`${relPath}: expected value after "${sign}"`);
      return `${sign}${rhs}`;
    }
    return next();
  }

  function parseOptionStatement() {
    expect("option");
    const name = parseOptionName();
    expect("=");
    const value = parseOptionValue();
    expect(";");
    return { name, value };
  }

  function parseFieldOptions() {
    const options = [];
    let deprecated = false;
    let jsonName = null;
    if (peek() !== "[") return { options, deprecated, jsonName };
    expect("[");
    while (peek() !== "]") {
      if (peek() === undefined) throw new Error(`${relPath}: unterminated field options "["`);
      const name = parseOptionName();
      expect("=");
      const value = parseOptionValue();
      options.push({ name, value });
      if (name === "deprecated") deprecated = value === "true";
      else if (name === "json_name") jsonName = String(value);
      if (peek() === ",") { next(); continue; }
      break;
    }
    expect("]");
    return { options, deprecated, jsonName };
  }

  function parseReserved() {
    expect("reserved");
    const ranges = [];
    const names = [];
    if (peek() === undefined || peek() === ";") {
      throw new Error(`${relPath}: empty reserved statement`);
    }
    while (true) {
      const tok = next();
      if (tok === undefined || tok === ";" || tok === "{" || tok === "}") {
        throw new Error(`${relPath}: unexpected token "${tok}" in reserved statement`);
      }
      if (isStringLiteral(tok)) {
        names.push(unquoteString(tok));
      } else {
        const start = parseIntToken(tok, "reserved number", relPath);
        if (peek() === "to") {
          next();
          const endTok = next();
          const end = endTok === "max" ? "max" : parseIntToken(endTok, "reserved range end", relPath);
          ranges.push({ start, end });
        } else {
          ranges.push({ start, end: start });
        }
      }
      if (peek() === ",") { next(); continue; }
      expect(";");
      break;
    }
    return { ranges, names };
  }

  function parseEnum(pkg, parentScope) {
    const name = next();
    expect("{");
    const values = [];
    const options = [];
    const reserved = [];
    while (peek() !== "}") {
      if (peek() === undefined) throw new Error(`${relPath}: unterminated enum "${name}"`);
      if (peek() === ";") { next(); continue; }
      if (peek() === "option") { options.push(parseOptionStatement()); continue; }
      if (peek() === "reserved") { reserved.push(parseReserved()); continue; }
      const vName = next();
      expect("=");
      const vNum = parseIntToken(next(), `enum value ${vName}`, relPath);
      const vOpts = parseFieldOptions();
      expect(";");
      values.push({ name: vName, number: vNum, deprecated: vOpts.deprecated, options: vOpts.options });
    }
    expect("}");
    const scopedName = [...parentScope, name].join(".");
    const flatName = [...parentScope, name].join("_");
    return {
      pkg,
      name,
      parentScope: [...parentScope],
      scopedName,
      flatName,
      fullName: pkg ? `${pkg}.${scopedName}` : scopedName,
      values,
      options,
      reserved,
    };
  }

  function parseOneof(fields) {
    expect("oneof");
    const oneofName = next();
    expect("{");
    const variants = [];
    const options = [];
    while (peek() !== "}") {
      if (peek() === undefined) throw new Error(`${relPath}: unterminated oneof "${oneofName}"`);
      if (peek() === ";") { next(); continue; }
      if (peek() === "option") { options.push(parseOptionStatement()); continue; }
      const fType = next();
      const fName = next();
      expect("=");
      const fNum = parseIntToken(next(), `oneof field ${fName}`, relPath);
      const fOpts = parseFieldOptions();
      expect(";");
      const field = {
        name: fName,
        jsonName: fOpts.jsonName ?? toCamel(fName),
        type: fType,
        number: fNum,
        repeated: false,
        optional: false,
        isMap: false,
        mapKey: null,
        mapValue: null,
        oneof: oneofName,
        deprecated: fOpts.deprecated,
        options: fOpts.options,
      };
      fields.push(field);
      variants.push(field);
    }
    expect("}");
    return { name: oneofName, jsonName: toCamel(oneofName), variants, options };
  }

  function parseMessage(pkg, parentScope) {
    const name = next();
    expect("{");
    const innerScope = [...parentScope, name];
    const fields = [];
    const oneofs = [];
    const nestedEnums = [];
    const nestedMessages = [];
    const options = [];
    const reserved = [];

    while (peek() !== "}") {
      if (peek() === undefined) throw new Error(`${relPath}: unterminated message "${name}"`);
      if (peek() === ";") { next(); continue; }
      if (peek() === "option") { options.push(parseOptionStatement()); continue; }
      if (peek() === "reserved") { reserved.push(parseReserved()); continue; }
      if (peek() === "enum") { next(); nestedEnums.push(parseEnum(pkg, innerScope)); continue; }
      if (peek() === "message") { next(); nestedMessages.push(parseMessage(pkg, innerScope)); continue; }
      if (peek() === "oneof") { oneofs.push(parseOneof(fields)); continue; }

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
      const fNum = parseIntToken(next(), `field ${fName}`, relPath);
      const fOpts = parseFieldOptions();
      expect(";");
      fields.push({
        name: fName,
        jsonName: fOpts.jsonName ?? toCamel(fName),
        type: fType,
        number: fNum,
        repeated,
        optional,
        isMap,
        mapKey,
        mapValue,
        oneof: null,
        deprecated: fOpts.deprecated,
        options: fOpts.options,
      });
    }
    expect("}");
    const scopedName = innerScope.join(".");
    const flatName = innerScope.join("_");
    return {
      pkg,
      name,
      parentScope: [...parentScope],
      scopeChain: innerScope,
      scopedName,
      flatName,
      fullName: pkg ? `${pkg}.${scopedName}` : scopedName,
      fields,
      oneofs,
      nestedEnums,
      nestedMessages,
      options,
      reserved,
    };
  }

  function parseService(pkg) {
    const name = next();
    expect("{");
    const methods = [];
    const options = [];
    while (peek() !== "}") {
      if (peek() === undefined) throw new Error(`${relPath}: unterminated service "${name}"`);
      if (peek() === ";") { next(); continue; }
      if (peek() === "option") { options.push(parseOptionStatement()); continue; }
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
      const rpcOptions = [];
      if (peek() === "{") {
        expect("{");
        while (peek() !== "}") {
          if (peek() === undefined) throw new Error(`${relPath}: unterminated rpc "${mName}"`);
          if (peek() === ";") { next(); continue; }
          if (peek() === "option") { rpcOptions.push(parseOptionStatement()); continue; }
          throw new Error(`${relPath}: unexpected token "${peek()}" inside rpc "${mName}"`);
        }
        expect("}");
      } else {
        expect(";");
      }
      methods.push({ name: mName, inputType, outputType, clientStreaming, serverStreaming, options: rpcOptions });
    }
    expect("}");
    return { pkg, name, fullName: pkg ? `${pkg}.${name}` : name, methods, options };
  }

  const file = { relPath, pkg: "", options: [], enums: [], messages: [], services: [] };
  while (i < tokens.length) {
    const kw = next();
    if (kw === ";") continue;
    if (kw === "syntax" || kw === "edition") { expect("="); next(); expect(";"); }
    else if (kw === "package") { file.pkg = next(); expect(";"); }
    else if (kw === "import") { if (peek() === "public" || peek() === "weak") next(); next(); expect(";"); }
    else if (kw === "option") { i--; file.options.push(parseOptionStatement()); }
    else if (kw === "enum") file.enums.push(parseEnum(file.pkg, []));
    else if (kw === "message") file.messages.push(parseMessage(file.pkg, []));
    else if (kw === "service") file.services.push(parseService(file.pkg));
    else throw new Error(`${relPath}: unexpected token "${kw}"`);
  }
  return file;
}

export function parseProtoFile(filePath, protoRoot) {
  const relPath = path.relative(protoRoot, filePath).replace(/\\/g, "/");
  return parseProtoSource(fs.readFileSync(filePath, "utf8"), relPath);
}
