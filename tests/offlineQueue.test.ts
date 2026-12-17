import { describe, expect, it } from "vitest";
import {
  OfflineProgressQueue,
  computeBackoffDelayMs,
  generateUuidV7,
  toMarkEpisodeWatchedRequest,
  toReportPlaybackProgressRequest,
  toUpdateLibraryEntryRequest,
} from "../src/index.js";

const UUID_V7_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("OfflineProgressQueue", () => {
  const t0 = Date.UTC(2026, 11, 18, 0, 0, 0);

  it("generates valid RFC 9562 UUIDv7 keys", () => {
    const k1 = generateUuidV7(t0);
    const k2 = generateUuidV7(t0 + 1000);
    expect(k1).toMatch(UUID_V7_REGEX);
    expect(k2).toMatch(UUID_V7_REGEX);
    expect(k2 > k1).toBe(true);
  });

  it("coalesces episode progress updates by (profileId, canonicalMediaId, canonicalEpisodeId) and rotates idempotencyKey", () => {
    const queue = new OfflineProgressQueue();

    const key1 = queue.enqueueEpisodeProgress(
      {
        profileId: "prof-1",
        canonicalMediaId: "media-1",
        canonicalEpisodeId: "ep-1",
        watched: false,
        positionSeconds: 120,
        durationSeconds: 1440,
        paused: false,
        playbackSessionId: "sess-1",
      },
      t0,
    );

    // Simulate one failed delivery so backoff is populated
    queue.recordFailure(key1, "offline", t0 + 1_000);
    expect(queue.readyEntries(t0 + 1_500)).toHaveLength(0);

    // Coalesce same episode -> size stays 1, key rotates, retry state resets
    const key2 = queue.enqueueEpisodeProgress(
      {
        profileId: "prof-1",
        canonicalMediaId: "media-1",
        canonicalEpisodeId: "ep-1",
        watched: true,
        positionSeconds: 1410,
        durationSeconds: 1440,
        paused: true,
        playbackSessionId: "sess-1",
      },
      t0 + 2_000,
    );

    expect(queue.size).toBe(1);
    expect(key2).not.toBe(key1);
    expect(key2).toMatch(UUID_V7_REGEX);

    // Different episode/profile stays separate
    queue.enqueueEpisodeProgress(
      {
        profileId: "prof-1",
        canonicalMediaId: "media-1",
        canonicalEpisodeId: "ep-2",
        watched: false,
        positionSeconds: 30,
        durationSeconds: 1440,
      },
      t0 + 2_500,
    );
    queue.enqueueEpisodeProgress(
      {
        profileId: "prof-2",
        canonicalMediaId: "media-1",
        canonicalEpisodeId: "ep-1",
        watched: false,
      },
      t0 + 3_000,
    );

    expect(queue.size).toBe(3);

    const first = queue.nextReady(t0 + 2_000)!;
    expect(first.idempotencyKey).toBe(key2);
    expect(first.attempts).toBe(0);
    expect(first.nextRetryAt).toBeNull();

    const markReq = toMarkEpisodeWatchedRequest(first);
    expect(markReq).toEqual({
      profileId: "prof-1",
      canonicalMediaId: "media-1",
      canonicalEpisodeId: "ep-1",
      watched: true,
      positionSeconds: 1410,
      durationSeconds: 1440,
      idempotencyKey: key2,
    });

    const progressReq = toReportPlaybackProgressRequest(first);
    expect(progressReq).toEqual({
      profileId: "prof-1",
      canonicalMediaId: "media-1",
      canonicalEpisodeId: "ep-1",
      positionSeconds: 1410,
      durationSeconds: 1440,
      paused: true,
      playbackSessionId: "sess-1",
    });
  });

  it("coalesces library updates by (profileId, canonicalMediaId) preserving prior defined fields", () => {
    const queue = new OfflineProgressQueue();

    queue.enqueueLibraryUpdate(
      {
        profileId: "prof-1",
        canonicalMediaId: "media-1",
        status: "WATCH_STATUS_WATCHING",
        scoreNormalized: 85,
        notes: "great opening",
      },
      t0,
    );

    const key2 = queue.enqueueLibraryUpdate(
      {
        profileId: "prof-1",
        canonicalMediaId: "media-1",
        status: "WATCH_STATUS_COMPLETED",
        customLists: ["favorites"],
      },
      t0 + 5_000,
    );

    expect(queue.size).toBe(1);
    const req = toUpdateLibraryEntryRequest(queue.entries()[0]!);
    expect(req).toEqual({
      profileId: "prof-1",
      canonicalMediaId: "media-1",
      status: "WATCH_STATUS_COMPLETED",
      scoreNormalized: 85,
      rewatchCount: undefined,
      notes: "great opening",
      isPrivate: undefined,
      customLists: ["favorites"],
      idempotencyKey: key2,
    });
  });

  it("applies capped exponential backoff while keeping the same idempotencyKey and supports serialization", async () => {
    expect(
      computeBackoffDelayMs(1, { baseDelayMs: 2_000, maxDelayMs: 10_000 }),
    ).toBe(2_000);
    expect(
      computeBackoffDelayMs(2, { baseDelayMs: 2_000, maxDelayMs: 10_000 }),
    ).toBe(4_000);
    expect(
      computeBackoffDelayMs(3, { baseDelayMs: 2_000, maxDelayMs: 10_000 }),
    ).toBe(8_000);
    expect(
      computeBackoffDelayMs(4, { baseDelayMs: 2_000, maxDelayMs: 10_000 }),
    ).toBe(10_000);

    const queue = new OfflineProgressQueue({
      backoff: { baseDelayMs: 2_000, maxDelayMs: 10_000, maxAttempts: 3 },
    });

    const key = queue.enqueueEpisodeProgress(
      {
        profileId: "prof-1",
        canonicalMediaId: "media-1",
        canonicalEpisodeId: "ep-1",
        watched: true,
      },
      t0,
    );

    // Attempt 1 fails -> backoff 2s, same key
    const r1 = queue.recordFailure(key, "network timeout", t0);
    expect(r1).toEqual({
      status: "scheduled",
      attempts: 1,
      nextRetryAt: new Date(t0 + 2_000).toISOString(),
    });
    expect(queue.readyEntries(t0 + 1_999)).toHaveLength(0);
    expect(queue.readyEntries(t0 + 2_000)).toHaveLength(1);
    expect(queue.entries()[0]!.idempotencyKey).toBe(key);

    // Serialize & deserialize round-trip
    const restored = OfflineProgressQueue.deserialize(queue.serialize());
    expect(restored.size).toBe(1);
    expect(restored.entries()[0]!.idempotencyKey).toBe(key);
    expect(restored.entries()[0]!.attempts).toBe(1);
    expect(restored.entries()[0]!.lastError).toBe("network timeout");

    // Flush attempt 2 retries -> backoff 4s
    const flush1 = await restored.flush(
      () => ({ action: "retry", error: "503 unavailable" }),
      t0 + 2_000,
    );
    expect(flush1).toEqual({ acknowledged: 0, retried: 1, dropped: 0 });
    expect(restored.readyEntries(t0 + 5_999)).toHaveLength(0);
    expect(restored.readyEntries(t0 + 6_000)).toHaveLength(1);

    // Flush attempt 3 exhausts maxAttempts (3) -> dropped
    const flush2 = await restored.flush(
      () => ({ action: "retry", error: "still down" }),
      t0 + 6_000,
    );
    expect(flush2).toEqual({ acknowledged: 0, retried: 0, dropped: 1 });
    expect(restored.isEmpty()).toBe(true);
  });

  it("enforces maxCapacity on distinct entries while allowing coalescing", () => {
    const queue = new OfflineProgressQueue({ maxCapacity: 1 });
    queue.enqueueEpisodeProgress(
      {
        profileId: "prof-1",
        canonicalMediaId: "media-1",
        canonicalEpisodeId: "ep-1",
        watched: false,
      },
      t0,
    );

    // Coalescing existing item succeeds
    queue.enqueueEpisodeProgress(
      {
        profileId: "prof-1",
        canonicalMediaId: "media-1",
        canonicalEpisodeId: "ep-1",
        watched: true,
      },
      t0 + 1000,
    );
    expect(queue.size).toBe(1);

    // Distinct item exceeds capacity
    expect(() =>
      queue.enqueueEpisodeProgress(
        {
          profileId: "prof-1",
          canonicalMediaId: "media-1",
          canonicalEpisodeId: "ep-2",
          watched: false,
        },
        t0 + 2000,
      ),
    ).toThrow(/capacity limit/);
  });
});
