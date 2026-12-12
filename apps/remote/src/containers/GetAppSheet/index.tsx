import { desktop } from "@repo/desktop-bridge";
import { isGuideActive, parseOnboardingData } from "@repo/lib";
import { captureEvent } from "@repo/observability/initAnalytics";
import { usePluginMetaData } from "@repo/shared";
import {
  Button,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@repo/ui";
import { useEffect, useState } from "react";

import "./index.css";

const STORE_LINKS = {
  ios: "https://apps.apple.com/app/id6841047663",
  android:
    "https://play.google.com/store/apps/details?id=com.theopenpresenter.mobile",
} as const;

type Platform = keyof typeof STORE_LINKS;

const STORAGE_KEY = "top.getAppSheet";
const NEVER = "never";
const REMIND_LATER_MS = 3 * 24 * 60 * 60 * 1000;

const detectPlatform = (): Platform | null => {
  if ("__TOP_NATIVE_APP__" in window || desktop.isDesktop) return null;

  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes("android")) return "android";
  if (/iphone|ipad|ipod/.test(ua)) return "ios";
  // iPadOS pretends to be a Mac
  if (/macintosh/.test(ua) && navigator.maxTouchPoints > 1) return "ios";
  return null;
};

const readSaved = () => {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
};

const save = (value: string) => {
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Private mode
  }
};

const isHidden = () => {
  const saved = readSaved();
  if (saved === NEVER) return true;
  return saved !== null && Date.now() < Number(saved);
};

export const GetAppSheet = () => {
  const { isPublicAccess, currentUser, projectSlug } = usePluginMetaData();
  const onboarding = parseOnboardingData(currentUser?.onboardingData);
  // Cue is guiding them through this project. If so, don't show this.
  const inGuide =
    isGuideActive(onboarding) && onboarding.guideProjectSlug === projectSlug;
  // Guests on a shared link can't sign in to the app
  const [platform] = useState(() =>
    isPublicAccess || inGuide || isHidden() ? null : detectPlatform(),
  );
  const [open, setOpen] = useState(platform !== null);

  useEffect(() => {
    if (platform) captureEvent("get_app_sheet_shown", { platform });
  }, [platform]);

  if (!platform) return null;

  const close = (choice: "download" | "later" | "never") => {
    captureEvent("get_app_sheet_choice", { platform, choice });
    save(choice === "never" ? NEVER : String(Date.now() + REMIND_LATER_MS));
    setOpen(false);
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next && open) close("later");
      }}
    >
      <SheetContent side="bottom" hideCloseButton className="rt--get-app-sheet">
        <img src="/favicon/apple-touch-icon.png" alt="" />
        <SheetTitle>Get the TheOpenPresenter app</SheetTitle>
        <SheetDescription>
          Use the native app to unlock features that are not possible through
          the web.
        </SheetDescription>
        <div className="rt--get-app-sheet--actions">
          <Button asChild size="lg">
            <a
              href={STORE_LINKS[platform]}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => close("download")}
            >
              {platform === "ios"
                ? "Download on the App Store"
                : "Get it on Google Play"}
            </a>
          </Button>
          <Button size="lg" variant="outline" onClick={() => close("later")}>
            Remind me later
          </Button>
          <Button size="lg" variant="ghost" onClick={() => close("never")}>
            Don't show again
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
};
