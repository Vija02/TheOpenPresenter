import { type Page } from "@playwright/test";

import { expect, test } from "../../../fixtures/projectFixture";
import {
  addOutput,
  openManageOutputs,
  outputIdByName,
} from "../../../helpers/outputs";
import { ORG_SLUG } from "../../../helpers/workerData";

/** The highest alpha on the page, 0 to 255 */
const opacity = async (page: Page, clip?: "corner") => {
  const shot = await page.screenshot({
    omitBackground: true,
    ...(clip && { clip: { x: 0, y: 0, width: 20, height: 20 } }),
  });
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes]));
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    let most = 0;
    for (let i = 3; i < data.length; i += 4) most = Math.max(most, data[i]!);
    return most;
  }, shot.toString("base64"));
};

test.describe("The page Studio sends over NDI", () => {
  test.beforeEach(async ({ e2eCommand }) => await e2eCommand.clearWorkerData());

  test("an overlay has nothing behind its lyrics, black included", async ({
    page,
    context,
    projectPage,
    lyricsPlugin,
    loginAndGoToProject,
    e2eCommand,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "Studio is Chromium");
    await loginAndGoToProject();
    await projectPage.createPlugin("Lyrics Presenter");
    await lyricsPlugin.addCustomSong("Amazing Grace", "[Verse 1]\nHow sweet");
    await page.getByTestId("slide-container").first().click();

    await openManageOutputs(page);
    await addOutput(page, "Overlay");
    const overlayId = await outputIdByName(e2eCommand, ORG_SLUG, "Overlay");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const main = await projectPage.present();
    const url = new URL(main.url());
    await main.close();
    url.searchParams.set("renderer", overlayId);

    const normal = await context.newPage();
    await normal.goto(url.toString());
    await expect(normal.getByText("How sweet").first()).toBeVisible();
    await expect.poll(() => opacity(normal, "corner")).toBe(255);

    const ndi = await context.newPage();
    await ndi.goto(`${url}&ndi=1&transparent=1`);
    await expect(ndi.getByText("How sweet").first()).toBeVisible();
    await expect.poll(() => opacity(ndi, "corner")).toBe(0);
    await expect.poll(() => opacity(ndi)).toBe(255);

    await page.bringToFront();
    await page.getByRole("button", { name: "Black", exact: true }).click();
    await expect.poll(() => opacity(ndi)).toBe(0);
    await expect.poll(() => opacity(normal, "corner")).toBe(255);
  });
});
