import { describe, expect, it } from "vitest";
import {
  WatchTogetherClockSync,
  type WatchTogetherRoom,
} from "../src/index.js";

describe("WatchTogetherClockSync", () => {
  const anchorMs = Date.UTC(2026, 11, 18, 12, 0, 0);
  const anchorIso = new Date(anchorMs).toISOString();

  function makeRoom(overrides: Partial<WatchTogetherRoom> = {}): WatchTogetherRoom {
    return {
      roomId: "room-1",
      hostProfileId: "prof-host",
      playing: true,
      positionSeconds: 100,
      playbackRate: 1.0,
      revision: "5",
      stateTimestamp: anchorIso,
      participantProfileIds: ["prof-host", "prof-guest"],
      ...overrides,
    };
  }

  it("projects authoritative position forward using playback rate and RTT clock offset", () => {
    const sync = new WatchTogetherClockSync();
    // Server clock is +0.5s ahead of local clock; RTT = 100ms
    const offset = sync.recordClockSample(
      anchorMs,
      anchorMs + 550,
      anchorMs + 100,
    );
    expect(offset).toBeCloseTo(0.5, 6);

    const room = makeRoom({ positionSeconds: 100, playbackRate: 1.5 });
    // At localNow = anchor + 10s, estimated server time = anchor + 10.5s -> 100 + 10.5 * 1.5 = 115.75
    const projected = sync.projectPosition(room, anchorMs + 10_000);
    expect(projected).toBeCloseTo(115.75, 6);

    // Paused room does not advance
    const pausedProjected = sync.projectPosition(
      makeRoom({ playing: false, positionSeconds: 42 }),
      anchorMs + 60_000,
    );
    expect(pausedProjected).toBe(42);
  });

  it("returns in_sync, rate_nudge, hard_seek, pause, and play actions across drift regimes", () => {
    const sync = new WatchTogetherClockSync();
    const room = makeRoom({ positionSeconds: 100, playbackRate: 1.0 });
    const now = anchorMs + 10_000; // projected = 110.0

    // 1. in_sync within deadband (0.10s <= 0.15s)
    const inSync = sync.evaluate(
      room,
      { playing: true, positionSeconds: 109.9 },
      now,
    );
    expect(inSync.roomRevision).toBe(5);
    expect(inSync.projectedPositionSeconds).toBeCloseTo(110.0, 6);
    expect(inSync.action).toEqual({ kind: "in_sync", playbackRate: 1.0 });

    // 2. rate_nudge when behind by 0.5s (targetRate = 1.0 * (1 + 0.5 * 0.10) = 1.05)
    const behindNudge = sync.evaluate(
      room,
      { playing: true, positionSeconds: 109.5 },
      now,
    );
    expect(behindNudge.action.kind).toBe("rate_nudge");
    if (behindNudge.action.kind === "rate_nudge") {
      expect(behindNudge.action.targetRate).toBeCloseTo(1.05, 6);
      expect(behindNudge.action.driftSeconds).toBeCloseTo(0.5, 6);
    }

    // rate_nudge clamped at maxRateNudge (0.06) when ahead by 1.5s
    const aheadNudge = sync.evaluate(
      room,
      { playing: true, positionSeconds: 111.5 },
      now,
    );
    expect(aheadNudge.action.kind).toBe("rate_nudge");
    if (aheadNudge.action.kind === "rate_nudge") {
      expect(aheadNudge.action.targetRate).toBeCloseTo(0.94, 6);
      expect(aheadNudge.action.driftSeconds).toBeCloseTo(-1.5, 6);
    }

    // 3. hard_seek when drift >= 2.0s
    const hardSeek = sync.evaluate(
      room,
      { playing: true, positionSeconds: 105.0 },
      now,
    );
    expect(hardSeek.action).toEqual({
      kind: "hard_seek",
      targetPositionSeconds: 110,
      targetRate: 1.0,
      play: true,
    });

    // 4. play when room is playing and local is paused within hard-seek threshold
    const playDecision = sync.evaluate(
      room,
      { playing: false, positionSeconds: 109.5 },
      now,
    );
    expect(playDecision.action).toEqual({
      kind: "play",
      seekToSeconds: 110,
      targetRate: 1.0,
    });

    // hard_seek when room is playing and local is paused far behind
    const pausedHardSeek = sync.evaluate(
      room,
      { playing: false, positionSeconds: 100.0 },
      now,
    );
    expect(pausedHardSeek.action).toEqual({
      kind: "hard_seek",
      targetPositionSeconds: 110,
      targetRate: 1.0,
      play: true,
    });

    // 5. pause when room is paused while local is playing
    const pausedRoom = makeRoom({
      playing: false,
      positionSeconds: 110,
      revision: "6",
    });
    const pauseDecision = sync.evaluate(
      pausedRoom,
      { playing: true, positionSeconds: 110.5 },
      now,
    );
    expect(pauseDecision.action).toEqual({
      kind: "pause",
      seekToSeconds: 110,
    });

    // paused in_sync when both paused within deadband
    const pausedInSync = sync.evaluate(
      pausedRoom,
      { playing: false, positionSeconds: 110.05 },
      now,
    );
    expect(pausedInSync.action).toEqual({ kind: "in_sync", playbackRate: 0 });
  });

  it("tracks monotonic room revisions and rejects invalid inputs", () => {
    const sync = new WatchTogetherClockSync();
    expect(sync.lastRevision).toBeUndefined();
    sync.observeRevision("10");
    expect(sync.lastRevision).toBe(10);
    expect(sync.isStaleRevision(9)).toBe(true);
    expect(sync.isStaleRevision(10)).toBe(false);
    expect(sync.isStaleRevision(11)).toBe(false);

    expect(() =>
      sync.projectPosition(makeRoom({ stateTimestamp: undefined })),
    ).toThrow(RangeError);
    expect(() =>
      sync.recordClockSample(anchorMs + 100, anchorMs, anchorMs),
    ).toThrow(RangeError);
    expect(() =>
      sync.evaluate(makeRoom(), { playing: true, positionSeconds: -1 }, anchorMs),
    ).toThrow(RangeError);
  });
});
