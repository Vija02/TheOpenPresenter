import { Href, router } from "expo-router";
import * as WebBrowser from "expo-web-browser";

import { getServerUrl } from "./server";

export const LINK_SITE = "https://theopenpresenter.com";

// Caught links always name theopenpresenter.com, which means nothing on
// another server
export function handleSiteLink(path: string, inApp: Href) {
  const ours = /^https:\/\/(www\.)?theopenpresenter\.com$/.test(getServerUrl());
  if (ours || __DEV__) {
    router.replace(inApp);
  } else {
    WebBrowser.openBrowserAsync(`${LINK_SITE}${path}`).catch(() => {});
    router.replace("/");
  }
}

export function linkSearch(
  params: Record<string, string | string[] | undefined>,
  routeKeys: string[],
) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (routeKeys.includes(key) || value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value])
      search.append(key, v);
  }
  const s = search.toString();
  return s ? `?${s}` : "";
}
