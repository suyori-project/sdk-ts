export interface ProtoOption {
  name: string;
  value: string;
}

export interface ProtoReservedRange {
  start: number;
  end: number | "max";
}

export interface ProtoReserved {
  ranges: ProtoReservedRange[];
  names: string[];
}

export interface ProtoEnumValue {
  name: string;
  number: number;
  deprecated: boolean;
  options: ProtoOption[];
}

export interface ProtoEnum {
  pkg: string;
  name: string;
  parentScope: string[];
  scopedName: string;
  flatName: string;
  fullName: string;
  tsName?: string;
  values: ProtoEnumValue[];
  options: ProtoOption[];
  reserved: ProtoReserved[];
}

export interface ProtoField {
  name: string;
  jsonName: string;
  type: string;
  number: number;
  repeated: boolean;
  optional: boolean;
  isMap: boolean;
  mapKey: string | null;
  mapValue: string | null;
  oneof: string | null;
  deprecated: boolean;
  options: ProtoOption[];
}

export interface ProtoOneof {
  name: string;
  jsonName: string;
  variants: ProtoField[];
  options: ProtoOption[];
}

export interface ProtoMessage {
  pkg: string;
  name: string;
  parentScope: string[];
  scopeChain: string[];
  scopedName: string;
  flatName: string;
  fullName: string;
  tsName?: string;
  fields: ProtoField[];
  oneofs: ProtoOneof[];
  nestedEnums: ProtoEnum[];
  nestedMessages: ProtoMessage[];
  options: ProtoOption[];
  reserved: ProtoReserved[];
}

export interface ProtoMethod {
  name: string;
  inputType: string;
  outputType: string;
  clientStreaming: boolean;
  serverStreaming: boolean;
  options: ProtoOption[];
}

export interface ProtoService {
  pkg: string;
  name: string;
  fullName: string;
  methods: ProtoMethod[];
  options: ProtoOption[];
}

export interface ProtoFile {
  relPath: string;
  pkg: string;
  options: ProtoOption[];
  enums: ProtoEnum[];
  messages: ProtoMessage[];
  services: ProtoService[];
}

export type ResolvedType =
  | { kind: "scalar"; name: string }
  | { kind: "wkt"; name: string; ts: string; wire: "timestamp" | "struct" | "field_mask" }
  | { kind: "enum"; def: ProtoEnum }
  | { kind: "message"; def: ProtoMessage };

export interface ProtoSchema {
  files: ProtoFile[];
  enumByFull: Map<string, ProtoEnum>;
  msgByFull: Map<string, ProtoMessage>;
  allEnums: ProtoEnum[];
  allMessages: ProtoMessage[];
  allServices: ProtoService[];
  resolveType(raw: string, pkg: string, scopeChain?: string[]): ResolvedType;
}

export function collectProtoFiles(dir: string): string[];
export function toCamel(snake: string): string;
export function stripComments(src: string): string;
export function tokenize(src: string): string[];
export function parseProtoSource(src: string, relPath?: string): ProtoFile;
export function parseProtoFile(filePath: string, protoRoot: string): ProtoFile;
export function buildSchema(files: ProtoFile[]): ProtoSchema;
