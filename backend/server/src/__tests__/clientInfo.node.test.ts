import { describe, expect, it } from "vitest";

import { clientInfoFromUserAgent } from "../utils/clientInfo";

const OLD_TV =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_14_6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/77.0.3865.90 Safari/537.36";

describe("clientInfoFromUserAgent", () => {
  it("reads a browser", () => {
    expect(
      clientInfoFromUserAgent(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.86 Safari/537.36",
      ),
    ).toEqual({
      client: "web",
      appVersion: null,
      browser: "Chrome",
      browserVersion: "131",
      os: "Windows",
      deviceType: "desktop",
    });
  });

  it("reads a phone browser", () => {
    expect(
      clientInfoFromUserAgent(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
      ),
    ).toMatchObject({
      client: "web",
      browser: "Mobile Safari",
      os: "iOS",
      deviceType: "mobile",
    });
  });

  it("reads Studio", () => {
    expect(
      clientInfoFromUserAgent(
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) studio/1.3.0 Chrome/138.0.7204.251 Electron/43.7.7 Safari/537.36",
      ),
    ).toMatchObject({
      client: "studio",
      appVersion: "1.3.0",
      browser: null,
      os: "Linux",
    });
  });

  it("reads the mobile app", () => {
    expect(
      clientInfoFromUserAgent(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 TheOpenPresenterMobile/1.1.0",
      ),
    ).toMatchObject({ client: "mobile", appVersion: "1.1.0", os: "Android" });
  });

  it("reads the TV apps, old and new", () => {
    expect(
      clientInfoFromUserAgent(`${OLD_TV} TheOpenPresenterTV/1.0.1 (android)`),
    ).toMatchObject({ client: "tv", appVersion: "1.0.1", os: "Android TV" });
    expect(
      clientInfoFromUserAgent(`${OLD_TV} TheOpenPresenterTV/0.1.0 (vega)`),
    ).toMatchObject({ client: "tv", os: "Fire TV" });
    expect(clientInfoFromUserAgent(OLD_TV)).toMatchObject({
      client: "tv",
      appVersion: null,
      os: null,
    });
  });

  it("reads the screen app", () => {
    expect(
      clientInfoFromUserAgent(
        "Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 (KHTML, like Gecko) electron-screen/0.1.0 Chrome/130.0.0.0 Electron/33.0.0 Safari/537.36",
      ),
    ).toMatchObject({ client: "screen_app", appVersion: "0.1.0" });
  });

  it("knows nothing without a user agent", () => {
    expect(clientInfoFromUserAgent(undefined)).toBeNull();
    expect(clientInfoFromUserAgent("")).toBeNull();
  });
});
