/**
 * Types, UUIDv7 generation, backoff math, and RPC request converters
 * for `OfflineProgressQueue`.
 */

import type {
  MarkEpisodeWatchedRequest,
  ReportPlaybackProgressRequest,
  UpdateLibraryEntryRequest,
  WatchStatus,
} from "../contracts/v1.js";

export interface EpisodeProgressMutation {
  readonly kind: "episode_progress";
  profileId: string;
  canonicalMediaId: string;
  canonicalEpisodeId: string;
  watched: boolean;
  positionSeconds?: number;
  durationSeconds?: number;
  paused?: boolean;
  playbackSessionId?: string;
}

export interface LibraryUpdateMutation {
  readonly kind: "library_update";
  profileId: string;
  canonicalMediaId: string;
  status?: WatchStatus;
  scoreNormalized?: number;
  rewatchCount?: number;
  notes?: string;
  isPrivate?: boolean;
  customLists?: string[];
}

export type OfflineMutation = EpisodeProgressMutation | LibraryUpdateMutation;
export type EpisodeProgressInput = Omit<EpisodeProgressMutation, "kind">;
export type LibraryUpdateInput = Omit<LibraryUpdateMutation, "kind">;

export interface QueuedMutation {
  /** UUIDv7 idempotency key preserved across retries and rotated on coalesced payload updates. */
  idempotencyKey: string;
  enqueuedAt: string;
  updatedAt: string;
  attempts: number;
  nextRetryAt: string | null;
  lastError: string | null;
  payload: OfflineMutation;
}

export interface BackoffPolicy {
  baseDelayMs: number;
  maxDelayMs: number;
  maxAttempts?: number;
}

export interface OfflineProgressQueueOptions {
  backoff?: Partial<BackoffPolicy>;
  maxCapacity?: number;
}

export type RetryOutcome =
  | { readonly status: "scheduled"; readonly attempts: number; readonly nextRetryAt: string }
  | { readonly status: "exhausted"; readonly attempts: number };

export type FlushAction =
  | { readonly action: "ack" }
  | { readonly action: "retry"; readonly error: string }
  | { readonly action: "drop"; readonly error?: string };

export interface FlushReport {
  acknowledged: number;
  retried: number;
  dropped: number;
}

export interface OfflineProgressQueueSnapshot {
  version: 1;
  backoff: BackoffPolicy;
  maxCapacity: number | null;
  items: QueuedMutation[];
}

export function toTimestampMs(input?: number | Date): number {
  if (input === undefined) return Date.now();
  const ms = input instanceof Date ? input.getTime() : input;
  if (!Number.isFinite(ms)) {
    throw new RangeError("Timestamp must be a valid finite Date or epoch milliseconds");
  }
  return ms;
}

function hexByte(byte: number): string {
  return byte.toString(16).padStart(2, "0");
}

/** Generate a time-ordered RFC 9562 UUIDv7 string using Web Crypto randomness. */
export function generateUuidV7(nowMs: number = Date.now()): string {
  const bytes = new Uint8Array(16);
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.getRandomValues) {
    throw new Error("Web Crypto API (crypto.getRandomValues) is required to generate UUIDv7");
  }
  cryptoApi.getRandomValues(bytes);

  const ts = Math.max(0, Math.floor(nowMs));
  bytes[0] = Math.floor(ts / 2 ** 40) & 0xff;
  bytes[1] = Math.floor(ts / 2 ** 32) & 0xff;
  bytes[2] = (ts >>> 24) & 0xff;
  bytes[3] = (ts >>> 16) & 0xff;
  bytes[4] = (ts >>> 8) & 0xff;
  bytes[5] = ts & 0xff;
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;

  return (
    hexByte(bytes[0]!) + hexByte(bytes[1]!) + hexByte(bytes[2]!) + hexByte(bytes[3]!) + "-" +
    hexByte(bytes[4]!) + hexByte(bytes[5]!) + "-" +
    hexByte(bytes[6]!) + hexByte(bytes[7]!) + "-" +
    hexByte(bytes[8]!) + hexByte(bytes[9]!) + "-" +
    hexByte(bytes[10]!) + hexByte(bytes[11]!) + hexByte(bytes[12]!) +
    hexByte(bytes[13]!) + hexByte(bytes[14]!) + hexByte(bytes[15]!)
  );
}

/** Compute capped exponential backoff delay in milliseconds for a 1-based failed attempt. */
export function computeBackoffDelayMs(attempt: number, policy: BackoffPolicy): number {
  const base = Math.max(1, Math.floor(policy.baseDelayMs));
  const maxDelay = Math.max(base, Math.floor(policy.maxDelayMs));
  const exponent = Math.min(30, Math.max(0, Math.floor(attempt) - 1));
  return Math.min(maxDelay, base * 2 ** exponent);
}

export function cloneQueued(entry: QueuedMutation): QueuedMutation {
  const payload: OfflineMutation =
    entry.payload.kind === "episode_progress"
      ? { ...entry.payload }
      : {
          ...entry.payload,
          customLists: entry.payload.customLists ? [...entry.payload.customLists] : undefined,
        };
  return { ...entry, payload };
}

/** Convert a queued episode progress mutation into `MarkEpisodeWatchedRequest`. */
export function toMarkEpisodeWatchedRequest(entry: QueuedMutation): MarkEpisodeWatchedRequest {
  if (entry.payload.kind !== "episode_progress") {
    throw new TypeError("Queued mutation is not an episode_progress mutation");
  }
  return {
    profileId: entry.payload.profileId,
    canonicalMediaId: entry.payload.canonicalMediaId,
    canonicalEpisodeId: entry.payload.canonicalEpisodeId,
    watched: entry.payload.watched,
    positionSeconds: entry.payload.positionSeconds,
    durationSeconds: entry.payload.durationSeconds,
    idempotencyKey: entry.idempotencyKey,
  };
}

/** Convert a queued episode progress mutation into `ReportPlaybackProgressRequest`. */
export function toReportPlaybackProgressRequest(
  entry: QueuedMutation,
): ReportPlaybackProgressRequest | undefined {
  if (entry.payload.kind !== "episode_progress") return undefined;
  if (entry.payload.positionSeconds === undefined || entry.payload.durationSeconds === undefined) {
    return undefined;
  }
  return {
    profileId: entry.payload.profileId,
    canonicalMediaId: entry.payload.canonicalMediaId,
    canonicalEpisodeId: entry.payload.canonicalEpisodeId,
    positionSeconds: entry.payload.positionSeconds,
    durationSeconds: entry.payload.durationSeconds,
    paused: entry.payload.paused ?? false,
    playbackSessionId: entry.payload.playbackSessionId ?? "",
  };
}

/** Convert a queued library update mutation into `UpdateLibraryEntryRequest`. */
export function toUpdateLibraryEntryRequest(entry: QueuedMutation): UpdateLibraryEntryRequest {
  if (entry.payload.kind !== "library_update") {
    throw new TypeError("Queued mutation is not a library_update mutation");
  }
  return {
    profileId: entry.payload.profileId,
    canonicalMediaId: entry.payload.canonicalMediaId,
    status: entry.payload.status,
    scoreNormalized: entry.payload.scoreNormalized,
    rewatchCount: entry.payload.rewatchCount,
    notes: entry.payload.notes,
    isPrivate: entry.payload.isPrivate,
    customLists: entry.payload.customLists ? [...entry.payload.customLists] : undefined,
    idempotencyKey: entry.idempotencyKey,
  };
}
