/**
 * Serializable, coalescing FIFO offline progress queue with exponential retry backoff.
 */

import {
  type BackoffPolicy,
  type EpisodeProgressInput,
  type EpisodeProgressMutation,
  type FlushAction,
  type FlushReport,
  type LibraryUpdateInput,
  type LibraryUpdateMutation,
  type OfflineProgressQueueOptions,
  type OfflineProgressQueueSnapshot,
  type QueuedMutation,
  type RetryOutcome,
  cloneQueued,
  computeBackoffDelayMs,
  generateUuidV7,
  toTimestampMs,
} from "./types.js";

const DEFAULT_BASE_DELAY_MS = 2_000;
const DEFAULT_MAX_DELAY_MS = 300_000;

export class OfflineProgressQueue {
  private readonly items: QueuedMutation[];
  private readonly backoff: BackoffPolicy;
  private readonly maxCapacity: number | null;

  constructor(options: OfflineProgressQueueOptions = {}) {
    const baseDelayMs = Math.max(1, Math.floor(options.backoff?.baseDelayMs ?? DEFAULT_BASE_DELAY_MS));
    const maxDelayMs = Math.max(baseDelayMs, Math.floor(options.backoff?.maxDelayMs ?? DEFAULT_MAX_DELAY_MS));
    const maxAttempts = options.backoff?.maxAttempts;
    if (maxAttempts !== undefined && (!Number.isInteger(maxAttempts) || maxAttempts < 1)) {
      throw new RangeError("backoff.maxAttempts must be a positive integer");
    }
    if (options.maxCapacity !== undefined && (!Number.isInteger(options.maxCapacity) || options.maxCapacity < 1)) {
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

  enqueueEpisodeProgress(mutation: EpisodeProgressInput, now?: number | Date): string {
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
    const nextPayload: EpisodeProgressMutation = { kind: "episode_progress", ...mutation };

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

  enqueueLibraryUpdate(mutation: LibraryUpdateInput, now?: number | Date): string {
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
        scoreNormalized: mutation.scoreNormalized ?? existing.payload.scoreNormalized,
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
        customLists: mutation.customLists ? [...mutation.customLists] : undefined,
      },
    });
    return idempotencyKey;
  }

  readyEntries(now?: number | Date): QueuedMutation[] {
    const nowMs = toTimestampMs(now);
    return this.items
      .filter((entry) => entry.nextRetryAt === null || Date.parse(entry.nextRetryAt) <= nowMs)
      .map(cloneQueued);
  }

  nextReady(now?: number | Date): QueuedMutation | undefined {
    const nowMs = toTimestampMs(now);
    const match = this.items.find(
      (entry) => entry.nextRetryAt === null || Date.parse(entry.nextRetryAt) <= nowMs,
    );
    return match ? cloneQueued(match) : undefined;
  }

  ack(idempotencyKey: string): boolean {
    const idx = this.items.findIndex((entry) => entry.idempotencyKey === idempotencyKey);
    if (idx === -1) return false;
    this.items.splice(idx, 1);
    return true;
  }

  recordFailure(idempotencyKey: string, error: string, now?: number | Date): RetryOutcome | undefined {
    const idx = this.items.findIndex((entry) => entry.idempotencyKey === idempotencyKey);
    if (idx === -1) return undefined;

    const entry = this.items[idx]!;
    const attempts = entry.attempts + 1;
    if (this.backoff.maxAttempts !== undefined && attempts >= this.backoff.maxAttempts) {
      this.items.splice(idx, 1);
      return { status: "exhausted", attempts };
    }

    const nowMs = toTimestampMs(now);
    const nextRetryAt = new Date(nowMs + computeBackoffDelayMs(attempts, this.backoff)).toISOString();
    entry.attempts = attempts;
    entry.nextRetryAt = nextRetryAt;
    entry.lastError = error;
    return { status: "scheduled", attempts, nextRetryAt };
  }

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
          if (this.ack(item.idempotencyKey)) report.acknowledged += 1;
          break;
        case "retry": {
          const outcome = this.recordFailure(item.idempotencyKey, result.error, nowMs);
          if (outcome?.status === "scheduled") report.retried += 1;
          else if (outcome?.status === "exhausted") report.dropped += 1;
          break;
        }
        case "drop":
          if (this.ack(item.idempotencyKey)) report.dropped += 1;
          break;
      }
    }
    return report;
  }

  toJSON(): OfflineProgressQueueSnapshot {
    return {
      version: 1,
      backoff: { ...this.backoff },
      maxCapacity: this.maxCapacity,
      items: this.items.map(cloneQueued),
    };
  }

  serialize(): string {
    return JSON.stringify(this.toJSON());
  }

  static fromJSON(snapshot: OfflineProgressQueueSnapshot): OfflineProgressQueue {
    if (!snapshot || typeof snapshot !== "object" || snapshot.version !== 1 || !Array.isArray(snapshot.items)) {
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
        (item.payload.kind !== "episode_progress" && item.payload.kind !== "library_update")
      ) {
        throw new TypeError("Invalid queued mutation in OfflineProgressQueue snapshot");
      }
      queue.items.push(cloneQueued(item));
    }
    return queue;
  }

  static deserialize(raw: string): OfflineProgressQueue {
    return OfflineProgressQueue.fromJSON(JSON.parse(raw) as OfflineProgressQueueSnapshot);
  }

  private ensureCapacity(): void {
    if (this.maxCapacity !== null && this.items.length >= this.maxCapacity) {
      throw new Error(`OfflineProgressQueue capacity limit (${this.maxCapacity}) reached`);
    }
  }
}
