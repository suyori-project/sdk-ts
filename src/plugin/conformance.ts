/**
 * ConnectRPC plugin conformance verifier validating both binary Protobuf
 * (`application/proto`) and ProtoJSON (`application/json`) wire protocols,
 * error envelopes, unknown procedure responses, and declared category probes.
 */

import {
  type ConcretePluginCategory,
  type GetManifestResponse,
  type GetRateLimitStatusResponse,
  type HealthCheckResponse,
  METHOD_DESCRIPTORS,
  PLUGIN_SERVICE_NAMES,
  type PluginManifest,
  type ProtoStruct,
  type ValidateConfigRequest,
  type ValidateConfigResponse,
} from "../contracts/v1.js";
import {
  ConnectClientError,
  type ConnectWireFormat,
  callUnary,
} from "../transport.js";
import { validateManifest } from "./manifest.js";
import type { PluginFetchHandler } from "./server.js";

export class PluginConformanceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PluginConformanceError";
  }
}

export interface PluginConformanceReport {
  manifest: PluginManifest;
  health: HealthCheckResponse;
  configValidation: ValidateConfigResponse;
  rateLimits: GetRateLimitStatusResponse;
  probedCategories: string[];
  protocols: ConnectWireFormat[];
}

export interface ConformanceOptions {
  /** Custom Fetch implementation when verifying a live base URL. */
  fetch?: typeof fetch;
  /** Optional sample configuration payload passed to `ValidateConfig`. */
  sampleConfig?: ProtoStruct;
  /** Wire protocols to verify (defaults to `["proto", "json"]`). */
  protocols?: ReadonlyArray<ConnectWireFormat>;
  /** Probe zero-arg capability/list RPCs for declared manifest categories (default `true`). */
  checkCategories?: boolean;
}

const CATEGORY_PROBES: Partial<
  Record<ConcretePluginCategory, { service: string; method: string }>
> = {
  PLUGIN_CATEGORY_IDENTITY: { service: PLUGIN_SERVICE_NAMES.identity, method: "GetIdentityCapabilities" },
  PLUGIN_CATEGORY_LIBRARY: { service: PLUGIN_SERVICE_NAMES.library, method: "GetLibraryCapabilities" },
  PLUGIN_CATEGORY_METADATA: { service: PLUGIN_SERVICE_NAMES.metadata, method: "GetMetadataCapabilities" },
  PLUGIN_CATEGORY_MAPPING: { service: PLUGIN_SERVICE_NAMES.mapping, method: "GetMappingCapabilities" },
  PLUGIN_CATEGORY_CATALOG: { service: PLUGIN_SERVICE_NAMES.catalog, method: "ListCatalogDefinitions" },
  PLUGIN_CATEGORY_RECOMMENDATION: { service: PLUGIN_SERVICE_NAMES.recommendation, method: "GetRecommendationCapabilities" },
  PLUGIN_CATEGORY_INDEXER: { service: PLUGIN_SERVICE_NAMES.indexer, method: "GetIndexerCapabilities" },
  PLUGIN_CATEGORY_RELEASE_INTELLIGENCE: { service: PLUGIN_SERVICE_NAMES.releaseIntelligence, method: "GetReleaseIntelligenceCapabilities" },
  PLUGIN_CATEGORY_SOURCE: { service: PLUGIN_SERVICE_NAMES.source, method: "GetSourceCapabilities" },
  PLUGIN_CATEGORY_STORAGE: { service: PLUGIN_SERVICE_NAMES.storage, method: "GetStorageCapabilities" },
  PLUGIN_CATEGORY_SUBTITLES: { service: PLUGIN_SERVICE_NAMES.subtitles, method: "GetSubtitleCapabilities" },
  PLUGIN_CATEGORY_PLAYBACK_ENRICHMENT: { service: PLUGIN_SERVICE_NAMES.playbackEnrichment, method: "GetEnrichmentCapabilities" },
  PLUGIN_CATEGORY_PLAYBACK_TRANSFORM: { service: PLUGIN_SERVICE_NAMES.playbackTransform, method: "GetTransformCapabilities" },
  PLUGIN_CATEGORY_NOTIFICATIONS: { service: PLUGIN_SERVICE_NAMES.notifications, method: "GetNotificationCapabilities" },
  PLUGIN_CATEGORY_PRESENCE: { service: PLUGIN_SERVICE_NAMES.presence, method: "GetPresenceCapabilities" },
  PLUGIN_CATEGORY_IMPORT_EXPORT: { service: PLUGIN_SERVICE_NAMES.importExport, method: "GetImportExportCapabilities" },
};

function codecFor(service: string, method: string) {
  const desc = METHOD_DESCRIPTORS[`/${service}/${method}`];
  return desc ? { input: desc.input, output: desc.output } : undefined;
}

async function runProtocolConformance(
  baseUrl: string,
  fetchImpl: typeof fetch,
  protocol: ConnectWireFormat,
  options: ConformanceOptions,
): Promise<Omit<PluginConformanceReport, "protocols">> {
  const transport = { baseUrl, fetch: fetchImpl, format: protocol };
  const label = `[${protocol}]`;

  const call = <TReq extends object, TRes>(
    service: string,
    method: string,
    req: TReq,
  ): Promise<TRes> => {
    const codec = protocol === "proto" ? codecFor(service, method) : undefined;
    return callUnary<TReq, TRes>(
      transport,
      service,
      method,
      req,
      codec ? { format: protocol, codec: codec as { input: never; output: never } } : { format: protocol },
    );
  };

  let manifestResponse: GetManifestResponse;
  try {
    manifestResponse = await call(PLUGIN_SERVICE_NAMES.plugin, "GetManifest", {});
  } catch (err) {
    throw new PluginConformanceError(
      `${label} GetManifest failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (!manifestResponse.manifest) {
    throw new PluginConformanceError(`${label} GetManifest returned an empty manifest`);
  }
  try {
    validateManifest(manifestResponse.manifest);
  } catch (err) {
    throw new PluginConformanceError(
      `${label} Manifest validation failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  let healthResponse: HealthCheckResponse;
  try {
    healthResponse = await call(PLUGIN_SERVICE_NAMES.plugin, "HealthCheck", {});
  } catch (err) {
    throw new PluginConformanceError(
      `${label} HealthCheck failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (!healthResponse.state || healthResponse.state === "HEALTH_STATE_UNSPECIFIED") {
    throw new PluginConformanceError(
      `${label} HealthCheck must return a concrete HealthState (not HEALTH_STATE_UNSPECIFIED)`,
    );
  }
  if (
    typeof healthResponse.checkedAt !== "string" ||
    !Number.isFinite(Date.parse(healthResponse.checkedAt))
  ) {
    throw new PluginConformanceError(
      `${label} HealthCheck must return a valid RFC 3339 checkedAt timestamp`,
    );
  }

  let configValidation: ValidateConfigResponse;
  try {
    configValidation = await call<ValidateConfigRequest, ValidateConfigResponse>(
      PLUGIN_SERVICE_NAMES.plugin,
      "ValidateConfig",
      options.sampleConfig ? { config: options.sampleConfig } : {},
    );
  } catch (err) {
    throw new PluginConformanceError(
      `${label} ValidateConfig failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (protocol === "json" && typeof configValidation.valid !== "boolean") {
    throw new PluginConformanceError(
      `${label} ValidateConfig must return a boolean valid field`,
    );
  }

  let rateLimits: GetRateLimitStatusResponse;
  try {
    rateLimits = await call(PLUGIN_SERVICE_NAMES.plugin, "GetRateLimitStatus", {});
  } catch (err) {
    throw new PluginConformanceError(
      `${label} GetRateLimitStatus failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (rateLimits.buckets !== undefined && !Array.isArray(rateLimits.buckets)) {
    throw new PluginConformanceError(
      `${label} GetRateLimitStatus.buckets must be an array when present`,
    );
  }

  const probedCategories: string[] = [];
  if (options.checkCategories !== false && manifestResponse.manifest.categories) {
    for (const cat of manifestResponse.manifest.categories) {
      if (cat === "PLUGIN_CATEGORY_UNSPECIFIED") continue;
      const probe = CATEGORY_PROBES[cat];
      if (!probe) continue;
      try {
        await call(probe.service, probe.method, {});
        probedCategories.push(`${probe.service}/${probe.method}`);
      } catch (err) {
        throw new PluginConformanceError(
          `${label} Declared category ${cat} probe ${probe.service}/${probe.method} failed: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }
  }

  try {
    await callUnary(
      transport,
      PLUGIN_SERVICE_NAMES.plugin,
      "__NonExistentConformanceProbe",
      {},
      { format: "json" },
    );
    throw new PluginConformanceError(
      `${label} Unknown RPC procedure unexpectedly succeeded instead of returning unimplemented`,
    );
  } catch (err) {
    if (err instanceof PluginConformanceError) throw err;
    if (!(err instanceof ConnectClientError) || err.code !== "unimplemented") {
      throw new PluginConformanceError(
        `${label} Unknown RPC procedure must return Connect error code "unimplemented", got: ${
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
    probedCategories,
  };
}

/**
 * Verify that a plugin handler (in-memory `PluginFetchHandler` or live HTTP base URL)
 * satisfies `suyori.plugin.v1.PluginService` and declared category probes over
 * `application/proto` and `application/json`.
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

  const protocols: ConnectWireFormat[] = options.protocols
    ? [...options.protocols]
    : ["proto", "json"];
  if (protocols.length === 0) {
    throw new PluginConformanceError("At least one protocol must be specified");
  }

  let lastReport: Omit<PluginConformanceReport, "protocols"> | undefined;
  for (const protocol of protocols) {
    lastReport = await runProtocolConformance(baseUrl, fetchImpl, protocol, options);
  }

  return { ...lastReport!, protocols };
}
