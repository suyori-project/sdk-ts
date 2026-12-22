# Suyori TypeScript SDK (`@suyori/sdk`)

> **Status:** Pre-alpha (`0.x`, contracts unfrozen). Supports generated v1 types and binary Protobuf (`application/proto`) plus ProtoJSON (`application/json`) ConnectRPC unary wire calls with zero runtime npm dependencies. Tracked in [issue #1](https://github.com/suyori-project/sdk-ts/issues/1) and the [Suyori Roadmap](https://github.com/orgs/suyori-project/projects/1). Streaming RPCs (`DataPortabilityService`) are typed in the generated contracts and not yet wrapped by `createSuyoriClient`.

Official TypeScript SDK for building [Suyori](https://github.com/suyori-project) clients and plugins, dual-licensed under `MIT OR Apache-2.0`.

- **Zero runtime dependencies** — Pure standard Fetch, Web Crypto, and generated Protobuf binary wire codecs for browsers, Node 22+, Bun, and Deno.
- **Generated v1 contracts** — Types, binary Protobuf codecs, and ConnectRPC method descriptors generated deterministically from `suyori-project/contracts` (pinned in `contracts.lock`) via `scripts/generate.mjs`.
- **Dual wire protocol** — Both plugin servers (`createPluginFetchHandler`, `toNodeHttpListener`) and clients (`callUnary`, `callUnaryProto`, `createSuyoriClient`, `createOpsClient`) support `Content-Type: application/proto` and `Content-Type: application/json`, with ConnectRPC JSON error envelopes.
- **Strictly separated clients** — `createSuyoriClient` covers the unary Public API services; `createOpsClient` is isolated to the 7 read-only `OpsService` RPCs.
- **Client utilities** — Portable RFC 7636 PKCE S256 (`generatePkcePair`), serializable coalescing `OfflineProgressQueue`, and `WatchTogetherClockSync`.
- **Plugin runtime & conformance** — `ManifestBuilder`, redacted `SecretString` + bounded `readSecretFile`, bounded HTTP body limits (HTTP 413 `resource_exhausted` in both Fetch and Node adapters), and dual-protocol `assertPluginConformance` with declared category capability probes.

## Client Quickstart

```ts
import { createSuyoriClient, generatePkcePair } from "@suyori/sdk";

const client = createSuyoriClient({
  baseUrl: "https://suyori.example.com",
  bearerToken: async () => currentAccessToken,
  format: "proto", // or "json" (default)
});

const pkce = await generatePkcePair();
const providers = await client.auth.listAuthProviders();
const layout = await client.view.getLayout({
  profileId: "019501c0-0000-7000-8000-000000000001",
  placement: "home",
  itemsPerShelf: 20,
});
```

## Read-Only Operations Client

```ts
import { createOpsClient } from "@suyori/sdk";

const ops = createOpsClient({
  baseUrl: "https://ops.suyori.example.com",
});

const overview = await ops.getSystemOverview();
const plugins = await ops.listPluginStatuses();
```

## Plugin Authoring Quickstart

```ts
import {
  HealthReport,
  ManifestBuilder,
  assertPluginConformance,
  createPluginFetchHandler,
  readSecretFile,
} from "@suyori/sdk";

const apiToken = await readSecretFile("file:///run/secrets/plugin_token");
void apiToken; // redacted in toString(), JSON.stringify(), and util.inspect

const manifest = new ManifestBuilder({
  id: "example-metadata",
  name: "Example Metadata Plugin",
  version: "0.1.0",
  licenseSpdx: "MIT OR Apache-2.0",
})
  .category("PLUGIN_CATEGORY_METADATA")
  .domain("MEDIA_DOMAIN_ANIME")
  .egressHost("api.example.com")
  .build();

const handler = createPluginFetchHandler({
  manifest: () => manifest,
  healthCheck: () => HealthReport.healthy("ok"),
});

// Verifies both application/proto and application/json + declared category probes
await assertPluginConformance(handler);
```

## Code Generation & Validation

```bash
# Regenerate contracts from a local suyori-project/contracts checkout
npm run generate -- --contracts-dir ../contracts
npm run generate:check -- --contracts-dir ../contracts

# Validate SDK
npm ci
npm run typecheck
npm test
npm run build
npm audit --audit-level=moderate
```

## Documentation & Contributing

- Plugin authoring guide: [`suyori-project/docs`](https://github.com/suyori-project/docs/blob/main/developers/plugins.md).
- Contribution guidelines: [CONTRIBUTING.md](https://github.com/suyori-project/.github/blob/main/CONTRIBUTING.md).
