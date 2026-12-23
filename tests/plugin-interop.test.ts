import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import util from "node:util";
import { describe, expect, it } from "vitest";
import {
  ApiFetchSubtitleRequestCodec,
  ApiFetchSubtitleResponseCodec,
  ConfigValidation,
  GetManifestResponseCodec,
  GetMediaRequestCodec,
  GetMediaResponseCodec,
  GetSystemOverviewResponseCodec,
  HealthCheckResponseCodec,
  HealthReport,
  ManifestBuilder,
  type MetadataPluginServiceContract,
  PLUGIN_SERVICE_NAMES,
  type PlaybackEnrichmentPluginServiceContract,
  PluginConformanceError,
  SecretString,
  type SubtitlesPluginServiceContract,
  UpdateLibraryEntryRequestCodec,
  UpdateLibraryEntryResponseCodec,
  ValidateConfigRequestCodec,
  ValidateConfigResponseCodec,
  assertPluginConformance,
  callUnaryProto,
  createOpsClient,
  createPluginFetchHandler,
  createSuyoriClient,
  definePluginServiceRoutes,
  readSecretFile,
  toNodeHttpListener,
} from "../src/index.js";

function createTestPlugin(maxBodyBytes?: number) {
  const manifest = new ManifestBuilder({
    id: "interop-meta",
    name: "Interop Metadata Plugin",
    version: "1.0.0",
    licenseSpdx: "MIT OR Apache-2.0",
  })
    .category("PLUGIN_CATEGORY_METADATA")
    .domain("MEDIA_DOMAIN_ANIME")
    .egressHost("api.example.invalid")
    .build();

  const metadataRoutes = definePluginServiceRoutes<MetadataPluginServiceContract>(
    PLUGIN_SERVICE_NAMES.metadata,
    {
      GetMetadataCapabilities: () => ({
        capabilities: {
          supportedDomains: ["MEDIA_DOMAIN_ANIME"],
          supportedIdProviders: ["example"],
          supportsEpisodes: true,
        },
      }),
      GetMediaMetadata: (req) => ({
        metadata: {
          domain: req.externalId?.domain ?? "MEDIA_DOMAIN_ANIME",
          externalIds: req.externalId ? [req.externalId] : [],
          titles: [{ language: "en", value: `Item ${req.externalId?.value ?? ""}` }],
        },
      }),
      BatchGetMediaMetadata: () => ({ items: [] }),
      GetEpisodesMetadata: () => ({ episodes: [] }),
      SearchMediaMetadata: () => ({ items: [] }),
    },
  );

  return createPluginFetchHandler(
    {
      manifest: () => manifest,
      healthCheck: () => HealthReport.healthy("ready", { node: "test-1" }),
      validateConfig: (cfg) =>
        cfg?.bad === true
          ? ConfigValidation.invalid(["bad config flag"])
          : ConfigValidation.ok(["ok"]),
      rateLimits: () => [
        { bucketName: "api", limit: 100, remaining: 95, resetAt: "2026-12-23T00:00:00.000Z" },
      ],
    },
    metadataRoutes,
    maxBodyBytes ? { maxBodyBytes } : undefined,
  );
}

describe("application/proto wire interop with suyori-core style requests", () => {
  it("handles empty POST application/proto requests, binary responses, and JSON error envelopes", async () => {
    const handler = createTestPlugin();
    const server = http.createServer((req, res) => {
      void toNodeHttpListener(handler, { maxBodyBytes: 256 })(req, res);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

    try {
      const addr = server.address();
      if (!addr || typeof addr === "string") throw new Error("Expected TCP address");
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      // 1. suyori-core style empty POST with Content-Type: application/proto
      const manifestRes = await fetch(`${baseUrl}/${PLUGIN_SERVICE_NAMES.plugin}/GetManifest`, {
        method: "POST",
        headers: {
          "Content-Type": "application/proto",
          "Connect-Protocol-Version": "1",
        },
      });
      expect(manifestRes.status).toBe(200);
      expect(manifestRes.headers.get("content-type")).toBe("application/proto");
      const manifestDecoded = GetManifestResponseCodec.decode(new Uint8Array(await manifestRes.arrayBuffer()));
      expect(manifestDecoded.manifest?.id).toBe("interop-meta");
      expect(manifestDecoded.manifest?.categories).toEqual(["PLUGIN_CATEGORY_METADATA"]);

      // 2. HealthCheck decodes enum, Timestamp, and map<string, string>
      const healthRes = await fetch(`${baseUrl}/${PLUGIN_SERVICE_NAMES.plugin}/HealthCheck`, {
        method: "POST",
        headers: { "Content-Type": "application/proto", "Connect-Protocol-Version": "1" },
      });
      expect(healthRes.status).toBe(200);
      const healthDecoded = HealthCheckResponseCodec.decode(new Uint8Array(await healthRes.arrayBuffer()));
      expect(healthDecoded.state).toBe("HEALTH_STATE_HEALTHY");
      expect(healthDecoded.details).toEqual({ node: "test-1" });
      expect(Number.isFinite(Date.parse(healthDecoded.checkedAt!))).toBe(true);

      // 3. ValidateConfig with binary-encoded google.protobuf.Struct
      const cfgRes = await fetch(`${baseUrl}/${PLUGIN_SERVICE_NAMES.plugin}/ValidateConfig`, {
        method: "POST",
        headers: { "Content-Type": "application/proto", "Connect-Protocol-Version": "1" },
        body: ValidateConfigRequestCodec.encode({ config: { bad: true } }) as BodyInit,
      });
      expect(cfgRes.status).toBe(200);
      const cfgDecoded = ValidateConfigResponseCodec.decode(new Uint8Array(await cfgRes.arrayBuffer()));
      expect(Boolean(cfgDecoded.valid)).toBe(false);
      expect(cfgDecoded.errors).toEqual(["bad config flag"]);

      // 4. Malformed binary protobuf body returns 400 + Connect JSON error envelope
      const badProtoRes = await fetch(`${baseUrl}/${PLUGIN_SERVICE_NAMES.plugin}/ValidateConfig`, {
        method: "POST",
        headers: { "Content-Type": "application/proto", "Connect-Protocol-Version": "1" },
        body: new Uint8Array([0x0a, 0xff, 0xff]) as BodyInit,
      });
      expect(badProtoRes.status).toBe(400);
      expect(badProtoRes.headers.get("content-type")).toBe("application/json");
      expect((await badProtoRes.json()) as { code: string }).toMatchObject({ code: "invalid_argument" });

      // 5. Unsupported Content-Encoding returns 415
      const encRes = await fetch(`${baseUrl}/${PLUGIN_SERVICE_NAMES.plugin}/GetManifest`, {
        method: "POST",
        headers: { "Content-Type": "application/proto", "Content-Encoding": "gzip" },
      });
      expect(encRes.status).toBe(415);

      // 6. Unknown procedure over application/proto returns 404 unimplemented JSON error
      const unknownRes = await fetch(`${baseUrl}/${PLUGIN_SERVICE_NAMES.plugin}/DoesNotExist`, {
        method: "POST",
        headers: { "Content-Type": "application/proto", "Connect-Protocol-Version": "1" },
      });
      expect(unknownRes.status).toBe(404);
      expect((await unknownRes.json()) as { code: string }).toMatchObject({ code: "unimplemented" });

      // 7. Oversized request body returns HTTP 413 (resource_exhausted)
      const bigRes = await fetch(`${baseUrl}/${PLUGIN_SERVICE_NAMES.plugin}/ValidateConfig`, {
        method: "POST",
        headers: { "Content-Type": "application/proto", "Connect-Protocol-Version": "1" },
        body: new Uint8Array(512).fill(0x0a) as BodyInit,
      });
      expect(bigRes.status).toBe(413);
      expect((await bigRes.json()) as { code: string }).toMatchObject({ code: "resource_exhausted" });

      // 8. Dual-protocol conformance verifier checks both proto & json + category probes
      const report = await assertPluginConformance(baseUrl);
      expect(report.protocols).toEqual(["proto", "json"]);
      expect(report.probedCategories).toEqual([
        `${PLUGIN_SERVICE_NAMES.metadata}/GetMetadataCapabilities`,
      ]);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
    }
  });

  it("enforces bounded body limit on Fetch handler and fails conformance on missing category RPC", async () => {
    const smallHandler = createTestPlugin(32);
    const bigReq = new Request(`http://plugin.local/${PLUGIN_SERVICE_NAMES.plugin}/ValidateConfig`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ config: { payload: "x".repeat(128) } }),
    });
    const bigRes = await smallHandler(bigReq);
    expect(bigRes.status).toBe(413);

    const missingCategoryHandler = createPluginFetchHandler({
      manifest: () =>
        new ManifestBuilder("missing-cat", "Missing", "1.0.0", "MIT")
          .category("PLUGIN_CATEGORY_METADATA")
          .build(),
      healthCheck: () => HealthReport.healthy(),
    });
    await expect(assertPluginConformance(missingCategoryHandler)).rejects.toThrow(
      PluginConformanceError,
    );
  });

  it("verifies Subtitles and PlaybackEnrichment capability probes over both proto and json", async () => {
    const manifest = new ManifestBuilder({
      id: "sub-and-enrich",
      name: "Subtitles and Enrichment Plugin",
      version: "1.0.0",
      licenseSpdx: "MIT OR Apache-2.0",
    })
      .category("PLUGIN_CATEGORY_SUBTITLES")
      .category("PLUGIN_CATEGORY_PLAYBACK_ENRICHMENT")
      .domain("MEDIA_DOMAIN_ANIME")
      .domain("MEDIA_DOMAIN_SHOW")
      .build();

    const subtitleRoutes = definePluginServiceRoutes<SubtitlesPluginServiceContract>(
      PLUGIN_SERVICE_NAMES.subtitles,
      {
        GetSubtitleCapabilities: () => ({
          capabilities: {
            supportedDomains: ["MEDIA_DOMAIN_ANIME", "MEDIA_DOMAIN_SHOW"],
            supportedFormats: ["ass", "srt", "vtt"],
            supportsFileHashSearch: true,
            supportsReleaseTitleSearch: true,
            supportsHearingImpairedFilter: true,
            supportsForcedFilter: true,
          },
        }),
        SearchSubtitles: () => ({ tracks: [] }),
        FetchSubtitle: () => ({ format: "ass", contentType: "text/x-ssa", payload: new Uint8Array() }),
      },
    );

    const enrichmentRoutes = definePluginServiceRoutes<PlaybackEnrichmentPluginServiceContract>(
      PLUGIN_SERVICE_NAMES.playbackEnrichment,
      {
        GetEnrichmentCapabilities: () => ({
          capabilities: {
            supportedDomains: ["MEDIA_DOMAIN_ANIME", "MEDIA_DOMAIN_SHOW"],
            supportedSegmentKinds: ["MEDIA_SEGMENT_KIND_INTRO", "MEDIA_SEGMENT_KIND_OUTRO"],
            supportsSegments: true,
            supportsChapters: true,
            supportsTrickplay: false,
          },
        }),
        GetPlaybackSegments: () => ({ segments: [] }),
        GetChapters: () => ({ chapters: [] }),
        GetTrickplay: () => ({}),
      },
    );

    const handler = createPluginFetchHandler(
      {
        manifest: () => manifest,
        healthCheck: () => HealthReport.healthy("ready"),
      },
      { ...subtitleRoutes, ...enrichmentRoutes },
    );

    const report = await assertPluginConformance(handler, {
      protocols: ["proto", "json"],
    });
    expect(report.protocols).toEqual(["proto", "json"]);
    expect(report.probedCategories).toEqual([
      `${PLUGIN_SERVICE_NAMES.subtitles}/GetSubtitleCapabilities`,
      `${PLUGIN_SERVICE_NAMES.playbackEnrichment}/GetEnrichmentCapabilities`,
    ]);

    // Omitting GetSubtitleCapabilities fails conformance for PLUGIN_CATEGORY_SUBTITLES.
    const missingSubCaps = createPluginFetchHandler(
      {
        manifest: () =>
          new ManifestBuilder("missing-sub-caps", "Missing Sub Caps", "1.0.0", "MIT")
            .category("PLUGIN_CATEGORY_SUBTITLES")
            .build(),
        healthCheck: () => HealthReport.healthy(),
      },
      { ...enrichmentRoutes },
    );
    await expect(assertPluginConformance(missingSubCaps)).rejects.toThrow(PluginConformanceError);

    // Omitting GetEnrichmentCapabilities fails conformance for PLUGIN_CATEGORY_PLAYBACK_ENRICHMENT.
    const missingEnrichCaps = createPluginFetchHandler(
      {
        manifest: () =>
          new ManifestBuilder("missing-enrich-caps", "Missing Enrich Caps", "1.0.0", "MIT")
            .category("PLUGIN_CATEGORY_PLAYBACK_ENRICHMENT")
            .build(),
        healthCheck: () => HealthReport.healthy(),
      },
      { ...subtitleRoutes },
    );
    await expect(assertPluginConformance(missingEnrichCaps)).rejects.toThrow(PluginConformanceError);
  });

  it("supports streaming chunked HTTP 413 without Content-Length in toNodeHttpListener", async () => {
    const handler = createTestPlugin();
    const listener = toNodeHttpListener(handler, { maxBodyBytes: 16 });
    let destroyed = false;
    const req = {
      method: "POST",
      url: `/${PLUGIN_SERVICE_NAMES.plugin}/ValidateConfig`,
      headers: { "content-type": "application/proto" },
      destroy() { destroyed = true; },
      async *[Symbol.asyncIterator]() {
        yield new Uint8Array(10);
        yield new Uint8Array(10);
      },
    };
    const res = {
      statusCode: 200,
      headers: new Map<string, string>(),
      body: "",
      setHeader(k: string, v: string) { this.headers.set(k.toLowerCase(), v); },
      end(chunk?: Uint8Array | string) { this.body = typeof chunk === "string" ? chunk : new TextDecoder().decode(chunk); },
    };
    await listener(req, res);
    expect(destroyed).toBe(true);
    expect(res.statusCode).toBe(413);
    expect(JSON.parse(res.body)).toMatchObject({ code: "resource_exhausted" });
  });

  it("supports binary application/proto in SuyoriClient, OpsClient, and callUnaryProto", async () => {
    const protoFetch: typeof fetch = async (input, init) => {
      const req = new Request(input, init);
      expect(req.headers.get("content-type")).toBe("application/proto");
      const url = new URL(req.url).pathname;
      if (url === "/suyori.api.v1.MediaService/GetMedia") {
        const decoded = GetMediaRequestCodec.decode(new Uint8Array(await req.arrayBuffer()));
        return new Response(
          GetMediaResponseCodec.encode({
            media: { ref: { canonicalId: decoded.canonicalMediaId, domain: "MEDIA_DOMAIN_ANIME" } },
          }) as BodyInit,
          { status: 200, headers: { "Content-Type": "application/proto" } },
        );
      }
      if (url === "/suyori.api.v1.LibraryService/UpdateLibraryEntry") {
        const rawBytes = new Uint8Array(await req.arrayBuffer());
        // Verify raw wire payload encodes FieldMask paths in snake_case.
        const ascii = new TextDecoder("latin1").decode(rawBytes);
        expect(ascii).toContain("score_normalized");
        expect(ascii).toContain("started_at");
        const decoded = UpdateLibraryEntryRequestCodec.decode(rawBytes);
        expect(decoded.updateMask).toBe("scoreNormalized,startedAt");
        return new Response(
          UpdateLibraryEntryResponseCodec.encode({
            entry: {
              profileId: decoded.profileId,
              scoreNormalized: decoded.scoreNormalized,
            },
          }) as BodyInit,
          { status: 200, headers: { "Content-Type": "application/proto" } },
        );
      }
      if (url === "/suyori.api.v1.PlaybackService/FetchSubtitle") {
        const decoded = ApiFetchSubtitleRequestCodec.decode(new Uint8Array(await req.arrayBuffer()));
        return new Response(
          ApiFetchSubtitleResponseCodec.encode({
            format: "ass",
            contentType: "text/x-ssa",
            payload: new TextEncoder().encode(decoded.trackId ?? ""),
          }) as BodyInit,
          { status: 200, headers: { "Content-Type": "application/proto" } },
        );
      }
      return new Response(
        GetSystemOverviewResponseCodec.encode({
          serverVersion: "0.2.0",
          contractVersion: "v1",
          overallHealth: "HEALTH_STATE_HEALTHY",
        }) as BodyInit,
        { status: 200, headers: { "Content-Type": "application/proto" } },
      );
    };

    const client = createSuyoriClient({ baseUrl: "https://api.example", fetch: protoFetch, format: "proto" });
    const media = await client.media.getMedia({ profileId: "p-1", canonicalMediaId: "m-42" });
    expect(media.media?.ref?.canonicalId).toBe("m-42");

    const updated = await client.library.updateLibraryEntry({
      profileId: "p-1",
      canonicalMediaId: "m-42",
      scoreNormalized: 85,
      updateMask: "scoreNormalized,startedAt",
    });
    expect(updated.entry?.scoreNormalized).toBe(85);

    const sub = await client.playback.fetchSubtitle({
      profileId: "p-1",
      sourcePluginId: "sub-1",
      trackId: "track-99",
    });
    expect(sub.format).toBe("ass");

    const ops = createOpsClient({ baseUrl: "https://ops.example", fetch: protoFetch, format: "proto" });
    const overview = await ops.getSystemOverview();
    expect(overview.serverVersion).toBe("0.2.0");

    const direct = await callUnaryProto(
      { baseUrl: "https://api.example", fetch: protoFetch },
      "suyori.api.v1.MediaService",
      "GetMedia",
      { profileId: "p-1", canonicalMediaId: "m-99" },
      { input: GetMediaRequestCodec, output: GetMediaResponseCodec },
    );
    expect(direct.media?.ref?.canonicalId).toBe("m-99");
  });
});

describe("readSecretFile", () => {
  it("reads and redacts mounted secrets while rejecting empty or oversized files", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "suyori-secret-test-"));
    try {
      const secretPath = path.join(dir, "token");
      const raw = "top-secret-value-12345";
      await fs.writeFile(secretPath, `${raw}\n`, "utf8");

      const secret = await readSecretFile(secretPath);
      expect(secret).toBeInstanceOf(SecretString);
      expect(secret.expose()).toBe(raw);
      expect(secret.toString()).toBe("[REDACTED]");
      expect(JSON.stringify({ secret })).toBe('{"secret":"[REDACTED]"}');
      expect(util.inspect(secret)).toBe("SecretString([REDACTED])");

      const fileUriSecret = await readSecretFile(`file://${secretPath}`);
      expect(fileUriSecret.expose()).toBe(raw);

      const emptyPath = path.join(dir, "empty");
      await fs.writeFile(emptyPath, "\n", "utf8");
      await expect(readSecretFile(emptyPath)).rejects.toThrow(/empty/);

      await expect(readSecretFile(secretPath, { maxBytes: 4 })).rejects.toThrow(/maxBytes/);
      await expect(readSecretFile(path.join(dir, "missing"))).rejects.toThrow();
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
