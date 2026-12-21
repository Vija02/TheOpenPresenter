import UAParser from "ua-parser-js";

import { userAppFromUserAgent } from "./userApps";

export type ClientInfo = {
  client: "web" | "studio" | "mobile" | "tv" | "screen_app";
  appVersion: string | null;
  browser: string | null;
  browserVersion: string | null;
  os: string | null;
  deviceType: string | null;
};

// What the TV apps sent before they named themselves
const OLD_TV_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_14_6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/77.0.3865.90 Safari/537.36";

const TV_PLATFORMS: Record<string, string> = {
  android: "Android TV",
  ios: "Apple TV",
  vega: "Fire TV",
};

const clip = (value: string | undefined | null) =>
  value ? value.slice(0, 100) : null;

export const clientInfoFromUserAgent = (
  userAgent: string | null | undefined,
): ClientInfo | null => {
  if (!userAgent) return null;

  const tv = userAgent.match(
    /\bTheOpenPresenterTV\/([\w.+-]{1,50})(?: \((\w{1,20})\))?/,
  );
  if (tv) {
    return {
      client: "tv",
      appVersion: tv[1]!,
      browser: null,
      browserVersion: null,
      os: TV_PLATFORMS[tv[2] ?? ""] ?? null,
      deviceType: "smarttv",
    };
  }
  if (userAgent === OLD_TV_USER_AGENT) {
    return {
      client: "tv",
      appVersion: null,
      browser: null,
      browserVersion: null,
      os: null,
      deviceType: "smarttv",
    };
  }

  const parsed = new UAParser(userAgent).getResult();
  const os = clip(parsed.os.name);
  const deviceType = clip(parsed.device.type) ?? "desktop";

  const app = userAppFromUserAgent(userAgent);
  if (app) {
    return {
      client: app.app,
      appVersion: app.version,
      browser: null,
      browserVersion: null,
      os,
      deviceType,
    };
  }

  // "electron-screen" is the package name in native-apps/electron-screen
  const screenApp = userAgent.match(
    / electron-screen\/([\w.+-]{1,50}) Chrome\/\S+ Electron\//,
  );
  if (screenApp) {
    return {
      client: "screen_app",
      appVersion: screenApp[1]!,
      browser: null,
      browserVersion: null,
      os,
      deviceType,
    };
  }

  return {
    client: "web",
    appVersion: null,
    browser: clip(parsed.browser.name),
    browserVersion: clip(parsed.browser.version?.split(".")[0]),
    os,
    deviceType,
  };
};
