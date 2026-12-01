import { expect, test } from "../../../fixtures/screenFixture";
import { openManageOutputs } from "../../../helpers/outputs";
import { WORKER_TAG } from "../../../helpers/workerData";

const ORG_SLUG = `testorg-orglooks-${WORKER_TAG}`;
const ORG_NAME = `TestOrg Org Looks ${WORKER_TAG}`;
const USERNAME = `testuser_orglooks_${WORKER_TAG}`;

const login = (e2eCommand: any) =>
  e2eCommand.login({
    username: USERNAME,
    orgs: [
      {
        name: ORG_NAME,
        slug: ORG_SLUG,
        owner: true,
        projects: [
          { name: "Sunday", slug: "sunday", scenes: [] },
          { name: "Wednesday", slug: "wednesday", scenes: [] },
        ],
      },
    ],
  });

const openLooks = async (page: import("@playwright/test").Page) => {
  await openManageOutputs(page);
  await page.getByRole("button", { name: "Looks", exact: true }).click();
};

test.describe("Organization looks", () => {
  test.beforeEach(async ({ e2eCommand }) => {
    await e2eCommand.serverCommand("clearOrganizationBySlug", {
      slug: ORG_SLUG,
    });
    await e2eCommand.serverCommand("clearUserByUsername", {
      username: USERNAME,
    });
  });

  test("a look made in one project is in the others, until deleted", async ({
    page,
    context,
    e2eCommand,
  }) => {
    await login(e2eCommand);
    await page.goto(`/app/${ORG_SLUG}/sunday`);
    await openLooks(page);
    await page
      .getByRole("button", { name: "New confidence monitor look" })
      .click();
    await page.getByLabel("Name").fill("Stage look");
    await page.getByRole("button", { name: "Back to looks" }).click();
    const stageLook = (p: typeof page) =>
      p.getByRole("button", { name: "Stage look", exact: true });
    await expect(stageLook(page)).toBeVisible();

    const other = await context.newPage();
    try {
      await other.goto(`/app/${ORG_SLUG}/wednesday`);
      await openLooks(other);
      await expect(stageLook(other)).toBeVisible();

      // Deleted from Wednesday, gone from the open Sunday too
      await other.getByRole("button", { name: "More for Stage look" }).click();
      await other.getByRole("button", { name: /^Delete/ }).click();
      await other.getByTestId("popconfirm-confirm").click();
      await expect(stageLook(other)).toHaveCount(0);
      await expect(stageLook(page)).toHaveCount(0);

      // And stays gone when reopened
      await page.reload();
      await openLooks(page);
      await expect(
        page.getByRole("button", { name: "New confidence monitor look" }),
      ).toBeVisible();
      await expect(stageLook(page)).toHaveCount(0);
    } finally {
      await other.close();
    }
  });

  test("looks are made in the organization's settings too", async ({
    page,
    context,
    e2eCommand,
  }) => {
    await login(e2eCommand);
    await page.goto(`/o/${ORG_SLUG}/settings/looks`);
    await page
      .getByRole("button", { name: "New confidence monitor look" })
      .click();
    await page.getByLabel("Name").fill("Settings look");

    // Layouts are customized here too
    await page
      .getByRole("button", { name: "Customize Slides on Settings look" })
      .click();
    await page
      .getByRole("dialog")
      .locator('[data-lay-id="next-label"]')
      .click();
    await page.keyboard.press("Delete");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Edit Slides on Settings look" }),
    ).toBeVisible();

    await page.getByRole("button", { name: /All looks/ }).click();
    await expect(
      page.getByRole("button", { name: "Settings look", exact: true }),
    ).toBeVisible();

    // Previews draw without a project, instead of redirecting to one
    await expect(
      page
        .frameLocator('iframe[title="Look preview"]')
        .first()
        .locator('[class*="lay--"]')
        .first(),
    ).toBeAttached({ timeout: 15_000 });

    const project = await context.newPage();
    try {
      await project.goto(`/app/${ORG_SLUG}/sunday`);
      await openLooks(project);
      await project
        .getByRole("button", { name: "More for Settings look" })
        .click();
      await project.getByRole("button", { name: "Edit", exact: true }).click();
      await expect(
        project.getByRole("button", { name: "Edit Slides on Settings look" }),
      ).toBeVisible();
    } finally {
      await project.close();
    }
  });
});
