/**
 * Complete v1 ProtoJSON TypeScript contracts matching `suyori-project/contracts`:
 * - `suyori.common.v1`
 * - `suyori.api.v1` (all 7 Public Client API services)
 * - `suyori.ops.v1` (strictly read-only `OpsService`)
 * - `suyori.plugin.v1` (`PluginService` + all 16 plugin category services)
 */

export const CONTRACT_VERSION = "v1" as const;

/** RFC 3339 UTC timestamp string (`google.protobuf.Timestamp` in ProtoJSON). */
export type TimestampString = string;

/** Standard base64-encoded binary payload (`bytes` in ProtoJSON). */
export type BytesBase64 = string;

/** 64-bit unsigned integer in ProtoJSON (decimal string on the wire, number accepted on input). */
export type ProtoUint64 = string | number;

/** JSON primitive value for `google.protobuf.Struct`. */
export type JsonPrimitive = string | number | boolean | null;

/** Recursive JSON value for `google.protobuf.Struct`. */
export type JsonValue =
  | JsonPrimitive
  | JsonValue[]
  | { [key: string]: JsonValue };

/** Dynamic structured object (`google.protobuf.Struct` in ProtoJSON). */
export type ProtoStruct = Record<string, JsonValue>;

// ============================================================================
// suyori.common.v1
// ============================================================================

/** Strict 3-domain separation: Anime (including anime movies), non-anime Show, non-anime Movie. */
export const MEDIA_DOMAINS = [
  "MEDIA_DOMAIN_ANIME",
  "MEDIA_DOMAIN_SHOW",
  "MEDIA_DOMAIN_MOVIE",
] as const;

export type ConcreteMediaDomain = (typeof MEDIA_DOMAINS)[number];

export type MediaDomain = "MEDIA_DOMAIN_UNSPECIFIED" | ConcreteMediaDomain;

/** Entry format within the Anime domain (entry-based model). */
export const ANIME_FORMATS = [
  "ANIME_FORMAT_TV",
  "ANIME_FORMAT_MOVIE",
  "ANIME_FORMAT_OVA",
  "ANIME_FORMAT_ONA",
  "ANIME_FORMAT_SPECIAL",
  "ANIME_FORMAT_MUSIC",
] as const;

export type ConcreteAnimeFormat = (typeof ANIME_FORMATS)[number];

export type AnimeFormat = "ANIME_FORMAT_UNSPECIFIED" | ConcreteAnimeFormat;

export const RELEASE_STATUSES = [
  "RELEASE_STATUS_RELEASING",
  "RELEASE_STATUS_FINISHED",
  "RELEASE_STATUS_NOT_YET_RELEASED",
  "RELEASE_STATUS_CANCELLED",
  "RELEASE_STATUS_HIATUS",
] as const;

export type ReleaseStatus =
  | "RELEASE_STATUS_UNSPECIFIED"
  | (typeof RELEASE_STATUSES)[number];

/** Directed relationship types linking canonical entries (critical for Anime sequel chains). */
export const RELATION_TYPES = [
  "RELATION_TYPE_PREQUEL",
  "RELATION_TYPE_SEQUEL",
  "RELATION_TYPE_SIDE_STORY",
  "RELATION_TYPE_SPIN_OFF",
  "RELATION_TYPE_ADAPTATION",
  "RELATION_TYPE_PARENT",
  "RELATION_TYPE_SUMMARY",
  "RELATION_TYPE_ALTERNATIVE",
  "RELATION_TYPE_COLLECTION",
] as const;

export type RelationType =
  | "RELATION_TYPE_UNSPECIFIED"
  | (typeof RELATION_TYPES)[number];

export const EPISODE_KINDS = [
  "EPISODE_KIND_REGULAR",
  "EPISODE_KIND_SPECIAL",
  "EPISODE_KIND_CREDIT",
  "EPISODE_KIND_TRAILER",
  "EPISODE_KIND_PARODY",
  "EPISODE_KIND_OTHER",
] as const;

export type EpisodeKind =
  | "EPISODE_KIND_UNSPECIFIED"
  | (typeof EPISODE_KINDS)[number];

/** Rich native canonical watch status stored per profile. */
export const WATCH_STATUSES = [
  "WATCH_STATUS_WATCHING",
  "WATCH_STATUS_REWATCHING",
  "WATCH_STATUS_PAUSED",
  "WATCH_STATUS_COMPLETED",
  "WATCH_STATUS_PLAN_TO_WATCH",
  "WATCH_STATUS_DROPPED",
] as const;

export type ConcreteWatchStatus = (typeof WATCH_STATUSES)[number];

export type WatchStatus = "WATCH_STATUS_UNSPECIFIED" | ConcreteWatchStatus;

export const SYNC_ROLES = [
  "SYNC_ROLE_BIDIRECTIONAL",
  "SYNC_ROLE_PUSH_ONLY",
  "SYNC_ROLE_PULL_ONLY",
] as const;

export type SyncRole = "SYNC_ROLE_UNSPECIFIED" | (typeof SYNC_ROLES)[number];

export const CONFLICT_POLICIES = [
  "CONFLICT_POLICY_NON_REGRESSIVE_MERGE",
  "CONFLICT_POLICY_PREFER_LOCAL",
  "CONFLICT_POLICY_PREFER_REMOTE",
  "CONFLICT_POLICY_MANUAL_REVIEW",
] as const;

export type ConflictPolicy =
  | "CONFLICT_POLICY_UNSPECIFIED"
  | (typeof CONFLICT_POLICIES)[number];

export const HEALTH_STATES = [
  "HEALTH_STATE_HEALTHY",
  "HEALTH_STATE_DEGRADED",
  "HEALTH_STATE_UNHEALTHY",
] as const;

export type ConcreteHealthState = (typeof HEALTH_STATES)[number];

export type HealthState = "HEALTH_STATE_UNSPECIFIED" | ConcreteHealthState;

export const CIRCUIT_BREAKER_STATES = [
  "CIRCUIT_BREAKER_STATE_CLOSED",
  "CIRCUIT_BREAKER_STATE_HALF_OPEN",
  "CIRCUIT_BREAKER_STATE_OPEN",
] as const;

export type CircuitBreakerState =
  | "CIRCUIT_BREAKER_STATE_UNSPECIFIED"
  | (typeof CIRCUIT_BREAKER_STATES)[number];

export const DELIVERY_MODES = [
  "DELIVERY_MODE_DIRECT_REDIRECT",
  "DELIVERY_MODE_DIRECT_STREAM",
  "DELIVERY_MODE_LOSSLESS_REMUX",
  "DELIVERY_MODE_AUDIO_TRANSCODE",
  "DELIVERY_MODE_VIDEO_TRANSCODE",
] as const;

export type DeliveryMode =
  | "DELIVERY_MODE_UNSPECIFIED"
  | (typeof DELIVERY_MODES)[number];

export const HDR_PROFILES = [
  "HDR_PROFILE_SDR",
  "HDR_PROFILE_HDR10",
  "HDR_PROFILE_HDR10_PLUS",
  "HDR_PROFILE_DOLBY_VISION",
  "HDR_PROFILE_HLG",
] as const;

export type HdrProfile =
  | "HDR_PROFILE_UNSPECIFIED"
  | (typeof HDR_PROFILES)[number];

export const HARDWARE_ACCEL_KINDS = [
  "HARDWARE_ACCEL_KIND_NONE",
  "HARDWARE_ACCEL_KIND_QSV",
  "HARDWARE_ACCEL_KIND_VAAPI",
  "HARDWARE_ACCEL_KIND_NVENC",
] as const;

export type HardwareAccelKind =
  | "HARDWARE_ACCEL_KIND_UNSPECIFIED"
  | (typeof HARDWARE_ACCEL_KINDS)[number];

export interface ExternalId {
  provider: string;
  domain?: MediaDomain;
  value: string;
  confidence?: number;
  sourcePluginId?: string;
}

export interface CanonicalRef {
  canonicalId: string;
  domain?: MediaDomain;
  externalIds?: ExternalId[];
}

export interface EpisodeRef {
  canonicalEpisodeId: string;
  canonicalMediaId: string;
  kind?: EpisodeKind;
  seasonNumber?: number;
  episodeNumber?: number;
  absoluteNumber?: number;
  externalIds?: ExternalId[];
}

export interface LocalizedText {
  language: string;
  value: string;
}

export interface Artwork {
  kind: string;
  url: string;
  width?: number;
  height?: number;
  language?: string;
  sourcePluginId?: string;
}

export interface ClientCapabilities {
  clientId: string;
  platform: string;
  playerEngine: string;
  directContainers?: string[];
  videoCodecs?: string[];
  audioCodecs?: string[];
  subtitleFormats?: string[];
  hdrProfiles?: HdrProfile[];
  maxHeight?: number;
  maxAudioChannels?: number;
  supportsEmbeddedFonts?: boolean;
  supportsChapters?: boolean;
  supportsDirectRedirect?: boolean;
}

export interface FallbackDecision {
  step: string;
  candidateId?: string;
  outcome: string;
  reason?: string;
}

export interface FallbackTrace {
  traceId: string;
  selectedMode?: DeliveryMode;
  selectedSourcePluginId?: string;
  transformWorkerPluginId?: string;
  decisions?: FallbackDecision[];
  evaluatedAt?: TimestampString;
}

export interface PageRequest {
  pageSize?: number;
  pageToken?: string;
}

export interface PageResponse {
  nextPageToken?: string;
  totalSize?: ProtoUint64;
}

// ============================================================================
// suyori.plugin.v1 — Mandatory PluginService & 16 Plugin Categories
// ============================================================================

/** All 16 independently optional plugin categories in Suyori. */
export const PLUGIN_CATEGORIES = [
  "PLUGIN_CATEGORY_IDENTITY",
  "PLUGIN_CATEGORY_LIBRARY",
  "PLUGIN_CATEGORY_METADATA",
  "PLUGIN_CATEGORY_MAPPING",
  "PLUGIN_CATEGORY_CATALOG",
  "PLUGIN_CATEGORY_RECOMMENDATION",
  "PLUGIN_CATEGORY_INDEXER",
  "PLUGIN_CATEGORY_RELEASE_INTELLIGENCE",
  "PLUGIN_CATEGORY_SOURCE",
  "PLUGIN_CATEGORY_STORAGE",
  "PLUGIN_CATEGORY_SUBTITLES",
  "PLUGIN_CATEGORY_PLAYBACK_ENRICHMENT",
  "PLUGIN_CATEGORY_PLAYBACK_TRANSFORM",
  "PLUGIN_CATEGORY_NOTIFICATIONS",
  "PLUGIN_CATEGORY_PRESENCE",
  "PLUGIN_CATEGORY_IMPORT_EXPORT",
] as const;

export type ConcretePluginCategory = (typeof PLUGIN_CATEGORIES)[number];

export type PluginCategory =
  | "PLUGIN_CATEGORY_UNSPECIFIED"
  | ConcretePluginCategory;

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  contractVersion: string;
  licenseSpdx: string;
  categories: PluginCategory[];
  supportedDomains?: MediaDomain[];
  egressHostsHint?: string[];
  supportsBatching?: boolean;
}

export interface RateLimitBucket {
  bucketName: string;
  limit: number;
  remaining: number;
  resetAt?: TimestampString;
}

export type GetManifestRequest = Record<string, never>;

export interface GetManifestResponse {
  manifest?: PluginManifest;
}

export type HealthCheckRequest = Record<string, never>;

export interface HealthCheckResponse {
  state: HealthState;
  message?: string;
  checkedAt: TimestampString;
  details?: Record<string, string>;
}

export interface ValidateConfigRequest {
  config?: ProtoStruct;
}

export interface ValidateConfigResponse {
  valid: boolean;
  errors?: string[];
  warnings?: string[];
}

export type GetRateLimitStatusRequest = Record<string, never>;

export interface GetRateLimitStatusResponse {
  buckets?: RateLimitBucket[];
}

// --- IdentityPluginService (identity.proto) ---

export interface IdentityCapabilities {
  supportsOidcPkce?: boolean;
  supportsDeviceFlow?: boolean;
  supportsInboundScim?: boolean;
  supportsTrustedHeaders?: boolean;
  supportsPersonalAccessTokens?: boolean;
  supportsGroupClaims?: boolean;
}

export interface IdentityPrincipal {
  externalSubject: string;
  username: string;
  displayName?: string;
  email?: string;
  active?: boolean;
  groups?: string[];
  claims?: Record<string, string>;
}

export type GetIdentityCapabilitiesRequest = Record<string, never>;

export interface GetIdentityCapabilitiesResponse {
  capabilities?: IdentityCapabilities;
}

export interface StartAuthorizationRequest {
  redirectUri: string;
  state: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  scopes?: string[];
}

export interface StartAuthorizationResponse {
  authorizationUrl: string;
}

export interface CompleteAuthorizationRequest {
  code: string;
  redirectUri: string;
  codeVerifier: string;
}

export interface CompleteAuthorizationResponse {
  principal?: IdentityPrincipal;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: TimestampString;
}

export interface StartDeviceFlowRequest {
  scopes?: string[];
}

export interface StartDeviceFlowResponse {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete?: string;
  expiresInSeconds?: number;
  pollIntervalSeconds?: number;
}

export interface PollDeviceFlowRequest {
  deviceCode: string;
}

export interface PollDeviceFlowResponse {
  authorized?: boolean;
  pending?: boolean;
  principal?: IdentityPrincipal;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: TimestampString;
}

export interface ValidateCredentialRequest {
  bearerToken?: string;
  headers?: Record<string, string>;
}

export interface ValidateCredentialResponse {
  valid: boolean;
  principal?: IdentityPrincipal;
  expiresAt?: TimestampString;
}

export interface HandleScimRequest {
  method: string;
  path: string;
  body?: BytesBase64;
  headers?: Record<string, string>;
}

export interface HandleScimResponse {
  statusCode: number;
  body?: BytesBase64;
  upsertedPrincipals?: IdentityPrincipal[];
  deactivatedSubjects?: string[];
}

// --- LibraryPluginService (library.proto) ---

export interface LibraryCapabilities {
  supportedDomains?: MediaDomain[];
  supportedStatuses?: WatchStatus[];
  supportsPull?: boolean;
  supportsPush?: boolean;
  supportsDelete?: boolean;
  supportsDeltaCursor?: boolean;
  supportsActivityWatermark?: boolean;
  supportsEpisodeGranularity?: boolean;
  supportsRewatchCount?: boolean;
  supportsNotes?: boolean;
  supportsCustomLists?: boolean;
  supportsPrivateFlag?: boolean;
  supportsOauthLinking?: boolean;
  scoreMax?: number;
  scoreStep?: number;
}

export interface TrackerAuthContext {
  accountHandle?: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt?: TimestampString;
}

export interface RemoteLibraryEntry {
  externalId: ExternalId;
  status?: WatchStatus;
  progressCount?: number;
  watchedEpisodes?: EpisodeRef[];
  rewatchCount?: number;
  scoreNormalized?: number;
  startedAt?: TimestampString;
  completedAt?: TimestampString;
  updatedAt?: TimestampString;
  notes?: string;
  isPrivate?: boolean;
  customLists?: string[];
  remoteEntryId?: string;
}

export type GetLibraryCapabilitiesRequest = Record<string, never>;

export interface GetLibraryCapabilitiesResponse {
  capabilities?: LibraryCapabilities;
}

export interface GetActivityWatermarkRequest {
  auth: TrackerAuthContext;
  domains?: MediaDomain[];
}

export interface GetActivityWatermarkResponse {
  watermark: string;
  checkedAt?: TimestampString;
}

export interface ListRemoteEntriesRequest {
  auth: TrackerAuthContext;
  domain: MediaDomain;
  page?: PageRequest;
}

export interface ListRemoteEntriesResponse {
  entries?: RemoteLibraryEntry[];
  page?: PageResponse;
  watermark?: string;
}

export interface ListRemoteDeltaRequest {
  auth: TrackerAuthContext;
  domain: MediaDomain;
  sinceCursor: string;
}

export interface ListRemoteDeltaResponse {
  upserted?: RemoteLibraryEntry[];
  deleted?: ExternalId[];
  nextCursor?: string;
}

export interface UpsertRemoteEntriesRequest {
  auth: TrackerAuthContext;
  entries: RemoteLibraryEntry[];
}

export interface UpsertRemoteEntriesResponse {
  saved?: RemoteLibraryEntry[];
  failedExternalIds?: string[];
}

export interface DeleteRemoteEntriesRequest {
  auth: TrackerAuthContext;
  externalIds: ExternalId[];
}

export interface DeleteRemoteEntriesResponse {
  deletedExternalIds?: string[];
}

export interface StartTrackerOAuthRequest {
  redirectUri: string;
  state: string;
}

export interface StartTrackerOAuthResponse {
  authorizationUrl: string;
}

export interface ExchangeTrackerOAuthRequest {
  code: string;
  redirectUri: string;
}

export interface ExchangeTrackerOAuthResponse {
  auth?: TrackerAuthContext;
}

export interface RefreshTrackerOAuthRequest {
  refreshToken: string;
}

export interface RefreshTrackerOAuthResponse {
  auth?: TrackerAuthContext;
}

// --- MetadataPluginService (metadata.proto) ---

export interface MetadataCapabilities {
  supportedDomains?: MediaDomain[];
  supportedIdProviders?: string[];
  supportsEpisodes?: boolean;
  supportsRelations?: boolean;
  supportsArtwork?: boolean;
  supportsSearch?: boolean;
  maxBatchSize?: number;
}

export interface MediaRelation {
  relationType: RelationType;
  targetExternalId: ExternalId;
}

export interface EpisodeMetadata {
  episodeRef?: EpisodeRef;
  titles?: LocalizedText[];
  synopses?: LocalizedText[];
  airedAt?: TimestampString;
  runtimeSeconds?: number;
  artwork?: Artwork[];
}

export interface MediaMetadata {
  domain?: MediaDomain;
  externalIds?: ExternalId[];
  animeFormat?: AnimeFormat;
  releaseStatus?: ReleaseStatus;
  titles?: LocalizedText[];
  synopses?: LocalizedText[];
  releaseYear?: number;
  startedAt?: TimestampString;
  endedAt?: TimestampString;
  totalEpisodes?: number;
  runtimeSeconds?: number;
  genres?: string[];
  tags?: string[];
  studios?: string[];
  communityScore?: number;
  artwork?: Artwork[];
  relations?: MediaRelation[];
  isAdult?: boolean;
}

export type GetMetadataCapabilitiesRequest = Record<string, never>;

export interface GetMetadataCapabilitiesResponse {
  capabilities?: MetadataCapabilities;
}

export interface GetMediaMetadataRequest {
  externalId: ExternalId;
  preferredLanguages?: string[];
}

export interface GetMediaMetadataResponse {
  metadata?: MediaMetadata;
}

export interface BatchGetMediaMetadataRequest {
  externalIds: ExternalId[];
  preferredLanguages?: string[];
}

export interface BatchGetMediaMetadataResponse {
  items?: MediaMetadata[];
}

export interface GetEpisodesMetadataRequest {
  externalId: ExternalId;
  seasonNumber?: number;
  preferredLanguages?: string[];
}

export interface GetEpisodesMetadataResponse {
  episodes?: EpisodeMetadata[];
}

export interface SearchMediaMetadataRequest {
  domain: MediaDomain;
  query: string;
  releaseYear?: number;
  page?: PageRequest;
}

export interface SearchMediaMetadataResponse {
  items?: MediaMetadata[];
  page?: PageResponse;
}

// --- MappingPluginService (mapping.proto) ---

export interface MappingCapabilities {
  supportedDomains?: MediaDomain[];
  providers?: string[];
  supportsEpisodeOffsets?: boolean;
  maxBatchSize?: number;
}

export interface EpisodeOffsetRule {
  targetExternalId: ExternalId;
  targetSeason?: number;
  sourceEpisodeStart: number;
  sourceEpisodeEnd?: number;
  episodeOffset: number;
}

export interface IdMappingResult {
  source: ExternalId;
  resolved?: ExternalId[];
  episodeRules?: EpisodeOffsetRule[];
}

export type GetMappingCapabilitiesRequest = Record<string, never>;

export interface GetMappingCapabilitiesResponse {
  capabilities?: MappingCapabilities;
}

export interface ResolveIdsRequest {
  source: ExternalId;
  targetProviders?: string[];
}

export interface ResolveIdsResponse {
  result?: IdMappingResult;
}

export interface BatchResolveIdsRequest {
  sources: ExternalId[];
  targetProviders?: string[];
}

export interface BatchResolveIdsResponse {
  results?: IdMappingResult[];
}

export type GetDatasetRevisionRequest = Record<string, never>;

export interface GetDatasetRevisionResponse {
  revision: string;
  totalMappings?: ProtoUint64;
}

// --- CatalogPluginService & RecommendationPluginService (catalog.proto) ---

export interface CatalogDescriptor {
  catalogId: string;
  title: string;
  domain: MediaDomain;
  filterKeys?: string[];
  recommendedTtlSeconds?: number;
}

export interface CatalogEntry {
  externalId: ExternalId;
  scoreHint?: number;
  reason?: string;
}

export type ListCatalogDefinitionsRequest = Record<string, never>;

export interface ListCatalogDefinitionsResponse {
  catalogs?: CatalogDescriptor[];
}

export interface FetchCatalogRequest {
  catalogId: string;
  filters?: Record<string, string>;
  page?: PageRequest;
}

export interface FetchCatalogResponse {
  entries?: CatalogEntry[];
  page?: PageResponse;
}

export interface RecommendationCapabilities {
  supportedDomains?: MediaDomain[];
  supportsSeedMedia?: boolean;
  supportsProfileHistory?: boolean;
}

export interface RecommendationSeed {
  externalId: ExternalId;
  scoreNormalized?: number;
  status?: WatchStatus;
}

export type GetRecommendationCapabilitiesRequest = Record<string, never>;

export interface GetRecommendationCapabilitiesResponse {
  capabilities?: RecommendationCapabilities;
}

export interface GetRecommendationsRequest {
  domain: MediaDomain;
  seeds?: RecommendationSeed[];
  page?: PageRequest;
}

export interface GetRecommendationsResponse {
  recommendations?: CatalogEntry[];
  page?: PageResponse;
}

// --- IndexerPluginService (indexer.proto) ---

export const RELEASE_PROTOCOLS = [
  "RELEASE_PROTOCOL_BITTORRENT",
  "RELEASE_PROTOCOL_USENET_NZB",
  "RELEASE_PROTOCOL_HTTP_DIRECT",
  "RELEASE_PROTOCOL_STORAGE_PATH",
] as const;

export type ReleaseProtocol =
  | "RELEASE_PROTOCOL_UNSPECIFIED"
  | (typeof RELEASE_PROTOCOLS)[number];

export interface IndexerCapabilities {
  supportedDomains?: MediaDomain[];
  supportedProtocols?: ReleaseProtocol[];
  supportedIdProviders?: string[];
  supportsEpisodeFilter?: boolean;
  supportsSeasonPacks?: boolean;
}

export interface ReleaseCandidate {
  candidateId: string;
  title: string;
  protocol: ReleaseProtocol;
  indexerName?: string;
  sizeBytes?: ProtoUint64;
  publishedAt?: TimestampString;
  infoHash?: string;
  payloadUri?: string;
  seeders?: number;
  leechers?: number;
  grabs?: number;
  languages?: string[];
  attributes?: Record<string, string>;
}

export type GetIndexerCapabilitiesRequest = Record<string, never>;

export interface GetIndexerCapabilitiesResponse {
  capabilities?: IndexerCapabilities;
}

export interface SearchByIdsRequest {
  media: CanonicalRef;
  episode?: EpisodeRef;
  includeSeasonPacks?: boolean;
  maxResults?: number;
}

export interface SearchByIdsResponse {
  candidates?: ReleaseCandidate[];
}

export interface FetchReleasePayloadRequest {
  candidateId: string;
  payloadUri: string;
}

export interface FetchReleasePayloadResponse {
  contentType: string;
  payload: BytesBase64;
  filename?: string;
}

// --- ReleaseIntelligencePluginService (release_intel.proto) ---

export interface ReleaseIntelligenceCapabilities {
  supportedDomains?: MediaDomain[];
  supportsCandidateAnnotations?: boolean;
  supportsRulePacks?: boolean;
  supportsFileHashVerification?: boolean;
}

export interface CandidateSignal {
  candidateId: string;
  signalKey: string;
  tier?: string;
  scoreDeltaHint?: number;
  badges?: string[];
  metadata?: Record<string, string>;
}

export interface RulePackDescriptor {
  packId: string;
  name: string;
  revision: string;
  domain: MediaDomain;
}

export type GetReleaseIntelligenceCapabilitiesRequest = Record<string, never>;

export interface GetReleaseIntelligenceCapabilitiesResponse {
  capabilities?: ReleaseIntelligenceCapabilities;
}

export interface AnalyzeCandidatesRequest {
  media: CanonicalRef;
  episode?: EpisodeRef;
  candidates: ReleaseCandidate[];
}

export interface AnalyzeCandidatesResponse {
  signals?: CandidateSignal[];
}

export type ListRulePacksRequest = Record<string, never>;

export interface ListRulePacksResponse {
  packs?: RulePackDescriptor[];
}

export interface FetchRulePackRequest {
  packId: string;
}

export interface FetchRulePackResponse {
  descriptor?: RulePackDescriptor;
  format: string;
  content: BytesBase64;
}

// --- SourcePluginService & StoragePluginService (source.proto) ---

export const AVAILABILITY_STATES = [
  "AVAILABILITY_STATE_INSTANT_CACHED",
  "AVAILABILITY_STATE_ON_DEMAND_STREAMABLE",
  "AVAILABILITY_STATE_UNCACHED_DOWNLOAD_REQUIRED",
  "AVAILABILITY_STATE_UNAVAILABLE",
] as const;

export type AvailabilityState =
  | "AVAILABILITY_STATE_UNSPECIFIED"
  | (typeof AVAILABILITY_STATES)[number];

export interface SourceCapabilities {
  supportedProtocols?: ReleaseProtocol[];
  supportsInstantCacheCheck?: boolean;
  supportsDirectRedirect?: boolean;
  supportsByteRangeStream?: boolean;
  supportsUncachedAcquisition?: boolean;
  supportsPrewarm?: boolean;
}

export interface CandidateAvailability {
  candidateId: string;
  state: AvailabilityState;
  matchedFileNames?: string[];
  matchedFileSizeBytes?: ProtoUint64;
}

export interface MediaStreamDescriptor {
  sessionId: string;
  deliveryMode?: DeliveryMode;
  streamUrl: string;
  requiredHeaders?: Record<string, string>;
  container?: string;
  videoCodec?: string;
  audioCodec?: string;
  hdrProfile?: HdrProfile;
  width?: number;
  height?: number;
  sizeBytes?: ProtoUint64;
  supportsByteRange?: boolean;
  expiresAt?: TimestampString;
}

export type GetSourceCapabilitiesRequest = Record<string, never>;

export interface GetSourceCapabilitiesResponse {
  capabilities?: SourceCapabilities;
}

export interface CheckAvailabilityRequest {
  candidates: ReleaseCandidate[];
  episode?: EpisodeRef;
}

export interface CheckAvailabilityResponse {
  items?: CandidateAvailability[];
}

export interface ResolveStreamRequest {
  candidate: ReleaseCandidate;
  episode?: EpisodeRef;
  allowUncached?: boolean;
  preferDirectRedirect?: boolean;
  rawPayload?: BytesBase64;
}

export interface ResolveStreamResponse {
  stream?: MediaStreamDescriptor;
}

export interface ReleaseSourceSessionRequest {
  sessionId: string;
}

export type ReleaseSourceSessionResponse = Record<string, never>;

export interface StorageCapabilities {
  readOnly?: boolean;
  supportsDirectUrl?: boolean;
  supportsByteRange?: boolean;
  supportsFileHashing?: boolean;
  hashAlgorithms?: string[];
}

export interface StorageItem {
  itemId: string;
  path: string;
  sizeBytes?: ProtoUint64;
  modifiedAt?: TimestampString;
  hashes?: Record<string, string>;
}

export type GetStorageCapabilitiesRequest = Record<string, never>;

export interface GetStorageCapabilitiesResponse {
  capabilities?: StorageCapabilities;
}

export interface ListStorageItemsRequest {
  prefix?: string;
  page?: PageRequest;
}

export interface ListStorageItemsResponse {
  items?: StorageItem[];
  page?: PageResponse;
}

export interface StatStorageItemRequest {
  itemId: string;
}

export interface StatStorageItemResponse {
  item?: StorageItem;
}

export interface GetStorageDirectUrlRequest {
  itemId: string;
  ttlSeconds?: number;
}

export interface GetStorageDirectUrlResponse {
  url: string;
  headers?: Record<string, string>;
  expiresAt?: TimestampString;
}

// --- Subtitles, PlaybackEnrichment, PlaybackTransform (playback.proto) ---

export interface SubtitleTrack {
  trackId: string;
  language: string;
  label: string;
  format: string;
  hearingImpaired?: boolean;
  forced?: boolean;
  sourcePluginId?: string;
  matchConfidence?: number;
}

export interface SearchSubtitlesRequest {
  media: CanonicalRef;
  episode?: EpisodeRef;
  languages?: string[];
  fileHash?: string;
  releaseTitle?: string;
}

export interface SearchSubtitlesResponse {
  tracks?: SubtitleTrack[];
}

export interface FetchSubtitleRequest {
  trackId: string;
}

export interface FetchSubtitleResponse {
  format: string;
  contentType: string;
  payload: BytesBase64;
}

export const MEDIA_SEGMENT_KINDS = [
  "MEDIA_SEGMENT_KIND_INTRO",
  "MEDIA_SEGMENT_KIND_OUTRO",
  "MEDIA_SEGMENT_KIND_RECAP",
  "MEDIA_SEGMENT_KIND_PREVIEW",
  "MEDIA_SEGMENT_KIND_CREDITS",
] as const;

export type MediaSegmentKind =
  | "MEDIA_SEGMENT_KIND_UNSPECIFIED"
  | (typeof MEDIA_SEGMENT_KINDS)[number];

export interface MediaSegment {
  kind: MediaSegmentKind;
  startSeconds: number;
  endSeconds: number;
  sourcePluginId?: string;
}

export interface ChapterMark {
  title: string;
  startSeconds: number;
  endSeconds: number;
}

export interface TrickplaySheet {
  intervalSeconds: number;
  tileWidth: number;
  tileHeight: number;
  columns: number;
  rows: number;
  spriteUrls?: string[];
}

export interface GetPlaybackSegmentsRequest {
  media: CanonicalRef;
  episode?: EpisodeRef;
  durationSeconds?: number;
}

export interface GetPlaybackSegmentsResponse {
  segments?: MediaSegment[];
}

export interface GetChaptersRequest {
  media: CanonicalRef;
  episode?: EpisodeRef;
  streamUrl?: string;
}

export interface GetChaptersResponse {
  chapters?: ChapterMark[];
}

export interface GetTrickplayRequest {
  media: CanonicalRef;
  episode?: EpisodeRef;
}

export interface GetTrickplayResponse {
  sheet?: TrickplaySheet;
}

export interface TransformCapabilities {
  supportedModes?: DeliveryMode[];
  hardwareAccel?: HardwareAccelKind[];
  preservesAssSubtitles?: boolean;
  preservesEmbeddedFonts?: boolean;
  preservesChapters?: boolean;
  preservesHdrMetadata?: boolean;
  maxConcurrentSessions?: number;
  activeSessions?: number;
}

export interface TransformPolicyLimits {
  allowLosslessRemux?: boolean;
  allowAudioTranscode?: boolean;
  allowVideoTranscode?: boolean;
  preserveAssSubtitles?: boolean;
  preserveHdrMetadata?: boolean;
  maxVideoBitrateKbps?: number;
}

export type GetTransformCapabilitiesRequest = Record<string, never>;

export interface GetTransformCapabilitiesResponse {
  capabilities?: TransformCapabilities;
}

export interface PlanTransformRequest {
  sourceStream: MediaStreamDescriptor;
  client: ClientCapabilities;
  limits?: TransformPolicyLimits;
}

export interface PlanTransformResponse {
  feasible: boolean;
  plannedMode?: DeliveryMode;
  plannedHwAccel?: HardwareAccelKind;
  reason?: string;
}

export interface StartTransformSessionRequest {
  sourceStream: MediaStreamDescriptor;
  client: ClientCapabilities;
  limits?: TransformPolicyLimits;
  startPositionSeconds?: number;
}

export interface StartTransformSessionResponse {
  transformSessionId: string;
  activeMode?: DeliveryMode;
  playlistOrStreamUrl: string;
  headers?: Record<string, string>;
}

export interface StopTransformSessionRequest {
  transformSessionId: string;
}

export type StopTransformSessionResponse = Record<string, never>;

// --- Notifications, Presence, ImportExport (social.proto) ---

export interface NotificationCapabilities {
  supportedEventTypes?: string[];
  supportsMarkdown?: boolean;
  supportsImages?: boolean;
}

export type GetNotificationCapabilitiesRequest = Record<string, never>;

export interface GetNotificationCapabilitiesResponse {
  capabilities?: NotificationCapabilities;
}

export interface SendNotificationRequest {
  eventId: string;
  eventType: string;
  title: string;
  body: string;
  imageUrl?: string;
  targetChannel?: string;
  metadata?: Record<string, string>;
}

export interface SendNotificationResponse {
  delivered: boolean;
  providerMessageId?: string;
}

export interface PresenceCapabilities {
  supportsPlaybackProgress?: boolean;
  supportsPartyState?: boolean;
}

export type GetPresenceCapabilitiesRequest = Record<string, never>;

export interface GetPresenceCapabilitiesResponse {
  capabilities?: PresenceCapabilities;
}

export interface UpdatePresenceRequest {
  profileId: string;
  media: CanonicalRef;
  episode?: EpisodeRef;
  title: string;
  subtitle?: string;
  paused?: boolean;
  positionSeconds?: number;
  durationSeconds?: number;
  watchTogetherRoomId?: string;
  updatedAt?: TimestampString;
}

export type UpdatePresenceResponse = Record<string, never>;

export interface ClearPresenceRequest {
  profileId: string;
}

export type ClearPresenceResponse = Record<string, never>;

export interface ImportExportCapabilities {
  importFormats?: string[];
  exportFormats?: string[];
}

export type GetImportExportCapabilitiesRequest = Record<string, never>;

export interface GetImportExportCapabilitiesResponse {
  capabilities?: ImportExportCapabilities;
}

export interface ParseImportPayloadRequest {
  format: string;
  payload: BytesBase64;
}

export interface ParseImportPayloadResponse {
  canonicalNdjson: BytesBase64;
  warnings?: string[];
}

export interface RenderExportPayloadRequest {
  format: string;
  canonicalNdjson: BytesBase64;
}

export interface RenderExportPayloadResponse {
  contentType: string;
  suggestedFilename?: string;
  payload: BytesBase64;
}

// ============================================================================
// suyori.plugin.v1 — Category Service Contract Maps
// ============================================================================

export type UnaryRpcSignature<TReq, TRes> = (
  request: TReq,
) => TRes | Promise<TRes>;

export interface PluginServiceContract {
  GetManifest: UnaryRpcSignature<GetManifestRequest, GetManifestResponse>;
  HealthCheck: UnaryRpcSignature<HealthCheckRequest, HealthCheckResponse>;
  ValidateConfig: UnaryRpcSignature<
    ValidateConfigRequest,
    ValidateConfigResponse
  >;
  GetRateLimitStatus: UnaryRpcSignature<
    GetRateLimitStatusRequest,
    GetRateLimitStatusResponse
  >;
}

export interface IdentityPluginServiceContract {
  GetIdentityCapabilities: UnaryRpcSignature<
    GetIdentityCapabilitiesRequest,
    GetIdentityCapabilitiesResponse
  >;
  StartAuthorization: UnaryRpcSignature<
    StartAuthorizationRequest,
    StartAuthorizationResponse
  >;
  CompleteAuthorization: UnaryRpcSignature<
    CompleteAuthorizationRequest,
    CompleteAuthorizationResponse
  >;
  StartDeviceFlow: UnaryRpcSignature<
    StartDeviceFlowRequest,
    StartDeviceFlowResponse
  >;
  PollDeviceFlow: UnaryRpcSignature<
    PollDeviceFlowRequest,
    PollDeviceFlowResponse
  >;
  ValidateCredential: UnaryRpcSignature<
    ValidateCredentialRequest,
    ValidateCredentialResponse
  >;
  HandleScim: UnaryRpcSignature<HandleScimRequest, HandleScimResponse>;
}

export interface LibraryPluginServiceContract {
  GetLibraryCapabilities: UnaryRpcSignature<
    GetLibraryCapabilitiesRequest,
    GetLibraryCapabilitiesResponse
  >;
  GetActivityWatermark: UnaryRpcSignature<
    GetActivityWatermarkRequest,
    GetActivityWatermarkResponse
  >;
  ListRemoteEntries: UnaryRpcSignature<
    ListRemoteEntriesRequest,
    ListRemoteEntriesResponse
  >;
  ListRemoteDelta: UnaryRpcSignature<
    ListRemoteDeltaRequest,
    ListRemoteDeltaResponse
  >;
  UpsertRemoteEntries: UnaryRpcSignature<
    UpsertRemoteEntriesRequest,
    UpsertRemoteEntriesResponse
  >;
  DeleteRemoteEntries: UnaryRpcSignature<
    DeleteRemoteEntriesRequest,
    DeleteRemoteEntriesResponse
  >;
  StartTrackerOAuth: UnaryRpcSignature<
    StartTrackerOAuthRequest,
    StartTrackerOAuthResponse
  >;
  ExchangeTrackerOAuth: UnaryRpcSignature<
    ExchangeTrackerOAuthRequest,
    ExchangeTrackerOAuthResponse
  >;
  RefreshTrackerOAuth: UnaryRpcSignature<
    RefreshTrackerOAuthRequest,
    RefreshTrackerOAuthResponse
  >;
}

export interface MetadataPluginServiceContract {
  GetMetadataCapabilities: UnaryRpcSignature<
    GetMetadataCapabilitiesRequest,
    GetMetadataCapabilitiesResponse
  >;
  GetMediaMetadata: UnaryRpcSignature<
    GetMediaMetadataRequest,
    GetMediaMetadataResponse
  >;
  BatchGetMediaMetadata: UnaryRpcSignature<
    BatchGetMediaMetadataRequest,
    BatchGetMediaMetadataResponse
  >;
  GetEpisodesMetadata: UnaryRpcSignature<
    GetEpisodesMetadataRequest,
    GetEpisodesMetadataResponse
  >;
  SearchMediaMetadata: UnaryRpcSignature<
    SearchMediaMetadataRequest,
    SearchMediaMetadataResponse
  >;
}

export interface MappingPluginServiceContract {
  GetMappingCapabilities: UnaryRpcSignature<
    GetMappingCapabilitiesRequest,
    GetMappingCapabilitiesResponse
  >;
  ResolveIds: UnaryRpcSignature<ResolveIdsRequest, ResolveIdsResponse>;
  BatchResolveIds: UnaryRpcSignature<
    BatchResolveIdsRequest,
    BatchResolveIdsResponse
  >;
  GetDatasetRevision: UnaryRpcSignature<
    GetDatasetRevisionRequest,
    GetDatasetRevisionResponse
  >;
}

export interface CatalogPluginServiceContract {
  ListCatalogDefinitions: UnaryRpcSignature<
    ListCatalogDefinitionsRequest,
    ListCatalogDefinitionsResponse
  >;
  FetchCatalog: UnaryRpcSignature<FetchCatalogRequest, FetchCatalogResponse>;
}

export interface RecommendationPluginServiceContract {
  GetRecommendationCapabilities: UnaryRpcSignature<
    GetRecommendationCapabilitiesRequest,
    GetRecommendationCapabilitiesResponse
  >;
  GetRecommendations: UnaryRpcSignature<
    GetRecommendationsRequest,
    GetRecommendationsResponse
  >;
}

export interface IndexerPluginServiceContract {
  GetIndexerCapabilities: UnaryRpcSignature<
    GetIndexerCapabilitiesRequest,
    GetIndexerCapabilitiesResponse
  >;
  SearchByIds: UnaryRpcSignature<SearchByIdsRequest, SearchByIdsResponse>;
  FetchReleasePayload: UnaryRpcSignature<
    FetchReleasePayloadRequest,
    FetchReleasePayloadResponse
  >;
}

export interface ReleaseIntelligencePluginServiceContract {
  GetReleaseIntelligenceCapabilities: UnaryRpcSignature<
    GetReleaseIntelligenceCapabilitiesRequest,
    GetReleaseIntelligenceCapabilitiesResponse
  >;
  AnalyzeCandidates: UnaryRpcSignature<
    AnalyzeCandidatesRequest,
    AnalyzeCandidatesResponse
  >;
  ListRulePacks: UnaryRpcSignature<ListRulePacksRequest, ListRulePacksResponse>;
  FetchRulePack: UnaryRpcSignature<FetchRulePackRequest, FetchRulePackResponse>;
}

export interface SourcePluginServiceContract {
  GetSourceCapabilities: UnaryRpcSignature<
    GetSourceCapabilitiesRequest,
    GetSourceCapabilitiesResponse
  >;
  CheckAvailability: UnaryRpcSignature<
    CheckAvailabilityRequest,
    CheckAvailabilityResponse
  >;
  ResolveStream: UnaryRpcSignature<ResolveStreamRequest, ResolveStreamResponse>;
  ReleaseSourceSession: UnaryRpcSignature<
    ReleaseSourceSessionRequest,
    ReleaseSourceSessionResponse
  >;
}

export interface StoragePluginServiceContract {
  GetStorageCapabilities: UnaryRpcSignature<
    GetStorageCapabilitiesRequest,
    GetStorageCapabilitiesResponse
  >;
  ListStorageItems: UnaryRpcSignature<
    ListStorageItemsRequest,
    ListStorageItemsResponse
  >;
  StatStorageItem: UnaryRpcSignature<
    StatStorageItemRequest,
    StatStorageItemResponse
  >;
  GetStorageDirectUrl: UnaryRpcSignature<
    GetStorageDirectUrlRequest,
    GetStorageDirectUrlResponse
  >;
}

export interface SubtitlesPluginServiceContract {
  SearchSubtitles: UnaryRpcSignature<
    SearchSubtitlesRequest,
    SearchSubtitlesResponse
  >;
  FetchSubtitle: UnaryRpcSignature<FetchSubtitleRequest, FetchSubtitleResponse>;
}

export interface PlaybackEnrichmentPluginServiceContract {
  GetPlaybackSegments: UnaryRpcSignature<
    GetPlaybackSegmentsRequest,
    GetPlaybackSegmentsResponse
  >;
  GetChapters: UnaryRpcSignature<GetChaptersRequest, GetChaptersResponse>;
  GetTrickplay: UnaryRpcSignature<GetTrickplayRequest, GetTrickplayResponse>;
}

export interface PlaybackTransformPluginServiceContract {
  GetTransformCapabilities: UnaryRpcSignature<
    GetTransformCapabilitiesRequest,
    GetTransformCapabilitiesResponse
  >;
  PlanTransform: UnaryRpcSignature<PlanTransformRequest, PlanTransformResponse>;
  StartTransformSession: UnaryRpcSignature<
    StartTransformSessionRequest,
    StartTransformSessionResponse
  >;
  StopTransformSession: UnaryRpcSignature<
    StopTransformSessionRequest,
    StopTransformSessionResponse
  >;
}

export interface NotificationsPluginServiceContract {
  GetNotificationCapabilities: UnaryRpcSignature<
    GetNotificationCapabilitiesRequest,
    GetNotificationCapabilitiesResponse
  >;
  SendNotification: UnaryRpcSignature<
    SendNotificationRequest,
    SendNotificationResponse
  >;
}

export interface PresencePluginServiceContract {
  GetPresenceCapabilities: UnaryRpcSignature<
    GetPresenceCapabilitiesRequest,
    GetPresenceCapabilitiesResponse
  >;
  UpdatePresence: UnaryRpcSignature<
    UpdatePresenceRequest,
    UpdatePresenceResponse
  >;
  ClearPresence: UnaryRpcSignature<ClearPresenceRequest, ClearPresenceResponse>;
}

export interface ImportExportPluginServiceContract {
  GetImportExportCapabilities: UnaryRpcSignature<
    GetImportExportCapabilitiesRequest,
    GetImportExportCapabilitiesResponse
  >;
  ParseImportPayload: UnaryRpcSignature<
    ParseImportPayloadRequest,
    ParseImportPayloadResponse
  >;
  RenderExportPayload: UnaryRpcSignature<
    RenderExportPayloadRequest,
    RenderExportPayloadResponse
  >;
}

export const PLUGIN_SERVICE_NAMES = {
  plugin: "suyori.plugin.v1.PluginService",
  identity: "suyori.plugin.v1.IdentityPluginService",
  library: "suyori.plugin.v1.LibraryPluginService",
  metadata: "suyori.plugin.v1.MetadataPluginService",
  mapping: "suyori.plugin.v1.MappingPluginService",
  catalog: "suyori.plugin.v1.CatalogPluginService",
  recommendation: "suyori.plugin.v1.RecommendationPluginService",
  indexer: "suyori.plugin.v1.IndexerPluginService",
  releaseIntelligence: "suyori.plugin.v1.ReleaseIntelligencePluginService",
  source: "suyori.plugin.v1.SourcePluginService",
  storage: "suyori.plugin.v1.StoragePluginService",
  subtitles: "suyori.plugin.v1.SubtitlesPluginService",
  playbackEnrichment: "suyori.plugin.v1.PlaybackEnrichmentPluginService",
  playbackTransform: "suyori.plugin.v1.PlaybackTransformPluginService",
  notifications: "suyori.plugin.v1.NotificationsPluginService",
  presence: "suyori.plugin.v1.PresencePluginService",
  importExport: "suyori.plugin.v1.ImportExportPluginService",
} as const;

// ============================================================================
// suyori.api.v1 — All 7 Public API Services
// ============================================================================

export const PUBLIC_API_SERVICES = [
  "suyori.api.v1.AuthService",
  "suyori.api.v1.ProfileService",
  "suyori.api.v1.LibraryService",
  "suyori.api.v1.MediaService",
  "suyori.api.v1.ViewService",
  "suyori.api.v1.PlaybackService",
  "suyori.api.v1.WatchTogetherService",
] as const;

export type PublicApiServiceFullName = (typeof PUBLIC_API_SERVICES)[number];

// 1. AuthService
export interface AuthProviderInfo {
  pluginId: string;
  displayName: string;
  supportsOidcPkce?: boolean;
  supportsDeviceFlow?: boolean;
}

export type ListAuthProvidersRequest = Record<string, never>;

export interface ListAuthProvidersResponse {
  providers?: AuthProviderInfo[];
}

export interface BeginLoginRequest {
  pluginId: string;
  redirectUri: string;
  codeChallenge: string;
}

export interface BeginLoginResponse {
  authorizationUrl: string;
  state: string;
}

export interface FinishLoginRequest {
  pluginId: string;
  code: string;
  state: string;
  redirectUri: string;
  codeVerifier: string;
}

export interface SessionTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: TimestampString;
}

export interface UserAccount {
  userId: string;
  username: string;
  displayName?: string;
  roles?: string[];
  canManageMultipleProfiles?: boolean;
}

export interface FinishLoginResponse {
  tokens?: SessionTokens;
  user?: UserAccount;
}

export interface BeginDeviceLoginRequest {
  pluginId: string;
}

export interface BeginDeviceLoginResponse {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete?: string;
  expiresInSeconds?: number;
  pollIntervalSeconds?: number;
}

export interface PollDeviceLoginRequest {
  pluginId: string;
  deviceCode: string;
}

export interface PollDeviceLoginResponse {
  pending?: boolean;
  tokens?: SessionTokens;
  user?: UserAccount;
}

// 2. ProfileService
export interface PlaybackPreferences {
  preferredAudioLanguages?: string[];
  preferredSubtitleLanguages?: string[];
  autoSkipIntro?: boolean;
  autoSkipOutro?: boolean;
  preferOriginalAudio?: boolean;
}

export interface TrackerLinkSummary {
  pluginId: string;
  accountHandle: string;
  syncRole?: SyncRole;
  domains?: MediaDomain[];
  declarativelyManaged?: boolean;
  lastSyncedAt?: TimestampString;
}

export interface Profile {
  profileId: string;
  userId: string;
  name: string;
  isDefault?: boolean;
  playbackPreferences?: PlaybackPreferences;
  trackerLinks?: TrackerLinkSummary[];
}

export type ListProfilesRequest = Record<string, never>;

export interface ListProfilesResponse {
  profiles?: Profile[];
}

export interface CreateProfileRequest {
  name: string;
}

export interface CreateProfileResponse {
  profile?: Profile;
}

export interface UpdatePlaybackPreferencesRequest {
  profileId: string;
  preferences: PlaybackPreferences;
}

export interface UpdatePlaybackPreferencesResponse {
  profile?: Profile;
}

export interface StartProfileTrackerOAuthRequest {
  profileId: string;
  pluginId: string;
  redirectUri: string;
}

export interface StartProfileTrackerOAuthResponse {
  authorizationUrl: string;
  state: string;
}

export interface CompleteProfileTrackerOAuthRequest {
  profileId: string;
  pluginId: string;
  code: string;
  state: string;
  redirectUri: string;
}

export interface CompleteProfileTrackerOAuthResponse {
  link?: TrackerLinkSummary;
}

export interface UnlinkProfileTrackerRequest {
  profileId: string;
  pluginId: string;
}

export type UnlinkProfileTrackerResponse = Record<string, never>;

// 3. LibraryService
export interface LibraryEntry {
  profileId: string;
  media?: CanonicalRef;
  status?: WatchStatus;
  progressCount?: number;
  watchedEpisodeIds?: string[];
  rewatchCount?: number;
  scoreNormalized?: number;
  startedAt?: TimestampString;
  completedAt?: TimestampString;
  updatedAt?: TimestampString;
  notes?: string;
  isPrivate?: boolean;
  customLists?: string[];
}

export interface SyncConflict {
  conflictId: string;
  profileId: string;
  media?: CanonicalRef;
  pluginId: string;
  fieldName: string;
  localValue: string;
  remoteValue: string;
  detectedAt?: TimestampString;
}

export interface GetLibraryEntryRequest {
  profileId: string;
  canonicalMediaId: string;
}

export interface GetLibraryEntryResponse {
  entry?: LibraryEntry;
}

export interface ListLibraryEntriesRequest {
  profileId: string;
  domain?: MediaDomain;
  statuses?: WatchStatus[];
  page?: PageRequest;
}

export interface ListLibraryEntriesResponse {
  entries?: LibraryEntry[];
  page?: PageResponse;
}

export interface UpdateLibraryEntryRequest {
  profileId: string;
  canonicalMediaId: string;
  status?: WatchStatus;
  scoreNormalized?: number;
  rewatchCount?: number;
  notes?: string;
  isPrivate?: boolean;
  customLists?: string[];
  idempotencyKey: string;
}

export interface UpdateLibraryEntryResponse {
  entry?: LibraryEntry;
}

export interface MarkEpisodeWatchedRequest {
  profileId: string;
  canonicalMediaId: string;
  canonicalEpisodeId: string;
  watched: boolean;
  positionSeconds?: number;
  durationSeconds?: number;
  idempotencyKey: string;
}

export interface MarkEpisodeWatchedResponse {
  entry?: LibraryEntry;
}

export interface ResolveSyncConflictRequest {
  conflictId: string;
  resolution: ConflictPolicy;
}

export interface ResolveSyncConflictResponse {
  entry?: LibraryEntry;
}

// 4. MediaService
export interface CanonicalMedia {
  ref?: CanonicalRef;
  metadata?: MediaMetadata;
  profileEntry?: LibraryEntry;
}

export interface GetMediaRequest {
  profileId: string;
  canonicalMediaId: string;
}

export interface GetMediaResponse {
  media?: CanonicalMedia;
  episodes?: EpisodeMetadata[];
}

export interface SearchMediaRequest {
  profileId: string;
  domain?: MediaDomain;
  query: string;
  page?: PageRequest;
}

export interface SearchMediaResponse {
  items?: CanonicalMedia[];
  page?: PageResponse;
}

// 5. ViewService
export interface RenderedShelf {
  shelfId: string;
  title: string;
  placement: string;
  degraded?: boolean;
  degradationReason?: string;
  items?: CanonicalMedia[];
  page?: PageResponse;
}

export interface GetLayoutRequest {
  profileId: string;
  placement: string;
  itemsPerShelf?: number;
}

export interface GetLayoutResponse {
  shelves?: RenderedShelf[];
  profileCustomizationAllowed?: boolean;
}

export interface EvaluateSmartViewRequest {
  profileId: string;
  viewId: string;
  page?: PageRequest;
}

export interface EvaluateSmartViewResponse {
  viewId: string;
  title: string;
  degraded?: boolean;
  items?: CanonicalMedia[];
  page?: PageResponse;
}

// 6. PlaybackService
export interface RankedStreamOption {
  optionId: string;
  releaseTitle: string;
  totalScore?: number;
  badges?: string[];
  availability?: AvailabilityState;
  predictedMode?: DeliveryMode;
  sizeBytes?: ProtoUint64;
}

export interface ResolvePlaybackRequest {
  profileId: string;
  canonicalMediaId: string;
  canonicalEpisodeId?: string;
  client: ClientCapabilities;
  preferredOptionId?: string;
}

export interface ResolvePlaybackResponse {
  primaryStream?: MediaStreamDescriptor;
  fallbackOptions?: RankedStreamOption[];
  subtitles?: SubtitleTrack[];
  segments?: MediaSegment[];
  chapters?: ChapterMark[];
  trickplay?: TrickplaySheet;
  trace?: FallbackTrace;
}

export interface ReportPlaybackProgressRequest {
  profileId: string;
  canonicalMediaId: string;
  canonicalEpisodeId?: string;
  positionSeconds: number;
  durationSeconds: number;
  paused: boolean;
  playbackSessionId: string;
}

export interface ReportPlaybackProgressResponse {
  autoMarkedWatched?: boolean;
}

// 7. WatchTogetherService
export interface WatchTogetherRoom {
  roomId: string;
  hostProfileId: string;
  media?: CanonicalRef;
  episode?: EpisodeRef;
  playing?: boolean;
  positionSeconds?: number;
  playbackRate?: number;
  revision?: ProtoUint64;
  stateTimestamp?: TimestampString;
  participantProfileIds?: string[];
}

export interface CreateWatchTogetherRoomRequest {
  profileId: string;
  canonicalMediaId: string;
  canonicalEpisodeId?: string;
}

export interface CreateWatchTogetherRoomResponse {
  room?: WatchTogetherRoom;
}

export interface JoinWatchTogetherRoomRequest {
  profileId: string;
  roomId: string;
}

export interface JoinWatchTogetherRoomResponse {
  room?: WatchTogetherRoom;
}

export interface SyncWatchTogetherStateRequest {
  profileId: string;
  roomId: string;
  playing: boolean;
  positionSeconds: number;
  playbackRate: number;
  expectedRevision: ProtoUint64;
}

export interface SyncWatchTogetherStateResponse {
  room?: WatchTogetherRoom;
}

export interface LeaveWatchTogetherRoomRequest {
  profileId: string;
  roomId: string;
}

export type LeaveWatchTogetherRoomResponse = Record<string, never>;

// ============================================================================
// suyori.ops.v1 — Strictly Read-Only OpsService
// ============================================================================

export const OPS_SERVICE_NAME = "suyori.ops.v1.OpsService" as const;

export const READ_ONLY_OPS_METHODS = [
  "GetSystemOverview",
  "ListPluginStatuses",
  "GetInfrastructureStatus",
  "ListSyncStatuses",
  "ListAllSyncConflicts",
  "GetEffectiveConfig",
  "ListPlaybackTraces",
] as const;

export type OpsMethodName = (typeof READ_ONLY_OPS_METHODS)[number];

export interface InfrastructureBackendStatus {
  subsystem: string;
  implementation: string;
  supportsHa?: boolean;
  state?: HealthState;
  detail?: string;
}

export interface PluginStatusRecord {
  manifest?: PluginManifest;
  endpoint: string;
  health?: HealthState;
  circuitBreaker?: CircuitBreakerState;
  rateLimits?: RateLimitBucket[];
  totalRequests?: ProtoUint64;
  totalErrors?: ProtoUint64;
  lastCheckedAt?: TimestampString;
  lastError?: string;
}

export interface SyncQueueSummary {
  pluginId: string;
  pendingOutboxItems?: ProtoUint64;
  failedOutboxItems?: ProtoUint64;
  openConflicts?: ProtoUint64;
  lastSuccessfulSyncAt?: TimestampString;
}

export type GetSystemOverviewRequest = Record<string, never>;

export interface GetSystemOverviewResponse {
  serverVersion: string;
  contractVersion: string;
  haMode?: boolean;
  overallHealth?: HealthState;
  pluginsTotal?: number;
  pluginsDegraded?: number;
  pluginsUnhealthy?: number;
  openSyncConflicts?: ProtoUint64;
  activePlaybackSessions?: ProtoUint64;
  activeWatchTogetherRooms?: ProtoUint64;
  startedAt?: TimestampString;
}

export type ListPluginStatusesRequest = Record<string, never>;

export interface ListPluginStatusesResponse {
  plugins?: PluginStatusRecord[];
}

export type GetInfrastructureStatusRequest = Record<string, never>;

export interface GetInfrastructureStatusResponse {
  backends?: InfrastructureBackendStatus[];
}

export type ListSyncStatusesRequest = Record<string, never>;

export interface ListSyncStatusesResponse {
  trackers?: SyncQueueSummary[];
}

export interface ListAllSyncConflictsRequest {
  page?: PageRequest;
}

export interface ListAllSyncConflictsResponse {
  conflicts?: SyncConflict[];
  page?: PageResponse;
}

export type GetEffectiveConfigRequest = Record<string, never>;

export interface GetEffectiveConfigResponse {
  schemaVersion: string;
  configSha256: string;
  redactedYaml: string;
  loadedAt?: TimestampString;
}

export interface ListPlaybackTracesRequest {
  page?: PageRequest;
}

export interface ListPlaybackTracesResponse {
  traces?: FallbackTrace[];
  page?: PageResponse;
}
