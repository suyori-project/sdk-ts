/**
 * Plugin authoring toolkit, Web Fetch / Node HTTP ConnectRPC JSON server runtime,
 * redacted secrets, manifest validation, and contract conformance verifier.
 */

import {
  CONTRACT_VERSION,
  type ConcreteHealthState,
  type ConcreteMediaDomain,
  type ConcretePluginCategory,
  type GetManifestResponse,
  type GetRateLimitStatusResponse,
  type HealthCheckResponse,
  type HealthState,
  type MediaDomain,
  PLUGIN_SERVICE_NAMES,
  type PluginCategory,
  type PluginManifest,
  type ProtoStruct,
  type RateLimitBucket,
  type ValidateConfigRequest,
  type ValidateConfigResponse,
} from "./contracts/v1.js";
import {
  ConnectClientError,
  type ConnectErrorCode,
  callUnary,
  connectCodeToHttpStatus,
} from "./transport.js";

/** Suyori identifier regex matching `schemas/v1/config.schema.json`. */
export const PLUGIN_IDENTIFIER_REGEX = /^[a-z][a-z0-9_-]{1,62}$/;

/** Strict SemVer 2.0.0 regular expression. */
export const SEMVER_REGEX =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

const REDACTED_LABEL = "[REDACTED]";

export class ManifestValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ManifestValidationError";
  }
}

export class PluginConformanceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PluginConformanceError";
  }
}

/** Validate a Suyori plugin identifier (`^[a-z][a-z0-9_-]{1,62}$`). */
export function validateIdentifier(id: string): void {
  if (!PLUGIN_IDENTIFIER_REGEX.test(id)) {
    throw new ManifestValidationError(
      `Invalid plugin identifier "${id}": must match ${PLUGIN_IDENTIFIER_REGEX.source}`,
    );
  }
}

/** Validate a strict SemVer 2.0.0 version string. */
export function validateSemVer(version: string): void {
  if (!SEMVER_REGEX.test(version)) {
    throw new ManifestValidationError(
      `Invalid plugin version "${version}": must be valid SemVer 2.0.0`,
    );
  }
}

/** Validate all invariants on a `PluginManifest`. */
export function validateManifest(manifest: PluginManifest): void {
  validateIdentifier(manifest.id);
  if (!manifest.name || manifest.name.trim().length === 0) {
    throw new ManifestValidationError("manifest.name must not be empty");
  }
  validateSemVer(manifest.version);
  if (manifest.contractVersion !== CONTRACT_VERSION) {
    throw new ManifestValidationError(
      `manifest.contractVersion "${manifest.contractVersion}" must equal "${CONTRACT_VERSION}"`,
    );
  }
  if (!manifest.licenseSpdx || manifest.licenseSpdx.trim().length === 0) {
    throw new ManifestValidationError("manifest.licenseSpdx must not be empty");
  }
  if (!Array.isArray(manifest.categories) || manifest.categories.length === 0) {
    throw new ManifestValidationError(
      "manifest.categories must contain at least one category",
    );
  }
  for (const cat of manifest.categories) {
    if (cat === "PLUGIN_CATEGORY_UNSPECIFIED") {
      throw new ManifestValidationError(
        "PLUGIN_CATEGORY_UNSPECIFIED is not allowed in manifest.categories",
      );
    }
  }
  if (manifest.supportedDomains) {
    for (const domain of manifest.supportedDomains) {
      if (domain === "MEDIA_DOMAIN_UNSPECIFIED") {
        throw new ManifestValidationError(
          "MEDIA_DOMAIN_UNSPECIFIED is not allowed in manifest.supportedDomains",
        );
      }
    }
  }
}

export interface ManifestIdentityInput {
  id: string;
  name: string;
  version: string;
  licenseSpdx: string;
  contractVersion?: string;
}

/**
 * Validated fluent builder for `suyori.plugin.v1.PluginManifest`.
 */
export class ManifestBuilder {
  private readonly id: string;
  private readonly name: string;
  private readonly version: string;
  private readonly licenseSpdx: string;
  private _contractVersion: string;
  private readonly categories: PluginCategory[] = [];
  private readonly supportedDomains: MediaDomain[] = [];
  private readonly egressHostsHint: string[] = [];
  private _supportsBatching = false;

  constructor(identity: ManifestIdentityInput);
  constructor(id: string, name: string, version: string, licenseSpdx: string);
  constructor(
    idOrIdentity: string | ManifestIdentityInput,
    name?: string,
    version?: string,
    licenseSpdx?: string,
  ) {
    if (typeof idOrIdentity === "string") {
      this.id = idOrIdentity;
      this.name = name ?? "";
      this.version = version ?? "";
      this.licenseSpdx = licenseSpdx ?? "";
      this._contractVersion = CONTRACT_VERSION;
    } else {
      this.id = idOrIdentity.id;
      this.name = idOrIdentity.name;
      this.version = idOrIdentity.version;
      this.licenseSpdx = idOrIdentity.licenseSpdx;
      this._contractVersion = idOrIdentity.contractVersion ?? CONTRACT_VERSION;
    }
  }

  /** Explicitly set the contract version (validated to equal `"v1"` on `build()`). */
  contractVersion(version: string): this {
    this._contractVersion = version;
    return this;
  }

  /** Declare an implemented plugin category (duplicates are ignored). */
  category(category: ConcretePluginCategory | PluginCategory): this {
    if (!this.categories.includes(category)) {
      this.categories.push(category);
    }
    return this;
  }

  /** Declare a supported canonical media domain (duplicates are ignored). */
  domain(domain: ConcreteMediaDomain | MediaDomain): this {
    if (!this.supportedDomains.includes(domain)) {
      this.supportedDomains.push(domain);
    }
    return this;
  }

  /** Declare an outbound egress host hint for narrow network policies. */
  egressHost(host: string): this {
    const trimmed = host.trim();
    if (trimmed.length > 0 && !this.egressHostsHint.includes(trimmed)) {
      this.egressHostsHint.push(trimmed);
    }
    return this;
  }

  /** Declare whether this plugin supports batched RPC operations. */
  supportsBatching(enabled: boolean): this {
    this._supportsBatching = enabled;
    return this;
  }

  /** Validate all invariants and construct an immutable `PluginManifest`. */
  build(): PluginManifest {
    const manifest: PluginManifest = {
      id: this.id,
      name: this.name,
      version: this.version,
      contractVersion: this._contractVersion,
      licenseSpdx: this.licenseSpdx,
      categories: [...this.categories],
      supportedDomains: [...this.supportedDomains],
      egressHostsHint: [...this.egressHostsHint],
      supportsBatching: this._supportsBatching,
    };
    validateManifest(manifest);
    return manifest;
  }
}

/**
 * Redacted secret string wrapper that prevents accidental leakage through
 * `toString()`, `toJSON()`, string interpolation, and `util.inspect`.
 */
export class SecretString {
  readonly #value: string;

  constructor(value: string) {
    this.#value = value;
  }

  /** Expose the raw secret string strictly at the point of use. */
  expose(): string {
    return this.#value;
  }

  isEmpty(): boolean {
    return this.#value.length === 0;
  }

  toString(): string {
    return REDACTED_LABEL;
  }

  toJSON(): string {
    return REDACTED_LABEL;
  }

  valueOf(): string {
    return REDACTED_LABEL;
  }

  [Symbol.for("nodejs.util.inspect.custom")](): string {
    return `SecretString(${REDACTED_LABEL})`;
  }
}

/** Structured result returned by `PluginLifecycle.healthCheck`. */
export interface HealthReportData {
  state: ConcreteHealthState | HealthState;
  message: string;
  details?: Record<string, string>;
  checkedAt?: string;
}

export const HealthReport = {
  healthy(
    message = "ok",
    details?: Record<string, string>,
  ): HealthReportData {
    return { state: "HEALTH_STATE_HEALTHY", message, details };
  },
  degraded(
    message: string,
    details?: Record<string, string>,
  ): HealthReportData {
    return { state: "HEALTH_STATE_DEGRADED", message, details };
  },
  unhealthy(
    message: string,
    details?: Record<string, string>,
  ): HealthReportData {
    return { state: "HEALTH_STATE_UNHEALTHY", message, details };
  },
} as const;

/** Structured result returned by `PluginLifecycle.validateConfig`. */
export interface ConfigValidationData {
  errors?: string[];
  warnings?: string[];
}

export const ConfigValidation = {
  ok(warnings: string[] = []): ConfigValidationData {
    return { errors: [], warnings };
  },
  invalid(errors: string[], warnings: string[] = []): ConfigValidationData {
    return { errors, warnings };
  },
} as const;

/** Lifecycle contract implemented by every Suyori plugin. */
export interface PluginLifecycle {
  manifest(): PluginManifest;
  healthCheck(): HealthReportData | Promise<HealthReportData>;
  validateConfig?(
    config: ProtoStruct | undefined,
  ): ConfigValidationData | Promise<ConfigValidationData>;
  rateLimits?(): RateLimitBucket[] | Promise<RateLimitBucket[]>;
}

export interface PluginRequestContext {
  readonly procedure: string;
  readonly headers: Headers;
  readonly signal: AbortSignal;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type PluginUnaryHandler<TReq = any, TRes = any> = (
  request: TReq,
  context: PluginRequestContext,
) => TRes | Promise<TRes>;

export type PluginRouteMap = Record<string, PluginUnaryHandler>;

export type PluginFetchHandler = (request: Request) => Promise<Response>;

/**
 * Helper to register a typed category service handler object into a `PluginRouteMap`.
 */
export function definePluginServiceRoutes<
  TService extends { [K in keyof TService]: PluginUnaryHandler },
>(serviceName: string, handlers: TService): PluginRouteMap {
  const normalizedService = serviceName.replace(/^\/+|\/+$/g, "");
  const routes: PluginRouteMap = {};
  for (const [method, handler] of Object.entries(handlers) as Array<
    [string, PluginUnaryHandler]
  >) {
    routes[`/${normalizedService}/${method}`] = handler;
  }
  return routes;
}

function normalizeProcedurePath(path: string): string {
  const trimmed = path.trim();
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

function connectErrorResponse(
  code: ConnectErrorCode,
  message: string,
  httpStatus: number = connectCodeToHttpStatus(code),
): Response {
  return jsonResponse({ code, message }, httpStatus);
}

/**
 * Build a ConnectRPC JSON Web Fetch handler (`(Request) => Promise<Response>`)
 * serving the mandatory `suyori.plugin.v1.PluginService` and any category routes.
 */
export function createPluginFetchHandler(
  lifecycle: PluginLifecycle,
  extraRoutes: PluginRouteMap = {},
): PluginFetchHandler {
  const routes = new Map<string, PluginUnaryHandler>();

  routes.set(
    `/${PLUGIN_SERVICE_NAMES.plugin}/GetManifest`,
    async (): Promise<GetManifestResponse> => ({
      manifest: lifecycle.manifest(),
    }),
  );

  routes.set(
    `/${PLUGIN_SERVICE_NAMES.plugin}/HealthCheck`,
    async (): Promise<HealthCheckResponse> => {
      const report = await lifecycle.healthCheck();
      return {
        state: report.state,
        message: report.message,
        checkedAt: report.checkedAt ?? new Date().toISOString(),
        details: report.details ?? {},
      };
    },
  );

  routes.set(
    `/${PLUGIN_SERVICE_NAMES.plugin}/ValidateConfig`,
    async (
      req: ValidateConfigRequest,
    ): Promise<ValidateConfigResponse> => {
      if (!lifecycle.validateConfig) {
        return { valid: true, errors: [], warnings: [] };
      }
      const result = await lifecycle.validateConfig(req?.config);
      const errors = result.errors ?? [];
      const warnings = result.warnings ?? [];
      return {
        valid: errors.length === 0,
        errors,
        warnings,
      };
    },
  );

  routes.set(
    `/${PLUGIN_SERVICE_NAMES.plugin}/GetRateLimitStatus`,
    async (): Promise<GetRateLimitStatusResponse> => ({
      buckets: lifecycle.rateLimits ? await lifecycle.rateLimits() : [],
    }),
  );

  for (const [rawPath, handler] of Object.entries(extraRoutes)) {
    const path = normalizeProcedurePath(rawPath);
    if (path.startsWith(`/${PLUGIN_SERVICE_NAMES.plugin}/`)) {
      throw new Error(
        `Cannot override mandatory ${PLUGIN_SERVICE_NAMES.plugin} route "${path}" via extraRoutes`,
      );
    }
    routes.set(path, handler);
  }

  return async (request: Request): Promise<Response> => {
    if (request.method !== "POST") {
      return new Response(
        JSON.stringify({
          code: "unimplemented",
          message: `HTTP method ${request.method} is not supported; ConnectRPC unary requires POST`,
        }),
        {
          status: 405,
          headers: {
            "Content-Type": "application/json",
            Allow: "POST",
          },
        },
      );
    }

    let pathname: string;
    try {
      pathname = new URL(request.url, "http://localhost").pathname;
    } catch {
      return connectErrorResponse("invalid_argument", "Invalid request URL", 400);
    }

    const handler = routes.get(pathname);
    if (!handler) {
      return connectErrorResponse(
        "unimplemented",
        `Unknown ConnectRPC procedure "${pathname}"`,
        404,
      );
    }

    const contentType = request.headers.get("content-type");
    if (
      contentType !== null &&
      !contentType.toLowerCase().includes("application/json")
    ) {
      return connectErrorResponse(
        "invalid_argument",
        `Unsupported Content-Type "${contentType}"; expected application/json`,
        415,
      );
    }

    let payload: unknown = {};
    const rawText = await request.text();
    if (rawText.trim().length > 0) {
      try {
        payload = JSON.parse(rawText);
      } catch {
        return connectErrorResponse(
          "invalid_argument",
          "Request body must be valid JSON",
          400,
        );
      }
      if (
        payload === null ||
        typeof payload !== "object" ||
        Array.isArray(payload)
      ) {
        return connectErrorResponse(
          "invalid_argument",
          "ConnectRPC JSON request body must be a JSON object",
          400,
        );
      }
    }

    const context: PluginRequestContext = {
      procedure: pathname,
      headers: request.headers,
      signal: request.signal,
    };

    try {
      const result = await handler(payload, context);
      return jsonResponse(result ?? {}, 200);
    } catch (err) {
      if (err instanceof ConnectClientError) {
        return connectErrorResponse(err.code, err.message, err.httpStatus);
      }
      return connectErrorResponse("internal", "Internal plugin error", 500);
    }
  };
}

/** Minimal structural shape matching Node.js `http.IncomingMessage`. */
export interface NodeIncomingMessageLike extends AsyncIterable<Uint8Array | string> {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
}

/** Minimal structural shape matching Node.js `http.ServerResponse`. */
export interface NodeServerResponseLike {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(chunk?: Uint8Array | string): void;
}

/**
 * Adapt a Web Fetch `PluginFetchHandler` to a Node.js `http.createServer` request listener
 * with zero `@types/node` or runtime dependencies.
 */
export function toNodeHttpListener(
  fetchHandler: PluginFetchHandler,
): (req: NodeIncomingMessageLike, res: NodeServerResponseLike) => Promise<void> {
  return async (req, res): Promise<void> => {
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (Array.isArray(value)) {
        for (const item of value) {
          headers.append(key, item);
        }
      } else if (value !== undefined) {
        headers.set(key, value);
      }
    }

    const host = headers.get("host") ?? "localhost";
    const url = `http://${host}${req.url ?? "/"}`;
    const method = req.method ?? "GET";

    let body: Uint8Array | undefined;
    if (method !== "GET" && method !== "HEAD") {
      const chunks: Uint8Array[] = [];
      let totalLength = 0;
      const encoder = new TextEncoder();
      for await (const chunk of req) {
        const bytes =
          typeof chunk === "string"
            ? encoder.encode(chunk)
            : new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
        chunks.push(bytes);
        totalLength += bytes.byteLength;
      }
      if (totalLength > 0) {
        body = new Uint8Array(totalLength);
        let offset = 0;
        for (const chunk of chunks) {
          body.set(chunk, offset);
          offset += chunk.byteLength;
        }
      }
    }

    const request = new Request(url, {
      method,
      headers,
      body: body as BodyInit | undefined,
    });
    const response = await fetchHandler(request);

    res.statusCode = response.status;
    response.headers.forEach((value, key) => {
      res.setHeader(key, value);
    });
    const responseBuffer = new Uint8Array(await response.arrayBuffer());
    res.end(responseBuffer);
  };
}

export interface PluginConformanceReport {
  manifest: PluginManifest;
  health: HealthCheckResponse;
  configValidation: ValidateConfigResponse;
  rateLimits: GetRateLimitStatusResponse;
}

export interface ConformanceOptions {
  /** Custom Fetch implementation when verifying a live base URL. */
  fetch?: typeof fetch;
  /** Optional sample configuration payload passed to `ValidateConfig`. */
  sampleConfig?: ProtoStruct;
}

/**
 * Verify that a plugin handler (in-memory `PluginFetchHandler` or live HTTP base URL)
 * satisfies the mandatory `suyori.plugin.v1.PluginService` ConnectRPC JSON contract.
 */
export async function assertPluginConformance(
  target: PluginFetchHandler | string,
  options: ConformanceOptions = {},
): Promise<PluginConformanceReport> {
  const baseUrl = typeof target === "string" ? target : "http://plugin.local";
  const fetchImpl: typeof fetch =
    typeof target === "function"
      ? (input, init) => target(new Request(input, init))
      : (options.fetch ?? globalThis.fetch);

  const transport = { baseUrl, fetch: fetchImpl };

  // 1. GetManifest
  let manifestResponse: GetManifestResponse;
  try {
    manifestResponse = await callUnary<
      Record<string, never>,
      GetManifestResponse
    >(transport, PLUGIN_SERVICE_NAMES.plugin, "GetManifest", {});
  } catch (err) {
    throw new PluginConformanceError(
      `GetManifest failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (!manifestResponse.manifest) {
    throw new PluginConformanceError("GetManifest returned an empty manifest");
  }
  try {
    validateManifest(manifestResponse.manifest);
  } catch (err) {
    throw new PluginConformanceError(
      `Manifest validation failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  // 2. HealthCheck
  let healthResponse: HealthCheckResponse;
  try {
    healthResponse = await callUnary<
      Record<string, never>,
      HealthCheckResponse
    >(transport, PLUGIN_SERVICE_NAMES.plugin, "HealthCheck", {});
  } catch (err) {
    throw new PluginConformanceError(
      `HealthCheck failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (
    !healthResponse.state ||
    healthResponse.state === "HEALTH_STATE_UNSPECIFIED"
  ) {
    throw new PluginConformanceError(
      "HealthCheck must return a concrete HealthState (not HEALTH_STATE_UNSPECIFIED)",
    );
  }
  if (
    typeof healthResponse.checkedAt !== "string" ||
    !Number.isFinite(Date.parse(healthResponse.checkedAt))
  ) {
    throw new PluginConformanceError(
      "HealthCheck must return a valid RFC 3339 checkedAt timestamp",
    );
  }

  // 3. ValidateConfig
  let configValidation: ValidateConfigResponse;
  try {
    configValidation = await callUnary<
      ValidateConfigRequest,
      ValidateConfigResponse
    >(
      transport,
      PLUGIN_SERVICE_NAMES.plugin,
      "ValidateConfig",
      options.sampleConfig ? { config: options.sampleConfig } : {},
    );
  } catch (err) {
    throw new PluginConformanceError(
      `ValidateConfig failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (typeof configValidation.valid !== "boolean") {
    throw new PluginConformanceError(
      "ValidateConfig must return a boolean valid field",
    );
  }

  // 4. GetRateLimitStatus
  let rateLimits: GetRateLimitStatusResponse;
  try {
    rateLimits = await callUnary<
      Record<string, never>,
      GetRateLimitStatusResponse
    >(transport, PLUGIN_SERVICE_NAMES.plugin, "GetRateLimitStatus", {});
  } catch (err) {
    throw new PluginConformanceError(
      `GetRateLimitStatus failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (
    rateLimits.buckets !== undefined &&
    !Array.isArray(rateLimits.buckets)
  ) {
    throw new PluginConformanceError(
      "GetRateLimitStatus.buckets must be an array when present",
    );
  }

  // 5. Unknown procedure must return ConnectRPC `unimplemented`
  try {
    await callUnary(
      transport,
      PLUGIN_SERVICE_NAMES.plugin,
      "__NonExistentConformanceProbe",
      {},
    );
    throw new PluginConformanceError(
      "Unknown RPC procedure unexpectedly succeeded instead of returning unimplemented",
    );
  } catch (err) {
    if (err instanceof PluginConformanceError) {
      throw err;
    }
    if (!(err instanceof ConnectClientError) || err.code !== "unimplemented") {
      throw new PluginConformanceError(
        `Unknown RPC procedure must return Connect error code "unimplemented", got: ${
          err instanceof ConnectClientError ? err.code : String(err)
        }`,
      );
    }
  }

  return {
    manifest: manifestResponse.manifest,
    health: healthResponse,
    configValidation,
    rateLimits,
  };
}
