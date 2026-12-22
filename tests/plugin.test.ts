import http from "node:http";
import util from "node:util";
import { describe, expect, it } from "vitest";
import {
  CONTRACT_VERSION,
  ConfigValidation,
  ConnectClientError,
  HealthReport,
  ManifestBuilder,
  ManifestValidationError,
  type MetadataPluginServiceContract,
  PLUGIN_SERVICE_NAMES,
  PluginConformanceError,
  SecretString,
  assertPluginConformance,
  callUnary,
  createPluginFetchHandler,
  definePluginServiceRoutes,
  toNodeHttpListener,
} from "../src/index.js";

describe("ManifestBuilder", () => {
  it("builds a validated v1 manifest using object or positional constructors", () => {
    const m1 = new ManifestBuilder({
      id: "example_metadata-1",
      name: "Example Metadata",
      version: "1.2.3-rc.1+build.4",
      licenseSpdx: "MIT OR Apache-2.0",
    })
      .category("PLUGIN_CATEGORY_METADATA")
      .category("PLUGIN_CATEGORY_METADATA")
      .category("PLUGIN_CATEGORY_CATALOG")
      .domain("MEDIA_DOMAIN_ANIME")
      .domain("MEDIA_DOMAIN_ANIME")
      .domain("MEDIA_DOMAIN_MOVIE")
      .egressHost("api.example.com")
      .egressHost("api.example.com")
      .supportsBatching(true)
      .build();

    expect(m1).toEqual({
      id: "example_metadata-1",
      name: "Example Metadata",
      version: "1.2.3-rc.1+build.4",
      contractVersion: CONTRACT_VERSION,
      licenseSpdx: "MIT OR Apache-2.0",
      categories: ["PLUGIN_CATEGORY_METADATA", "PLUGIN_CATEGORY_CATALOG"],
      supportedDomains: ["MEDIA_DOMAIN_ANIME", "MEDIA_DOMAIN_MOVIE"],
      egressHostsHint: ["api.example.com"],
      supportsBatching: true,
    });

    const m2 = new ManifestBuilder(
      "pos-plugin",
      "Positional Plugin",
      "0.1.0",
      "Apache-2.0",
    )
      .category("PLUGIN_CATEGORY_NOTIFICATIONS")
      .build();

    expect(m2.id).toBe("pos-plugin");
    expect(m2.contractVersion).toBe("v1");
  });

  it("rejects invalid identifiers, SemVer, contractVersion, and categories", () => {
    const invalidIds = [
      "",
      "a",
      "1abc",
      "UpperCase",
      "bad.dot",
      "has space",
      "a" + "b".repeat(63),
    ];
    for (const id of invalidIds) {
      expect(() =>
        new ManifestBuilder(id, "Name", "1.0.0", "MIT")
          .category("PLUGIN_CATEGORY_METADATA")
          .build(),
      ).toThrow(ManifestValidationError);
    }

    expect(() =>
      new ManifestBuilder("valid-id", "   ", "1.0.0", "MIT")
        .category("PLUGIN_CATEGORY_METADATA")
        .build(),
    ).toThrow(ManifestValidationError);

    for (const badVersion of ["1.0", "v1.0.0", "01.2.3", "not-semver"]) {
      expect(() =>
        new ManifestBuilder("valid-id", "Name", badVersion, "MIT")
          .category("PLUGIN_CATEGORY_METADATA")
          .build(),
      ).toThrow(ManifestValidationError);
    }

    expect(() =>
      new ManifestBuilder("valid-id", "Name", "1.0.0", "MIT")
        .contractVersion("v2")
        .category("PLUGIN_CATEGORY_METADATA")
        .build(),
    ).toThrow(ManifestValidationError);

    expect(() =>
      new ManifestBuilder("valid-id", "Name", "1.0.0", "MIT").build(),
    ).toThrow(ManifestValidationError);

    expect(() =>
      new ManifestBuilder("valid-id", "Name", "1.0.0", "MIT")
        .category("PLUGIN_CATEGORY_UNSPECIFIED")
        .build(),
    ).toThrow(ManifestValidationError);

    expect(() =>
      new ManifestBuilder("valid-id", "Name", "1.0.0", "MIT")
        .category("PLUGIN_CATEGORY_METADATA")
        .domain("MEDIA_DOMAIN_UNSPECIFIED")
        .build(),
    ).toThrow(ManifestValidationError);
  });
});

describe("SecretString", () => {
  it("redacts secret contents in all stringification, JSON, and inspect paths", () => {
    const raw = "super-sensitive-token-value-99";
    const secret = new SecretString(raw);

    expect(secret.isEmpty()).toBe(false);
    expect(secret.expose()).toBe(raw);
    expect(secret.toString()).toBe("[REDACTED]");
    expect(`${secret}`).toBe("[REDACTED]");
    expect(secret.valueOf()).toBe("[REDACTED]");
    expect(JSON.stringify({ token: secret })).toBe('{"token":"[REDACTED]"}');
    expect(util.inspect(secret)).toBe("SecretString([REDACTED])");
    expect(Object.keys(secret)).toEqual([]);
    expect(Object.values(secret)).toEqual([]);
    expect(new SecretString("").isEmpty()).toBe(true);
  });
});

describe("createPluginFetchHandler and assertPluginConformance", () => {
  function buildSampleHandler() {
    const manifest = new ManifestBuilder({
      id: "sample-metadata",
      name: "Sample Metadata Plugin",
      version: "0.2.0",
      licenseSpdx: "MIT OR Apache-2.0",
    })
      .category("PLUGIN_CATEGORY_METADATA")
      .domain("MEDIA_DOMAIN_ANIME")
      .egressHost("metadata.example.invalid")
      .supportsBatching(true)
      .build();

    const metadataRoutes = definePluginServiceRoutes<MetadataPluginServiceContract>(
      PLUGIN_SERVICE_NAMES.metadata,
      {
        GetMetadataCapabilities: () => ({
          capabilities: {
            supportedDomains: ["MEDIA_DOMAIN_ANIME"],
            supportedIdProviders: ["example"],
            supportsEpisodes: true,
            supportsRelations: true,
            supportsArtwork: true,
            supportsSearch: true,
            maxBatchSize: 50,
          },
        }),
        GetMediaMetadata: (req) => ({
          metadata: {
            domain: req.externalId?.domain ?? "MEDIA_DOMAIN_ANIME",
            externalIds: req.externalId ? [req.externalId] : [],
            titles: [{ language: "en", value: `Title ${req.externalId?.value ?? ""}` }],
          },
        }),
        BatchGetMediaMetadata: (req) => ({
          items: (req.externalIds ?? []).map((id) => ({
            domain: id.domain ?? "MEDIA_DOMAIN_ANIME",
            externalIds: [id],
          })),
        }),
        GetEpisodesMetadata: () => ({ episodes: [] }),
        SearchMediaMetadata: (req) => ({
          items: [
            {
              domain: req.domain,
              titles: [{ language: "en", value: req.query }],
            },
          ],
          page: { nextPageToken: "" },
        }),
      },
    );

    return createPluginFetchHandler(
      {
        manifest: () => manifest,
        healthCheck: () => HealthReport.healthy("ready", { region: "local" }),
        validateConfig: (config) => {
          if (config?.apiKey === "") {
            return ConfigValidation.invalid(["apiKey must not be empty"]);
          }
          return ConfigValidation.ok(["using default timeout"]);
        },
        rateLimits: () => [
          {
            bucketName: "default",
            limit: 60,
            remaining: 58,
            resetAt: "2026-12-18T00:00:00.000Z",
          },
        ],
      },
      {
        ...metadataRoutes,
        "/suyori.plugin.v1.MetadataPluginService/CustomFail": () => {
          throw new ConnectClientError(
            "invalid_argument",
            "bad filter parameter",
          );
        },
        "/suyori.plugin.v1.MetadataPluginService/InternalBoom": () => {
          throw new Error("internal secret stack trace");
        },
      },
    );
  }

  it("passes assertPluginConformance and serves category routes over Fetch", async () => {
    const handler = buildSampleHandler();
    const report = await assertPluginConformance(handler);

    expect(report.manifest.id).toBe("sample-metadata");
    expect(report.health.state).toBe("HEALTH_STATE_HEALTHY");
    expect(report.health.details).toEqual({ region: "local" });
    expect(report.configValidation.valid).toBe(true);
    expect(report.configValidation.warnings).toEqual(["using default timeout"]);
    expect(report.rateLimits.buckets).toHaveLength(1);

    const fetchViaHandler: typeof fetch = (input, init) =>
      handler(new Request(input, init));

    const metaRes = await callUnary<
      { externalId: { provider: string; value: string } },
      { metadata?: { titles?: Array<{ value: string }> } }
    >(
      { baseUrl: "http://plugin.local", fetch: fetchViaHandler },
      PLUGIN_SERVICE_NAMES.metadata,
      "GetMediaMetadata",
      { externalId: { provider: "example", value: "42" } },
    );
    expect(metaRes.metadata?.titles?.[0]?.value).toBe("Title 42");

    // ValidateConfig rejection path
    const invalidCfg = await callUnary<
      { config: { apiKey: string } },
      { valid: boolean; errors?: string[] }
    >(
      { baseUrl: "http://plugin.local", fetch: fetchViaHandler },
      PLUGIN_SERVICE_NAMES.plugin,
      "ValidateConfig",
      { config: { apiKey: "" } },
    );
    expect(invalidCfg.valid).toBe(false);
    expect(invalidCfg.errors).toEqual(["apiKey must not be empty"]);
  });

  it("enforces HTTP semantics, error codes, and masks unexpected exceptions", async () => {
    const handler = buildSampleHandler();

    const getRes = await handler(
      new Request("http://plugin.local/suyori.plugin.v1.PluginService/GetManifest", {
        method: "GET",
      }),
    );
    expect(getRes.status).toBe(405);

    const badCtRes = await handler(
      new Request("http://plugin.local/suyori.plugin.v1.PluginService/GetManifest", {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: "{}",
      }),
    );
    expect(badCtRes.status).toBe(415);

    const badJsonRes = await handler(
      new Request("http://plugin.local/suyori.plugin.v1.PluginService/GetManifest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad json",
      }),
    );
    expect(badJsonRes.status).toBe(400);
    expect((await badJsonRes.json()) as { code: string }).toMatchObject({
      code: "invalid_argument",
    });

    const fetchViaHandler: typeof fetch = (input, init) =>
      handler(new Request(input, init));

    await expect(
      callUnary(
        { baseUrl: "http://plugin.local", fetch: fetchViaHandler },
        PLUGIN_SERVICE_NAMES.metadata,
        "CustomFail",
        {},
      ),
    ).rejects.toMatchObject({
      code: "invalid_argument",
      message: "bad filter parameter",
      httpStatus: 400,
    });

    await expect(
      callUnary(
        { baseUrl: "http://plugin.local", fetch: fetchViaHandler },
        PLUGIN_SERVICE_NAMES.metadata,
        "InternalBoom",
        {},
      ),
    ).rejects.toMatchObject({
      code: "internal",
      message: "Internal plugin error",
      httpStatus: 500,
    });
  });

  it("forbids overriding mandatory PluginService routes in extraRoutes", () => {
    const manifest = new ManifestBuilder("safe-plugin", "Safe", "1.0.0", "MIT")
      .category("PLUGIN_CATEGORY_SOURCE")
      .build();

    expect(() =>
      createPluginFetchHandler(
        {
          manifest: () => manifest,
          healthCheck: () => HealthReport.healthy(),
        },
        {
          "/suyori.plugin.v1.PluginService/GetManifest": () => ({}),
        },
      ),
    ).toThrow(/Cannot override mandatory/);
  });

  it("fails assertPluginConformance on non-compliant plugins", async () => {
    const badManifestHandler = createPluginFetchHandler({
      manifest: () => ({
        id: "BAD_UPPER",
        name: "Broken",
        version: "1.0.0",
        contractVersion: "v1",
        licenseSpdx: "MIT",
        categories: ["PLUGIN_CATEGORY_METADATA"],
      }),
      healthCheck: () => HealthReport.healthy(),
    });
    await expect(assertPluginConformance(badManifestHandler)).rejects.toThrow(
      PluginConformanceError,
    );

    const unspecifiedHealthHandler = createPluginFetchHandler({
      manifest: () =>
        new ManifestBuilder("valid-id", "Valid", "1.0.0", "MIT")
          .category("PLUGIN_CATEGORY_METADATA")
          .build(),
      healthCheck: () => ({
        state: "HEALTH_STATE_UNSPECIFIED",
        message: "unknown",
      }),
    });
    await expect(
      assertPluginConformance(unspecifiedHealthHandler),
    ).rejects.toThrow(PluginConformanceError);
  });

  it("serves ConnectRPC JSON cleanly over a real Node HTTP server via toNodeHttpListener", async () => {
    const handler = buildSampleHandler();
    const server = http.createServer((req, res) => {
      void toNodeHttpListener(handler)(req, res);
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });

    try {
      const address = server.address();
      if (!address || typeof address === "string") {
        throw new Error("Expected TCP address");
      }
      const baseUrl = `http://127.0.0.1:${address.port}`;
      const report = await assertPluginConformance(baseUrl);
      expect(report.manifest.id).toBe("sample-metadata");
      expect(report.health.state).toBe("HEALTH_STATE_HEALTHY");
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  });
});
