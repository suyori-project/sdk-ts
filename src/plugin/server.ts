/**
 * Web Fetch and Node HTTP ConnectRPC plugin server supporting both
 * binary Protobuf (`application/proto`) and ProtoJSON (`application/json`)
 * with strict bounded request body enforcement.
 */

import {
  type GetManifestResponse,
  type GetRateLimitStatusResponse,
  type HealthCheckResponse,
  METHOD_DESCRIPTORS,
  PLUGIN_SERVICE_NAMES,
  type ValidateConfigRequest,
  type ValidateConfigResponse,
} from "../contracts/v1.js";
import { ProtoWireError } from "../proto/wire.js";
import {
  ConnectClientError,
  type ConnectErrorCode,
  connectCodeToHttpStatus,
  isJsonContentType,
  isProtoContentType,
} from "../transport.js";
import type { PluginLifecycle } from "./manifest.js";

/** Default maximum request body size enforced by plugin handlers (4 MiB). */
export const DEFAULT_MAX_BODY_BYTES = 4 * 1024 * 1024;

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

export interface PluginServerOptions {
  /** Maximum request body size in bytes (default `4 MiB`). */
  maxBodyBytes?: number;
}

/** Register a typed category service handler object into a `PluginRouteMap`. */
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
    headers: { "Content-Type": "application/json" },
  });
}

function protoResponse(bytes: Uint8Array, status = 200): Response {
  return new Response(bytes as BodyInit, {
    status,
    headers: { "Content-Type": "application/proto" },
  });
}

function connectErrorResponse(
  code: ConnectErrorCode,
  message: string,
  httpStatus: number = connectCodeToHttpStatus(code),
): Response {
  return jsonResponse({ code, message }, httpStatus);
}

class PayloadTooLargeError extends Error {
  constructor(maxBytes: number) {
    super(`Request body exceeds maximum allowed size of ${maxBytes} bytes`);
    this.name = "PayloadTooLargeError";
  }
}

async function readBoundedRequestBytes(
  request: Request,
  maxBodyBytes: number,
): Promise<Uint8Array> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const parsedLength = Number(contentLengthHeader);
    if (Number.isFinite(parsedLength) && parsedLength > maxBodyBytes) {
      throw new PayloadTooLargeError(maxBodyBytes);
    }
  }
  if (!request.body) return new Uint8Array(0);

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBodyBytes) {
          await reader.cancel().catch(() => {});
          throw new PayloadTooLargeError(maxBodyBytes);
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (total === 0) return new Uint8Array(0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/**
 * Build a ConnectRPC Web Fetch handler serving the mandatory
 * `suyori.plugin.v1.PluginService` and category routes over BOTH
 * `application/proto` (binary Protobuf) and `application/json` (ProtoJSON).
 */
export function createPluginFetchHandler(
  lifecycle: PluginLifecycle,
  extraRoutes: PluginRouteMap = {},
  options: PluginServerOptions = {},
): PluginFetchHandler {
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  if (!Number.isInteger(maxBodyBytes) || maxBodyBytes < 1) {
    throw new RangeError("maxBodyBytes must be a positive integer");
  }

  const routes = new Map<string, PluginUnaryHandler>();
  routes.set(
    `/${PLUGIN_SERVICE_NAMES.plugin}/GetManifest`,
    async (): Promise<GetManifestResponse> => ({ manifest: lifecycle.manifest() }),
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
    async (req: ValidateConfigRequest): Promise<ValidateConfigResponse> => {
      if (!lifecycle.validateConfig) return { valid: true, errors: [], warnings: [] };
      const result = await lifecycle.validateConfig(req?.config);
      const errors = result.errors ?? [];
      return { valid: errors.length === 0, errors, warnings: result.warnings ?? [] };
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
        { status: 405, headers: { "Content-Type": "application/json", Allow: "POST" } },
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
      return connectErrorResponse("unimplemented", `Unknown ConnectRPC procedure "${pathname}"`, 404);
    }

    const encoding = request.headers.get("content-encoding");
    if (encoding !== null && encoding.trim().toLowerCase() !== "identity" && encoding.trim() !== "") {
      return connectErrorResponse(
        "unimplemented",
        `Unsupported Content-Encoding "${encoding}"`,
        415,
      );
    }

    const contentType = request.headers.get("content-type");
    const useProto = contentType !== null && isProtoContentType(contentType);
    const useJson = contentType === null || isJsonContentType(contentType);
    if (!useProto && !useJson) {
      return connectErrorResponse(
        "invalid_argument",
        `Unsupported Content-Type "${contentType}"; expected application/proto or application/json`,
        415,
      );
    }

    const descriptor = METHOD_DESCRIPTORS[pathname];
    if (useProto && !descriptor) {
      return connectErrorResponse(
        "invalid_argument",
        `No Protobuf codec registered for procedure "${pathname}"`,
        415,
      );
    }

    let rawBytes: Uint8Array;
    try {
      rawBytes = await readBoundedRequestBytes(request, maxBodyBytes);
    } catch (err) {
      if (err instanceof PayloadTooLargeError) {
        return connectErrorResponse("resource_exhausted", err.message, 413);
      }
      return connectErrorResponse("invalid_argument", "Failed to read request body", 400);
    }

    let payload: unknown = {};
    if (useProto) {
      if (rawBytes.byteLength > 0) {
        try {
          payload = descriptor!.input.decode(rawBytes);
        } catch (err) {
          const detail = err instanceof ProtoWireError ? err.message : "malformed protobuf";
          return connectErrorResponse("invalid_argument", `Invalid Protobuf body: ${detail}`, 400);
        }
      } else {
        payload = descriptor!.input.decode(new Uint8Array(0));
      }
    } else if (rawBytes.byteLength > 0) {
      const rawText = new TextDecoder().decode(rawBytes);
      if (rawText.trim().length > 0) {
        try {
          payload = JSON.parse(rawText);
        } catch {
          return connectErrorResponse("invalid_argument", "Request body must be valid JSON", 400);
        }
        if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
          return connectErrorResponse(
            "invalid_argument",
            "ConnectRPC JSON request body must be a JSON object",
            400,
          );
        }
      }
    }

    const context: PluginRequestContext = {
      procedure: pathname,
      headers: request.headers,
      signal: request.signal,
    };

    try {
      const result = await handler(payload, context);
      if (useProto) {
        return protoResponse(descriptor!.output.encode(result ?? {}), 200);
      }
      return jsonResponse(result ?? {}, 200);
    } catch (err) {
      if (err instanceof ConnectClientError) {
        return connectErrorResponse(err.code, err.message, err.httpStatus);
      }
      return connectErrorResponse("internal", "Internal plugin error", 500);
    }
  };
}
