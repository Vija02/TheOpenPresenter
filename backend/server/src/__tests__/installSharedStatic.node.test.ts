import express from "express";
import helmet from "helmet";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import installSharedStatic from "../middleware/installSharedStatic";

const app = express();
app.use(helmet());
installSharedStatic(app);
// The public folder is only next to the built output, so stand in for it here
app.use((_req, res) => {
  res.send("ok");
});

let server: ReturnType<typeof app.listen>;
let baseUrl: string;

beforeAll(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
});

describe("installSharedStatic", () => {
  it("lets other origins load the demo slide images", async () => {
    const res = await fetch(`${baseUrl}/images/demo/1.jpg`);

    expect(res.headers.get("cross-origin-resource-policy")).toBe(
      "cross-origin",
    );
  });

  it("keeps the default policy outside of /images", async () => {
    const res = await fetch(`${baseUrl}/favicon.ico`);

    expect(res.headers.get("cross-origin-resource-policy")).toBe("same-origin");
  });
});
