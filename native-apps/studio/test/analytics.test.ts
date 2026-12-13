import { mkdtempSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The shell's PostHog client: what it sends, where, and when it stays quiet.
 * Each test loads fresh modules so the queue and identity start empty.
 */

type Sent = { url: string; body: any; headers: Record<string, string> };

async function load(env: Record<string, string | undefined>) {
  vi.resetModules();
  process.env.TOP_RUNTIME_ROOT = mkdtempSync(join(tmpdir(), "top-analytics-"));
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  const electron = await import("electron");
  const sent: Sent[] = [];
  vi.spyOn(electron.net, "fetch").mockImplementation((async (
    url: string,
    init: { body: string; headers: Record<string, string> },
  ) => {
    sent.push({ url, body: JSON.parse(init.body), headers: init.headers });
    return { ok: true } as Response;
  }) as never);
  const analytics = await import("../src/main/shell/analytics");
  const store = await import("../src/main/settings/store");
  return { analytics, store, sent };
}

const ENV_KEYS = [
  "TOP_RUNTIME_ROOT",
  "TOP_ANALYTICS_DEV",
  "TOP_ANALYTICS_KEY",
  "TOP_ANALYTICS_DISABLED",
];

describe("shell analytics", () => {
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) saved[key] = process.env[key];
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  const on = { TOP_ANALYTICS_DEV: "1", TOP_ANALYTICS_KEY: "phc_test" };

  it("sends nothing from a dev build unless asked", async () => {
    const { analytics, sent } = await load({
      TOP_ANALYTICS_DEV: undefined,
      TOP_ANALYTICS_KEY: "phc_test",
    });
    expect(analytics.analyticsEnabled()).toBe(false);
    analytics.captureEvent("studio_launched");
    await analytics.flushAnalytics();
    expect(sent).toEqual([]);
  });

  it("batches events with the super properties and a stable device id", async () => {
    const { analytics, sent } = await load(on);
    analytics.captureEvent("studio_launched", { destination: "onboarding" });
    analytics.captureEvent("studio_quit");
    await analytics.flushAnalytics();

    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe("https://eu.i.posthog.com/batch/");
    expect(sent[0].body.api_key).toBe("phc_test");
    const [first, second] = sent[0].body.batch;
    expect(first.event).toBe("studio_launched");
    expect(first.properties).toMatchObject({
      destination: "onboarding",
      surface: "studio",
      studio_device_id: analytics.analyticsDeviceId(),
      $process_person_profile: false,
    });
    expect(first.properties.distinct_id).toBe(second.properties.distinct_id);
  });

  const signedIn = async () => {
    const electron = await import("electron");
    return vi
      .spyOn(electron.session.defaultSession.cookies, "get")
      .mockResolvedValue([{ name: "connect.sid", value: "abc" }]);
  };

  it("ships shell logs to the cloud's collector as the signed-in user", async () => {
    const { analytics, sent } = await load(on);
    await signedIn();
    analytics.setupAnalytics();
    const { logShell } = await import("../src/main/shell/log");
    logShell("error", "[test] it broke");
    logShell("debug", "[test] noise");
    await analytics.flushAnalytics();

    const logs = sent.find((s) => s.url.endsWith("/otlp/v1/logs"))!;
    expect(logs.url).toBe("https://theopenpresenter.com/otlp/v1/logs");
    expect(logs.headers).toMatchObject({
      Cookie: "connect.sid=abc",
      "x-top-csrf-protection": "1",
    });
    const resource = logs.body.resourceLogs[0].resource.attributes;
    expect(resource).toContainEqual({
      key: "service.name",
      value: { stringValue: "theopenpresenter-studio" },
    });
    const records = logs.body.resourceLogs[0].scopeLogs[0].logRecords;
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      severityText: "ERROR",
      body: { stringValue: "[test] it broke" },
    });
  });

  it("drops logs while nobody is signed in to the cloud", async () => {
    const { analytics, sent } = await load(on);
    analytics.captureRuntimeLog("before sign-in");
    await analytics.flushAnalytics();
    expect(sent).toHaveLength(0);

    await signedIn();
    analytics.captureRuntimeLog("after sign-in");
    await analytics.flushAnalytics();
    const records = sent[0].body.resourceLogs[0].scopeLogs[0].logRecords;
    expect(records.map((r: any) => r.body.stringValue)).toEqual(["after sign-in"]);
  });

  it("sends logs without a PostHog key", async () => {
    const { analytics, sent } = await load({
      TOP_ANALYTICS_DEV: "1",
      TOP_ANALYTICS_KEY: undefined,
    });
    await signedIn();
    analytics.captureRuntimeLog("hello");
    await analytics.flushAnalytics();
    expect(sent.map((s) => s.url)).toEqual([
      "https://theopenpresenter.com/otlp/v1/logs",
    ]);
  });

  it("keeps events for the next try while offline", async () => {
    const { analytics, sent } = await load(on);
    const electron = await import("electron");
    vi.mocked(electron.net.fetch).mockRejectedValueOnce(new Error("offline"));
    analytics.captureEvent("studio_launched");
    await analytics.flushAnalytics();
    expect(sent).toHaveLength(0);
    await analytics.flushAnalytics();
    expect(sent[0].body.batch[0].event).toBe("studio_launched");
  });

  it("stays off for self-hosted servers", async () => {
    const { analytics, store } = await load(on);
    store.updateSettings({ mode: "selfhosted" });
    expect(analytics.analyticsEnabled()).toBe(false);
    expect(analytics.analyticsConfig().key).toBe("");
  });

  it("reports exceptions in PostHog's error format", async () => {
    const { analytics, sent } = await load(on);
    analytics.captureException(new TypeError("bad"), { kind: "uncaught" });
    await analytics.flushAnalytics();
    const event = sent[0].body.batch[0];
    expect(event.event).toBe("$exception");
    expect(event.properties.$exception_list[0]).toMatchObject({
      type: "TypeError",
      value: "bad",
    });
  });

  it("identifies with the cloud user id, then starts afresh on sign-out", async () => {
    const { analytics, sent } = await load(on);
    const electron = await import("electron");
    const cookies = vi
      .spyOn(electron.session.defaultSession.cookies, "get")
      .mockResolvedValue([{ name: "connect.sid", value: "s" }]);
    vi.mocked(electron.net.fetch).mockImplementationOnce((async () => ({
      ok: true,
      json: async () => ({ data: { currentUser: { id: "user-1" } } }),
    })) as never);
    const anonymous = analytics.analyticsConfig().distinctId;

    await analytics.refreshAnalyticsIdentity();
    expect(analytics.analyticsConfig()).toMatchObject({
      distinctId: "user-1",
      userId: "user-1",
    });
    await analytics.flushAnalytics();
    const identify = sent[0].body.batch[0];
    expect(identify.event).toBe("$identify");
    expect(identify.properties).toMatchObject({
      distinct_id: "user-1",
      $anon_distinct_id: anonymous,
      $process_person_profile: true,
    });

    cookies.mockResolvedValue([]);
    await analytics.refreshAnalyticsIdentity();
    const after = analytics.analyticsConfig();
    expect(after.userId).toBeNull();
    expect(after.distinctId).not.toBe(anonymous);
  });

  it("strips terminal colours from log lines", async () => {
    const { analytics, sent } = await load(on);
    await signedIn();
    analytics.captureRuntimeLog("\u001b[32m INFO\u001b[0m ready");
    await analytics.flushAnalytics();
    const records = sent[0].body.resourceLogs[0].scopeLogs[0].logRecords;
    expect(records[0].body.stringValue).toBe(" INFO ready");
  });
});
