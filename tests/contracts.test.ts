import { describe, expect, it } from "vitest";
import {
  ANIME_FORMATS,
  CONTRACTS_COMMIT,
  CONTRACT_VERSION,
  ClientCapabilitiesCodec,
  DELIVERY_MODES,
  ExternalIdCodec,
  HARDWARE_ACCEL_KINDS,
  HDR_PROFILES,
  LibraryCapabilitiesCodec,
  MEDIA_DOMAINS,
  METHOD_DESCRIPTORS,
  MetadataCapabilitiesCodec,
  OPS_SERVICE_NAME,
  PLUGIN_CATEGORIES,
  PLUGIN_SERVICE_NAMES,
  PUBLIC_API_SERVICES,
  READ_ONLY_OPS_METHODS,
  RELATION_TYPES,
  RELAY_GRANT_KINDS,
  RELAY_RENEWAL_REASONS,
  REVOCATION_EVENT_KINDS,
  RecommendationCapabilitiesCodec,
  RelayGrantCodec,
  SearchSubtitlesRequestCodec,
  SubtitleCapabilitiesCodec,
  SyncConflictCodec,
  TrackerLinkSummaryCodec,
  WATCH_STATUSES,
  WatchRevocationsResponseCodec,
} from "../src/index.js";

describe("v1 contracts", () => {
  it("exports canonical v1 contract constants matching contracts/proto", () => {
    expect(CONTRACT_VERSION).toBe("v1");
    expect(CONTRACTS_COMMIT).toBe("fd0e4a07cb4e943094840082f6550bc8bb3d1f28");
    expect(MEDIA_DOMAINS).toHaveLength(3);
    expect(ANIME_FORMATS).toHaveLength(6);
    expect(WATCH_STATUSES).toHaveLength(6);
    expect(RELATION_TYPES).toHaveLength(9);
    expect(DELIVERY_MODES).toHaveLength(5);
    expect(HDR_PROFILES).toHaveLength(5);
    expect(HARDWARE_ACCEL_KINDS).toHaveLength(4);
    expect(PLUGIN_CATEGORIES).toHaveLength(16);
    expect(PUBLIC_API_SERVICES).toHaveLength(8);
    expect(READ_ONLY_OPS_METHODS).toHaveLength(7);
    expect(OPS_SERVICE_NAME).toBe("suyori.ops.v1.OpsService");
    expect(Object.keys(PLUGIN_SERVICE_NAMES)).toHaveLength(17);
    expect(RELAY_GRANT_KINDS).toEqual(["RELAY_GRANT_KIND_STREAM", "RELAY_GRANT_KIND_ASSET"]);
    expect(RELAY_RENEWAL_REASONS).toEqual([
      "RELAY_RENEWAL_REASON_GRANT_EXPIRED",
      "RELAY_RENEWAL_REASON_UPSTREAM_REJECTED",
    ]);
    expect(REVOCATION_EVENT_KINDS).toHaveLength(4);
    expect(
      METHOD_DESCRIPTORS[`/${PLUGIN_SERVICE_NAMES.subtitles}/GetSubtitleCapabilities`],
    ).toBeDefined();
    expect(
      METHOD_DESCRIPTORS[`/${PLUGIN_SERVICE_NAMES.playbackEnrichment}/GetEnrichmentCapabilities`],
    ).toBeDefined();
    expect(
      METHOD_DESCRIPTORS["/suyori.relay.v1.RelayControlService/ResolveRelayGrant"]?.serverStreaming,
    ).toBe(false);
    expect(
      METHOD_DESCRIPTORS["/suyori.relay.v1.RelayControlService/RenewRelayGrant"]?.serverStreaming,
    ).toBe(false);
    expect(
      METHOD_DESCRIPTORS["/suyori.relay.v1.RelayControlService/WatchRevocations"]?.serverStreaming,
    ).toBe(true);
  });

  it("round-trips v1.1.0 WebGPU capabilities, display names, plugin capabilities, and relay codecs", () => {
    const caps = ClientCapabilitiesCodec.decode(
      ClientCapabilitiesCodec.encode({
        maxBitDepth: 10,
        supportsWebgpu: true,
        supplementalVideoCodecs: ["hevc", "av1"],
        supplementalAudioCodecs: ["opus", "flac"],
        supportedSubtitleRenderers: ["jassub", "webvtt"],
        supportsToneMapping: true,
      }),
    );
    expect(caps).toEqual({
      maxBitDepth: 10,
      supportsWebgpu: true,
      supplementalVideoCodecs: ["hevc", "av1"],
      supplementalAudioCodecs: ["opus", "flac"],
      supportedSubtitleRenderers: ["jassub", "webvtt"],
      supportsToneMapping: true,
    });

    // v1.0 callers omitting v1.1.0 fields remain compatible.
    expect(ClientCapabilitiesCodec.decode(ClientCapabilitiesCodec.encode({ maxBitDepth: 8 }))).toEqual({
      maxBitDepth: 8,
    });

    expect(
      TrackerLinkSummaryCodec.decode(
        TrackerLinkSummaryCodec.encode({ pluginId: "tracker-a", pluginDisplayName: "Tracker A" }),
      ),
    ).toEqual({ pluginId: "tracker-a", pluginDisplayName: "Tracker A" });

    expect(
      SyncConflictCodec.decode(
        SyncConflictCodec.encode({ pluginId: "tracker-a", pluginDisplayName: "Tracker A" }),
      ),
    ).toEqual({ pluginId: "tracker-a", pluginDisplayName: "Tracker A" });

    expect(
      ExternalIdCodec.decode(
        ExternalIdCodec.encode({
          provider: "provider-a",
          value: "123",
          globallyUniqueEpisodeId: true,
        }),
      ),
    ).toEqual({ provider: "provider-a", value: "123", globallyUniqueEpisodeId: true });

    expect(
      LibraryCapabilitiesCodec.decode(
        LibraryCapabilitiesCodec.encode({
          nativeIdProvider: "provider-a",
          supportedIdProviders: ["provider-a", "provider-b"],
        }),
      ),
    ).toEqual({
      nativeIdProvider: "provider-a",
      supportedIdProviders: ["provider-a", "provider-b"],
    });

    expect(
      MetadataCapabilitiesCodec.decode(
        MetadataCapabilitiesCodec.encode({ nativeIdProvider: "provider-a" }),
      ),
    ).toEqual({ nativeIdProvider: "provider-a" });

    expect(
      RecommendationCapabilitiesCodec.decode(
        RecommendationCapabilitiesCodec.encode({
          supportedSeedIdProviders: ["provider-a", "provider-b"],
        }),
      ),
    ).toEqual({ supportedSeedIdProviders: ["provider-a", "provider-b"] });

    expect(
      SubtitleCapabilitiesCodec.decode(
        SubtitleCapabilitiesCodec.encode({ supportedHashAlgorithms: ["moviehash", "sha256"] }),
      ),
    ).toEqual({ supportedHashAlgorithms: ["moviehash", "sha256"] });

    expect(
      SearchSubtitlesRequestCodec.decode(
        SearchSubtitlesRequestCodec.encode({
          fileHash: "legacy",
          fileHashes: { moviehash: "0123456789abcdef" },
        }),
      ),
    ).toEqual({
      fileHash: "legacy",
      fileHashes: { moviehash: "0123456789abcdef" },
    });

    const grant = RelayGrantCodec.decode(
      RelayGrantCodec.encode({
        grantId: "g-1",
        sessionId: "s-1",
        kind: "RELAY_GRANT_KIND_STREAM",
        revision: "2",
        upstreamUrl: "https://origin.example/stream.mkv",
        upstreamHeaders: { "X-Custom": "val" },
        supportsByteRange: true,
        expiresAt: "2026-12-23T18:00:00.000Z",
        renewable: true,
        limits: { maxConcurrentStreams: 4, maxResponseBytes: "1024" },
        destinationPolicy: { allowPrivateNetworks: false, maxRedirects: 2, requireTls: true },
      }),
    );
    expect(grant.kind).toBe("RELAY_GRANT_KIND_STREAM");
    expect(grant.revision).toBe("2");
    expect(grant.upstreamHeaders).toEqual({ "X-Custom": "val" });
    expect(grant.limits).toEqual({ maxConcurrentStreams: 4, maxResponseBytes: "1024" });
    expect(grant.destinationPolicy).toEqual({ maxRedirects: 2, requireTls: true });

    const revocation = WatchRevocationsResponseCodec.decode(
      WatchRevocationsResponseCodec.encode({
        event: {
          sequence: "7",
          kind: "REVOCATION_EVENT_KIND_SESSION_REVOKED",
          sessionId: "s-1",
          reason: "session_stopped",
          emittedAt: "2026-12-23T18:00:00.000Z",
        },
      }),
    );
    expect(revocation.event?.sequence).toBe("7");
    expect(revocation.event?.kind).toBe("REVOCATION_EVENT_KIND_SESSION_REVOKED");
  });
});
