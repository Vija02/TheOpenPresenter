import { afterEach, describe, expect, it, vi } from "vitest";

import {
  canFadeVideo,
  canOutlineUnderText,
  isCastReceiver,
  isMobileApp,
} from "../browserSupport";

const CHROMECAST =
  "Mozilla/5.0 (Linux; Android 14.0; Build/UKG3.250518.001) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/92.0.4515.0 Safari/537.36 CrKey/1.56.500000 DeviceType/AndroidTV";
const CHROME =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const SAFARI =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15";

const browser = (userAgent: string) =>
  vi.stubGlobal("navigator", { userAgent });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("browserSupport", () => {
  it("knows a Chromecast", () => {
    browser(CHROMECAST);
    expect(isCastReceiver()).toBe(true);
    expect(canFadeVideo()).toBe(false);
    expect(canOutlineUnderText()).toBe(false);
  });

  it("knows the phone app", () => {
    browser(`${CHROME} TheOpenPresenterMobile/1.2.0`);
    expect(isMobileApp()).toBe(true);
  });

  it("leaves current browsers alone", () => {
    for (const userAgent of [CHROME, SAFARI]) {
      browser(userAgent);
      expect(isCastReceiver()).toBe(false);
      expect(isMobileApp()).toBe(false);
      expect(canFadeVideo()).toBe(true);
      expect(canOutlineUnderText()).toBe(true);
    }
  });
});
