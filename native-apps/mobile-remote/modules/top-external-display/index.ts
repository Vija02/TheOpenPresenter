import {
  EventSubscription,
  requireOptionalNativeModule,
} from "expo-modules-core";

export type ExternalDisplay = {
  /** Only valid while it stays connected */
  id: string;
  name: string;
  /** "display" on Android, which can't tell */
  kind: "airplay" | "cable" | "display";
  width: number;
  height: number;
  /** Showing our page, rather than mirroring the phone */
  showing: boolean;
};

type NativeModule = {
  getDisplays(): Promise<ExternalDisplay[]>;
  show(id: string, url: string, userAgent: string): Promise<boolean>;
  hide(id: string | null): Promise<boolean>;
  addListener(
    event: "onChange",
    listener: (info: { displays: ExternalDisplay[] }) => void,
  ): EventSubscription;
};

// Missing in builds from before it was added, or with its older one-screen API
const found = requireOptionalNativeModule<NativeModule>("TopExternalDisplay");
const native = typeof found?.getDisplays === "function" ? found : null;

export const isAvailable = !!native;

export async function getExternalDisplays(): Promise<ExternalDisplay[]> {
  if (!native) return [];
  return native.getDisplays().catch(() => []);
}

export function addExternalDisplaysListener(
  listener: (displays: ExternalDisplay[]) => void,
): EventSubscription {
  if (!native) return { remove() {} };
  return native.addListener("onChange", (info) =>
    listener(info?.displays ?? []),
  );
}

export async function showOnExternalDisplay(
  id: string,
  url: string,
  userAgent: string,
): Promise<boolean> {
  if (!native) return false;
  return native.show(id, url, userAgent).catch(() => false);
}

/** Without an id, every display */
export async function hideExternalDisplay(id?: string): Promise<void> {
  await native?.hide(id ?? null).catch(() => false);
}
