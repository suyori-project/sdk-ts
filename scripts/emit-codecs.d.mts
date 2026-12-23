import type { ProtoSchema } from "./proto-parser.mjs";

export function generateCodecs(
  schema: ProtoSchema,
  meta: { contractCommit: string },
): string;
