import { expect, test } from "../../../../../fixtures/projectFixture";

test.describe("Slides Plugin", () => {
  test.beforeEach(async ({ e2eCommand }) => await e2eCommand.clearWorkerData());

  test("can upload pdf and it is shown", async ({
    page,
    projectPage,
    loginAndGoToProject,
    uppyUploadFile,
  }) => {
    await loginAndGoToProject();

    await projectPage.createPlugin("Slides");

    await expect(page.getByRole("heading")).toContainText("Upload your slides");
    await expect(page.getByText("Google Slides")).toBeVisible();

    // Upload the file via unified Dropzone
    await uppyUploadFile("./dummyFiles/dummySlide.pdf");

    const secondSlide = page
      .getByTestId("slide-container")
      .filter({ hasText: /^Slide 2$/ });

    // Wait for image to be uploaded
    await expect(secondSlide.locator("img")).toBeInViewport({
      timeout: 20 * 1000,
    });

    // Present it & open
    await secondSlide.click();
    const presentedPage = await projectPage.present();
    await presentedPage.waitForLoadState("networkidle");

    // Match screenshot
    await expect(presentedPage).toHaveScreenshot();
  });

  test("can upload pptx and it is shown", async ({
    page,
    projectPage,
    loginAndGoToProject,
    uppyUploadFile,
  }) => {
    // Office Online converts it, which can take most of a minute
    test.setTimeout(120_000);
    await loginAndGoToProject();

    await projectPage.createPlugin("Slides");

    await expect(page.getByRole("heading")).toContainText("Upload your slides");
    await expect(page.getByText("Google Slides")).toBeVisible();

    // Upload the file via unified Dropzone
    await uppyUploadFile("./dummyFiles/dummySlide.pptx");

    const secondSlide = page
      .getByTestId("slide-container")
      .filter({ hasText: /^Slide 2$/ });

    // Wait for image to be uploaded
    await expect(secondSlide.locator("img")).toBeInViewport({
      timeout: 60 * 1000,
    });

    // Present it & open
    await secondSlide.click();
    const presentedPage = await projectPage.present();
    await presentedPage.waitForLoadState("networkidle");

    // Match screenshot
    await expect(presentedPage).toHaveScreenshot();
  });

  test("keeps uploading when switching to another scene", async ({
    page,
    projectPage,
    loginAndGoToProject,
    uppyUploadFile,
  }) => {
    await loginAndGoToProject();
    await projectPage.createPlugin("Slides");
    await expect(page.getByRole("heading")).toContainText("Upload your slides");
    const slidesUrl = page.url();

    // Hold the upload until we've left the scene
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/media/upload/tus**", async (route) => {
      await released;
      await route.continue();
    });

    await uppyUploadFile("./dummyFiles/dummySlide.pdf");
    await expect(page.getByText(/^Uploading\.\.\./)).toBeVisible();

    await projectPage.createPlugin("Timer");
    await expect(page).not.toHaveURL(slidesUrl);
    await expect(page).not.toHaveURL(/\/new/);

    const imported = page.waitForRequest((req) =>
      req.url().includes("slides.selectPdf"),
    );
    release();
    await imported;

    await page.goBack();
    await page.goBack();
    await expect(page).toHaveURL(slidesUrl);
    await expect(page.getByText("Slide 2", { exact: true })).toBeVisible();
  });

  test("can upload image and it is shown", async ({
    page,
    projectPage,
    loginAndGoToProject,
    uppyUploadFile,
  }) => {
    await loginAndGoToProject();

    await projectPage.createPlugin("Slides");

    await expect(page.getByRole("heading")).toContainText("Upload your slides");

    // Upload the file via unified Dropzone
    await uppyUploadFile("./dummyFiles/dummyImage.jpg");

    const firstSlide = page
      .getByTestId("slide-container")
      .filter({ hasText: /^Slide 1$/ });

    // Wait for image to be uploaded
    await expect(firstSlide.locator("img")).toBeInViewport({
      timeout: 20 * 1000,
    });

    // Present it & open
    await firstSlide.click();
    const presentedPage = await projectPage.present();
    await presentedPage.waitForLoadState("networkidle");

    // Match screenshot
    await expect(presentedPage).toHaveScreenshot();
  });
});
