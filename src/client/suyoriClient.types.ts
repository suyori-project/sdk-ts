/**
 * Public API ConnectRPC client types (`suyori.api.v1.*`).
 * Strictly isolated from `OpsClient` (`suyori.ops.v1.OpsService`).
 */

import type {
  ApiFetchSubtitleRequest,
  ApiFetchSubtitleResponse,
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
  DeleteLibraryEntryRequest,
  DeleteLibraryEntryResponse,
  DeleteProfileRequest,
  DeleteProfileResponse,
  EvaluateSmartViewRequest,
  EvaluateSmartViewResponse,
  FinishLoginRequest,
  FinishLoginResponse,
  GetAiringScheduleRequest,
  GetAiringScheduleResponse,
  GetCurrentUserRequest,
  GetCurrentUserResponse,
  GetLayoutRequest,
  GetLayoutResponse,
  GetLibraryEntryRequest,
  GetLibraryEntryResponse,
  GetMediaRequest,
  GetMediaResponse,
  GetServerTimeRequest,
  GetServerTimeResponse,
  JoinWatchTogetherRoomRequest,
  JoinWatchTogetherRoomResponse,
  LeaveWatchTogetherRoomRequest,
  LeaveWatchTogetherRoomResponse,
  ListAuthProvidersRequest,
  ListAuthProvidersResponse,
  ListLibraryEntriesRequest,
  ListLibraryEntriesResponse,
  ListPlaybackOptionsRequest,
  ListPlaybackOptionsResponse,
  ListProfilesRequest,
  ListProfilesResponse,
  ListSyncConflictsRequest,
  ListSyncConflictsResponse,
  LogoutRequest,
  LogoutResponse,
  MarkEpisodeWatchedRequest,
  MarkEpisodeWatchedResponse,
  PollDeviceLoginRequest,
  PollDeviceLoginResponse,
  RefreshSessionRequest,
  RefreshSessionResponse,
  ReportPlaybackFailureRequest,
  ReportPlaybackFailureResponse,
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
  StopPlaybackSessionRequest,
  StopPlaybackSessionResponse,
  SyncWatchTogetherStateRequest,
  SyncWatchTogetherStateResponse,
  TriggerLibrarySyncRequest,
  TriggerLibrarySyncResponse,
  UnlinkProfileTrackerRequest,
  UnlinkProfileTrackerResponse,
  UpdateLibraryEntryRequest,
  UpdateLibraryEntryResponse,
  UpdatePlaybackPreferencesRequest,
  UpdatePlaybackPreferencesResponse,
  UpdateProfileRequest,
  UpdateProfileResponse,
} from "../contracts/v1.js";
import type {
  BearerTokenProvider,
  CallOptions,
  ConnectTransportOptions,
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
    refreshSession(request: RefreshSessionRequest, options?: CallOptions): Promise<RefreshSessionResponse>;
    logout(request?: LogoutRequest, options?: CallOptions): Promise<LogoutResponse>;
    getCurrentUser(request?: GetCurrentUserRequest, options?: CallOptions): Promise<GetCurrentUserResponse>;
  };

  /** `suyori.api.v1.ProfileService` */
  readonly profile: {
    listProfiles(request?: ListProfilesRequest, options?: CallOptions): Promise<ListProfilesResponse>;
    createProfile(request: CreateProfileRequest, options?: CallOptions): Promise<CreateProfileResponse>;
    updateProfile(request: UpdateProfileRequest, options?: CallOptions): Promise<UpdateProfileResponse>;
    deleteProfile(request: DeleteProfileRequest, options?: CallOptions): Promise<DeleteProfileResponse>;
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
    deleteLibraryEntry(request: DeleteLibraryEntryRequest, options?: CallOptions): Promise<DeleteLibraryEntryResponse>;
    markEpisodeWatched(request: MarkEpisodeWatchedRequest, options?: CallOptions): Promise<MarkEpisodeWatchedResponse>;
    listSyncConflicts(request: ListSyncConflictsRequest, options?: CallOptions): Promise<ListSyncConflictsResponse>;
    resolveSyncConflict(request: ResolveSyncConflictRequest, options?: CallOptions): Promise<ResolveSyncConflictResponse>;
    triggerLibrarySync(request: TriggerLibrarySyncRequest, options?: CallOptions): Promise<TriggerLibrarySyncResponse>;
  };

  /** `suyori.api.v1.MediaService` */
  readonly media: {
    getAiringSchedule(request: GetAiringScheduleRequest, options?: CallOptions): Promise<GetAiringScheduleResponse>;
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
    listPlaybackOptions(request: ListPlaybackOptionsRequest, options?: CallOptions): Promise<ListPlaybackOptionsResponse>;
    reportPlaybackFailure(request: ReportPlaybackFailureRequest, options?: CallOptions): Promise<ReportPlaybackFailureResponse>;
    resolvePlayback(request: ResolvePlaybackRequest, options?: CallOptions): Promise<ResolvePlaybackResponse>;
    reportPlaybackProgress(request: ReportPlaybackProgressRequest, options?: CallOptions): Promise<ReportPlaybackProgressResponse>;
    fetchSubtitle(request: ApiFetchSubtitleRequest, options?: CallOptions): Promise<ApiFetchSubtitleResponse>;
    stopPlaybackSession(request: StopPlaybackSessionRequest, options?: CallOptions): Promise<StopPlaybackSessionResponse>;
  };

  /** `suyori.api.v1.WatchTogetherService` */
  readonly watchTogether: {
    getServerTime(request?: GetServerTimeRequest, options?: CallOptions): Promise<GetServerTimeResponse>;
    createWatchTogetherRoom(request: CreateWatchTogetherRoomRequest, options?: CallOptions): Promise<CreateWatchTogetherRoomResponse>;
    joinWatchTogetherRoom(request: JoinWatchTogetherRoomRequest, options?: CallOptions): Promise<JoinWatchTogetherRoomResponse>;
    syncWatchTogetherState(request: SyncWatchTogetherStateRequest, options?: CallOptions): Promise<SyncWatchTogetherStateResponse>;
    leaveWatchTogetherRoom(request: LeaveWatchTogetherRoomRequest, options?: CallOptions): Promise<LeaveWatchTogetherRoomResponse>;
  };
}
