/**
 * Strictly separated Suyori ConnectRPC JSON clients:
 * - `createSuyoriClient(options)`: all 7 Public API services (`suyori.api.v1.*`)
 * - `createOpsClient(options)`: strictly read-only `suyori.ops.v1.OpsService`
 */

import type {
  BeginDeviceLoginRequest,
  BeginDeviceLoginResponse,
  BeginLoginRequest,
  BeginLoginResponse,
  CompleteProfileTrackerOAuthRequest,
  CompleteProfileTrackerOAuthResponse,
  CreateProfileRequest,
  CreateProfileResponse,
  CreateWatchTogetherRoomRequest,
  CreateWatchTogetherRoomResponse,
  EvaluateSmartViewRequest,
  EvaluateSmartViewResponse,
  FinishLoginRequest,
  FinishLoginResponse,
  GetEffectiveConfigRequest,
  GetEffectiveConfigResponse,
  GetInfrastructureStatusRequest,
  GetInfrastructureStatusResponse,
  GetLayoutRequest,
  GetLayoutResponse,
  GetLibraryEntryRequest,
  GetLibraryEntryResponse,
  GetMediaRequest,
  GetMediaResponse,
  GetSystemOverviewRequest,
  GetSystemOverviewResponse,
  JoinWatchTogetherRoomRequest,
  JoinWatchTogetherRoomResponse,
  LeaveWatchTogetherRoomRequest,
  LeaveWatchTogetherRoomResponse,
  ListAllSyncConflictsRequest,
  ListAllSyncConflictsResponse,
  ListAuthProvidersRequest,
  ListAuthProvidersResponse,
  ListLibraryEntriesRequest,
  ListLibraryEntriesResponse,
  ListPlaybackTracesRequest,
  ListPlaybackTracesResponse,
  ListPluginStatusesRequest,
  ListPluginStatusesResponse,
  ListProfilesRequest,
  ListProfilesResponse,
  ListSyncStatusesRequest,
  ListSyncStatusesResponse,
  MarkEpisodeWatchedRequest,
  MarkEpisodeWatchedResponse,
  PollDeviceLoginRequest,
  PollDeviceLoginResponse,
  ReportPlaybackProgressRequest,
  ReportPlaybackProgressResponse,
  ResolvePlaybackRequest,
  ResolvePlaybackResponse,
  ResolveSyncConflictRequest,
  ResolveSyncConflictResponse,
  SearchMediaRequest,
  SearchMediaResponse,
  StartProfileTrackerOAuthRequest,
  StartProfileTrackerOAuthResponse,
  SyncWatchTogetherStateRequest,
  SyncWatchTogetherStateResponse,
  UnlinkProfileTrackerRequest,
  UnlinkProfileTrackerResponse,
  UpdateLibraryEntryRequest,
  UpdateLibraryEntryResponse,
  UpdatePlaybackPreferencesRequest,
  UpdatePlaybackPreferencesResponse,
} from "./contracts/v1.js";
import { OPS_SERVICE_NAME } from "./contracts/v1.js";
import {
  type BearerTokenProvider,
  type CallOptions,
  type ConnectTransportOptions,
  callUnary,
} from "./transport.js";

export type SuyoriClientOptions = ConnectTransportOptions;
export type OpsClientOptions = ConnectTransportOptions;

export interface SuyoriClient {
  /** Update or clear the bearer token (or dynamic token provider) used on subsequent calls. */
  setBearerToken(token: BearerTokenProvider | undefined): void;

  /** `suyori.api.v1.AuthService` */
  readonly auth: {
    listAuthProviders(
      request?: ListAuthProvidersRequest,
      options?: CallOptions,
    ): Promise<ListAuthProvidersResponse>;
    beginLogin(
      request: BeginLoginRequest,
      options?: CallOptions,
    ): Promise<BeginLoginResponse>;
    finishLogin(
      request: FinishLoginRequest,
      options?: CallOptions,
    ): Promise<FinishLoginResponse>;
    beginDeviceLogin(
      request: BeginDeviceLoginRequest,
      options?: CallOptions,
    ): Promise<BeginDeviceLoginResponse>;
    pollDeviceLogin(
      request: PollDeviceLoginRequest,
      options?: CallOptions,
    ): Promise<PollDeviceLoginResponse>;
  };

  /** `suyori.api.v1.ProfileService` */
  readonly profile: {
    listProfiles(
      request?: ListProfilesRequest,
      options?: CallOptions,
    ): Promise<ListProfilesResponse>;
    createProfile(
      request: CreateProfileRequest,
      options?: CallOptions,
    ): Promise<CreateProfileResponse>;
    updatePlaybackPreferences(
      request: UpdatePlaybackPreferencesRequest,
      options?: CallOptions,
    ): Promise<UpdatePlaybackPreferencesResponse>;
    startProfileTrackerOAuth(
      request: StartProfileTrackerOAuthRequest,
      options?: CallOptions,
    ): Promise<StartProfileTrackerOAuthResponse>;
    completeProfileTrackerOAuth(
      request: CompleteProfileTrackerOAuthRequest,
      options?: CallOptions,
    ): Promise<CompleteProfileTrackerOAuthResponse>;
    unlinkProfileTracker(
      request: UnlinkProfileTrackerRequest,
      options?: CallOptions,
    ): Promise<UnlinkProfileTrackerResponse>;
  };

  /** `suyori.api.v1.LibraryService` */
  readonly library: {
    getLibraryEntry(
      request: GetLibraryEntryRequest,
      options?: CallOptions,
    ): Promise<GetLibraryEntryResponse>;
    listLibraryEntries(
      request: ListLibraryEntriesRequest,
      options?: CallOptions,
    ): Promise<ListLibraryEntriesResponse>;
    updateLibraryEntry(
      request: UpdateLibraryEntryRequest,
      options?: CallOptions,
    ): Promise<UpdateLibraryEntryResponse>;
    markEpisodeWatched(
      request: MarkEpisodeWatchedRequest,
      options?: CallOptions,
    ): Promise<MarkEpisodeWatchedResponse>;
    resolveSyncConflict(
      request: ResolveSyncConflictRequest,
      options?: CallOptions,
    ): Promise<ResolveSyncConflictResponse>;
  };

  /** `suyori.api.v1.MediaService` */
  readonly media: {
    getMedia(
      request: GetMediaRequest,
      options?: CallOptions,
    ): Promise<GetMediaResponse>;
    searchMedia(
      request: SearchMediaRequest,
      options?: CallOptions,
    ): Promise<SearchMediaResponse>;
  };

  /** `suyori.api.v1.ViewService` */
  readonly view: {
    getLayout(
      request: GetLayoutRequest,
      options?: CallOptions,
    ): Promise<GetLayoutResponse>;
    evaluateSmartView(
      request: EvaluateSmartViewRequest,
      options?: CallOptions,
    ): Promise<EvaluateSmartViewResponse>;
  };

  /** `suyori.api.v1.PlaybackService` */
  readonly playback: {
    resolvePlayback(
      request: ResolvePlaybackRequest,
      options?: CallOptions,
    ): Promise<ResolvePlaybackResponse>;
    reportPlaybackProgress(
      request: ReportPlaybackProgressRequest,
      options?: CallOptions,
    ): Promise<ReportPlaybackProgressResponse>;
  };

  /** `suyori.api.v1.WatchTogetherService` */
  readonly watchTogether: {
    createWatchTogetherRoom(
      request: CreateWatchTogetherRoomRequest,
      options?: CallOptions,
    ): Promise<CreateWatchTogetherRoomResponse>;
    joinWatchTogetherRoom(
      request: JoinWatchTogetherRoomRequest,
      options?: CallOptions,
    ): Promise<JoinWatchTogetherRoomResponse>;
    syncWatchTogetherState(
      request: SyncWatchTogetherStateRequest,
      options?: CallOptions,
    ): Promise<SyncWatchTogetherStateResponse>;
    leaveWatchTogetherRoom(
      request: LeaveWatchTogetherRoomRequest,
      options?: CallOptions,
    ): Promise<LeaveWatchTogetherRoomResponse>;
  };
}

/**
 * Strictly read-only client bound exclusively to `suyori.ops.v1.OpsService`.
 * Contains zero Public API services and zero configuration or mutation RPCs.
 */
export interface OpsClient {
  /** Update or clear the bearer token (or dynamic token provider) used on subsequent calls. */
  setBearerToken(token: BearerTokenProvider | undefined): void;

  getSystemOverview(
    request?: GetSystemOverviewRequest,
    options?: CallOptions,
  ): Promise<GetSystemOverviewResponse>;
  listPluginStatuses(
    request?: ListPluginStatusesRequest,
    options?: CallOptions,
  ): Promise<ListPluginStatusesResponse>;
  getInfrastructureStatus(
    request?: GetInfrastructureStatusRequest,
    options?: CallOptions,
  ): Promise<GetInfrastructureStatusResponse>;
  listSyncStatuses(
    request?: ListSyncStatusesRequest,
    options?: CallOptions,
  ): Promise<ListSyncStatusesResponse>;
  listAllSyncConflicts(
    request?: ListAllSyncConflictsRequest,
    options?: CallOptions,
  ): Promise<ListAllSyncConflictsResponse>;
  getEffectiveConfig(
    request?: GetEffectiveConfigRequest,
    options?: CallOptions,
  ): Promise<GetEffectiveConfigResponse>;
  listPlaybackTraces(
    request?: ListPlaybackTracesRequest,
    options?: CallOptions,
  ): Promise<ListPlaybackTracesResponse>;
}

/**
 * Create a typed Suyori Public API client scoped strictly to all 7 `suyori.api.v1.*` services.
 */
export function createSuyoriClient(options: SuyoriClientOptions): SuyoriClient {
  const transportOptions: ConnectTransportOptions = {
    baseUrl: options.baseUrl,
    bearerToken: options.bearerToken,
    headers: options.headers ? { ...options.headers } : undefined,
    fetch: options.fetch,
  };

  const invoke = <TReq extends object, TRes>(
    service: string,
    method: string,
    request: TReq,
    callOptions?: CallOptions,
  ): Promise<TRes> =>
    callUnary<TReq, TRes>(transportOptions, service, method, request, callOptions);

  return {
    setBearerToken(token: BearerTokenProvider | undefined): void {
      transportOptions.bearerToken = token;
    },

    auth: {
      listAuthProviders: (request = {}, callOptions) =>
        invoke(
          "suyori.api.v1.AuthService",
          "ListAuthProviders",
          request,
          callOptions,
        ),
      beginLogin: (request, callOptions) =>
        invoke("suyori.api.v1.AuthService", "BeginLogin", request, callOptions),
      finishLogin: (request, callOptions) =>
        invoke("suyori.api.v1.AuthService", "FinishLogin", request, callOptions),
      beginDeviceLogin: (request, callOptions) =>
        invoke(
          "suyori.api.v1.AuthService",
          "BeginDeviceLogin",
          request,
          callOptions,
        ),
      pollDeviceLogin: (request, callOptions) =>
        invoke(
          "suyori.api.v1.AuthService",
          "PollDeviceLogin",
          request,
          callOptions,
        ),
    },

    profile: {
      listProfiles: (request = {}, callOptions) =>
        invoke(
          "suyori.api.v1.ProfileService",
          "ListProfiles",
          request,
          callOptions,
        ),
      createProfile: (request, callOptions) =>
        invoke(
          "suyori.api.v1.ProfileService",
          "CreateProfile",
          request,
          callOptions,
        ),
      updatePlaybackPreferences: (request, callOptions) =>
        invoke(
          "suyori.api.v1.ProfileService",
          "UpdatePlaybackPreferences",
          request,
          callOptions,
        ),
      startProfileTrackerOAuth: (request, callOptions) =>
        invoke(
          "suyori.api.v1.ProfileService",
          "StartProfileTrackerOAuth",
          request,
          callOptions,
        ),
      completeProfileTrackerOAuth: (request, callOptions) =>
        invoke(
          "suyori.api.v1.ProfileService",
          "CompleteProfileTrackerOAuth",
          request,
          callOptions,
        ),
      unlinkProfileTracker: (request, callOptions) =>
        invoke(
          "suyori.api.v1.ProfileService",
          "UnlinkProfileTracker",
          request,
          callOptions,
        ),
    },

    library: {
      getLibraryEntry: (request, callOptions) =>
        invoke(
          "suyori.api.v1.LibraryService",
          "GetLibraryEntry",
          request,
          callOptions,
        ),
      listLibraryEntries: (request, callOptions) =>
        invoke(
          "suyori.api.v1.LibraryService",
          "ListLibraryEntries",
          request,
          callOptions,
        ),
      updateLibraryEntry: (request, callOptions) =>
        invoke(
          "suyori.api.v1.LibraryService",
          "UpdateLibraryEntry",
          request,
          callOptions,
        ),
      markEpisodeWatched: (request, callOptions) =>
        invoke(
          "suyori.api.v1.LibraryService",
          "MarkEpisodeWatched",
          request,
          callOptions,
        ),
      resolveSyncConflict: (request, callOptions) =>
        invoke(
          "suyori.api.v1.LibraryService",
          "ResolveSyncConflict",
          request,
          callOptions,
        ),
    },

    media: {
      getMedia: (request, callOptions) =>
        invoke("suyori.api.v1.MediaService", "GetMedia", request, callOptions),
      searchMedia: (request, callOptions) =>
        invoke(
          "suyori.api.v1.MediaService",
          "SearchMedia",
          request,
          callOptions,
        ),
    },

    view: {
      getLayout: (request, callOptions) =>
        invoke("suyori.api.v1.ViewService", "GetLayout", request, callOptions),
      evaluateSmartView: (request, callOptions) =>
        invoke(
          "suyori.api.v1.ViewService",
          "EvaluateSmartView",
          request,
          callOptions,
        ),
    },

    playback: {
      resolvePlayback: (request, callOptions) =>
        invoke(
          "suyori.api.v1.PlaybackService",
          "ResolvePlayback",
          request,
          callOptions,
        ),
      reportPlaybackProgress: (request, callOptions) =>
        invoke(
          "suyori.api.v1.PlaybackService",
          "ReportPlaybackProgress",
          request,
          callOptions,
        ),
    },

    watchTogether: {
      createWatchTogetherRoom: (request, callOptions) =>
        invoke(
          "suyori.api.v1.WatchTogetherService",
          "CreateWatchTogetherRoom",
          request,
          callOptions,
        ),
      joinWatchTogetherRoom: (request, callOptions) =>
        invoke(
          "suyori.api.v1.WatchTogetherService",
          "JoinWatchTogetherRoom",
          request,
          callOptions,
        ),
      syncWatchTogetherState: (request, callOptions) =>
        invoke(
          "suyori.api.v1.WatchTogetherService",
          "SyncWatchTogetherState",
          request,
          callOptions,
        ),
      leaveWatchTogetherRoom: (request, callOptions) =>
        invoke(
          "suyori.api.v1.WatchTogetherService",
          "LeaveWatchTogetherRoom",
          request,
          callOptions,
        ),
    },
  };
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
  };

  const invoke = <TReq extends object, TRes>(
    method: string,
    request: TReq,
    callOptions?: CallOptions,
  ): Promise<TRes> =>
    callUnary<TReq, TRes>(
      transportOptions,
      OPS_SERVICE_NAME,
      method,
      request,
      callOptions,
    );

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
