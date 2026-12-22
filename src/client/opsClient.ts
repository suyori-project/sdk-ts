/**
 * Strictly read-only operations client bound exclusively to `suyori.ops.v1.OpsService`.
 * Contains zero Public API services and zero configuration or mutation RPCs.
 */

import type {
  GetEffectiveConfigRequest,
  GetEffectiveConfigResponse,
  GetInfrastructureStatusRequest,
  GetInfrastructureStatusResponse,
  GetSystemOverviewRequest,
  GetSystemOverviewResponse,
  ListAllSyncConflictsRequest,
  ListAllSyncConflictsResponse,
  ListPlaybackTracesRequest,
  ListPlaybackTracesResponse,
  ListPluginStatusesRequest,
  ListPluginStatusesResponse,
  ListSyncStatusesRequest,
  ListSyncStatusesResponse,
} from "../contracts/v1.js";
import { METHOD_DESCRIPTORS, OPS_SERVICE_NAME } from "../contracts/v1.js";
import {
  type BearerTokenProvider,
  type CallOptions,
  type ConnectTransportOptions,
  callUnary,
} from "../transport.js";

export type OpsClientOptions = ConnectTransportOptions;

export interface OpsClient {
  /** Update or clear the bearer token (or dynamic token provider) used on subsequent calls. */
  setBearerToken(token: BearerTokenProvider | undefined): void;

  getSystemOverview(request?: GetSystemOverviewRequest, options?: CallOptions): Promise<GetSystemOverviewResponse>;
  listPluginStatuses(request?: ListPluginStatusesRequest, options?: CallOptions): Promise<ListPluginStatusesResponse>;
  getInfrastructureStatus(request?: GetInfrastructureStatusRequest, options?: CallOptions): Promise<GetInfrastructureStatusResponse>;
  listSyncStatuses(request?: ListSyncStatusesRequest, options?: CallOptions): Promise<ListSyncStatusesResponse>;
  listAllSyncConflicts(request?: ListAllSyncConflictsRequest, options?: CallOptions): Promise<ListAllSyncConflictsResponse>;
  getEffectiveConfig(request?: GetEffectiveConfigRequest, options?: CallOptions): Promise<GetEffectiveConfigResponse>;
  listPlaybackTraces(request?: ListPlaybackTracesRequest, options?: CallOptions): Promise<ListPlaybackTracesResponse>;
}

/**
 * Create a strictly read-only operations client for `suyori.ops.v1.OpsService`.
 */
export function createOpsClient(options: OpsClientOptions): OpsClient {
  const transportOptions: ConnectTransportOptions = {
    baseUrl: options.baseUrl,
    bearerToken: options.bearerToken,
    headers: options.headers ? { ...options.headers } : undefined,
    fetch: options.fetch,
    format: options.format,
  };

  const invoke = <TReq extends object, TRes>(
    method: string,
    request: TReq,
    callOptions?: CallOptions,
  ): Promise<TRes> => {
    const desc = METHOD_DESCRIPTORS[`/${OPS_SERVICE_NAME}/${method}`];
    const resolvedOptions: CallOptions<TReq, TRes> | undefined =
      desc && (callOptions?.format ?? transportOptions.format) === "proto"
        ? { ...callOptions, codec: { input: desc.input, output: desc.output } as CallOptions<TReq, TRes>["codec"] }
        : (callOptions as CallOptions<TReq, TRes> | undefined);
    return callUnary<TReq, TRes>(transportOptions, OPS_SERVICE_NAME, method, request, resolvedOptions);
  };

  return {
    setBearerToken(token: BearerTokenProvider | undefined): void {
      transportOptions.bearerToken = token;
    },

    getSystemOverview: (request = {}, callOptions) =>
      invoke("GetSystemOverview", request, callOptions),
    listPluginStatuses: (request = {}, callOptions) =>
      invoke("ListPluginStatuses", request, callOptions),
    getInfrastructureStatus: (request = {}, callOptions) =>
      invoke("GetInfrastructureStatus", request, callOptions),
    listSyncStatuses: (request = {}, callOptions) =>
      invoke("ListSyncStatuses", request, callOptions),
    listAllSyncConflicts: (request = {}, callOptions) =>
      invoke("ListAllSyncConflicts", request, callOptions),
    getEffectiveConfig: (request = {}, callOptions) =>
      invoke("GetEffectiveConfig", request, callOptions),
    listPlaybackTraces: (request = {}, callOptions) =>
      invoke("ListPlaybackTraces", request, callOptions),
  };
}
