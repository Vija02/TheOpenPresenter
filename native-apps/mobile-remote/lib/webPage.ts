import Constants from "expo-constants";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";

export const USER_AGENT_SUFFIX = `TheOpenPresenterMobile/${Constants.expoConfig?.version ?? "1"}`;

export const originOf = (url: string) => {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? `${u.protocol}//${u.host}` : null;
  } catch {
    return null;
  }
};

/** Pages on `origin` open in the app, signed in; anything else in the browser */
export function openPage(url: string, origin: string) {
  if (originOf(url) !== origin) {
    WebBrowser.openBrowserAsync(url).catch(() => {});
  } else if (isRecordingsPath(new URL(url).pathname)) {
    router.push({ pathname: "/recordings", params: { url } });
  } else {
    router.push({ pathname: "/page", params: { url } });
  }
}

export const isRecordingsPath = (pathname: string) =>
  /^\/o\/[^/]+\/recordings(\/|$)/.test(pathname);

export const isSameOrigin = (url: string, origin: string) =>
  originOf(url) === origin;
