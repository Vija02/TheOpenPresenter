import { expect, test } from "../../../fixtures/screenFixture";
import { outputIdByName } from "../../../helpers/outputs";
import { WORKER_TAG } from "../../../helpers/workerData";

const ORG_SLUG = `testorg-scrout-${WORKER_TAG}`;
const ORG_NAME = `TestOrg Screen Output ${WORKER_TAG}`;
const SCREEN_SLUG = `testscreen-scrout-${WORKER_TAG}`;
const USERNAME = `testuser_scrout_${WORKER_TAG}`;

test.describe("Screen output", () => {
  test.beforeEach(async ({ e2eCommand }) => {
    await e2eCommand.serverCommand("clearOrganizationBySlug", {
      slug: ORG_SLUG,
    });
    await e2eCommand.serverCommand("clearUserByUsername", {
      username: USERNAME,
    });
  });

  test("defaults to Main, and is picked from the organization's outputs", async ({
    page,
    e2eCommand,
    setupScreen,
  }) => {
    await e2eCommand.login({
      username: USERNAME,
      orgs: [
        {
          name: ORG_NAME,
          slug: ORG_SLUG,
          owner: true,
          projects: [{ name: "Sunday", slug: "sunday", scenes: [] }],
        },
      ],
    });
    // Opening a project saves its outputs to the organization
    await page.goto(`/app/${ORG_SLUG}/sunday`);
    await outputIdByName(e2eCommand, ORG_SLUG);
    await setupScreen({ orgSlug: ORG_SLUG, slug: SCREEN_SLUG });

    await page.goto(`/o/${ORG_SLUG}/screens/${SCREEN_SLUG}/admin`);
    const output = page.getByLabel("Default output");
    await expect(page.getByText("Main", { exact: true })).toBeVisible();
    // Not searchable, so its input has no size to click
    await output.focus();
    await output.press("ArrowDown");
    await page.getByRole("option", { name: "Confidence monitor" }).click();
    await expect(page.getByText("Confidence monitor")).toBeVisible();

    await page.reload();
    await expect(page.getByText("Confidence monitor")).toBeVisible();
  });
});
