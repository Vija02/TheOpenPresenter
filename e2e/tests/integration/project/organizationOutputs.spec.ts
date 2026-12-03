import { expect, test } from "../../../fixtures/screenFixture";
import {
  addOutput,
  expandOutput,
  openManageOutputs,
  outputIdByName,
} from "../../../helpers/outputs";
import { WORKER_TAG } from "../../../helpers/workerData";

const ORG_SLUG = `testorg-orgoutputs-${WORKER_TAG}`;
const ORG_NAME = `TestOrg Org Outputs ${WORKER_TAG}`;
const USERNAME = `testuser_orgoutputs_${WORKER_TAG}`;

test.describe("Organization outputs", () => {
  test.beforeEach(async ({ e2eCommand }) => {
    await e2eCommand.serverCommand("clearOrganizationBySlug", {
      slug: ORG_SLUG,
    });
    await e2eCommand.serverCommand("clearUserByUsername", {
      username: USERNAME,
    });
  });

  test("an output made in one project is in the others, until deleted", async ({
    page,
    context,
    e2eCommand,
  }) => {
    await e2eCommand.login({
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
    await page.goto(`/app/${ORG_SLUG}/sunday`);
    await openManageOutputs(page);
    await addOutput(page, "Overlay");
    await page.getByLabel("Name").fill("Lobby");
    const lobbyId = await outputIdByName(e2eCommand, ORG_SLUG, "Lobby");
    const lobby = (p: typeof page) => p.getByTestId(`output-${lobbyId}`);
    await expect(lobby(page)).toBeVisible();

    const other = await context.newPage();
    try {
      // Same id, so a screen showing it shows it in every project
      await other.goto(`/app/${ORG_SLUG}/wednesday`);
      await openManageOutputs(other);
      await expect(lobby(other)).toContainText("Lobby");
      await expect(other.getByTestId("output-1")).toContainText("Main");

      // Deleted from Wednesday, gone from the open Sunday too
      await expandOutput(other, "Lobby");
      await other.getByRole("button", { name: "Delete Lobby" }).click();
      await other.getByTestId("popconfirm-confirm").click();
      await expect(lobby(other)).toHaveCount(0);
      await expect(lobby(page)).toHaveCount(0);

      // And stays gone when reopened
      await page.reload();
      await openManageOutputs(page);
      await expect(page.getByTestId("output-1")).toBeVisible();
      await expect(lobby(page)).toHaveCount(0);
    } finally {
      await other.close();
    }
  });
});
