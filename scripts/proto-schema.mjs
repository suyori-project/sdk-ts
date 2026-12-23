/**
 * Proto3 schema registry, TypeScript identifier disambiguation, and
 * lexical scope type resolution (supporting nested messages and enums).
 */

import { SCALARS, WELL_KNOWN } from "./proto-lexer.mjs";

function pkgPrefix(pkg) {
  const parts = pkg.split(".").filter((p) => p !== "suyori" && !/^v\d+$/.test(p));
  return parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join("");
}

export function buildSchema(files) {
  const enumByFull = new Map();
  const msgByFull = new Map();
  const allEnums = [];
  const allMessages = [];
  const allServices = [];

  function registerMessage(m) {
    msgByFull.set(m.fullName, m);
    allMessages.push(m);
    for (const ne of m.nestedEnums) {
      enumByFull.set(ne.fullName, ne);
      allEnums.push(ne);
    }
    for (const nm of m.nestedMessages) {
      registerMessage(nm);
    }
  }

  for (const f of files) {
    for (const e of f.enums) {
      enumByFull.set(e.fullName, e);
      allEnums.push(e);
    }
    for (const m of f.messages) {
      registerMessage(m);
    }
    for (const s of f.services) {
      allServices.push(s);
    }
  }

  // Assign deterministic unique TypeScript identifiers when a flat name collides across packages.
  const nameCounts = new Map();
  for (const e of allEnums) nameCounts.set(e.flatName, (nameCounts.get(e.flatName) ?? 0) + 1);
  for (const m of allMessages) nameCounts.set(m.flatName, (nameCounts.get(m.flatName) ?? 0) + 1);

  for (const e of allEnums) {
    e.tsName = nameCounts.get(e.flatName) > 1 ? `${pkgPrefix(e.pkg)}${e.flatName}` : e.flatName;
  }
  for (const m of allMessages) {
    m.tsName = nameCounts.get(m.flatName) > 1 ? `${pkgPrefix(m.pkg)}${m.flatName}` : m.flatName;
  }

  function lookupFull(fullName) {
    if (enumByFull.has(fullName)) return { kind: "enum", def: enumByFull.get(fullName) };
    if (msgByFull.has(fullName)) return { kind: "message", def: msgByFull.get(fullName) };
    return null;
  }

  function resolveType(raw, pkg, scopeChain = []) {
    if (SCALARS.has(raw)) return { kind: "scalar", name: raw };
    const isRooted = raw.startsWith(".");
    const stripped = isRooted ? raw.slice(1) : raw;
    if (WELL_KNOWN[stripped]) return { kind: "wkt", name: stripped, ...WELL_KNOWN[stripped] };

    if (isRooted) {
      const hit = lookupFull(stripped);
      if (hit) return hit;
      throw new Error(`Unresolved rooted protobuf type "${raw}"`);
    }

    // Walk enclosing nested message scopes from innermost outward.
    for (let depth = scopeChain.length; depth >= 0; depth--) {
      const parts = [];
      if (pkg) parts.push(pkg);
      if (depth > 0) parts.push(...scopeChain.slice(0, depth));
      parts.push(stripped);
      const hit = lookupFull(parts.join("."));
      if (hit) return hit;
    }

    // Walk enclosing package prefixes per Protobuf lexical scoping rules.
    if (pkg) {
      const pkgParts = pkg.split(".");
      for (let len = pkgParts.length - 1; len >= 1; len--) {
        const hit = lookupFull(`${pkgParts.slice(0, len).join(".")}.${stripped}`);
        if (hit) return hit;
      }
    }

    const globalHit = lookupFull(stripped);
    if (globalHit) return globalHit;

    throw new Error(`Unresolved protobuf type "${raw}" in package "${pkg}" (scope: [${scopeChain.join(".")}])`);
  }

  return { files, enumByFull, msgByFull, allEnums, allMessages, allServices, resolveType };
}
