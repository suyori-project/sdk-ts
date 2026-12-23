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
import { generateCodecs } from "./emit-codecs.mjs";
import { generateBarrel, generateTypes } from "./emit-types.mjs";
import { buildSchema, collectProtoFiles, parseProtoFile } from "./proto-parser.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");

function readLockField(lockText, name) {
  const match = lockText.match(new RegExp(`^${name}\\s*=\\s*"([^"]+)"`, "m"));
  if (!match) throw new Error(`Missing "${name}" in contracts.lock`);
  return match[1];
}

export function generateContractOutputs(protoRoot, { contractCommit, contractVersion }) {
  const files = collectProtoFiles(protoRoot).map((filePath) => parseProtoFile(filePath, protoRoot));
  const schema = buildSchema(files);
  return [
    ["src/contracts/v1.ts", generateBarrel({ contractCommit })],
    ["src/contracts/v1.types.ts", generateTypes(schema, { contractCommit, contractVersion })],
    ["src/contracts/v1.codecs.ts", generateCodecs(schema, { contractCommit })],
  ];
}

function main() {
  const args = process.argv.slice(2);
  const checkMode = args.includes("--check");
  const dirFlagIdx = args.indexOf("--contracts-dir");
  const lockText = fs.readFileSync(path.join(repoRoot, "contracts.lock"), "utf8");
  const contractCommit = readLockField(lockText, "commit");
  const contractVersion = readLockField(lockText, "contract_version");
  const contractsDir = path.resolve(
    dirFlagIdx >= 0 && args[dirFlagIdx + 1]
      ? args[dirFlagIdx + 1]
      : process.env.CONTRACTS_DIR ?? path.join(repoRoot, "..", "contracts"),
  );
  const protoRoot = path.join(contractsDir, "proto");
  if (!fs.existsSync(protoRoot)) {
    throw new Error(`Contracts proto directory not found: ${protoRoot}`);
  }

  const outputs = generateContractOutputs(protoRoot, { contractCommit, contractVersion });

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
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}
