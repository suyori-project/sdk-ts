/**
 * Typed Suyori Public API ConnectRPC client (`suyori.api.v1.*`).
 * Strictly isolated from `OpsClient` (`suyori.ops.v1.OpsService`).
 */

import { METHOD_DESCRIPTORS } from "../contracts/v1.js";
import {
  type BearerTokenProvider,
  type CallOptions,
  type ConnectTransportOptions,
  callUnary,
} from "../transport.js";
import type { SuyoriClient, SuyoriClientOptions } from "./suyoriClient.types.js";

export type { SuyoriClient, SuyoriClientOptions } from "./suyoriClient.types.js";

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
      refreshSession: (request, callOptions) =>
        invoke("suyori.api.v1.AuthService", "RefreshSession", request, callOptions),
      logout: (request = {}, callOptions) =>
        invoke("suyori.api.v1.AuthService", "Logout", request, callOptions),
      getCurrentUser: (request = {}, callOptions) =>
        invoke("suyori.api.v1.AuthService", "GetCurrentUser", request, callOptions),
    },

    profile: {
      listProfiles: (request = {}, callOptions) =>
        invoke("suyori.api.v1.ProfileService", "ListProfiles", request, callOptions),
      createProfile: (request, callOptions) =>
        invoke("suyori.api.v1.ProfileService", "CreateProfile", request, callOptions),
      updateProfile: (request, callOptions) =>
        invoke("suyori.api.v1.ProfileService", "UpdateProfile", request, callOptions),
      deleteProfile: (request, callOptions) =>
        invoke("suyori.api.v1.ProfileService", "DeleteProfile", request, callOptions),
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
      deleteLibraryEntry: (request, callOptions) =>
        invoke("suyori.api.v1.LibraryService", "DeleteLibraryEntry", request, callOptions),
      markEpisodeWatched: (request, callOptions) =>
        invoke("suyori.api.v1.LibraryService", "MarkEpisodeWatched", request, callOptions),
      listSyncConflicts: (request, callOptions) =>
        invoke("suyori.api.v1.LibraryService", "ListSyncConflicts", request, callOptions),
      resolveSyncConflict: (request, callOptions) =>
        invoke("suyori.api.v1.LibraryService", "ResolveSyncConflict", request, callOptions),
      triggerLibrarySync: (request, callOptions) =>
        invoke("suyori.api.v1.LibraryService", "TriggerLibrarySync", request, callOptions),
    },

    media: {
      getAiringSchedule: (request, callOptions) =>
        invoke("suyori.api.v1.MediaService", "GetAiringSchedule", request, callOptions),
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
      listPlaybackOptions: (request, callOptions) =>
        invoke("suyori.api.v1.PlaybackService", "ListPlaybackOptions", request, callOptions),
      reportPlaybackFailure: (request, callOptions) =>
        invoke("suyori.api.v1.PlaybackService", "ReportPlaybackFailure", request, callOptions),
      resolvePlayback: (request, callOptions) =>
        invoke("suyori.api.v1.PlaybackService", "ResolvePlayback", request, callOptions),
      reportPlaybackProgress: (request, callOptions) =>
        invoke("suyori.api.v1.PlaybackService", "ReportPlaybackProgress", request, callOptions),
      fetchSubtitle: (request, callOptions) =>
        invoke("suyori.api.v1.PlaybackService", "FetchSubtitle", request, callOptions),
      stopPlaybackSession: (request, callOptions) =>
        invoke("suyori.api.v1.PlaybackService", "StopPlaybackSession", request, callOptions),
    },

    watchTogether: {
      getServerTime: (request = {}, callOptions) =>
        invoke("suyori.api.v1.WatchTogetherService", "GetServerTime", request, callOptions),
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
