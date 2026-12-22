/**
 * Strictly separated Suyori ConnectRPC clients:
 * - `createSuyoriClient(options)`: Public API services (`suyori.api.v1.*`)
 * - `createOpsClient(options)`: strictly read-only `suyori.ops.v1.OpsService`
 */

export * from "./client/suyoriClient.js";
export * from "./client/opsClient.js";
