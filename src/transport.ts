/**
 * Lightweight ConnectRPC JSON unary transport built purely on standard Fetch.
 */

export const CONNECT_ERROR_CODES = [
  "canceled",
  "unknown",
  "invalid_argument",
  "deadline_exceeded",
  "not_found",
  "already_exists",
  "permission_denied",
  "resource_exhausted",
  "failed_precondition",
  "aborted",
  "out_of_range",
  "unimplemented",
  "internal",
  "unavailable",
  "data_loss",
  "unauthenticated",
] as const;

export type ConnectErrorCode = (typeof CONNECT_ERROR_CODES)[number];

const CONNECT_ERROR_CODE_SET: ReadonlySet<string> = new Set(CONNECT_ERROR_CODES);

export function isConnectErrorCode(value: unknown): value is ConnectErrorCode {
  return typeof value === "string" && CONNECT_ERROR_CODE_SET.has(value);
}

/** Map a ConnectRPC error code to its canonical HTTP status code. */
export function connectCodeToHttpStatus(code: ConnectErrorCode): number {
  switch (code) {
    case "canceled":
      return 499;
    case "unknown":
      return 500;
    case "invalid_argument":
      return 400;
    case "deadline_exceeded":
      return 408;
    case "not_found":
      return 404;
    case "already_exists":
      return 409;
    case "permission_denied":
      return 403;
    case "resource_exhausted":
      return 429;
    case "failed_precondition":
      return 412;
    case "aborted":
      return 409;
    case "out_of_range":
      return 400;
    case "unimplemented":
      return 404;
    case "internal":
      return 500;
    case "unavailable":
      return 503;
    case "data_loss":
      return 500;
    case "unauthenticated":
      return 401;
  }
}

/** Map an HTTP status code to its ConnectRPC error code fallback per the Connect protocol spec. */
export function httpStatusToConnectCode(status: number): ConnectErrorCode {
  switch (status) {
    case 400:
      return "internal";
    case 401:
      return "unauthenticated";
    case 403:
      return "permission_denied";
    case 404:
      return "unimplemented";
    case 408:
      return "deadline_exceeded";
    case 409:
      return "aborted";
    case 412:
      return "failed_precondition";
    case 429:
    case 502:
    case 503:
    case 504:
      return "unavailable";
    case 499:
      return "canceled";
    default:
      return "unknown";
  }
}

/** Error raised by ConnectRPC unary calls preserving the canonical Connect error code. */
export class ConnectClientError extends Error {
  readonly code: ConnectErrorCode;
  readonly httpStatus: number;
  readonly details?: ReadonlyArray<unknown>;

  constructor(
    code: ConnectErrorCode,
    message: string,
    httpStatus: number = connectCodeToHttpStatus(code),
    details?: ReadonlyArray<unknown>,
  ) {
    super(message);
    this.name = "ConnectClientError";
    this.code = code;
    this.httpStatus = httpStatus;
    this.details = details;
  }
}

export type BearerTokenProvider =
  | string
  | (() => string | undefined | Promise<string | undefined>);

export interface ConnectTransportOptions {
  /** Base HTTP(S) origin or prefix (e.g. `https://suyori.example.com`). */
  baseUrl: string;
  /** Optional static bearer token or synchronous/asynchronous token provider. */
  bearerToken?: BearerTokenProvider;
  /** Optional default headers added to every request. */
  headers?: Record<string, string>;
  /** Custom Fetch implementation (defaults to `globalThis.fetch`). */
  fetch?: typeof fetch;
}

export interface CallOptions {
  /** Optional `AbortSignal` to cancel the request. */
  signal?: AbortSignal;
  /** Optional per-call headers merged over transport headers. */
  headers?: Record<string, string>;
  /** Optional per-call timeout in milliseconds (`Connect-Timeout-Ms`). */
  timeoutMs?: number;
}

interface ConnectErrorEnvelope {
  code?: unknown;
  message?: unknown;
  details?: unknown;
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, "");
}

function normalizeSegment(segment: string): string {
  return segment.replace(/^\/+|\/+$/g, "");
}

async function resolveBearerToken(
  provider: BearerTokenProvider | undefined,
): Promise<string | undefined> {
  if (provider === undefined) {
    return undefined;
  }
  const token = typeof provider === "function" ? await provider() : provider;
  if (typeof token !== "string" || token.trim().length === 0) {
    return undefined;
  }
  return token;
}

function createAbortScope(
  callerSignal: AbortSignal | undefined,
  timeoutMs: number | undefined,
): { signal: AbortSignal | undefined; cleanup: () => void; timedOut: () => boolean } {
  if (timeoutMs === undefined) {
    return { signal: callerSignal, cleanup: () => {}, timedOut: () => false };
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new ConnectClientError(
      "invalid_argument",
      "timeoutMs must be a finite positive number",
      400,
    );
  }

  const controller = new AbortController();
  let didTimeout = false;

  const onCallerAbort = (): void => {
    controller.abort(callerSignal?.reason);
  };

  if (callerSignal) {
    if (callerSignal.aborted) {
      controller.abort(callerSignal.reason);
    } else {
      callerSignal.addEventListener("abort", onCallerAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    didTimeout = true;
    controller.abort(new Error(`ConnectRPC request timed out after ${timeoutMs}ms`));
  }, timeoutMs);

  return {
    signal: controller.signal,
    timedOut: () => didTimeout,
    cleanup: () => {
      clearTimeout(timer);
      if (callerSignal) {
        callerSignal.removeEventListener("abort", onCallerAbort);
      }
    },
  };
}

/**
 * Invoke a unary ConnectRPC JSON procedure (`POST <baseUrl>/<service>/<method>`).
 */
export async function callUnary<TReq extends object, TRes>(
  options: ConnectTransportOptions,
  service: string,
  method: string,
  request: TReq,
  callOptions?: CallOptions,
): Promise<TRes> {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  if (typeof fetchImpl !== "function") {
    throw new ConnectClientError(
      "internal",
      "No Fetch API implementation available; provide options.fetch",
      500,
    );
  }

  const normalizedService = normalizeSegment(service);
  const normalizedMethod = normalizeSegment(method);
  const baseUrl = normalizeBaseUrl(options.baseUrl);
  const url = `${baseUrl}/${normalizedService}/${normalizedMethod}`;

  const headers = new Headers();
  if (options.headers) {
    for (const [key, value] of Object.entries(options.headers)) {
      headers.set(key, value);
    }
  }
  if (callOptions?.headers) {
    for (const [key, value] of Object.entries(callOptions.headers)) {
      headers.set(key, value);
    }
  }

  headers.set("Content-Type", "application/json");
  headers.set("Accept", "application/json");
  headers.set("Connect-Protocol-Version", "1");

  if (callOptions?.timeoutMs !== undefined) {
    headers.set("Connect-Timeout-Ms", String(Math.ceil(callOptions.timeoutMs)));
  }

  const token = await resolveBearerToken(options.bearerToken);
  if (token !== undefined) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const abortScope = createAbortScope(callOptions?.signal, callOptions?.timeoutMs);

  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers,
      body: JSON.stringify(request ?? {}),
      signal: abortScope.signal,
    });
  } catch (err) {
    if (abortScope.timedOut()) {
      throw new ConnectClientError(
        "deadline_exceeded",
        `ConnectRPC call ${normalizedService}/${normalizedMethod} exceeded timeout`,
        408,
      );
    }
    if (abortScope.signal?.aborted) {
      throw new ConnectClientError(
        "canceled",
        `ConnectRPC call ${normalizedService}/${normalizedMethod} was canceled`,
        499,
      );
    }
    const reason = err instanceof Error ? err.message : "network error";
    throw new ConnectClientError(
      "unavailable",
      `ConnectRPC transport error for ${normalizedService}/${normalizedMethod}: ${reason}`,
      503,
    );
  } finally {
    abortScope.cleanup();
  }

  const text = await response.text();
  let parsed: unknown = {};
  if (text.trim().length > 0) {
    try {
      parsed = JSON.parse(text);
    } catch {
      if (!response.ok) {
        const fallbackCode = httpStatusToConnectCode(response.status);
        throw new ConnectClientError(
          fallbackCode,
          `HTTP ${response.status} from ${normalizedService}/${normalizedMethod}`,
          response.status,
        );
      }
      throw new ConnectClientError(
        "internal",
        `Invalid JSON response from ${normalizedService}/${normalizedMethod}`,
        response.status,
      );
    }
  }

  if (!response.ok) {
    const envelope =
      parsed !== null && typeof parsed === "object"
        ? (parsed as ConnectErrorEnvelope)
        : {};
    const code = isConnectErrorCode(envelope.code)
      ? envelope.code
      : httpStatusToConnectCode(response.status);
    const message =
      typeof envelope.message === "string" && envelope.message.length > 0
        ? envelope.message
        : `ConnectRPC ${normalizedService}/${normalizedMethod} failed with HTTP ${response.status}`;
    const details = Array.isArray(envelope.details)
      ? envelope.details
      : undefined;
    throw new ConnectClientError(code, message, response.status, details);
  }

  return parsed as TRes;
}
