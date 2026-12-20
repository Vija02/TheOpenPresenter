const OPEN_BROWSER_MESSAGE = "top-open-browser";
const BROWSER_CLOSED_EVENT = "top-browser-closed";

type MobileAppWindow = Window & {
  __TOP_NATIVE_APP__?: { browserReturnUrl?: string };
  ReactNativeWebView?: { postMessage(message: string): void };
};

// Null in older app versions, which can't open the system browser
export const mobileAppReturnUrl = (): string | null => {
  if (typeof window === "undefined") return null;
  const win = window as MobileAppWindow;
  const returnUrl = win.__TOP_NATIVE_APP__?.browserReturnUrl;
  return win.ReactNativeWebView && typeof returnUrl === "string"
    ? returnUrl
    : null;
};

export const openInMobileAppBrowser = (url: string): boolean => {
  if (!mobileAppReturnUrl()) return false;
  (window as MobileAppWindow).ReactNativeWebView!.postMessage(
    JSON.stringify({ type: OPEN_BROWSER_MESSAGE, url }),
  );
  return true;
};

// Fires whether or not the sign-in finished
export const onMobileAppBrowserClosed = (onClosed: () => void) => {
  window.addEventListener(BROWSER_CLOSED_EVENT, onClosed);
  return () => window.removeEventListener(BROWSER_CLOSED_EVENT, onClosed);
};
