// Same links as apps/remote/src/containers/GetAppSheet
const STORE_LINKS = {
  ios: "https://apps.apple.com/app/id6841047663",
  android:
    "https://play.google.com/store/apps/details?id=com.theopenpresenter.mobile",
} as const;

export type AppAdvice =
  | { kind: "download"; platform: keyof typeof STORE_LINKS; url: string }
  // An app version from before screen sharing
  | { kind: "update"; url: string }
  | null;

const detectPlatform = () => {
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes("android")) return "android";
  if (/iphone|ipad|ipod/.test(ua)) return "ios";
  // iPadOS pretends to be a Mac
  if (/macintosh/.test(ua) && navigator.maxTouchPoints > 1) return "ios";
  return null;
};

export const getAppAdvice = (): AppAdvice => {
  if (typeof navigator === "undefined") return null;
  const platform = detectPlatform();
  if (!platform) return null;
  if ("__TOP_NATIVE_APP__" in window) {
    return { kind: "update", url: STORE_LINKS[platform] };
  }
  return { kind: "download", platform, url: STORE_LINKS[platform] };
};
