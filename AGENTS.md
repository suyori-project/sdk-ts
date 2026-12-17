# Repository Instructions (`sdk-ts`)

## Scope
Official TypeScript SDK (`@suyori/sdk`) providing v1 ProtoJSON contract types, ConnectRPC JSON clients, offline progress queueing, Watch Together clock synchronization, RFC 7636 PKCE S256 helpers, and a Web Fetch plugin runtime and conformance harness for [`suyori-project/contracts`](https://github.com/suyori-project/contracts).

## Rules
- Preserve `MIT OR Apache-2.0` licensing across the repository and keep zero runtime npm dependencies (pure standard Fetch and Web Crypto APIs working across browsers, Node 22+, Bun, and Deno).
- Keep the Public API client (`createSuyoriClient`) strictly isolated from the read-only operations client (`createOpsClient`).
- Never place server domain policies (sync conflict resolution, release ranking, guardrails) in the SDK; keep helpers transport, client utility, lifecycle, and conformance focused.
- Never log, serialize, or expose secret values from `SecretString` or error responses.
- Remain strictly protocol-generic; never reference private repositories, unofficial scrapers, or third-party cloud relay services.

## Validation & Workflow
- Run `npm run typecheck`, `npm test`, `npm run build`, and `npm audit` before pushing.
- Work on topic branches, sign commits (`git commit -S`), and open pull requests against protected `main`.
