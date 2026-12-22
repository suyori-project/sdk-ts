/**
 * Typed Suyori Public API ConnectRPC client (`suyori.api.v1.*`).
 * Strictly isolated from `OpsClient` (`suyori.ops.v1.OpsService`).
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
  GetLayoutRequest,
  GetLayoutResponse,
  GetLibraryEntryRequest,
  GetLibraryEntryResponse,
  GetMediaRequest,
  GetMediaResponse,
  JoinWatchTogetherRoomRequest,
  JoinWatchTogetherRoomResponse,
  LeaveWatchTogetherRoomRequest,
  LeaveWatchTogetherRoomResponse,
  ListAuthProvidersRequest,
  ListAuthProvidersResponse,
  ListLibraryEntriesRequest,
  ListLibraryEntriesResponse,
  ListProfilesRequest,
  ListProfilesResponse,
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
} from "../contracts/v1.js";
import { METHOD_DESCRIPTORS } from "../contracts/v1.js";
import {
  type BearerTokenProvider,
  type CallOptions,
  type ConnectTransportOptions,
  callUnary,
} from "../transport.js";

export type SuyoriClientOptions = ConnectTransportOptions;

export interface SuyoriClient {
  /** Update or clear the bearer token (or dynamic token provider) used on subsequent calls. */
  setBearerToken(token: BearerTokenProvider | undefined): void;

  /** `suyori.api.v1.AuthService` */
  readonly auth: {
    listAuthProviders(request?: ListAuthProvidersRequest, options?: CallOptions): Promise<ListAuthProvidersResponse>;
    beginLogin(request: BeginLoginRequest, options?: CallOptions): Promise<BeginLoginResponse>;
    finishLogin(request: FinishLoginRequest, options?: CallOptions): Promise<FinishLoginResponse>;
    beginDeviceLogin(request: BeginDeviceLoginRequest, options?: CallOptions): Promise<BeginDeviceLoginResponse>;
    pollDeviceLogin(request: PollDeviceLoginRequest, options?: CallOptions): Promise<PollDeviceLoginResponse>;
  };

  /** `suyori.api.v1.ProfileService` */
  readonly profile: {
    listProfiles(request?: ListProfilesRequest, options?: CallOptions): Promise<ListProfilesResponse>;
    createProfile(request: CreateProfileRequest, options?: CallOptions): Promise<CreateProfileResponse>;
    updatePlaybackPreferences(request: UpdatePlaybackPreferencesRequest, options?: CallOptions): Promise<UpdatePlaybackPreferencesResponse>;
    startProfileTrackerOAuth(request: StartProfileTrackerOAuthRequest, options?: CallOptions): Promise<StartProfileTrackerOAuthResponse>;
    completeProfileTrackerOAuth(request: CompleteProfileTrackerOAuthRequest, options?: CallOptions): Promise<CompleteProfileTrackerOAuthResponse>;
    unlinkProfileTracker(request: UnlinkProfileTrackerRequest, options?: CallOptions): Promise<UnlinkProfileTrackerResponse>;
  };

  /** `suyori.api.v1.LibraryService` */
  readonly library: {
    getLibraryEntry(request: GetLibraryEntryRequest, options?: CallOptions): Promise<GetLibraryEntryResponse>;
    listLibraryEntries(request: ListLibraryEntriesRequest, options?: CallOptions): Promise<ListLibraryEntriesResponse>;
    updateLibraryEntry(request: UpdateLibraryEntryRequest, options?: CallOptions): Promise<UpdateLibraryEntryResponse>;
    markEpisodeWatched(request: MarkEpisodeWatchedRequest, options?: CallOptions): Promise<MarkEpisodeWatchedResponse>;
    resolveSyncConflict(request: ResolveSyncConflictRequest, options?: CallOptions): Promise<ResolveSyncConflictResponse>;
  };

  /** `suyori.api.v1.MediaService` */
  readonly media: {
    getMedia(request: GetMediaRequest, options?: CallOptions): Promise<GetMediaResponse>;
    searchMedia(request: SearchMediaRequest, options?: CallOptions): Promise<SearchMediaResponse>;
  };

  /** `suyori.api.v1.ViewService` */
  readonly view: {
    getLayout(request: GetLayoutRequest, options?: CallOptions): Promise<GetLayoutResponse>;
    evaluateSmartView(request: EvaluateSmartViewRequest, options?: CallOptions): Promise<EvaluateSmartViewResponse>;
  };

  /** `suyori.api.v1.PlaybackService` */
  readonly playback: {
    resolvePlayback(request: ResolvePlaybackRequest, options?: CallOptions): Promise<ResolvePlaybackResponse>;
    reportPlaybackProgress(request: ReportPlaybackProgressRequest, options?: CallOptions): Promise<ReportPlaybackProgressResponse>;
  };

  /** `suyori.api.v1.WatchTogetherService` */
  readonly watchTogether: {
    createWatchTogetherRoom(request: CreateWatchTogetherRoomRequest, options?: CallOptions): Promise<CreateWatchTogetherRoomResponse>;
    joinWatchTogetherRoom(request: JoinWatchTogetherRoomRequest, options?: CallOptions): Promise<JoinWatchTogetherRoomResponse>;
    syncWatchTogetherState(request: SyncWatchTogetherStateRequest, options?: CallOptions): Promise<SyncWatchTogetherStateResponse>;
    leaveWatchTogetherRoom(request: LeaveWatchTogetherRoomRequest, options?: CallOptions): Promise<LeaveWatchTogetherRoomResponse>;
  };
}

/**
 * Create a typed Suyori Public API client scoped strictly to `suyori.api.v1.*` services.
 */
export function createSuyoriClient(options: SuyoriClientOptions): SuyoriClient {
  const transportOptions: ConnectTransportOptions = {
    baseUrl: options.baseUrl,
    bearerToken: options.bearerToken,
    headers: options.headers ? { ...options.headers } : undefined,
    fetch: options.fetch,
    format: options.format,
  };

  const invoke = <TReq extends object, TRes>(
    service: string,
    method: string,
    request: TReq,
    callOptions?: CallOptions,
  ): Promise<TRes> => {
    const desc = METHOD_DESCRIPTORS[`/${service}/${method}`];
    const resolvedOptions: CallOptions<TReq, TRes> | undefined =
      desc && (callOptions?.format ?? transportOptions.format) === "proto"
        ? { ...callOptions, codec: { input: desc.input, output: desc.output } as CallOptions<TReq, TRes>["codec"] }
        : (callOptions as CallOptions<TReq, TRes> | undefined);
    return callUnary<TReq, TRes>(transportOptions, service, method, request, resolvedOptions);
  };

  return {
    setBearerToken(token: BearerTokenProvider | undefined): void {
      transportOptions.bearerToken = token;
    },

    auth: {
      listAuthProviders: (request = {}, callOptions) =>
        invoke("suyori.api.v1.AuthService", "ListAuthProviders", request, callOptions),
      beginLogin: (request, callOptions) =>
        invoke("suyori.api.v1.AuthService", "BeginLogin", request, callOptions),
      finishLogin: (request, callOptions) =>
        invoke("suyori.api.v1.AuthService", "FinishLogin", request, callOptions),
      beginDeviceLogin: (request, callOptions) =>
        invoke("suyori.api.v1.AuthService", "BeginDeviceLogin", request, callOptions),
      pollDeviceLogin: (request, callOptions) =>
        invoke("suyori.api.v1.AuthService", "PollDeviceLogin", request, callOptions),
    },

    profile: {
      listProfiles: (request = {}, callOptions) =>
        invoke("suyori.api.v1.ProfileService", "ListProfiles", request, callOptions),
      createProfile: (request, callOptions) =>
        invoke("suyori.api.v1.ProfileService", "CreateProfile", request, callOptions),
      updatePlaybackPreferences: (request, callOptions) =>
        invoke("suyori.api.v1.ProfileService", "UpdatePlaybackPreferences", request, callOptions),
      startProfileTrackerOAuth: (request, callOptions) =>
        invoke("suyori.api.v1.ProfileService", "StartProfileTrackerOAuth", request, callOptions),
      completeProfileTrackerOAuth: (request, callOptions) =>
        invoke("suyori.api.v1.ProfileService", "CompleteProfileTrackerOAuth", request, callOptions),
      unlinkProfileTracker: (request, callOptions) =>
        invoke("suyori.api.v1.ProfileService", "UnlinkProfileTracker", request, callOptions),
    },

    library: {
      getLibraryEntry: (request, callOptions) =>
        invoke("suyori.api.v1.LibraryService", "GetLibraryEntry", request, callOptions),
      listLibraryEntries: (request, callOptions) =>
        invoke("suyori.api.v1.LibraryService", "ListLibraryEntries", request, callOptions),
      updateLibraryEntry: (request, callOptions) =>
        invoke("suyori.api.v1.LibraryService", "UpdateLibraryEntry", request, callOptions),
      markEpisodeWatched: (request, callOptions) =>
        invoke("suyori.api.v1.LibraryService", "MarkEpisodeWatched", request, callOptions),
      resolveSyncConflict: (request, callOptions) =>
        invoke("suyori.api.v1.LibraryService", "ResolveSyncConflict", request, callOptions),
    },

    media: {
      getMedia: (request, callOptions) =>
        invoke("suyori.api.v1.MediaService", "GetMedia", request, callOptions),
      searchMedia: (request, callOptions) =>
        invoke("suyori.api.v1.MediaService", "SearchMedia", request, callOptions),
    },

    view: {
      getLayout: (request, callOptions) =>
        invoke("suyori.api.v1.ViewService", "GetLayout", request, callOptions),
      evaluateSmartView: (request, callOptions) =>
        invoke("suyori.api.v1.ViewService", "EvaluateSmartView", request, callOptions),
    },

    playback: {
      resolvePlayback: (request, callOptions) =>
        invoke("suyori.api.v1.PlaybackService", "ResolvePlayback", request, callOptions),
      reportPlaybackProgress: (request, callOptions) =>
        invoke("suyori.api.v1.PlaybackService", "ReportPlaybackProgress", request, callOptions),
    },

    watchTogether: {
      createWatchTogetherRoom: (request, callOptions) =>
        invoke("suyori.api.v1.WatchTogetherService", "CreateWatchTogetherRoom", request, callOptions),
      joinWatchTogetherRoom: (request, callOptions) =>
        invoke("suyori.api.v1.WatchTogetherService", "JoinWatchTogetherRoom", request, callOptions),
      syncWatchTogetherState: (request, callOptions) =>
        invoke("suyori.api.v1.WatchTogetherService", "SyncWatchTogetherState", request, callOptions),
      leaveWatchTogetherRoom: (request, callOptions) =>
        invoke("suyori.api.v1.WatchTogetherService", "LeaveWatchTogetherRoom", request, callOptions),
    },
  };
}
