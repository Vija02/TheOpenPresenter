import { expect, test } from "../../fixtures/organizationFixture";
import { ORG_SLUG } from "../../helpers/workerData";

test.describe("OrganizationPage", () => {
  test.beforeEach(async ({ e2eCommand }) => await e2eCommand.clearWorkerData());

  test("can create a new project", async ({
    page,
    organizationPage,
    loginDefault,
  }) => {
    await loginDefault();

    await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();

    await organizationPage.newProjectButton.click();
    await organizationPage.newProjectCreateButton.click();

    await expect(page).toHaveURL(new RegExp(`/app/${ORG_SLUG}`));
  });

  test("can import a new project", async ({
    page,
    organizationPage,
    loginDefault,
  }) => {
    await loginDefault();

    await organizationPage.newOptionsButton.click();
    await organizationPage.importButton.click();

    const [fileChooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.getByRole("button", { name: "choose file" }).click(),
    ]);
    await fileChooser.setFiles("./dummyFiles/dummyProject.top");

    await expect(page.getByText("Import Complete")).toBeInViewport();

    await organizationPage.importCloseButton.click();

    await expect(page.getByText("Test Import Project")).toBeInViewport();
  });

  test("can edit and delete project", async ({
    page,
    organizationPage,
    loginWithDefaultProject,
  }) => {
    await loginWithDefaultProject();

    await organizationPage.projectCardEditButtonNth(0).click();
    await organizationPage.projectEditModalNameInput.click();
    await organizationPage.projectEditModalNameInput.fill("Test Project Name");

    await organizationPage.projectEditModalCategoryInput.click();
    await organizationPage
      .projectEditModalCategoryOption("Sunday Morning")
      .click();

    await organizationPage.projectEditModalSaveButton.click();

    await expect(page.getByText("Test Project Name")).toBeInViewport();
    await expect(
      organizationPage.projectCards.getByText("Sunday Morning"),
    ).toBeInViewport();

    await organizationPage.projectCardDeleteButtonNth(0).click();
    await page.getByTestId("popconfirm-confirm").click();

    await expect(page.getByText("Test Project Name")).not.toBeInViewport();
  });

  test("can set the time zone", async ({ page, loginDefault }) => {
    await loginDefault();
    await page.goto(`/o/${ORG_SLUG}/settings/general`);

    const timeZone = page.getByLabel("Time zone");
    await timeZone.fill("Jakarta");
    await page.getByRole("option", { name: /Asia\/Jakarta/ }).click();
    await page.getByRole("button", { name: "Update organization" }).click();
    await expect(page.getByText("Organization updated")).toBeVisible();

    await page.reload();
    await expect(page.getByText(/Asia\/Jakarta/)).toBeVisible();
  });

  test.describe("without a known time zone", () => {
    test.use({ timezoneId: "Asia/Jakarta" });

    test("takes the owner's, but only once", async ({ page, loginDefault }) => {
      await loginDefault();
      // The form only reads the zone when it opens
      await expect(async () => {
        await page.goto(`/o/${ORG_SLUG}/settings/general`);
        await expect(page.getByText(/Asia\/Jakarta/)).toBeVisible({
          timeout: 2000,
        });
      }).toPass({ timeout: 15_000 });

      // UTC on purpose stays, even in a browser that didn't fill it in
      await page.evaluate(() => localStorage.clear());
      await page.reload();
      await expect(page.getByText(/Asia\/Jakarta/)).toBeVisible();
      await page.getByLabel("Time zone").fill("UTC");
      await page.getByRole("option", { name: /^UTC/ }).click();
      await page.getByRole("button", { name: "Update organization" }).click();
      await expect(page.getByText("Organization updated")).toBeVisible();
      await page.goto(`/o/${ORG_SLUG}`);
      await expect(
        page.getByRole("heading", { name: "Projects" }),
      ).toBeVisible();
      await page.waitForLoadState("networkidle");
      await page.goto(`/o/${ORG_SLUG}/settings/general`);
      await expect(page.getByText(/^UTC/)).toBeVisible();
    });
  });
});
