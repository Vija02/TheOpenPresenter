import type { Page } from "@playwright/test";
import { createLayoutDoc, createShapeElement, solidPaint } from "@repo/layout";

import { expect, test } from "../../../../../fixtures/projectFixture";
import type { SeedScene } from "../../../../../helpers/slidesSeed";
import {
  ORG_SLUG,
  orgUrl,
  projectUrl,
} from "../../../../../helpers/workerData";

const SLIDE_COUNT = 10;
const importId = "import_e2etouch";

const buildScene = (currentSlideIndex: number): SeedScene => {
  const docs = Array.from({ length: SLIDE_COUNT }, (_, i) =>
    createLayoutDoc({
      elements: [
        createShapeElement({
          id: "bg",
          kind: "rect",
          rect: { x: 0, y: 0, w: 100, h: 100 },
          fill: solidPaint(["#1d4ed8", "#047857", "#b91c1c"][i % 3]!),
          locked: true,
        }),
      ],
    }),
  );
  return {
    pluginName: "slides",
    name: "Slides",
    activate: true,
    pluginData: {
      imports: {
        [importId]: {
          importId,
          type: "custom",
          name: "E2E Touch",
          fetchId: `fetch_${importId}`,
          thumbnailLinks: [],
          slideClickCounts: docs.map(() => 0),
          slideIds: docs.map((_, i) => `${importId}-slide-${i}`),
          speakerNotes: docs.map(() => ""),
          docs,
          _isFetching: false,
        },
      },
      slideOrder: docs.map((_, i) => `${importId}:${i}`),
    },
    rendererPluginData: {
      currentSlideIndex,
      currentClickCount: 0,
      lastClickTimestamp: null,
    },
  };
};

const openDeck = async (
  page: Page,
  e2eCommand: { loginWithScenes: (opts: any) => Promise<unknown> },
  currentSlideIndex = 0,
) => {
  await e2eCommand.loginWithScenes({
    next: orgUrl(),
    orgs: [
      {
        name: "TestOrg",
        slug: ORG_SLUG,
        projects: [
          {
            name: "TestProject",
            slug: "testproject",
            scenes: [buildScene(currentSlideIndex)],
          },
        ],
      },
    ],
  });
  await page.goto(projectUrl());
};

const liveSlide = (page: Page) =>
  page.locator('[data-testid="slide-container"][aria-current="true"]');

const scrollTop = (page: Page) =>
  page.evaluate(
    () => document.querySelector(".rt--main-body-center")!.scrollTop,
  );

test.describe("Slides touch navigation", () => {
  // Phone-sized with touch, which is what `pointer: coarse` keys off. Not
  // `isMobile`: Firefox rejects it, and its mobile UA opens the get-app sheet.
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test.beforeEach(async ({ e2eCommand }) => await e2eCommand.clearWorkerData());

  test("Next and Back move the live slide and keep it clear of the buttons", async ({
    page,
    e2eCommand,
  }) => {
    await openDeck(page, e2eCommand);

    const next = page.getByRole("button", { name: "Next slide" });
    const back = page.getByRole("button", { name: "Previous slide" });
    await expect(next).toBeVisible();
    await expect(liveSlide(page)).toHaveText("Slide 1");

    for (let i = 2; i <= 6; i++) {
      await next.tap();
      await expect(liveSlide(page)).toHaveText(`Slide ${i}`);
    }

    // Scrolled to follow, and the slide isn't hidden behind the buttons
    await expect(liveSlide(page)).toBeInViewport({ ratio: 1 });
    await expect
      .poll(async () => {
        const slide = await liveSlide(page).boundingBox();
        const nav = await next.boundingBox();
        return slide!.y + slide!.height <= nav!.y;
      })
      .toBe(true);

    await back.tap();
    await expect(liveSlide(page)).toHaveText("Slide 5");
    await expect(liveSlide(page)).toBeInViewport({ ratio: 1 });
  });

  test("opening the scene scrolls to the live slide", async ({
    page,
    e2eCommand,
  }) => {
    await openDeck(page, e2eCommand, 7);

    await expect(liveSlide(page)).toHaveText("Slide 8");
    await expect(liveSlide(page)).toBeInViewport({ ratio: 1 });
  });

  test("a slide change from elsewhere doesn't scroll", async ({
    page,
    context,
    e2eCommand,
  }) => {
    await openDeck(page, e2eCommand);
    await expect(liveSlide(page)).toHaveText("Slide 1");

    // A second operator on the same project
    const other = await context.newPage();
    await other.goto(projectUrl());
    const otherNext = other.getByRole("button", { name: "Next slide" });
    for (let i = 2; i <= 6; i++) {
      await otherNext.tap();
      await expect(liveSlide(other)).toHaveText(`Slide ${i}`);
    }

    await expect(liveSlide(page)).toHaveText("Slide 6");
    // Give a stray smooth scroll time to show up before asserting it didn't
    await page.waitForTimeout(1000);
    expect(await scrollTop(page)).toBe(0);
    await expect(liveSlide(page)).not.toBeInViewport();
  });
});

test.describe("Slides touch navigation on desktop", () => {
  test.beforeEach(async ({ e2eCommand }) => await e2eCommand.clearWorkerData());

  test("the floating buttons are hidden with a mouse", async ({
    page,
    e2eCommand,
  }) => {
    await openDeck(page, e2eCommand);

    await expect(liveSlide(page)).toHaveText("Slide 1");
    await expect(page.getByRole("button", { name: "Next slide" })).toBeHidden();
  });
});
