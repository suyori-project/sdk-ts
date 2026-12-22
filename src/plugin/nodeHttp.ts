/**
 * Node.js `http.createServer` adapter for a Web Fetch `PluginFetchHandler`
 * with strict bounded request body buffering (HTTP 413 on overflow).
 */

import { DEFAULT_MAX_BODY_BYTES, type PluginFetchHandler } from "./server.js";

/** Minimal structural shape matching Node.js `http.IncomingMessage`. */
export interface NodeIncomingMessageLike extends AsyncIterable<Uint8Array | string> {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  destroy?(error?: Error): void;
}

/** Minimal structural shape matching Node.js `http.ServerResponse`. */
export interface NodeServerResponseLike {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(chunk?: Uint8Array | string): void;
}

export interface NodeHttpListenerOptions {
  /** Maximum request body size in bytes (default `4 MiB`). */
  maxBodyBytes?: number;
}

/**
 * Adapt a Web Fetch `PluginFetchHandler` to a Node.js `http.createServer` request listener
 * with zero `@types/node` or runtime dependencies and strict bounded body reading.
 */
export function toNodeHttpListener(
  fetchHandler: PluginFetchHandler,
  options: NodeHttpListenerOptions = {},
): (req: NodeIncomingMessageLike, res: NodeServerResponseLike) => Promise<void> {
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  if (!Number.isInteger(maxBodyBytes) || maxBodyBytes < 1) {
    throw new RangeError("maxBodyBytes must be a positive integer");
  }

  return async (req, res): Promise<void> => {
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (Array.isArray(value)) {
        for (const item of value) headers.append(key, item);
      } else if (value !== undefined) {
        headers.set(key, value);
      }
    }

    const sendPayloadTooLarge = (): void => {
      res.statusCode = 413;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          code: "resource_exhausted",
          message: `Request body exceeds maximum allowed size of ${maxBodyBytes} bytes`,
        }),
      );
    };

    const method = req.method ?? "GET";
    let body: Uint8Array | undefined;
    if (method !== "GET" && method !== "HEAD") {
      const contentLengthHeader = headers.get("content-length");
      if (contentLengthHeader !== null) {
        const declared = Number(contentLengthHeader);
        if (Number.isFinite(declared) && declared > maxBodyBytes) {
          sendPayloadTooLarge();
          return;
        }
      }

      const chunks: Uint8Array[] = [];
      let totalLength = 0;
      const encoder = new TextEncoder();
      for await (const chunk of req) {
        const bytes =
          typeof chunk === "string"
            ? encoder.encode(chunk)
            : new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
        totalLength += bytes.byteLength;
        if (totalLength > maxBodyBytes) {
          req.destroy?.();
          sendPayloadTooLarge();
          return;
        }
        chunks.push(bytes);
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

    const host = headers.get("host") ?? "localhost";
    const url = `http://${host}${req.url ?? "/"}`;
    const request = new Request(url, {
      method,
      headers,
      body: body as BodyInit | undefined,
    });
    const response = await fetchHandler(request);

    res.statusCode = response.status;
    response.headers.forEach((value, key) => res.setHeader(key, value));
    res.end(new Uint8Array(await response.arrayBuffer()));
  };
}
