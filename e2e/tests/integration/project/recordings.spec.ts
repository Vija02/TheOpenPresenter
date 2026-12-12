import { type Page } from "@playwright/test";

import { expect, test } from "../../../fixtures/projectFixture";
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

const activity = (page: Page, label: string) =>
  page.locator("[data-index]", { hasText: label });

test.describe("Recordings", () => {
  test.beforeEach(async ({ e2eCommand, page }) => {
    await e2eCommand.serverCommand("clearOrganizationBySlug", {
      slug: ORG_SLUG,
    });
    await e2eCommand.serverCommand("clearUserByUsername", {
      username: USERNAME,
    });
    await page.setViewportSize({ width: 1400, height: 900 });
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

    // The latest recording opens by itself
    await expect(
      page.getByRole("button", { name: new RegExp(PROJECT_NAME) }),
    ).toBeVisible();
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

    // Shift ← goes back a change
    await page.locator("body").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("Shift+ArrowLeft");
    await expect(blackOverlay).toBeVisible();
  });

  test("plays to the end and links to a moment", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand);
    await recordBlackScreen(page);

    await page.goto(`/o/${ORG_SLUG}/recordings`);
    await expect(activity(page, "Back to the scene")).toBeVisible();

    await page.getByTitle(/^Play/).click();
    await expect(page.getByTitle(/^Pause/)).toBeVisible();
    // Short session: plays through and stops by itself
    await expect(page.getByTitle(/^Play/)).toBeVisible({ timeout: 15_000 });
    await expect(activity(page, "Back to the scene")).toHaveClass(/bg-blue-50/);

    // The URL picks the recording, so a reload opens the same one
    expect(page.url()).toMatch(/recording=[0-9a-f-]{36}/);
    await page.reload();
    await expect(activity(page, "Black screen")).toBeVisible();
  });

  test("switches which screen is shown", async ({ page, e2eCommand }) => {
    await login(e2eCommand);
    await recordBlackScreen(page);

    await page.goto(`/o/${ORG_SLUG}/recordings`);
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
    await activity(page, "Back to the scene").click();
    // The confidence monitor shows what's coming next
    await expect(
      page
        .frameLocator('iframe[title="Replay"]')
        .locator(".lay--text-content", { hasText: "Next line marker" })
        .first(),
    ).toBeVisible();
  });

  test("is only there with experimental features on", async ({
    page,
    e2eCommand,
  }) => {
    await login(e2eCommand, false);
    await page.goto(`/o/${ORG_SLUG}`);
    await expect(page.getByRole("link", { name: "Projects" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Recordings" })).toHaveCount(0);

    await page.goto(`/o/${ORG_SLUG}/recordings`);
    await expect(
      page.getByText("Recordings are an experimental feature"),
    ).toBeVisible();
  });
});
