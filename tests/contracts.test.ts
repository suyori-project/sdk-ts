import { describe, expect, it } from "vitest";
import {
  ANIME_FORMATS,
  CONTRACTS_COMMIT,
  CONTRACT_VERSION,
  DELIVERY_MODES,
  HARDWARE_ACCEL_KINDS,
  HDR_PROFILES,
  MEDIA_DOMAINS,
  METHOD_DESCRIPTORS,
  OPS_SERVICE_NAME,
  PLUGIN_CATEGORIES,
  PLUGIN_SERVICE_NAMES,
  PUBLIC_API_SERVICES,
  READ_ONLY_OPS_METHODS,
  RELATION_TYPES,
  WATCH_STATUSES,
} from "../src/index.js";

describe("v1 contracts", () => {
  it("exports canonical v1 contract constants matching contracts/proto", () => {
    expect(CONTRACT_VERSION).toBe("v1");
    expect(CONTRACTS_COMMIT).toBe("a461333dfb12b923119cf985357db893158fee13");
    expect(MEDIA_DOMAINS).toHaveLength(3);
    expect(ANIME_FORMATS).toHaveLength(6);
    expect(WATCH_STATUSES).toHaveLength(6);
    expect(RELATION_TYPES).toHaveLength(9);
    expect(DELIVERY_MODES).toHaveLength(5);
    expect(HDR_PROFILES).toHaveLength(5);
    expect(HARDWARE_ACCEL_KINDS).toHaveLength(4);
    expect(PLUGIN_CATEGORIES).toHaveLength(16);
    expect(PUBLIC_API_SERVICES).toHaveLength(8);
    expect(READ_ONLY_OPS_METHODS).toHaveLength(7);
    expect(OPS_SERVICE_NAME).toBe("suyori.ops.v1.OpsService");
    expect(Object.keys(PLUGIN_SERVICE_NAMES)).toHaveLength(17);
    expect(
      METHOD_DESCRIPTORS[`/${PLUGIN_SERVICE_NAMES.subtitles}/GetSubtitleCapabilities`],
    ).toBeDefined();
    expect(
      METHOD_DESCRIPTORS[`/${PLUGIN_SERVICE_NAMES.playbackEnrichment}/GetEnrichmentCapabilities`],
    ).toBeDefined();
  });
});
