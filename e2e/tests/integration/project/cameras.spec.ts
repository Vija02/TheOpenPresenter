import { type Browser, type BrowserContext, type Page } from "@playwright/test";

import { expect, test } from "../../../fixtures/projectFixture";
import { holdSound } from "../../../helpers/holdSound";
import { WORKER_TAG } from "../../../helpers/workerData";

// Saving the video needs the worker running, as it joins the uploaded pieces

const ORG_SLUG = `testorg-cameras-${WORKER_TAG}`;
const ORG_NAME = `TestOrg Cameras ${WORKER_TAG}`;
const USERNAME = `testuser_cameras_${WORKER_TAG}`;
const PROJECT_NAME = "Filmed Service";
const PROJECT_SLUG = "filmed-service";

test.skip(
  ({ browserName }) => browserName !== "chromium",
  "Uses Chromium's fake camera",
);
test.use({
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  },
  permissions: ["camera", "microphone", "clipboard-read", "clipboard-write"],
});

const login = (e2eCommand: any) =>
  e2eCommand.login({
    username: USERNAME,
    orgs: [
      {
        name: ORG_NAME,
        slug: ORG_SLUG,
        owner: true,
        experimentalFeatures: true,
        projects: [{ name: PROJECT_NAME, slug: PROJECT_SLUG }],
      },
    ],
  });

const openRecording = async (page: Page) => {
  await page.goto(`/app/${ORG_SLUG}/${PROJECT_SLUG}`);
  // The ● in the footer
  await page
    .getByRole("button", { name: /^Record(ing)?$/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: "Recording" });
  await expect(dialog).toBeVisible();
  return dialog;
};

/** "This computer" in Connect: the camera page opens in a window */
const useThisComputer = async (page: Page, context: BrowserContext) => {
  const recording = await openRecording(page);
  await recording.getByRole("button", { name: "Camera", exact: true }).click();
  const add = page.getByRole("dialog", { name: "Connect a camera" });
  const [camera] = await Promise.all([
    context.waitForEvent("page"),
    add.getByRole("button", { name: /This computer/ }).click(),
  ]);
  await add.getByRole("button", { name: "Done" }).click();
  return { camera, recording };
};

/** What the camera page says it's doing, under the picture */
const cameraState = (camera: Page) =>
  camera.locator(".camera-pro-info p").first();

/** The camera's name, as the page shows it on the picture */
const cameraName = async (camera: Page) => {
  const tag = camera.locator(".camera-pro-nametag");
  await expect(tag).toBeVisible();
  return (await tag.textContent())!.trim();
};

const cameraRow = (recording: ReturnType<Page["getByRole"]>, name: string) =>
  recording.locator(".rt--capture-take", { hasText: name });

/** The link a phone would scan, from Connect */
const phoneLink = async (
  page: Page,
  recording: ReturnType<Page["getByRole"]>,
) => {
  await recording.getByRole("button", { name: "Camera", exact: true }).click();
  const add = page.getByRole("dialog", { name: "Connect a camera" });
  await add.getByRole("button", { name: "Copy link" }).click();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  await add.getByRole("button", { name: "Done" }).click();
  return link;
};

/** A phone of its own, signed in to nothing, so it can go offline alone */
const joinPhone = async (browser: Browser, link: string) => {
  const phone = await browser.newContext({
    permissions: ["camera", "microphone"],
  });
  const camera = await phone.newPage();
  await camera.goto(link);
  await expect(cameraState(camera)).toHaveText("Ready to record", {
    timeout: 20_000,
  });
  return { phone, camera };
};

const record = async (
  recording: ReturnType<Page["getByRole"]>,
  cameras: Page[],
) => {
  await recording.getByRole("button", { name: "Record", exact: true }).click();
  for (const camera of cameras) {
    await expect(cameraState(camera)).toHaveText("Recording with the project", {
      timeout: 15_000,
    });
  }
};

const openReplay = async (page: Page) => {
  await page.goto(`/o/${ORG_SLUG}/recordings`);
  await page
    .getByRole("link", { name: new RegExp(PROJECT_NAME) })
    .first()
    .click();
};

/** The camera's view in the recording, once its video has uploaded and been joined */
const replayCamera = async (page: Page) => {
  await openReplay(page);
  const view = page.locator("[data-view]", { has: page.locator("video") });
  await expect(view.locator("video")).toBeVisible({ timeout: 90_000 });
  return view;
};

/** How long the camera page says it's been recording */
const recordedSeconds = async (camera: Page) => {
  const [m, s] = (await camera.locator(".camera-pro-time").innerText())
    .trim()
    .split(":")
    .map(Number);
  return m! * 60 + s!;
};

/**
 * Seconds of video in the joined file. Busy test machines starve the fake
 * camera of frames, so this only shows there's video, not how long it ran.
 */
const videoSeconds = (view: ReturnType<Page["locator"]>) =>
  view.locator("video").evaluate(
    (v: HTMLVideoElement) =>
      new Promise<number>((resolve) => {
        if (v.readyState >= 1) resolve(v.duration);
        else
          v.addEventListener("loadedmetadata", () => resolve(v.duration), {
            once: true,
          });
      }),
  );

test.describe("Cameras", () => {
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

  test("records with the project, and the video plays back", async ({
    page,
    context,
    e2eCommand,
  }) => {
    // Recording, uploading and joining the video take a while
    test.setTimeout(150_000);
    await login(e2eCommand);
    const { camera, recording } = await useThisComputer(page, context);

    await expect(cameraState(camera)).toHaveText("Ready to record", {
      timeout: 20_000,
    });
    await expect(camera.locator(".camera-pro-tile video")).toBeVisible();
    await expect(camera.locator(".camera-pro-project")).toHaveText(
      PROJECT_NAME,
    );
    const name = await cameraName(camera);
    await expect(cameraRow(recording, name)).toContainText("Ready");

    await recording
      .getByRole("button", { name: "Record", exact: true })
      .click();
    await expect(cameraState(camera)).toHaveText("Recording with the project", {
      timeout: 15_000,
    });
    await expect(cameraRow(recording, name)).toContainText("Recording", {
      timeout: 15_000,
    });
    // Long enough for a few pieces
    await camera.waitForTimeout(8_000);

    await recording.getByRole("button", { name: "Stop", exact: true }).click();
    await expect(cameraState(camera)).toHaveText("Ready to record", {
      timeout: 15_000,
    });

    // Uploaded and joined: the recording plays the camera's video
    const view = await replayCamera(page);
    await page.getByRole("button", { name: "Play (Space)" }).click();
    await expect
      .poll(
        () =>
          view
            .locator("video")
            .evaluate((v: HTMLVideoElement) => v.currentTime),
        {
          timeout: 15_000,
        },
      )
      .toBeGreaterThan(0);
    // Big once it has a picture
    await expect(view).toHaveAttribute("data-view", "main");
  });

  test("turns off and on from either side", async ({
    page,
    context,
    e2eCommand,
  }) => {
    test.setTimeout(60_000);
    await login(e2eCommand);
    const { camera, recording } = await useThisComputer(page, context);
    await expect(cameraState(camera)).toHaveText("Ready to record", {
      timeout: 20_000,
    });
    const name = await cameraName(camera);
    const toggle = recording.getByRole("switch", {
      name: `Record with ${name}`,
    });
    // Shows up once the project hears of it
    await expect(toggle).toBeChecked({ timeout: 15_000 });

    // Off in the project: the page hears of it and lets go of the camera
    await toggle.click();
    await expect(cameraState(camera)).toHaveText("This camera is off", {
      timeout: 15_000,
    });
    await expect(camera.getByText("Camera off")).toBeVisible();

    // On again from the device
    await camera.getByRole("button", { name: "Turn on" }).click();
    await expect(cameraState(camera)).toHaveText("Ready to record", {
      timeout: 15_000,
    });
    await expect(toggle).toBeChecked({ timeout: 15_000 });

    // Turning off while recording asks first
    await recording
      .getByRole("button", { name: "Record", exact: true })
      .click();
    await expect(cameraState(camera)).toHaveText("Recording with the project", {
      timeout: 15_000,
    });
    const power = camera.getByLabel("Turn off");
    const confirm = camera.getByRole("dialog");
    await power.click();
    await expect(confirm).toContainText("Stop recording here?");
    await confirm.getByRole("button", { name: "Keep recording" }).click();
    await expect(confirm).toHaveCount(0);
    await expect(cameraState(camera)).toHaveText("Recording with the project");

    await power.click();
    await confirm.getByRole("button", { name: "Turn off" }).click();
    await expect(cameraState(camera)).toHaveText("This camera is off", {
      timeout: 15_000,
    });
    await recording.getByRole("button", { name: "Stop", exact: true }).click();
  });

  test("a phone joins with the code, without an account", async ({
    page,
    browser,
    e2eCommand,
  }) => {
    test.setTimeout(60_000);
    await login(e2eCommand);
    const recording = await openRecording(page);
    await recording
      .getByRole("button", { name: "Camera", exact: true })
      .click();
    const add = page.getByRole("dialog", { name: "Connect a camera" });
    await add.getByRole("button", { name: "Copy link" }).click();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toContain("/camera#");
    await add.getByRole("button", { name: "Done" }).click();

    // Another browser, signed in to nothing
    const phone = await browser.newContext({
      permissions: ["camera", "microphone"],
    });
    try {
      const camera = await phone.newPage();
      await camera.goto(link);
      await expect(cameraState(camera)).toHaveText("Ready to record", {
        timeout: 20_000,
      });
      // The code is used up from the address, so a reload opens the camera
      await expect(camera).toHaveURL(/\/camera\?project=/);
      const name = await cameraName(camera);
      await expect(cameraRow(recording, name)).toBeVisible({ timeout: 15_000 });

      await camera.reload();
      await expect(cameraState(camera)).toHaveText("Ready to record", {
        timeout: 20_000,
      });
      await expect(recording.locator(".rt--capture-take")).toHaveCount(1);
    } finally {
      await phone.close();
    }
  });

  test("connects again after being disconnected, when the page opens again", async ({
    page,
    context,
    e2eCommand,
  }) => {
    test.setTimeout(60_000);
    await login(e2eCommand);
    const { camera, recording } = await useThisComputer(page, context);
    await expect(cameraState(camera)).toHaveText("Ready to record", {
      timeout: 20_000,
    });
    const name = await cameraName(camera);

    await recording.getByRole("button", { name: `More for ${name}` }).click();
    await page.getByRole("button", { name: /^Disconnect/ }).click();
    await page
      .getByRole("dialog", { name: /Disconnect/ })
      .getByRole("button", { name: "Disconnect" })
      .click();
    await expect(cameraRow(recording, name)).toHaveCount(0);
    // Open already: it shows it was removed, and waits to be turned on
    await expect(cameraState(camera)).toHaveText(
      "Disconnected from the project",
      {
        timeout: 15_000,
      },
    );

    await camera.reload();
    await expect(cameraState(camera)).toHaveText("Ready to record", {
      timeout: 20_000,
    });
    await expect(cameraRow(recording, name)).toBeVisible({ timeout: 15_000 });
    await expect(recording.locator(".rt--capture-take")).toHaveCount(1);
  });

  test("keeps recording while offline, and uploads all of it after", async ({
    page,
    browser,
    e2eCommand,
  }) => {
    test.setTimeout(180_000);
    await login(e2eCommand);
    const recording = await openRecording(page);
    const { phone, camera } = await joinPhone(
      browser,
      await phoneLink(page, recording),
    );
    try {
      await record(recording, [camera]);
      await camera.waitForTimeout(3_000);

      await phone.setOffline(true);
      // It can't hear the project, so it carries on rather than stop
      await expect(camera.getByText("Can't reach the project")).toBeVisible({
        timeout: 30_000,
      });
      await expect(
        camera.getByText("Recording carries on, and uploads once it's back."),
      ).toBeVisible();
      await expect(cameraState(camera)).toHaveText(
        "Recording with the project",
      );
      await recording
        .getByRole("button", { name: "Stop", exact: true })
        .click();
      await camera.waitForTimeout(3_000);
      // Started 3 s before going offline, so most of this was offline
      expect(await recordedSeconds(camera)).toBeGreaterThanOrEqual(15);

      // Back online, it hears the stop and sends the rest
      await phone.setOffline(false);
      await expect(cameraState(camera)).toHaveText("Ready to record", {
        timeout: 20_000,
      });
      await expect(camera.locator(".camera-pro-info")).toContainText(
        "Everything is uploaded.",
        { timeout: 30_000 },
      );

      const view = await replayCamera(page);
      expect(await videoSeconds(view)).toBeGreaterThan(1);
    } finally {
      await phone.close();
    }
  });

  test("finishes a recording cut off by closing the page", async ({
    page,
    browser,
    e2eCommand,
  }) => {
    test.setTimeout(180_000);
    await login(e2eCommand);
    const recording = await openRecording(page);
    const { phone, camera } = await joinPhone(
      browser,
      await phoneLink(page, recording),
    );
    try {
      await record(recording, [camera]);
      await camera.waitForTimeout(6_000);
      const reopenAt = camera.url();

      // Closed mid-recording: the device still has it, half-written
      await camera.close({ runBeforeUnload: false });
      await recording
        .getByRole("button", { name: "Stop", exact: true })
        .click();

      // Opening the page again finds it, closes it off and uploads it
      const again = await phone.newPage();
      await again.goto(reopenAt);
      await expect(cameraState(again)).toHaveText("Ready to record", {
        timeout: 20_000,
      });
      await expect(again.locator(".camera-pro-info")).toContainText(
        "Everything is uploaded.",
        { timeout: 30_000 },
      );

      const view = await replayCamera(page);
      expect(await videoSeconds(view)).toBeGreaterThan(1);
      await page.getByRole("button", { name: "Play (Space)" }).click();
      await expect
        .poll(
          () =>
            view
              .locator("video")
              .evaluate((v: HTMLVideoElement) => v.currentTime),
          { timeout: 15_000 },
        )
        .toBeGreaterThan(0);
    } finally {
      await phone.close();
    }
  });

  test("plays back each of two cameras", async ({
    page,
    browser,
    e2eCommand,
  }) => {
    test.setTimeout(180_000);
    await login(e2eCommand);
    const recording = await openRecording(page);
    const link = await phoneLink(page, recording);
    const first = await joinPhone(browser, link);
    const second = await joinPhone(browser, link);
    try {
      // Both fake webcams have the same name: tell them apart
      await second.camera
        .getByRole("button", { name: "More settings" })
        .click();
      const field = second.camera.getByLabel("Name");
      await field.fill("Balcony");
      await field.press("Enter");
      await expect(cameraRow(recording, "Balcony")).toBeVisible({
        timeout: 15_000,
      });
      await expect(recording.locator(".rt--capture-take")).toHaveCount(2);

      await record(recording, [first.camera, second.camera]);
      await first.camera.waitForTimeout(6_000);
      await recording
        .getByRole("button", { name: "Stop", exact: true })
        .click();
      for (const { camera } of [first, second]) {
        await expect(camera.locator(".camera-pro-info")).toContainText(
          "Everything is uploaded.",
          { timeout: 30_000 },
        );
      }

      await openReplay(page);
      const views = page.locator("[data-view]", {
        has: page.locator("video"),
      });
      await expect(views).toHaveCount(2, { timeout: 90_000 });
      const balcony = views.filter({ hasText: "Balcony" });
      await page.getByTitle("Show Balcony big").click();
      await expect(balcony).toHaveAttribute("data-view", "main");
      await expect(page.locator('[data-view="main"]')).toHaveCount(1);
      await expect(balcony.locator("video")).toBeVisible();
      expect(await videoSeconds(balcony)).toBeGreaterThan(1);
    } finally {
      await first.phone.close();
      await second.phone.close();
    }
  });
});
