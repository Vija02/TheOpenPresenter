import { useSyncExternalStore } from "react";

/** The mobile app's TV, over AirPlay or a cable */
export type NativeDisplayState = {
  display: { name: string; kind: "airplay" | "cable" | "display" } | null;
  /** What's on it, or null when it mirrors the phone */
  outputId: string | null;
  cast?: {
    device: { name: string } | null;
    devices: { id: string; name: string }[];
    outputId: string | null;
    connecting: boolean;
  };
};

const MESSAGE = "top-external-display";
const EVENT = "top-external-display";
const EMPTY: NativeDisplayState = { display: null, outputId: null };

type NativeWindow = Window & {
  __TOP_NATIVE_APP__?: {
    platform?: string;
    externalDisplay?: boolean;
    cast?: boolean;
  };
  __TOP_EXTERNAL_DISPLAY__?: NativeDisplayState;
  ReactNativeWebView?: { postMessage(message: string): void };
};

const win = () =>
  typeof window === "undefined" ? undefined : (window as NativeWindow);

export const nativeDisplaySupported = () => {
  const app = win()?.__TOP_NATIVE_APP__;
  return !!(app?.externalDisplay || app?.cast) && !!win()?.ReactNativeWebView;
};

export const nativePlatform = () => win()?.__TOP_NATIVE_APP__?.platform;

const subscribe = (listener: () => void) => {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
};

const getSnapshot = () => win()?.__TOP_EXTERNAL_DISPLAY__ ?? EMPTY;

export const useNativeDisplay = () =>
  useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);

const post = (message: object) =>
  win()?.ReactNativeWebView?.postMessage(
    JSON.stringify({ type: MESSAGE, ...message }),
  );

export const showOnNativeDisplay = (outputId: string) =>
  post({ action: "show", outputId });

/** The TV goes back to mirroring the phone */
export const stopNativeDisplay = () => post({ action: "stop" });

export const nativeDisplayName = (state: NativeDisplayState) =>
  state.display?.name || "TV";

/** Connects to `deviceId`, or switches what the connected one shows */
export const castToNative = (outputId: string, deviceId?: string) =>
  post({ action: "cast", outputId, deviceId });

export const stopNativeCast = () => post({ action: "stopCast" });
