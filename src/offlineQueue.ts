/**
 * Serializable, coalescing offline progress and library mutation queue with
 * UUIDv7 idempotency keys, deduplication by `(profileId, canonicalMediaId, canonicalEpisodeId)`,
 * and capped exponential retry backoff.
 */

import type {
  MarkEpisodeWatchedRequest,
  ReportPlaybackProgressRequest,
  UpdateLibraryEntryRequest,
  WatchStatus,
} from "./contracts/v1.js";

const DEFAULT_BASE_DELAY_MS = 2_000;
const DEFAULT_MAX_DELAY_MS = 300_000;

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
  /** ISO 8601 UTC timestamp when this entry was first enqueued. */
  enqueuedAt: string;
  /** ISO 8601 UTC timestamp of the most recent coalesced update. */
  updatedAt: string;
  /** Number of failed delivery attempts since the last payload update. */
  attempts: number;
  /** Earliest ISO 8601 UTC timestamp eligible for retry (`null` = immediately ready). */
  nextRetryAt: string | null;
  /** Diagnostic message from the last failed attempt. */
  lastError: string | null;
  /** Coalesced typed mutation payload. */
  payload: OfflineMutation;
}

export interface BackoffPolicy {
  /** Base delay in milliseconds after the first delivery failure (default `2000`). */
  baseDelayMs: number;
  /** Maximum capped delay in milliseconds (default `300000`). */
  maxDelayMs: number;
  /** Optional maximum delivery attempts before dropping the entry. */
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

function toTimestampMs(input?: number | Date): number {
  if (input === undefined) {
    return Date.now();
  }
  const ms = input instanceof Date ? input.getTime() : input;
  if (!Number.isFinite(ms)) {
    throw new RangeError("Timestamp must be a valid finite Date or epoch milliseconds");
  }
  return ms;
}

function hexByte(byte: number): string {
  return byte.toString(16).padStart(2, "0");
}

/**
 * Generate a time-ordered RFC 9562 UUIDv7 string using Web Crypto randomness.
 */
export function generateUuidV7(nowMs: number = Date.now()): string {
  const bytes = new Uint8Array(16);
  const cryptoApi = globalThis.crypto;
  if (cryptoApi?.getRandomValues) {
    cryptoApi.getRandomValues(bytes);
  } else {
    throw new Error("Web Crypto API (crypto.getRandomValues) is required to generate UUIDv7");
  }

  const ts = Math.max(0, Math.floor(nowMs));
  bytes[0] = Math.floor(ts / 2 ** 40) & 0xff;
  bytes[1] = Math.floor(ts / 2 ** 32) & 0xff;
  bytes[2] = (ts >>> 24) & 0xff;
  bytes[3] = (ts >>> 16) & 0xff;
  bytes[4] = (ts >>> 8) & 0xff;
  bytes[5] = ts & 0xff;

  // Version 7 (0111xxxx)
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  // RFC 9562 variant (10xxxxxx)
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;

  return (
    hexByte(bytes[0]!) +
    hexByte(bytes[1]!) +
    hexByte(bytes[2]!) +
    hexByte(bytes[3]!) +
    "-" +
    hexByte(bytes[4]!) +
    hexByte(bytes[5]!) +
    "-" +
    hexByte(bytes[6]!) +
    hexByte(bytes[7]!) +
    "-" +
    hexByte(bytes[8]!) +
    hexByte(bytes[9]!) +
    "-" +
    hexByte(bytes[10]!) +
    hexByte(bytes[11]!) +
    hexByte(bytes[12]!) +
    hexByte(bytes[13]!) +
    hexByte(bytes[14]!) +
    hexByte(bytes[15]!)
  );
}

/**
 * Compute capped exponential backoff delay in milliseconds for a 1-based failed attempt number.
 */
export function computeBackoffDelayMs(
  attempt: number,
  policy: BackoffPolicy,
): number {
  const base = Math.max(1, Math.floor(policy.baseDelayMs));
  const maxDelay = Math.max(base, Math.floor(policy.maxDelayMs));
  const exponent = Math.min(30, Math.max(0, Math.floor(attempt) - 1));
  const factor = 2 ** exponent;
  return Math.min(maxDelay, base * factor);
}

function cloneMutation(mutation: OfflineMutation): OfflineMutation {
  if (mutation.kind === "episode_progress") {
    return { ...mutation };
  }
  return {
    ...mutation,
    customLists: mutation.customLists ? [...mutation.customLists] : undefined,
  };
}

function cloneQueued(entry: QueuedMutation): QueuedMutation {
  return {
    ...entry,
    payload: cloneMutation(entry.payload),
  };
}

/**
 * Convert a queued episode progress mutation into a `LibraryService.MarkEpisodeWatched` request.
 */
export function toMarkEpisodeWatchedRequest(
  entry: QueuedMutation,
): MarkEpisodeWatchedRequest {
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

/**
 * Convert a queued episode progress mutation into a `PlaybackService.ReportPlaybackProgress` request
 * when both `positionSeconds` and `durationSeconds` are populated.
 */
export function toReportPlaybackProgressRequest(
  entry: QueuedMutation,
): ReportPlaybackProgressRequest | undefined {
  if (entry.payload.kind !== "episode_progress") {
    return undefined;
  }
  if (
    entry.payload.positionSeconds === undefined ||
    entry.payload.durationSeconds === undefined
  ) {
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

/**
 * Convert a queued library update mutation into a `LibraryService.UpdateLibraryEntry` request.
 */
export function toUpdateLibraryEntryRequest(
  entry: QueuedMutation,
): UpdateLibraryEntryRequest {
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
    customLists: entry.payload.customLists
      ? [...entry.payload.customLists]
      : undefined,
    idempotencyKey: entry.idempotencyKey,
  };
}

/**
 * Serializable, coalescing FIFO offline progress queue with exponential retry backoff.
 */
export class OfflineProgressQueue {
  private readonly items: QueuedMutation[];
  private readonly backoff: BackoffPolicy;
  private readonly maxCapacity: number | null;

  constructor(options: OfflineProgressQueueOptions = {}) {
    const baseDelayMs = Math.max(
      1,
      Math.floor(options.backoff?.baseDelayMs ?? DEFAULT_BASE_DELAY_MS),
    );
    const maxDelayMs = Math.max(
      baseDelayMs,
      Math.floor(options.backoff?.maxDelayMs ?? DEFAULT_MAX_DELAY_MS),
    );
    const maxAttempts = options.backoff?.maxAttempts;
    if (
      maxAttempts !== undefined &&
      (!Number.isInteger(maxAttempts) || maxAttempts < 1)
    ) {
      throw new RangeError("backoff.maxAttempts must be a positive integer");
    }

    if (
      options.maxCapacity !== undefined &&
      (!Number.isInteger(options.maxCapacity) || options.maxCapacity < 1)
    ) {
      throw new RangeError("maxCapacity must be a positive integer");
    }

    this.items = [];
    this.backoff = { baseDelayMs, maxDelayMs, maxAttempts };
    this.maxCapacity = options.maxCapacity ?? null;
  }

  get size(): number {
    return this.items.length;
  }

  isEmpty(): boolean {
    return this.items.length === 0;
  }

  entries(): QueuedMutation[] {
    return this.items.map(cloneQueued);
  }

  /**
   * Enqueue or coalesce an episode progress update deduplicated by
   * `(profileId, canonicalMediaId, canonicalEpisodeId)`.
   *
   * Coalescing updates the entry in place, rotates its UUIDv7 `idempotencyKey`,
   * and resets retry backoff so the latest watch state replays promptly.
   */
  enqueueEpisodeProgress(
    mutation: EpisodeProgressInput,
    now?: number | Date,
  ): string {
    const nowMs = toTimestampMs(now);
    const nowIso = new Date(nowMs).toISOString();
    const existing = this.items.find(
      (entry) =>
        entry.payload.kind === "episode_progress" &&
        entry.payload.profileId === mutation.profileId &&
        entry.payload.canonicalMediaId === mutation.canonicalMediaId &&
        entry.payload.canonicalEpisodeId === mutation.canonicalEpisodeId,
    );

    const idempotencyKey = generateUuidV7(nowMs);
    const nextPayload: EpisodeProgressMutation = {
      kind: "episode_progress",
      ...mutation,
    };

    if (existing) {
      existing.idempotencyKey = idempotencyKey;
      existing.updatedAt = nowIso;
      existing.attempts = 0;
      existing.nextRetryAt = null;
      existing.lastError = null;
      existing.payload = nextPayload;
      return idempotencyKey;
    }

    this.ensureCapacity();
    this.items.push({
      idempotencyKey,
      enqueuedAt: nowIso,
      updatedAt: nowIso,
      attempts: 0,
      nextRetryAt: null,
      lastError: null,
      payload: nextPayload,
    });
    return idempotencyKey;
  }

  /**
   * Enqueue or coalesce a title-level library update deduplicated by
   * `(profileId, canonicalMediaId)`.
   */
  enqueueLibraryUpdate(
    mutation: LibraryUpdateInput,
    now?: number | Date,
  ): string {
    const nowMs = toTimestampMs(now);
    const nowIso = new Date(nowMs).toISOString();
    const existing = this.items.find(
      (entry) =>
        entry.payload.kind === "library_update" &&
        entry.payload.profileId === mutation.profileId &&
        entry.payload.canonicalMediaId === mutation.canonicalMediaId,
    );

    const idempotencyKey = generateUuidV7(nowMs);

    if (existing && existing.payload.kind === "library_update") {
      const merged: LibraryUpdateMutation = {
        kind: "library_update",
        profileId: mutation.profileId,
        canonicalMediaId: mutation.canonicalMediaId,
        status: mutation.status ?? existing.payload.status,
        scoreNormalized:
          mutation.scoreNormalized ?? existing.payload.scoreNormalized,
        rewatchCount: mutation.rewatchCount ?? existing.payload.rewatchCount,
        notes: mutation.notes ?? existing.payload.notes,
        isPrivate: mutation.isPrivate ?? existing.payload.isPrivate,
        customLists:
          mutation.customLists !== undefined
            ? [...mutation.customLists]
            : existing.payload.customLists
              ? [...existing.payload.customLists]
              : undefined,
      };
      existing.idempotencyKey = idempotencyKey;
      existing.updatedAt = nowIso;
      existing.attempts = 0;
      existing.nextRetryAt = null;
      existing.lastError = null;
      existing.payload = merged;
      return idempotencyKey;
    }

    this.ensureCapacity();
    this.items.push({
      idempotencyKey,
      enqueuedAt: nowIso,
      updatedAt: nowIso,
      attempts: 0,
      nextRetryAt: null,
      lastError: null,
      payload: {
        kind: "library_update",
        ...mutation,
        customLists: mutation.customLists
          ? [...mutation.customLists]
          : undefined,
      },
    });
    return idempotencyKey;
  }

  /** Return all queued entries eligible to replay at `now` in FIFO order. */
  readyEntries(now?: number | Date): QueuedMutation[] {
    const nowMs = toTimestampMs(now);
    return this.items
      .filter(
        (entry) =>
          entry.nextRetryAt === null || Date.parse(entry.nextRetryAt) <= nowMs,
      )
      .map(cloneQueued);
  }

  /** Peek the first queued entry ready to replay at `now`. */
  nextReady(now?: number | Date): QueuedMutation | undefined {
    const nowMs = toTimestampMs(now);
    const match = this.items.find(
      (entry) =>
        entry.nextRetryAt === null || Date.parse(entry.nextRetryAt) <= nowMs,
    );
    return match ? cloneQueued(match) : undefined;
  }

  /** Acknowledge and remove an entry matching `idempotencyKey`. */
  ack(idempotencyKey: string): boolean {
    const idx = this.items.findIndex(
      (entry) => entry.idempotencyKey === idempotencyKey,
    );
    if (idx === -1) {
      return false;
    }
    this.items.splice(idx, 1);
    return true;
  }

  /**
   * Record a delivery failure for `idempotencyKey`, preserving the same `idempotencyKey`
   * for safe idempotent retry and scheduling capped exponential backoff.
   */
  recordFailure(
    idempotencyKey: string,
    error: string,
    now?: number | Date,
  ): RetryOutcome | undefined {
    const idx = this.items.findIndex(
      (entry) => entry.idempotencyKey === idempotencyKey,
    );
    if (idx === -1) {
      return undefined;
    }

    const entry = this.items[idx]!;
    const attempts = entry.attempts + 1;
    if (
      this.backoff.maxAttempts !== undefined &&
      attempts >= this.backoff.maxAttempts
    ) {
      this.items.splice(idx, 1);
      return { status: "exhausted", attempts };
    }

    const nowMs = toTimestampMs(now);
    const delayMs = computeBackoffDelayMs(attempts, this.backoff);
    const nextRetryAt = new Date(nowMs + delayMs).toISOString();

    entry.attempts = attempts;
    entry.nextRetryAt = nextRetryAt;
    entry.lastError = error;

    return { status: "scheduled", attempts, nextRetryAt };
  }

  /**
   * Replay all ready entries in FIFO order using the caller-provided callback.
   */
  async flush(
    send: (entry: QueuedMutation) => FlushAction | Promise<FlushAction>,
    now?: number | Date,
  ): Promise<FlushReport> {
    const nowMs = toTimestampMs(now);
    const ready = this.readyEntries(nowMs);
    const report: FlushReport = { acknowledged: 0, retried: 0, dropped: 0 };

    for (const item of ready) {
      const result = await send(item);
      switch (result.action) {
        case "ack":
          if (this.ack(item.idempotencyKey)) {
            report.acknowledged += 1;
          }
          break;
        case "retry": {
          const outcome = this.recordFailure(
            item.idempotencyKey,
            result.error,
            nowMs,
          );
          if (outcome?.status === "scheduled") {
            report.retried += 1;
          } else if (outcome?.status === "exhausted") {
            report.dropped += 1;
          }
          break;
        }
        case "drop":
          if (this.ack(item.idempotencyKey)) {
            report.dropped += 1;
          }
          break;
      }
    }

    return report;
  }

  /** Return a plain JSON-serializable snapshot of this queue. */
  toJSON(): OfflineProgressQueueSnapshot {
    return {
      version: 1,
      backoff: { ...this.backoff },
      maxCapacity: this.maxCapacity,
      items: this.items.map(cloneQueued),
    };
  }

  /** Serialize the queue to a JSON string suitable for local storage or IndexedDB. */
  serialize(): string {
    return JSON.stringify(this.toJSON());
  }

  /** Restore a queue from a plain snapshot object. */
  static fromJSON(snapshot: OfflineProgressQueueSnapshot): OfflineProgressQueue {
    if (
      !snapshot ||
      typeof snapshot !== "object" ||
      snapshot.version !== 1 ||
      !Array.isArray(snapshot.items)
    ) {
      throw new TypeError("Invalid OfflineProgressQueue snapshot");
    }

    const queue = new OfflineProgressQueue({
      backoff: snapshot.backoff,
      maxCapacity: snapshot.maxCapacity ?? undefined,
    });
    for (const item of snapshot.items) {
      if (
        !item ||
        typeof item !== "object" ||
        typeof item.idempotencyKey !== "string" ||
        !item.payload ||
        (item.payload.kind !== "episode_progress" &&
          item.payload.kind !== "library_update")
      ) {
        throw new TypeError("Invalid queued mutation in OfflineProgressQueue snapshot");
      }
      queue.items.push(cloneQueued(item));
    }
    return queue;
  }

  /** Restore a queue from a JSON string produced by `serialize()`. */
  static deserialize(raw: string): OfflineProgressQueue {
    const parsed = JSON.parse(raw) as OfflineProgressQueueSnapshot;
    return OfflineProgressQueue.fromJSON(parsed);
  }

  private ensureCapacity(): void {
    if (this.maxCapacity !== null && this.items.length >= this.maxCapacity) {
      throw new Error(
        `OfflineProgressQueue capacity limit (${this.maxCapacity}) reached`,
      );
    }
  }
}
