import { describe, expect, it } from "vitest";
import {
  ConnectClientError,
  callUnary,
  createOpsClient,
  createSuyoriClient,
} from "../src/index.js";

interface RecordedRequest {
  url: string;
  method: string;
  headers: Headers;
  body: unknown;
}

function createMockFetch(
  responder: (req: RecordedRequest) => Response | Promise<Response>,
): { fetch: typeof fetch; calls: RecordedRequest[] } {
  const calls: RecordedRequest[] = [];
  const mockFetch: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const raw = await request.text();
    const record: RecordedRequest = {
      url: request.url,
      method: request.method,
      headers: request.headers,
      body: raw.length > 0 ? JSON.parse(raw) : undefined,
    };
    calls.push(record);
    return responder(record);
  };
  return { fetch: mockFetch, calls };
}

describe("ConnectRPC transport", () => {
  it("injects Connect headers, bearer token, timeout header, and preserves Connect errors", async () => {
    const mock = createMockFetch((req) => {
      if (req.url.endsWith("/FailNotFound")) {
        return new Response(
          JSON.stringify({
            code: "not_found",
            message: "canonical media not found",
            details: [{ type: "suyori.error.Detail" }],
          }),
          { status: 404, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const res = await callUnary<{ hello: string }, { ok: boolean }>(
      {
        baseUrl: "https://api.suyori.example/",
        bearerToken: async () => "tok-async-123",
        headers: { "X-Client-Version": "1.0.0" },
        fetch: mock.fetch,
      },
      "suyori.api.v1.MediaService",
      "GetMedia",
      { hello: "world" },
      { timeoutMs: 2500, headers: { "X-Request-Id": "req-7" } },
    );

    expect(res).toEqual({ ok: true });
    expect(mock.calls).toHaveLength(1);
    const call = mock.calls[0]!;
    expect(call.url).toBe(
      "https://api.suyori.example/suyori.api.v1.MediaService/GetMedia",
    );
    expect(call.method).toBe("POST");
    expect(call.headers.get("content-type")).toBe("application/json");
    expect(call.headers.get("connect-protocol-version")).toBe("1");
    expect(call.headers.get("authorization")).toBe("Bearer tok-async-123");
    expect(call.headers.get("connect-timeout-ms")).toBe("2500");
    expect(call.headers.get("x-client-version")).toBe("1.0.0");
    expect(call.headers.get("x-request-id")).toBe("req-7");

    await expect(
      callUnary(
        { baseUrl: "https://api.suyori.example", fetch: mock.fetch },
        "suyori.api.v1.MediaService",
        "FailNotFound",
        {},
      ),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(ConnectClientError);
      const ce = err as ConnectClientError;
      expect(ce.code).toBe("not_found");
      expect(ce.httpStatus).toBe(404);
      expect(ce.message).toBe("canonical media not found");
      expect(ce.details).toEqual([{ type: "suyori.error.Detail" }]);
      return true;
    });
  });

  it("maps non-JSON HTTP errors and aborted requests to canonical Connect codes", async () => {
    const mock = createMockFetch(
      () => new Response("Service Unavailable", { status: 503 }),
    );
    await expect(
      callUnary(
        { baseUrl: "https://api.suyori.example", fetch: mock.fetch },
        "suyori.api.v1.AuthService",
        "ListAuthProviders",
        {},
      ),
    ).rejects.toMatchObject({
      code: "unavailable",
      httpStatus: 503,
    });

    const controller = new AbortController();
    controller.abort();
    const abortingFetch: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        if (init?.signal?.aborted) {
          reject(new DOMException("Aborted", "AbortError"));
        }
      });

    await expect(
      callUnary(
        { baseUrl: "https://api.suyori.example", fetch: abortingFetch },
        "suyori.api.v1.AuthService",
        "ListAuthProviders",
        {},
        { signal: controller.signal },
      ),
    ).rejects.toMatchObject({ code: "canceled" });
  });
});

describe("createSuyoriClient (7 Public API services)", () => {
  it("routes every Public API service RPC cleanly and keeps OpsService strictly absent", async () => {
    const mock = createMockFetch((req) => {
      const path = new URL(req.url).pathname;
      const responses: Record<string, unknown> = {
        "/suyori.api.v1.AuthService/ListAuthProviders": {
          providers: [{ pluginId: "oidc", displayName: "SSO" }],
        },
        "/suyori.api.v1.AuthService/BeginLogin": {
          authorizationUrl: "https://idp.example/auth",
          state: "st-1",
        },
        "/suyori.api.v1.AuthService/FinishLogin": {
          tokens: { accessToken: "access-1" },
          user: { userId: "u-1", username: "alice" },
        },
        "/suyori.api.v1.AuthService/BeginDeviceLogin": {
          deviceCode: "dev-1",
          userCode: "ABCD-1234",
          verificationUri: "https://idp.example/device",
        },
        "/suyori.api.v1.AuthService/PollDeviceLogin": { pending: true },
        "/suyori.api.v1.ProfileService/ListProfiles": {
          profiles: [{ profileId: "p-1", userId: "u-1", name: "Main" }],
        },
        "/suyori.api.v1.ProfileService/CreateProfile": {
          profile: { profileId: "p-2", userId: "u-1", name: "Kids" },
        },
        "/suyori.api.v1.ProfileService/UpdatePlaybackPreferences": {
          profile: { profileId: "p-1", userId: "u-1", name: "Main" },
        },
        "/suyori.api.v1.ProfileService/StartProfileTrackerOAuth": {
          authorizationUrl: "https://tracker.example/oauth",
          state: "st-2",
        },
        "/suyori.api.v1.ProfileService/CompleteProfileTrackerOAuth": {
          link: { pluginId: "anilist", accountHandle: "alice" },
        },
        "/suyori.api.v1.ProfileService/UnlinkProfileTracker": {},
        "/suyori.api.v1.LibraryService/GetLibraryEntry": {
          entry: { profileId: "p-1", status: "WATCH_STATUS_WATCHING" },
        },
        "/suyori.api.v1.LibraryService/ListLibraryEntries": { entries: [] },
        "/suyori.api.v1.LibraryService/UpdateLibraryEntry": {
          entry: { profileId: "p-1", status: "WATCH_STATUS_COMPLETED" },
        },
        "/suyori.api.v1.LibraryService/MarkEpisodeWatched": {
          entry: { profileId: "p-1", progressCount: 1 },
        },
        "/suyori.api.v1.LibraryService/ResolveSyncConflict": {
          entry: { profileId: "p-1" },
        },
        "/suyori.api.v1.MediaService/GetMedia": {
          media: { ref: { canonicalId: "m-1", domain: "MEDIA_DOMAIN_ANIME" } },
          episodes: [],
        },
        "/suyori.api.v1.MediaService/SearchMedia": { items: [] },
        "/suyori.api.v1.ViewService/GetLayout": {
          shelves: [],
          profileCustomizationAllowed: true,
        },
        "/suyori.api.v1.ViewService/EvaluateSmartView": {
          viewId: "continue",
          title: "Continue Watching",
          items: [],
        },
        "/suyori.api.v1.PlaybackService/ResolvePlayback": {
          primaryStream: {
            sessionId: "sess-1",
            streamUrl: "https://media.example/video.mkv",
            deliveryMode: "DELIVERY_MODE_DIRECT_STREAM",
          },
        },
        "/suyori.api.v1.PlaybackService/ReportPlaybackProgress": {
          autoMarkedWatched: true,
        },
        "/suyori.api.v1.WatchTogetherService/CreateWatchTogetherRoom": {
          room: { roomId: "r-1", hostProfileId: "p-1", revision: "1" },
        },
        "/suyori.api.v1.WatchTogetherService/JoinWatchTogetherRoom": {
          room: { roomId: "r-1", hostProfileId: "p-1", revision: "1" },
        },
        "/suyori.api.v1.WatchTogetherService/SyncWatchTogetherState": {
          room: { roomId: "r-1", hostProfileId: "p-1", revision: "2" },
        },
        "/suyori.api.v1.WatchTogetherService/LeaveWatchTogetherRoom": {},
      };

      const body = responses[path];
      if (!body) {
        return new Response(
          JSON.stringify({ code: "unimplemented", message: path }),
          { status: 404, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const client = createSuyoriClient({
      baseUrl: "https://suyori.example",
      fetch: mock.fetch,
    });

    // Strict isolation check: no OpsService on public client
    expect("ops" in client).toBe(false);
    expect("getSystemOverview" in client).toBe(false);

    expect((await client.auth.listAuthProviders()).providers).toHaveLength(1);
    expect(
      (
        await client.auth.beginLogin({
          pluginId: "oidc",
          redirectUri: "https://app.example/cb",
          codeChallenge: "chal",
        })
      ).state,
    ).toBe("st-1");
    const login = await client.auth.finishLogin({
      pluginId: "oidc",
      code: "c",
      state: "st-1",
      redirectUri: "https://app.example/cb",
      codeVerifier: "ver",
    });
    client.setBearerToken(login.tokens?.accessToken);

    expect(
      (await client.auth.beginDeviceLogin({ pluginId: "oidc" })).userCode,
    ).toBe("ABCD-1234");
    expect(
      (
        await client.auth.pollDeviceLogin({
          pluginId: "oidc",
          deviceCode: "dev-1",
        })
      ).pending,
    ).toBe(true);

    expect((await client.profile.listProfiles()).profiles).toHaveLength(1);
    expect((await client.profile.createProfile({ name: "Kids" })).profile?.profileId).toBe("p-2");
    await client.profile.updatePlaybackPreferences({
      profileId: "p-1",
      preferences: { autoSkipIntro: true },
    });
    await client.profile.startProfileTrackerOAuth({
      profileId: "p-1",
      pluginId: "anilist",
      redirectUri: "https://app.example/cb",
    });
    await client.profile.completeProfileTrackerOAuth({
      profileId: "p-1",
      pluginId: "anilist",
      code: "c",
      state: "st-2",
      redirectUri: "https://app.example/cb",
    });
    await client.profile.unlinkProfileTracker({
      profileId: "p-1",
      pluginId: "anilist",
    });

    await client.library.getLibraryEntry({
      profileId: "p-1",
      canonicalMediaId: "m-1",
    });
    await client.library.listLibraryEntries({
      profileId: "p-1",
      domain: "MEDIA_DOMAIN_ANIME",
    });
    await client.library.updateLibraryEntry({
      profileId: "p-1",
      canonicalMediaId: "m-1",
      status: "WATCH_STATUS_COMPLETED",
      idempotencyKey: "k-1",
    });
    await client.library.markEpisodeWatched({
      profileId: "p-1",
      canonicalMediaId: "m-1",
      canonicalEpisodeId: "e-1",
      watched: true,
      idempotencyKey: "k-2",
    });
    await client.library.resolveSyncConflict({
      conflictId: "cf-1",
      resolution: "CONFLICT_POLICY_NON_REGRESSIVE_MERGE",
    });

    await client.media.getMedia({ profileId: "p-1", canonicalMediaId: "m-1" });
    await client.media.searchMedia({ profileId: "p-1", query: "frieren" });

    await client.view.getLayout({ profileId: "p-1", placement: "home" });
    await client.view.evaluateSmartView({
      profileId: "p-1",
      viewId: "continue",
    });

    await client.playback.resolvePlayback({
      profileId: "p-1",
      canonicalMediaId: "m-1",
      client: { clientId: "web", platform: "browser", playerEngine: "hls" },
    });
    expect(
      (
        await client.playback.reportPlaybackProgress({
          profileId: "p-1",
          canonicalMediaId: "m-1",
          positionSeconds: 1300,
          durationSeconds: 1400,
          paused: false,
          playbackSessionId: "sess-1",
        })
      ).autoMarkedWatched,
    ).toBe(true);

    await client.watchTogether.createWatchTogetherRoom({
      profileId: "p-1",
      canonicalMediaId: "m-1",
    });
    await client.watchTogether.joinWatchTogetherRoom({
      profileId: "p-1",
      roomId: "r-1",
    });
    await client.watchTogether.syncWatchTogetherState({
      profileId: "p-1",
      roomId: "r-1",
      playing: true,
      positionSeconds: 42,
      playbackRate: 1,
      expectedRevision: 1,
    });
    await client.watchTogether.leaveWatchTogetherRoom({
      profileId: "p-1",
      roomId: "r-1",
    });

    expect(mock.calls).toHaveLength(26);
    // Token set after finishLogin should be present on subsequent calls
    expect(mock.calls[5]!.headers.get("authorization")).toBe("Bearer access-1");
  });
});

describe("createOpsClient (read-only OpsService)", () => {
  it("exposes strictly the 7 read-only OpsService RPCs", async () => {
    const mock = createMockFetch((req) => {
      const path = new URL(req.url).pathname;
      const responses: Record<string, unknown> = {
        "/suyori.ops.v1.OpsService/GetSystemOverview": {
          serverVersion: "0.1.0",
          contractVersion: "v1",
          haMode: true,
          overallHealth: "HEALTH_STATE_HEALTHY",
          pluginsTotal: 12,
        },
        "/suyori.ops.v1.OpsService/ListPluginStatuses": { plugins: [] },
        "/suyori.ops.v1.OpsService/GetInfrastructureStatus": { backends: [] },
        "/suyori.ops.v1.OpsService/ListSyncStatuses": { trackers: [] },
        "/suyori.ops.v1.OpsService/ListAllSyncConflicts": {
          conflicts: [],
          page: { nextPageToken: "" },
        },
        "/suyori.ops.v1.OpsService/GetEffectiveConfig": {
          schemaVersion: "suyori.io/v1",
          configSha256: "abc123",
          redactedYaml: "server:\n  port: 8080\n",
        },
        "/suyori.ops.v1.OpsService/ListPlaybackTraces": {
          traces: [],
          page: { nextPageToken: "" },
        },
      };

      const body = responses[path];
      if (!body) {
        return new Response(
          JSON.stringify({ code: "unimplemented", message: path }),
          { status: 404, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const ops = createOpsClient({
      baseUrl: "https://ops.suyori.example",
      bearerToken: "ops-readonly-token",
      fetch: mock.fetch,
    });

    expect("auth" in ops).toBe(false);
    expect("library" in ops).toBe(false);
    expect("playback" in ops).toBe(false);

    const overview = await ops.getSystemOverview();
    expect(overview.serverVersion).toBe("0.1.0");
    expect(overview.overallHealth).toBe("HEALTH_STATE_HEALTHY");

    expect((await ops.listPluginStatuses()).plugins).toEqual([]);
    expect((await ops.getInfrastructureStatus()).backends).toEqual([]);
    expect((await ops.listSyncStatuses()).trackers).toEqual([]);
    expect(
      (await ops.listAllSyncConflicts({ page: { pageSize: 25 } })).conflicts,
    ).toEqual([]);
    expect((await ops.getEffectiveConfig()).schemaVersion).toBe("suyori.io/v1");
    expect(
      (await ops.listPlaybackTraces({ page: { pageSize: 10 } })).traces,
    ).toEqual([]);

    expect(mock.calls).toHaveLength(7);
    expect(
      mock.calls.every((c) =>
        new URL(c.url).pathname.startsWith("/suyori.ops.v1.OpsService/"),
      ),
    ).toBe(true);
    expect(mock.calls[0]!.headers.get("authorization")).toBe(
      "Bearer ops-readonly-token",
    );
  });
});
