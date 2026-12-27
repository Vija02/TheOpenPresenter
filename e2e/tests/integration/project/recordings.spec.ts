import { type Page } from "@playwright/test";

import { expect, test } from "../../../fixtures/projectFixture";
import { holdSound } from "../../../helpers/holdSound";
import { WORKER_TAG } from "../../../helpers/workerData";

/**
 * Projects are recorded as they're used, and the organization's Recordings
 * page plays them back. Needs PROJECT_RECORDING_ENABLED on the server.
 */

const ORG_SLUG = `testorg-recordings-${WORKER_TAG}`;
const ORG_NAME = `TestOrg Recordings ${WORKER_TAG}`;
const USERNAME = `testuser_recordings_${WORKER_TAG}`;
const PROJECT_NAME = "Recorded Service";
const PROJECT_SLUG = "recorded-service";

const SONG = `[Verse 1]
Live line marker

[Chorus]
Next line marker`;

const login = (e2eCommand: any, experimentalFeatures = true) => {
  const songId = `song_${Math.random().toString(36).slice(2, 14)}`;
  return e2eCommand.login({
    username: USERNAME,
    orgs: [
      {
        name: ORG_NAME,
        slug: ORG_SLUG,
        owner: true,
        experimentalFeatures,
        projects: [
          {
            name: PROJECT_NAME,
            slug: PROJECT_SLUG,
            scenes: [
              {
                pluginName: "lyrics-presenter",
                name: "Worship",
                pluginData: {
                  songs: [
                    {
                      id: songId,
                      title: "Recorded Song",
                      content: SONG,
                      setting: {
                        displayType: "sections" as const,
                        sectionOrder: null,
                      },
                      looks: {},
                      _imported: true,
                    },
                  ],
                  looks: {},
                },
                rendererPluginData: { songId, currentIndex: 0 },
                activate: true,
              },
            ],
          },
        ],
      },
    ],
  });
};

/** The ● in the remote's footer opens Recording, where Record and Stop are */
const pressInRecording = async (page: Page, name: "Record" | "Stop") => {
  await page
    .getByRole("button", { name: /^Record(ing)?$/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: "Recording" });
  await dialog.getByRole("button", { name, exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
};

/** Recorded with Record: black screen on, then off again, in the remote */
const recordBlackScreen = async (page: Page) => {
  await page.goto(`/app/${ORG_SLUG}/${PROJECT_SLUG}`);
  const black = page.getByRole("button", { name: "Black", exact: true });
  await expect(black).toBeVisible();
  await pressInRecording(page, "Record");
  // Apart, so each lands in its own recorded change
  await page.waitForTimeout(1500);
  await black.click();
  await page.waitForTimeout(1500);
  await black.click();
  // Changes are written about every half second
  await page.waitForTimeout(1500);
  await pressInRecording(page, "Stop");
};

const openRecording = async (page: Page) => {
  await page.goto(`/o/${ORG_SLUG}/recordings`);
  await page.getByRole("link", { name: new RegExp(PROJECT_NAME) }).click();
  await expect(page).toHaveURL(/\/recordings\/[0-9a-f-]{36}/);
};

const showActivity = (page: Page) =>
  page.getByRole("tab", { name: "All activity" }).click();

const showChannels = (page: Page) => page.getByTitle("Show channels").click();

const activity = (page: Page, label: string) =>
  page.locator("[data-index]", { hasText: label });

const showOneRecording = (page: Page) =>
  page.route("**/projectRecording/organizationSessions**", (route) =>
    route.fulfill({
      json: {
        sessions: [
          {
            id: "recording-1",
            projectId: "project-1",
            projectName: PROJECT_NAME,
            projectSlug: PROJECT_SLUG,
            startedAt: "2026-01-04T10:00:00Z",
            endedAt: "2026-01-04T11:00:00Z",
            inProgress: false,
            changes: 1,
            authors: [USERNAME],
          },
        ],
      },
    }),
  );

test.describe("Recordings", () => {
  test.beforeEach(async ({ e2eCommand, page }) => {
    await e2eCommand.serverCommand("clearOrganizationBySlug", {
      slug: ORG_SLUG,
    });
    await e2eCommand.serverCommand("clearUserByUsername", {
      username: USERNAME,
    });
    await page.setViewportSize({ width: 1400, height: 900 });
    await holdSound(page);
  });

  test("replays what was on screen at each moment", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand);
    await recordBlackScreen(page);

    await page.goto(`/o/${ORG_SLUG}`);
    await page.getByRole("link", { name: "Recordings" }).click();
    await expect(page).toHaveURL(/\/recordings/);

    await page.getByRole("link", { name: new RegExp(PROJECT_NAME) }).click();

    // What was on screen comes first; each change is a click away
    const moment = page.locator("[data-index]", { hasText: "Recorded Song" });
    await expect(moment).toHaveAttribute("aria-current", "true");
    await expect(activity(page, "Black screen")).toHaveCount(0);
    await showActivity(page);
    await expect(activity(page, "Black screen")).toBeVisible();
    await expect(activity(page, "Back to the scene")).toBeVisible();
    await expect(activity(page, "Black screen")).toContainText(USERNAME);

    const replay = page.frameLocator('iframe[title="Replay"]');
    const blackOverlay = replay.locator(".bg-black.z-\\[999\\]");
    await expect(
      replay
        .locator(".lay--text-content", { hasText: "Live line marker" })
        .first(),
    ).toBeVisible();

    await activity(page, "Black screen").click();
    await expect(blackOverlay).toBeVisible();

    await activity(page, "Back to the scene").click();
    await expect(blackOverlay).toHaveCount(0);

    // Shift ← goes back to the start of the moment
    await page.keyboard.press("Shift+ArrowLeft");
    await expect(page.getByText(/^00:00 \/ /)).toBeVisible();

    // On the tabs, the arrows only move between them
    await page.getByRole("tab", { name: "Moments" }).click();
    await page.keyboard.press("ArrowRight");
    await expect(
      page.getByRole("tab", { name: "All activity" }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText(/^00:00 \/ /)).toBeVisible();
  });

  test("plays to the end and links to a moment", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand);
    await recordBlackScreen(page);

    await openRecording(page);
    await showActivity(page);
    await expect(activity(page, "Back to the scene")).toBeVisible();

    await page.getByTitle(/^Play/).click();
    await expect(page.getByTitle(/^Pause/)).toBeVisible();
    // Short session: plays through and stops by itself
    await expect(page.getByTitle(/^Play/)).toBeVisible({ timeout: 15_000 });
    await expect(activity(page, "Back to the scene")).toHaveClass(/bg-blue-50/);

    await page.reload();
    await showActivity(page);
    await expect(activity(page, "Black screen")).toBeVisible();
  });

  test("shares a link that opens at a chosen moment", async ({
    page,
    e2eCommand,
  }) => {
    await page.addInitScript(() => {
      navigator.clipboard.writeText = async (text: string) => {
        (window as unknown as { copied: string }).copied = text;
      };
    });
    await login(e2eCommand);
    await recordBlackScreen(page);

    await openRecording(page);
    await page.getByRole("button", { name: "Share" }).click();
    const panel = page.getByRole("dialog", { name: "Share" });
    const field = panel.getByLabel("Start time");
    const link = panel.getByLabel("Link");
    const copy = panel.getByRole("button", { name: "Copy" });

    await expect(field).toHaveValue("00:00");
    // Past the end, there's nothing to share
    await field.fill("59:00");
    await expect(panel).toContainText("Pick a time up to");
    await expect(copy).toBeDisabled();

    // Unticked, it opens from the start
    await panel.getByRole("checkbox").click();
    await expect(link).not.toHaveValue(/[?&]t=/);
    await panel.getByRole("checkbox").click();

    await field.fill("0:02");
    await expect(link).toHaveValue(/recordings\/[0-9a-f-]{36}\?t=\d+/);

    await copy.click();
    await expect(panel.getByRole("button", { name: "Copied" })).toBeVisible();
    const copied = await page.evaluate(
      () => (window as unknown as { copied: string }).copied,
    );
    expect(copied).toBe(await link.inputValue());

    await page.goto(copied);
    await expect(page.getByText(/^00:02 \/ /)).toBeVisible();

    // As links were before each recording had its own page
    const old = copied.replace(
      /recordings\/([0-9a-f-]+)\?/,
      "recordings?recording=$1&",
    );
    expect(old).not.toBe(copied);
    await page.goto(old);
    await expect(page).toHaveURL(copied);
    await expect(page.getByText(/^00:02 \/ /)).toBeVisible();
  });

  test("leaves the site's navigation out in the phone app", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand);
    await recordBlackScreen(page);

    await page.addInitScript(() => {
      const userAgent = `${navigator.userAgent} TheOpenPresenterMobile/1.2.0`;
      Object.defineProperty(navigator, "userAgent", { get: () => userAgent });
    });
    await page.setViewportSize({ width: 390, height: 760 });
    await page.goto(`/o/${ORG_SLUG}/recordings`);
    const recording = page.getByRole("link", {
      name: new RegExp(PROJECT_NAME),
    });
    await expect(recording).toBeVisible();
    await expect(page.getByTestId("header-logout-button")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Recordings" })).toHaveCount(
      1,
    );

    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/organizationSessions**", async (route) => {
      await held;
      await route.continue();
    });
    await recording.click();
    const back = page.getByRole("link", { name: "All recordings" });
    await expect(back).toBeVisible();
    await expect(page.getByTestId("header-login-button")).toHaveCount(0);
    const loadingBar = await page.locator("header").boundingBox();
    release();
    await expect(page.getByTitle(/^(Play|Pause)$/)).toBeEnabled();
    expect(await page.locator("header").boundingBox()).toEqual(loadingBar);
    await back.click();
    await expect(recording).toBeVisible();
  });

  test("switches which screen is shown", async ({ page, e2eCommand }) => {
    await login(e2eCommand);
    await recordBlackScreen(page);

    await openRecording(page);
    const output = page.getByTitle("Which screen to watch");
    await expect(output).toBeVisible();
    await expect(output.locator("option")).toHaveText([
      "Main",
      "Confidence monitor",
    ]);

    await output.selectOption({ label: "Confidence monitor" });
    // Outputs other than Main are keyed by their org output's id
    await expect(page).toHaveURL(/output=[0-9a-f-]{36}/);
    // The org's outputs reach a new project in its first recorded change
    await showActivity(page);
    await activity(page, "Back to the scene").click();
    // The confidence monitor shows what's coming next
    await expect(
      page
        .frameLocator('iframe[title="Replay"]')
        .locator(".lay--text-content", { hasText: "Next line marker" })
        .first(),
    ).toBeVisible();
  });

  test("swaps a camera with the slides without reloading them", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand);
    await recordBlackScreen(page);
    // A camera whose video hasn't uploaded yet
    await page.route("**/graphql**", async (route) => {
      const request = route.request();
      if (
        !(request.url() + (request.postData() ?? "")).includes(
          "RecordingCameras",
        )
      ) {
        return route.continue();
      }
      const response = await route.fetch();
      const json = await response.json();
      json.data.captureTake.captureTracksByTakeId.nodes.push({
        __typename: "CaptureTrack",
        id: "track",
        sourceId: "camera",
        startedAt: new Date().toISOString(),
        endedAt: null,
        durationMs: null,
        pieceCount: 1,
        channels: null,
        label: null,
        groupId: null,
        sampleRate: null,
        frameCount: null,
        source: {
          __typename: "CaptureSource",
          id: "camera",
          label: "Front",
          kind: "camera",
        },
        captureTrackVersionsByTrackId: {
          __typename: "CaptureTrackVersionsConnection",
          nodes: [],
        },
      });
      await route.fulfill({ response, json });
    });
    await openRecording(page);
    await expect(page.getByText(/^00:00 \/ /)).toBeVisible();
    const main = page.locator('[data-view="main"]');
    // Nothing to see from the camera yet, so the slides are big
    await expect(main.locator("iframe")).toBeVisible();

    // A reload would lose this
    const slides = main.locator("iframe").contentFrame().locator("html");
    await slides.evaluate(() => ((window as any).__kept = true));
    await page.getByTitle("Show Front big").click();
    await expect(main).toContainText("once this camera has uploaded it");
    await page.getByTitle("Show Slides big").click();
    await expect(main.locator("iframe")).toBeVisible();
    expect(await slides.evaluate(() => (window as any).__kept)).toBe(true);
  });

  test("says so when the replay can't load", async ({ page, e2eCommand }) => {
    await login(e2eCommand);
    await recordBlackScreen(page);
    await page.route("**/projectRecording/window**", (route) =>
      route.fulfill({ status: 500 }),
    );
    await openRecording(page);
    await expect(page.getByRole("alert")).toContainText(
      "Couldn't load the recording",
    );
    await expect(page.getByText("Loading…")).toHaveCount(0);
  });

  test("copies the link without a clipboard, as over plain http", async ({
    page,
    e2eCommand,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { value: undefined });
      document.addEventListener("copy", () => {
        (window as any).__copied = document.activeElement
          ? (document.activeElement as HTMLInputElement).value
          : null;
      });
    });
    await login(e2eCommand);
    await recordBlackScreen(page);
    await openRecording(page);
    await page.getByRole("button", { name: "Share" }).click();
    const link = await page.getByLabel("Link").inputValue();
    await page.getByRole("button", { name: "Copy", exact: true }).click();
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
    expect(await page.evaluate(() => (window as any).__copied)).toBe(link);
  });

  test("is set up from the dashboard, without experimental features", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand, false);
    // The gift is only there until February 2027
    await page.clock.setFixedTime(new Date("2027-01-10T12:00:00Z"));
    await page.goto(`/o/${ORG_SLUG}`);
    await page
      .getByTestId("recording-prompt")
      .getByRole("button", { name: "Tell me more" })
      .click();
    const dialog = page.getByTestId("recording-setup");
    await dialog.getByRole("button", { name: "Show me how" }).click();
    await expect(dialog.getByText("Set up recording")).toBeVisible();
    await dialog
      .getByRole("button", { name: "Set up automatic recording" })
      .click();
    await dialog.getByRole("button", { name: "Next" }).click();
    await expect(
      dialog.getByText("Want us to create each service for you?"),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Next" }).click();
    await expect(dialog.getByText("Automatic recording is on")).toBeVisible();
    await expect(dialog.getByText("Sunday Morning")).toBeVisible();
    await dialog.getByRole("button", { name: "Got it" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId("recording-prompt")).toHaveCount(0);

    await page.getByRole("link", { name: "Recordings" }).click();
    await page
      .getByRole("button", { name: "Change automatic recording" })
      .click();
    await expect(
      dialog.getByRole("checkbox", { name: "Sunday Morning" }),
    ).toBeChecked();
  });

  test("opens as a gift from the announcement email", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand, false);
    // The gift is only there until February 2027
    await page.clock.setFixedTime(new Date("2027-01-10T12:00:00Z"));
    await page.goto("/o?to=recordings&setup=gift");
    await expect(page).toHaveURL(
      new RegExp(`/o/${ORG_SLUG}/recordings\\?setup=gift`),
    );
    const dialog = page.getByTestId("recording-setup");
    await dialog.getByRole("button", { name: "Show me how" }).click();
    await expect(dialog.getByText("Set up recording")).toBeVisible();

    await page.goto("/o?to=settings/categories");
    await expect(page).toHaveURL(
      new RegExp(`/o/${ORG_SLUG}/settings/categories$`),
    );
    await page.goto("/o?to=nothing-here");
    await expect(page).toHaveURL(new RegExp(`/o/${ORG_SLUG}$`));

    await page.context().clearCookies();
    await page.goto("/o?to=recordings&setup=gift");
    await expect(page).toHaveURL(/\/login\?next=/);
    expect(new URL(page.url()).searchParams.get("next")).toBe(
      "/o?to=recordings&setup=gift",
    );
  });

  test("is set up from the empty recordings page", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand, false);
    await page.goto(`/o/${ORG_SLUG}/recordings`);
    const empty = page.getByTestId("recordings-empty");
    await expect(empty.getByText("Screens")).toBeVisible();
    await expect(empty.getByText("Cameras", { exact: true })).toBeVisible();
    await expect(
      empty.getByText("turn on experimental features in"),
    ).toBeVisible();
    await empty
      .getByRole("button", { name: "Set up automatic recording" })
      .click();
    await expect(page.getByTestId("recording-setup")).toBeVisible();
  });

  test("adds past recordings that are picked", async ({ page, e2eCommand }) => {
    await login(e2eCommand, false);
    const past = (id: string, projectName: string) => ({
      id,
      projectName,
      startedAt: "2026-12-06T10:00:00Z",
      endedAt: "2026-12-06T11:00:00Z",
    });
    let sent: any = null;
    await page.route("**/projectRecording/pastSessions**", (route) => {
      if (route.request().method() === "POST") {
        sent = route.request().postDataJSON();
        return route.fulfill({ json: { added: 1 } });
      }
      return route.fulfill({
        json: {
          sessions: sent ? [] : [past("p1", "Sunday"), past("p2", "Rehearsal")],
        },
      });
    });
    await page.goto(`/o/${ORG_SLUG}/recordings`);
    const banner = page.getByTestId("past-recordings-banner");
    await expect(banner.getByText("2 past recordings found")).toBeVisible();
    await banner.getByRole("button", { name: "Show me" }).click();

    const dialog = page.getByRole("dialog", { name: "Past recordings" });
    await expect(
      dialog.getByRole("button", { name: "Add 2 recordings" }),
    ).toBeVisible();
    await dialog.getByRole("checkbox", { name: /Rehearsal/ }).click();
    await dialog.getByRole("button", { name: "Add recording" }).click();

    await expect(page.getByText("Recording added")).toBeVisible();
    await expect(dialog).toHaveCount(0);
    expect(sent).toEqual({ ids: ["p1"] });
    await expect(banner).toHaveCount(0);
  });

  test("hides past recordings nobody wants", async ({ page, e2eCommand }) => {
    await login(e2eCommand, false);
    await showOneRecording(page);
    let sent: any = null;
    await page.route("**/projectRecording/pastSessions?**", (route) =>
      route.fulfill({
        json: {
          sessions: sent
            ? []
            : [
                {
                  id: "p1",
                  projectName: "Rehearsal",
                  startedAt: "2026-12-06T10:00:00Z",
                  endedAt: "2026-12-06T11:00:00Z",
                },
              ],
        },
      }),
    );
    await page.route("**/projectRecording/pastSessions/dismiss**", (route) => {
      sent = route.request().postDataJSON();
      return route.fulfill({ json: {} });
    });
    await page.goto(`/o/${ORG_SLUG}/recordings`);
    const button = page.getByRole("button", { name: "1 past recording found" });
    await button.click();
    await page
      .getByRole("button", { name: "Don't show Rehearsal again" })
      .click();

    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(button).toHaveCount(0);
    expect(sent).toEqual({ ids: ["p1"] });
  });

  test("explains how to record next to the list", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand, false);
    await showOneRecording(page);
    await page.goto(`/o/${ORG_SLUG}/recordings`);
    await expect(page.getByText(PROJECT_NAME)).toBeVisible();

    await page.getByTestId("recordings-help").click();
    const help = page.getByTestId("recordings-help-panel");
    await expect(help.getByText("How do I record?")).toBeVisible();
    await expect(help.getByRole("img")).toHaveCount(2);
    await help.getByRole("button", { name: "Close" }).click();
    await expect(help).toHaveCount(0);

    await page
      .getByRole("button", { name: "Automatic recording settings" })
      .click();
    await expect(page.getByTestId("recording-setup")).toBeVisible();
  });

  test("lists a recording as soon as it's stopped", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand, false);
    await page.goto(`/app/${ORG_SLUG}/${PROJECT_SLUG}`);
    await page
      .getByRole("button", { name: "Record", exact: true })
      .first()
      .click();
    const dialog = page.getByRole("dialog", { name: "Recording" });
    const none = dialog.getByText("Nothing recorded in this project yet.");
    await expect(none).toBeVisible();
    await dialog.getByRole("button", { name: "Record", exact: true }).click();
    await dialog.getByRole("button", { name: "Stop", exact: true }).click();
    await expect(none).toHaveCount(0);
    await expect(dialog.getByRole("link", { name: "Watch" })).toHaveCount(1);
  });

  test("hides cameras and audio without experimental features", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand, false);
    await page.goto(`/app/${ORG_SLUG}/${PROJECT_SLUG}`);
    await page
      .getByRole("button", { name: "Record", exact: true })
      .first()
      .click();
    const dialog = page.getByRole("dialog", { name: "Recording" });
    await expect(dialog.getByText("Not recording")).toBeVisible();
    await expect(dialog.getByText("Inputs")).toHaveCount(0);
  });
});

/** Taps what the page sends to the speakers, to tell which tones are heard */
const listen = (page: Page) =>
  page.addInitScript(() => {
    const Base = window.AudioContext;
    const taps: ((hz: number) => number)[] = [];
    (window as any).__loudness = (hz: number) =>
      Math.max(-Infinity, ...taps.map((tap) => tap(hz)));
    window.AudioContext = class extends Base {
      private tap?: GainNode;
      constructor(options?: AudioContextOptions) {
        super(options);
        const analyser = this.createAnalyser();
        analyser.fftSize = 8192;
        // Or each read only moves part way to what's playing
        analyser.smoothingTimeConstant = 0;
        this.tap = this.createGain();
        this.tap.connect(analyser);
        analyser.connect(super.destination);
        const data = new Float32Array(analyser.frequencyBinCount);
        taps.push((hz) => {
          if (this.state === "closed") return -Infinity;
          analyser.getFloatFrequencyData(data);
          const bin = Math.round((hz / this.sampleRate) * analyser.fftSize);
          return Math.max(...data.slice(bin - 2, bin + 3));
        });
      }
      get destination() {
        return (this.tap ?? super.destination) as AudioDestinationNode;
      }
    };
  });

/** In dB; a tone playing is far above -60, silence far below */
const loudness = (page: Page, hz: number) =>
  page.evaluate((hz) => (window as any).__loudness?.(hz) ?? -Infinity, hz);

const heard = (page: Page, hz: number) =>
  expect
    .poll(() => loudness(page, hz), { timeout: 10_000 })
    .toBeGreaterThan(-60);

const notHeard = (page: Page, hz: number) =>
  expect.poll(() => loudness(page, hz), { timeout: 10_000 }).toBeLessThan(-80);

/** A desk's two channels: a 440 Hz tone in FLAC, and 1250 Hz with an Opus copy */
const seedAudio = async (e2eCommand: any) => {
  const { mediaNames } = await e2eCommand.seedRecordingAudio({
    orgSlug: ORG_SLUG,
    projectSlug: PROJECT_SLUG,
    deviceLabel: "Desk",
    sampleRate: 8000,
    durationMs: 30_000,
    earlierMs: 20_000,
    tracks: [
      { channels: [1], label: "Pulpit", flacPath: "dummyFiles/tone440.flac" },
      {
        channels: [2],
        label: "Band",
        flacPath: "dummyFiles/tone1250.flac",
        opusPath: "dummyFiles/tone1250.webm",
      },
    ],
  });
  return mediaNames as Record<string, string>;
};

test.describe("Recording audio", () => {
  test.beforeEach(async ({ e2eCommand, page }) => {
    await e2eCommand.serverCommand("clearOrganizationBySlug", {
      slug: ORG_SLUG,
    });
    await e2eCommand.serverCommand("clearUserByUsername", {
      username: USERNAME,
    });
    await page.setViewportSize({ width: 1400, height: 900 });
    await holdSound(page);
    await listen(page);
  });

  test("plays the channels that are on, in tune at any speed", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand);
    await recordBlackScreen(page);
    await seedAudio(e2eCommand);

    await openRecording(page);
    await showChannels(page);
    await expect(page.getByText("Pulpit")).toBeVisible();
    await expect(page.getByText("Band")).toBeVisible();

    await page.getByTitle(/^Play/).click();
    await heard(page, 440);
    await heard(page, 1250);

    await page.getByRole("switch", { name: "Play Band" }).click();
    await notHeard(page, 1250);
    await heard(page, 440);

    // Brought back to its own pitch, not left at the one its speed gives
    for (const speed of [2, 1.25, 0.25]) {
      await page.getByLabel("Speed").selectOption(String(speed));
      // Past what was already playing, until it starts again at the new speed
      await page.waitForTimeout(2000);
      await heard(page, 440);
      await expect
        .poll(
          async () =>
            (await loudness(page, 440)) - (await loudness(page, 440 * speed)),
        )
        .toBeGreaterThan(30);
    }

    await page.getByTitle(/^Pause/).click();
    await notHeard(page, 440);
  });

  test("solo plays only the soloed channels, even ones switched off", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand);
    await recordBlackScreen(page);
    await seedAudio(e2eCommand);

    await openRecording(page);
    await showChannels(page);
    await expect(page.getByText("Band")).toBeVisible();
    await page.getByRole("switch", { name: "Play Band" }).click();
    await page.getByTitle(/^Play/).click();
    await heard(page, 440);
    await notHeard(page, 1250);

    const soloBand = page.getByRole("button", { name: "Solo Band" });
    const soloPulpit = page.getByRole("button", { name: "Solo Pulpit" });
    await soloBand.click();
    await expect(soloBand).toHaveAttribute("aria-pressed", "true");
    await heard(page, 1250);
    await notHeard(page, 440);

    await soloPulpit.click();
    await heard(page, 440);
    await heard(page, 1250);

    await soloBand.click();
    await notHeard(page, 1250);
    await heard(page, 440);

    // Back to what's switched on
    await soloPulpit.click();
    await heard(page, 440);
    await notHeard(page, 1250);
  });

  test("a saved default mix is what others hear; solo and undo", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand);
    await recordBlackScreen(page);
    await seedAudio(e2eCommand);

    await openRecording(page);
    await showChannels(page);
    await expect(page.getByText("Band")).toBeVisible();
    const mixButton = page.getByRole("button", { name: "Mix", exact: true });
    await expect(mixButton).toContainText("Your mix");

    await page.getByRole("switch", { name: "Play Band" }).click();
    await expect(
      page.getByRole("switch", { name: "Play Band" }),
    ).not.toBeChecked();
    await mixButton.click();
    await page.getByRole("button", { name: "Save as a new mix…" }).click();
    await page.getByLabel("Mix name").fill("Pulpit only");
    // The first one becomes the default
    await expect(page.getByRole("checkbox")).toBeChecked();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(mixButton).toContainText("Pulpit only");
    await mixButton.click();
    const saved = page.getByRole("option", { name: /Pulpit only/ });
    await expect(saved).toContainText("Default");
    await expect(saved).toContainText(/by \S+/);
    await page.keyboard.press("Escape");

    // Someone else, with nothing of their own saved
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await showChannels(page);
    await expect(mixButton).toContainText("Pulpit only");
    await expect(
      page.getByRole("switch", { name: "Play Band" }),
    ).not.toBeChecked();
    await page.getByTitle(/^Play/).click();
    await heard(page, 440);
    await notHeard(page, 1250);

    // Solo plays only that channel, even switched off, and isn't a change
    const soloBand = page.getByRole("button", { name: "Solo Band" });
    await soloBand.click();
    await heard(page, 1250);
    await notHeard(page, 440);
    await expect(mixButton).not.toContainText("Edited");
    await soloBand.click();
    await heard(page, 440);
    await notHeard(page, 1250);

    await page.getByRole("switch", { name: "Play Band" }).click();
    await expect(mixButton).toContainText("Edited");
    await heard(page, 1250);
    await mixButton.click();
    await page.getByRole("button", { name: "Undo my changes" }).click();
    await expect(mixButton).not.toContainText("Edited");
    await notHeard(page, 1250);
  });

  test("saved changes keep playing while the mixes reload", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand);
    await recordBlackScreen(page);
    await seedAudio(e2eCommand);

    await openRecording(page);
    await showChannels(page);
    await expect(page.getByText("Band")).toBeVisible();
    const mixButton = page.getByRole("button", { name: "Mix", exact: true });
    await page.getByRole("switch", { name: "Play Band" }).click();
    await mixButton.click();
    await page.getByRole("button", { name: "Save as a new mix…" }).click();
    await page.getByLabel("Mix name").fill("Pulpit only");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(mixButton).toContainText("Pulpit only");
    await page.keyboard.press("Escape");

    await page.getByTitle(/^Play/).click();
    await heard(page, 440);
    await page.getByRole("switch", { name: "Play Band" }).click();
    await heard(page, 1250);
    // However slowly the list reloads
    await page.route("**/graphql**", async (route) => {
      const request = route.request();
      if (
        (request.url() + (request.postData() ?? "")).includes("RecordingMixes")
      ) {
        await new Promise((done) => setTimeout(done, 2500));
      }
      await route.continue();
    });
    await mixButton.click();
    await page
      .getByRole("button", { name: "Save changes to “Pulpit only”" })
      .click();
    for (let i = 0; i < 10; i++) {
      expect(await loudness(page, 1250)).toBeGreaterThan(-60);
      await page.waitForTimeout(250);
    }
    await expect(mixButton).not.toContainText("Edited", { timeout: 10_000 });
    await heard(page, 1250);
  });

  test("changes made while a mix saves are kept, and none are left over", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand);
    await recordBlackScreen(page);
    await seedAudio(e2eCommand);

    await openRecording(page);
    await showChannels(page);
    await expect(page.getByText("Band")).toBeVisible();
    const mixButton = page.getByRole("button", { name: "Mix", exact: true });
    const pulpit = page.getByRole("switch", { name: "Play Pulpit" });
    const band = page.getByRole("switch", { name: "Play Band" });
    const edits = () =>
      page.evaluate(
        () =>
          Object.values(
            JSON.parse(localStorage.getItem("top-recording-mix")!).state.takes,
          ) as { edits: object }[],
      );
    await mixButton.click();
    await page.getByRole("button", { name: "Save as a new mix…" }).click();
    await page.getByLabel("Mix name").fill("Everyone");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(mixButton).toContainText("Everyone");

    await band.click();
    await expect(mixButton).toContainText("Edited");
    await band.click();
    await expect(mixButton).not.toContainText("Edited");
    await expect
      .poll(async () => (await edits()).flatMap((t) => Object.keys(t.edits)))
      .toEqual([]);

    await band.click();
    await page.route("**/graphql**", async (route) => {
      const request = route.request();
      if (
        (request.url() + (request.postData() ?? "")).includes("RecordingMixes")
      ) {
        await new Promise((done) => setTimeout(done, 1500));
      }
      await route.continue();
    });
    await mixButton.click();
    const reloaded = page.waitForResponse((response) =>
      (response.url() + (response.request().postData() ?? "")).includes(
        "RecordingMixes",
      ),
    );
    await page
      .getByRole("button", { name: "Save changes to “Everyone”" })
      .click();
    // Not through the open menu, which a click outside would close
    await pulpit.evaluate((el: HTMLElement) => el.click());
    await reloaded;
    await expect(page.getByRole("option", { name: /Everyone/ })).toHaveCount(0);
    await expect(pulpit).not.toBeChecked();
    await expect(band).not.toBeChecked();
    await expect(mixButton).toContainText("Edited");
  });

  test("scrolling the channels by touch doesn't seek, a tap does", async ({
    page,
    e2eCommand,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "Touch is sent through Chromium");
    await login(e2eCommand);
    await recordBlackScreen(page);
    await seedAudio(e2eCommand);
    await openRecording(page);
    await page.setViewportSize({ width: 1100, height: 640 });
    await showChannels(page);
    await expect(page.getByText(/^00:00 \/ /)).toBeVisible();

    const lane = (await page.locator("[data-lane]").nth(1).boundingBox())!;
    const x = lane.x + lane.width / 2;
    let y = lane.y + lane.height / 2;
    const client = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd") =>
      client.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y }],
      });
    await touch("touchStart");
    for (let i = 0; i < 10; i++) {
      y -= 6;
      await touch("touchMove");
    }
    await touch("touchEnd");
    await page.waitForTimeout(500);
    await expect(page.getByText(/^00:00 \/ /)).toBeVisible();

    const now = (await page.locator("[data-lane]").nth(1).boundingBox())!;
    y = now.y + now.height / 2;
    await touch("touchStart");
    await touch("touchEnd");
    await expect(page.getByText(/^00:1\d \/ /)).toBeVisible();
  });

  test("has a player of its own on phones", async ({ page, e2eCommand }) => {
    await login(e2eCommand);
    await recordBlackScreen(page);
    await seedAudio(e2eCommand);
    await page.setViewportSize({ width: 393, height: 852 });
    await openRecording(page);
    const play = page.getByRole("button", { name: "Play", exact: true });
    await expect(play).toBeEnabled();
    const button = (await play.boundingBox())!;
    expect(button.x + button.width / 2).toBeCloseTo(393 / 2, 0);
    const main = (await page.locator('[data-view="main"]').boundingBox())!;
    expect([main.x, main.width]).toEqual([0, 393]);

    // Halfway through 25 seconds
    const scrubber = page.getByRole("slider", { name: "Position" });
    await scrubber.click();
    await expect(scrubber).toHaveAttribute("aria-valuetext", /^00:1[23]$/);
    await page.getByRole("button", { name: "Back 10 seconds" }).click();
    await expect(scrubber).toHaveAttribute("aria-valuetext", /^00:0[23]$/);

    await page.getByRole("button", { name: "Share" }).click();
    const sheet = page.getByRole("dialog", { name: "Share" });
    await expect(sheet).toBeInViewport({ ratio: 1 });
    await expect
      .poll(async () => {
        const box = (await sheet.boundingBox())!;
        return [box.x, box.width, box.y + box.height];
      })
      .toEqual([0, 393, 852]);
    await sheet.getByRole("button", { name: "Copy link" }).click();
    await expect(sheet.getByRole("button", { name: "Copied" })).toBeVisible();
    await sheet.getByRole("button", { name: "Close" }).click();
    await expect(sheet).toHaveCount(0);

    await page.getByRole("tab", { name: "Audio" }).click();
    await page.getByRole("switch", { name: "Play Band" }).click();
    await play.click();
    await heard(page, 440);
    await notHeard(page, 1250);
  });

  test("lists channels still uploading, and keeps them when a refresh fails", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand);
    await recordBlackScreen(page);
    await seedAudio(e2eCommand);
    await page.setViewportSize({ width: 393, height: 852 });
    // Refreshes every second, not every 30
    await page.addInitScript(() => {
      const original = window.setInterval;
      window.setInterval = ((fn: () => void, ms?: number, ...args: []) =>
        original(fn, ms === 30_000 ? 1_000 : ms, ...args)) as any;
    });
    let state: "uploading" | "offline" | "uploaded" = "uploading";
    let failed = 0;
    await page.route("**/graphql", async (route) => {
      if (!route.request().postData()?.includes("captureTracksByTakeId"))
        return route.fallback();
      if (state === "offline") {
        failed++;
        return route.abort();
      }
      const response = await route.fetch();
      const body = await response.json();
      if (state === "uploading")
        for (const track of body.data.captureTake.captureTracksByTakeId.nodes)
          track.captureTrackVersionsByTrackId.nodes = [];
      return route.fulfill({ response, json: body });
    });
    await openRecording(page);
    await page.getByRole("tab", { name: "Audio" }).click();
    const band = page.getByRole("switch", { name: "Play Band" });
    await expect(band).toBeVisible();
    const waiting = page.getByText("Plays once its computer has uploaded it");
    await expect(waiting.first()).toBeVisible();

    state = "offline";
    await expect.poll(() => failed).toBeGreaterThan(1);
    await expect(band).toBeVisible();

    state = "uploaded";
    await expect(waiting).toHaveCount(0);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await heard(page, 440);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("opens at the same place after a refresh", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand);
    await recordBlackScreen(page);
    await seedAudio(e2eCommand);
    await openRecording(page);
    await expect(page.getByText(/^00:00 \/ /)).toBeVisible();
    await page.getByTitle(/^Forward 10/).click();
    await expect(page.getByText(/^00:10 \/ /)).toBeVisible();

    await page.reload();
    await expect(page.getByText(/^00:10 \/ /)).toBeVisible();

    // A link to another time wins
    const url = page.url();
    const from = await page.evaluate(
      () => JSON.parse(sessionStorage.getItem("top-recording-place")!).at,
    );
    await page.goto(`${url}?t=${from - 5_000}`);
    await expect(page.getByText(/^00:05 \/ /)).toBeVisible();
  });

  test("plays by itself when sound is allowed", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand);
    await recordBlackScreen(page);
    await seedAudio(e2eCommand);
    await page.addInitScript(() => {
      (window as any).__allowSound = true;
    });
    await openRecording(page);
    await heard(page, 440);
    await page.reload();
    await heard(page, 440);
    await expect(page.getByTitle(/^Pause/)).toBeVisible();
  });

  test("doesn't play by itself once paused, or from the very end", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand);
    await recordBlackScreen(page);
    await seedAudio(e2eCommand);
    await page.addInitScript(() => {
      (window as any).__allowSound = true;
    });
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    await page.route("**/graphql", async (route) => {
      if (route.request().postData()?.includes("captureTracksByTakeId"))
        await held;
      await route.fallback();
    });
    await openRecording(page);
    await page.getByTitle(/^Play/).click();
    await page.getByTitle(/^Pause/).click();
    answer();
    await expect(page.getByTitle("Show channels")).toBeVisible();
    await page.waitForTimeout(2_000);
    await expect(page.getByTitle(/^Play/)).toBeVisible();

    await page.goto(`${page.url()}?t=${Date.now() + 60_000}`);
    await expect(page.getByText(/^00:(\d\d) \/ 00:\1$/)).toBeVisible();
    await page.waitForTimeout(2_000);
    await expect(page.getByText(/^00:(\d\d) \/ 00:\1$/)).toBeVisible();
  });

  test("shows when the sound is still loading", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand);
    await recordBlackScreen(page);
    const mediaNames = await seedAudio(e2eCommand);
    let arrive = () => {};
    const held = new Promise<void>((resolve) => (arrive = resolve));
    await page.route(`**/media/data/${mediaNames.Pulpit}`, async (route) => {
      await held;
      await route.continue();
    });
    await openRecording(page);
    const spinner = page.getByRole("status", { name: "Loading sound" });
    await page.getByTitle(/^Play/).click();
    await expect(spinner).toBeVisible();
    const sound = page.getByRole("button", { name: "Recording sound" });
    await sound.click();
    await expect(spinner).toHaveCount(0);
    await sound.click();
    await expect(spinner).toBeVisible();
    arrive();
    await heard(page, 440);
    await expect(spinner).toHaveCount(0);
    await page.waitForTimeout(1_500);
    await expect(spinner).toHaveCount(0);
  });

  test("everything stays in reach on low screens", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand);
    await recordBlackScreen(page);
    await seedAudio(e2eCommand);
    await openRecording(page);
    await showChannels(page);
    await showActivity(page);
    const list = activity(page, "Black screen");

    await page.setViewportSize({ width: 1366, height: 560 });
    await expect(page.getByPlaceholder("Search activity")).toBeInViewport();
    await expect(page.getByRole("switch", { name: /Follow/ })).toBeInViewport();
    await expect(list).toBeInViewport();

    // A phone on its side
    await page.setViewportSize({ width: 844, height: 340 });
    await expect(page.getByPlaceholder("Search activity")).toBeInViewport();
    await expect(list).toBeInViewport();
    const main = await page.locator('[data-view="main"]').boundingBox();
    expect(main!.height).toBeGreaterThan(120);
    await page.getByRole("tab", { name: "Audio" }).click();
    await expect(page.getByLabel("Sound from").last()).toBeInViewport();
  });

  test("a channel that won't load goes quiet, and joins again once it does", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand);
    await recordBlackScreen(page);
    const mediaNames = await seedAudio(e2eCommand);

    const band = `**/media/data/${mediaNames.Band}`;
    await page.route(band, (route) => route.fulfill({ status: 503 }));
    await openRecording(page);
    await showChannels(page);
    await expect(page.getByText("Band")).toBeVisible();

    await page.getByTitle(/^Play/).click();
    await heard(page, 440);
    const note = page.getByText("Couldn't load, trying again");
    await expect(note).toBeVisible();
    await notHeard(page, 1250);

    await page.unroute(band);
    await heard(page, 1250);
    await expect(note).toHaveCount(0);
    await heard(page, 440);
  });
});
