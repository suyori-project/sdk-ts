# Suyori TypeScript SDK (`@suyori/sdk`)

> **Status:** Pre-alpha SDK (`0.x`, contracts unfrozen) — paused pending Milestone 1. Currently hand-written ConnectRPC JSON-only and **not yet wire-compatible** with `core`'s binary `application/proto` plugin calls (returns HTTP 415). Tracked for generated Protobuf/ConnectRPC support post-Milestone 1. See [issue #1](https://github.com/suyori-project/sdk-ts/issues/1) and the [Suyori Roadmap](https://github.com/orgs/suyori-project/projects/1).

Official TypeScript SDK for building [Suyori](https://github.com/suyori-project) clients and plugins, dual-licensed under `MIT OR Apache-2.0`.

- **Zero runtime dependencies** — Built purely on standard Fetch and Web Crypto APIs for browsers, Node 22+, Bun, and Deno.
- **Complete v1 contracts** — Strongly typed ProtoJSON contracts for `suyori.common.v1`, `suyori.api.v1`, `suyori.ops.v1`, and `suyori.plugin.v1` (pinned in `contracts.lock`).
- **Strictly separated clients** — `createSuyoriClient` covers all 7 Public API services; `createOpsClient` is isolated to the 7 read-only `OpsService` RPCs.
- **Client utilities** — Portable RFC 7636 PKCE S256 (`generatePkcePair`), serializable coalescing `OfflineProgressQueue`, and `WatchTogetherClockSync`.
- **Plugin authoring & conformance** — `ManifestBuilder`, redacted `SecretString`, Fetch/Node-compatible `createPluginFetchHandler`, and `assertPluginConformance`.

## Client Quickstart

```ts
import { createSuyoriClient, generatePkcePair } from "@suyori/sdk";

const client = createSuyoriClient({
  baseUrl: "https://suyori.example.com",
  bearerToken: async () => currentAccessToken,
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
} from "@suyori/sdk";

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

await assertPluginConformance(handler);
```

## Development & Validation

```bash
npm ci
npm run typecheck
npm test
npm run build
```

## Documentation & Contributing

- Plugin authoring guide: [`suyori-project/docs`](https://github.com/suyori-project/docs/blob/main/developers/plugins.md).
- Contribution guidelines: [CONTRIBUTING.md](https://github.com/suyori-project/.github/blob/main/CONTRIBUTING.md).
