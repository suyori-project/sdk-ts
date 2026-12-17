/**
 * Watch Together authoritative clock synchronization and drift-correction controller.
 *
 * Projects the authoritative server playback time forward from a `WatchTogetherRoom`
 * snapshot, tracks optional client-to-server clock offset from RTT samples, and computes
 * corrective player actions (`in_sync`, `rate_nudge`, `hard_seek`, `pause`, `play`).
 */

import type { ProtoUint64, WatchTogetherRoom } from "./contracts/v1.js";

const MIN_ADJUSTED_PLAYBACK_RATE = 0.25;
const CLOCK_OFFSET_EMA_ALPHA = 0.25;

export interface ClockSyncPolicy {
  /** Absolute drift (seconds) within which no rate adjustment or seek is needed (default `0.15`). */
  deadbandSeconds: number;
  /** Absolute drift (seconds) at or above which a hard seek is issued (default `2.0`). */
  hardSeekThresholdSeconds: number;
  /** Maximum relative playback-rate nudge fraction (default `0.06` = ±6%). */
  maxRateNudge: number;
  /** Proportional gain converting seconds of drift into a relative rate adjustment (default `0.10`). */
  proportionalGain: number;
}

export const DEFAULT_CLOCK_SYNC_POLICY: Readonly<ClockSyncPolicy> =
  Object.freeze({
    deadbandSeconds: 0.15,
    hardSeekThresholdSeconds: 2.0,
    maxRateNudge: 0.06,
    proportionalGain: 0.1,
  });

export type WatchTogetherSyncAction =
  | { readonly kind: "in_sync"; readonly playbackRate: number }
  | {
      readonly kind: "rate_nudge";
      readonly targetRate: number;
      readonly driftSeconds: number;
    }
  | {
      readonly kind: "hard_seek";
      readonly targetPositionSeconds: number;
      readonly targetRate: number;
      readonly play: boolean;
    }
  | { readonly kind: "pause"; readonly seekToSeconds?: number }
  | {
      readonly kind: "play";
      readonly seekToSeconds?: number;
      readonly targetRate: number;
    };

export interface LocalPlaybackState {
  playing: boolean;
  positionSeconds: number;
}

export interface WatchTogetherSyncDecision {
  roomRevision: number;
  projectedPositionSeconds: number;
  localPositionSeconds: number;
  /**
   * Signed drift (`projectedPositionSeconds - localPositionSeconds`).
   * Positive means the local player is behind the room; negative means ahead.
   */
  driftSeconds: number;
  action: WatchTogetherSyncAction;
}

function toEpochMs(value: number | Date | string): number {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new RangeError("Timestamp must be a finite number");
    }
    return value;
  }
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(ms)) {
    throw new RangeError(`Invalid timestamp: ${String(value)}`);
  }
  return ms;
}

function parseRevision(revision: ProtoUint64 | undefined): number {
  if (revision === undefined) {
    return 0;
  }
  const parsed = typeof revision === "number" ? revision : Number(revision);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new RangeError(`Invalid room revision: ${String(revision)}`);
  }
  return parsed;
}

function effectivePlaybackRate(rate: number | undefined): number {
  if (rate === undefined || rate === 0) {
    return 1.0;
  }
  return rate;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export class WatchTogetherClockSync {
  private readonly _policy: ClockSyncPolicy;
  private _clockOffsetSeconds = 0;
  private hasClockSample = false;
  private _lastRevision: number | undefined;

  constructor(policy: Partial<ClockSyncPolicy> = {}) {
    const merged: ClockSyncPolicy = {
      deadbandSeconds:
        policy.deadbandSeconds ?? DEFAULT_CLOCK_SYNC_POLICY.deadbandSeconds,
      hardSeekThresholdSeconds:
        policy.hardSeekThresholdSeconds ??
        DEFAULT_CLOCK_SYNC_POLICY.hardSeekThresholdSeconds,
      maxRateNudge:
        policy.maxRateNudge ?? DEFAULT_CLOCK_SYNC_POLICY.maxRateNudge,
      proportionalGain:
        policy.proportionalGain ?? DEFAULT_CLOCK_SYNC_POLICY.proportionalGain,
    };

    if (
      !Number.isFinite(merged.deadbandSeconds) ||
      merged.deadbandSeconds < 0
    ) {
      throw new RangeError("deadbandSeconds must be finite and non-negative");
    }
    if (
      !Number.isFinite(merged.hardSeekThresholdSeconds) ||
      merged.hardSeekThresholdSeconds <= merged.deadbandSeconds
    ) {
      throw new RangeError(
        "hardSeekThresholdSeconds must be greater than deadbandSeconds",
      );
    }
    if (
      !Number.isFinite(merged.maxRateNudge) ||
      merged.maxRateNudge < 0 ||
      merged.maxRateNudge >= 1
    ) {
      throw new RangeError("maxRateNudge must be in [0, 1)");
    }
    if (
      !Number.isFinite(merged.proportionalGain) ||
      merged.proportionalGain < 0
    ) {
      throw new RangeError("proportionalGain must be finite and non-negative");
    }

    this._policy = merged;
  }

  get policy(): Readonly<ClockSyncPolicy> {
    return this._policy;
  }

  /** Estimated `serverTime - localTime` offset in seconds. */
  get clockOffsetSeconds(): number {
    return this._clockOffsetSeconds;
  }

  /** Highest monotonic room revision observed so far. */
  get lastRevision(): number | undefined {
    return this._lastRevision;
  }

  setClockOffsetSeconds(offsetSeconds: number): void {
    if (!Number.isFinite(offsetSeconds)) {
      throw new RangeError("clock offset must be finite");
    }
    this._clockOffsetSeconds = offsetSeconds;
    this.hasClockSample = true;
  }

  /**
   * Incorporate an NTP-style RTT clock sample to refine `serverTime - localTime` (seconds).
   */
  recordClockSample(
    localSend: number | Date,
    serverTime: number | Date | string,
    localRecv: number | Date,
  ): number {
    const sendMs = toEpochMs(localSend);
    const serverMs = toEpochMs(serverTime);
    const recvMs = toEpochMs(localRecv);
    const rttMs = recvMs - sendMs;
    if (!Number.isFinite(rttMs) || rttMs < 0) {
      throw new RangeError("localRecv must not precede localSend");
    }

    const localMidpointMs = sendMs + rttMs / 2;
    const sampleOffsetSeconds = (serverMs - localMidpointMs) / 1000;

    if (this.hasClockSample) {
      this._clockOffsetSeconds =
        CLOCK_OFFSET_EMA_ALPHA * sampleOffsetSeconds +
        (1 - CLOCK_OFFSET_EMA_ALPHA) * this._clockOffsetSeconds;
    } else {
      this._clockOffsetSeconds = sampleOffsetSeconds;
      this.hasClockSample = true;
    }
    return this._clockOffsetSeconds;
  }

  isStaleRevision(revision: ProtoUint64): boolean {
    const rev = parseRevision(revision);
    return this._lastRevision !== undefined && rev < this._lastRevision;
  }

  observeRevision(revision: ProtoUint64): void {
    const rev = parseRevision(revision);
    this._lastRevision =
      this._lastRevision === undefined
        ? rev
        : Math.max(this._lastRevision, rev);
  }

  /**
   * Project the authoritative room playback position at `localNow`.
   */
  projectPosition(
    room: WatchTogetherRoom,
    localNow: number | Date = Date.now(),
  ): number {
    const basePosition = room.positionSeconds ?? 0;
    if (!Number.isFinite(basePosition) || basePosition < 0) {
      throw new RangeError(
        "room.positionSeconds must be finite and non-negative",
      );
    }

    const rawRate = room.playbackRate ?? 1.0;
    if (!Number.isFinite(rawRate) || rawRate < 0) {
      throw new RangeError(
        "room.playbackRate must be finite and non-negative",
      );
    }

    if (!room.playing) {
      return basePosition;
    }

    if (!room.stateTimestamp) {
      throw new RangeError(
        "WatchTogetherRoom missing stateTimestamp while playing",
      );
    }

    const anchorServerMs = toEpochMs(room.stateTimestamp);
    const localNowMs = toEpochMs(localNow);
    const estimatedServerNowMs = localNowMs + this._clockOffsetSeconds * 1000;
    const elapsedSeconds = Math.max(
      0,
      (estimatedServerNowMs - anchorServerMs) / 1000,
    );
    const rate = effectivePlaybackRate(rawRate);

    return Math.max(0, basePosition + elapsedSeconds * rate);
  }

  /**
   * Evaluate local player state against `room` at `localNow` and recommend a drift action.
   */
  evaluate(
    room: WatchTogetherRoom,
    local: LocalPlaybackState,
    localNow: number | Date = Date.now(),
  ): WatchTogetherSyncDecision {
    if (!Number.isFinite(local.positionSeconds) || local.positionSeconds < 0) {
      throw new RangeError(
        "local.positionSeconds must be finite and non-negative",
      );
    }

    const roomRevision = parseRevision(room.revision);
    this.observeRevision(roomRevision);

    const projectedPositionSeconds = this.projectPosition(room, localNow);
    const driftSeconds = projectedPositionSeconds - local.positionSeconds;
    const absDrift = Math.abs(driftSeconds);

    let action: WatchTogetherSyncAction;
    if (!room.playing) {
      if (!local.playing && absDrift <= this._policy.deadbandSeconds) {
        action = { kind: "in_sync", playbackRate: 0 };
      } else {
        action = {
          kind: "pause",
          seekToSeconds:
            absDrift > this._policy.deadbandSeconds
              ? projectedPositionSeconds
              : undefined,
        };
      }
    } else {
      const baseRate = effectivePlaybackRate(room.playbackRate);
      if (!local.playing) {
        if (absDrift >= this._policy.hardSeekThresholdSeconds) {
          action = {
            kind: "hard_seek",
            targetPositionSeconds: projectedPositionSeconds,
            targetRate: baseRate,
            play: true,
          };
        } else {
          action = {
            kind: "play",
            seekToSeconds:
              absDrift > this._policy.deadbandSeconds
                ? projectedPositionSeconds
                : undefined,
            targetRate: baseRate,
          };
        }
      } else if (absDrift <= this._policy.deadbandSeconds) {
        action = { kind: "in_sync", playbackRate: baseRate };
      } else if (absDrift >= this._policy.hardSeekThresholdSeconds) {
        action = {
          kind: "hard_seek",
          targetPositionSeconds: projectedPositionSeconds,
          targetRate: baseRate,
          play: true,
        };
      } else {
        const rawNudge = driftSeconds * this._policy.proportionalGain;
        const clampedNudge = clamp(
          rawNudge,
          -this._policy.maxRateNudge,
          this._policy.maxRateNudge,
        );
        const targetRate = Math.max(
          MIN_ADJUSTED_PLAYBACK_RATE,
          baseRate * (1 + clampedNudge),
        );
        action = {
          kind: "rate_nudge",
          targetRate,
          driftSeconds,
        };
      }
    }

    return {
      roomRevision,
      projectedPositionSeconds,
      localPositionSeconds: local.positionSeconds,
      driftSeconds,
      action,
    };
  }
}
