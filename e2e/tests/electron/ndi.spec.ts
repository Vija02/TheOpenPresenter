import { type Page, expect, test } from "@playwright/test";
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { type Server, createServer } from "node:http";
import { type AddressInfo } from "node:net";
import { join } from "node:path";
import { promisify } from "node:util";

import { launchDesktop, windowFor } from "../../helpers/desktopApp";

/**
 * Sending an output over NDI: a page with a see-through corner and a tone,
 * received back with the real NDI library.
 */

const GRANDIOSE = join(
  __dirname,
  "../../../native-apps/studio/node_modules/grandiose",
);

const PAGE = `<body style="margin:0;background:transparent">
  <div style="position:absolute;width:200px;height:200px;background:rgba(255,0,0,.5)"></div>
  <script>
    const context = new AudioContext();
    const tone = context.createOscillator();
    const gain = context.createGain();
    gain.gain.value = 0.25;
    tone.connect(gain).connect(context.destination);
    tone.start();
  </script>
</body>`;

/** The first `failures` loads of the page get a server error */
const servePage = async (
  failures = 0,
): Promise<{ server: Server; url: string }> => {
  const server = createServer((req, res) => {
    res.statusCode =
      req.url?.startsWith("/render/") && failures-- <= 0 ? 200 : 500;
    res.setHeader("content-type", "text/html");
    res.end(res.statusCode === 200 ? PAGE : "");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { server, url: `http://127.0.0.1:${port}` };
};

type Received = {
  width: number;
  height: number;
  fps: number;
  corner: number[];
  empty: number[];
  peak: number;
  sampleRate: number;
};

const receive = async (name: string): Promise<Received> => {
  const { stdout } = await promisify(execFile)(process.execPath, [
    join(__dirname, "../../helpers/ndiReceive.mjs"),
    GRANDIOSE,
    name,
  ]);
  return JSON.parse(stdout.trim().split("\n").pop()!) as Received;
};

/** NDI allows a name once per computer, and a Studio may be running */
const randomName = () => `Test ${Math.random().toString(36).slice(2, 7)}`;

const ndi = (page: Page, method: string, ...args: unknown[]) =>
  page.evaluate(
    ([name, params]) =>
      (window as any).theOpenPresenterDesktop.ndi[name as string](
        ...(params as unknown[]),
      ),
    [method, args] as const,
  );

test.describe("NDI", () => {
  test.skip(
    !existsSync(join(GRANDIOSE, "build/Release/grandiose.node")),
    "grandiose is optional, and isn't built here",
  );

  test("sends video with its alpha, and sound", async () => {
    const { server, url } = await servePage();
    const { app, close } = await launchDesktop({
      mode: "selfhosted",
      rootUrl: url,
      autoStartRuntime: false,
    });
    try {
      const page = await windowFor(app, "onboarding");
      const outputName = randomName();
      await ndi(page, "configure", "1", { transparent: true, fps: 30 });
      const [output] = (await ndi(
        page,
        "start",
        `${url}/render/org/project?renderer=1`,
        "1",
        outputName,
      )) as { name: string; receivers: number }[];
      expect(output!.name).toBe(`TheOpenPresenter - ${outputName}`);

      const received = await receive(output!.name);
      expect(received).toMatchObject({
        width: 1920,
        height: 1080,
        empty: [0, 0, 0, 0],
        sampleRate: 48000,
      });
      expect(received.fps).toBeGreaterThan(20);
      const [blue, green, red, alpha] = received.corner;
      expect(alpha).toBeGreaterThan(120);
      expect(alpha).toBeLessThan(136);
      // Straight: full red, not the half it was painted with
      expect(red).toBeGreaterThan(245);
      expect(blue! + green!).toBeLessThan(10);
      expect(received.peak).toBeGreaterThan(0.15);

      expect(await ndi(page, "stop", "1")).toEqual([]);
    } finally {
      await close();
      server.close();
    }
  });

  test("loads again after a server error, and moves to another project", async () => {
    const { server, url } = await servePage(1);
    const { app, root, close } = await launchDesktop({
      mode: "selfhosted",
      rootUrl: url,
      autoStartRuntime: false,
    });
    try {
      const page = await windowFor(app, "onboarding");
      const showing = (project: string) =>
        expect
          .poll(
            async () => {
              const sent = app
                .windows()
                .find((w) => w.url().includes(`/render/org/${project}?`));
              return sent ? sent.locator("div").count() : 0;
            },
            { timeout: 15_000 },
          )
          .toBe(1);

      const name = randomName();
      await ndi(page, "start", `${url}/render/org/first?renderer=1`, "1", name);
      await showing("first");

      const second = `${url}/render/org/second?renderer=1`;
      const outputs = await ndi(page, "start", second, "1", name);
      expect(outputs).toMatchObject([{ rendererId: "1", url: second }]);
      await showing("second");
      expect(
        readFileSync(join(root, "logs/electron.log"), "utf8"),
      ).not.toContain("uncaught_exception");

      await expect(ndi(page, "start", second, "2", name)).rejects.toThrow(
        "sending under that name",
      );
      expect(await ndi(page, "list")).toMatchObject([{ rendererId: "1" }]);
    } finally {
      await close();
      server.close();
    }
  });

  test("refuses a page from another server", async () => {
    const { app, close } = await launchDesktop();
    try {
      const page = await windowFor(app, "onboarding");
      await expect(
        ndi(page, "start", "https://example.com/", "1", "Main"),
      ).rejects.toThrow("outside this server");
    } finally {
      await close();
    }
  });

  test("doesn't keep the app running once its windows are closed", async () => {
    const { server, url } = await servePage();
    const { app, close } = await launchDesktop({
      mode: "selfhosted",
      rootUrl: url,
      autoStartRuntime: false,
    });
    try {
      const page = await windowFor(app, "onboarding");
      await ndi(page, "start", `${url}/render/a/b`, "1", randomName());
      const exited = app.waitForEvent("close", { timeout: 20_000 });
      await page.close();
      await exited;
    } finally {
      await close();
      server.close();
    }
  });
});
