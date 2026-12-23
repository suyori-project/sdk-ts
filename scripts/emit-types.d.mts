import type { ProtoSchema } from "./proto-parser.mjs";

export function generateBarrel(meta: { contractCommit: string }): string;
export function generateTypes(
  schema: ProtoSchema,
  meta: { contractCommit: string; contractVersion: string },
): string;
