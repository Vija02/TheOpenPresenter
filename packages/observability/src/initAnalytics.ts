import { appData } from "@repo/lib";
import posthog from "posthog-js";

export type AnalyticsSurface = "project" | "remote" | "renderer";

export type InitAnalyticsOptions = {
  surface: AnalyticsSurface;
  env: string;
};

// Most of the time we probably don't want to replay renderer
const isReplayEnabled = (surface: AnalyticsSurface) =>
  surface === "renderer"
    ? appData.getAnalyticsRendererReplayEnabled()
    : appData.getAnalyticsReplayEnabled();

// Set by the phone app before the page loads, when it shows the remote
const nativeAppProperties = () => {
  const app = (
    window as {
      __TOP_NATIVE_APP__?: {
        platform?: string;
        version?: string;
        connection?: string;
      };
    }
  ).__TOP_NATIVE_APP__;
  if (!app) return {};
  return {
    native_app: true,
    native_app_platform: app.platform,
    native_app_version: app.version,
    native_app_connection: app.connection,
  };
};

// Exposed by the Studio desktop app's preload
const desktopAppProperties = () => {
  const desktop = (
    window as {
      theOpenPresenterDesktop?: {
        shell?: string;
        platform?: string;
        appInfo?: { version?: string; deviceId?: string; mode?: string } | null;
      };
    }
  ).theOpenPresenterDesktop;
  if (!desktop) return {};
  return {
    desktop_app: true,
    desktop_shell: desktop.shell,
    desktop_platform: desktop.platform,
    studio_version: desktop.appInfo?.version,
    studio_device_id: desktop.appInfo?.deviceId,
    studio_mode: desktop.appInfo?.mode,
  };
};

// Only true once PostHog has actually been initialised
let isAnalyticsEnabled = false;

export const initAnalytics = ({ surface, env }: InitAnalyticsOptions) => {
  // Don't pollute analytics with local development traffic
  if (env === "development") {
    return;
  }

  const key = appData.getAnalyticsKey();

  if (!key) {
    return;
  }

  const replayEnabled = isReplayEnabled(surface);

  posthog.init(key, {
    api_host: appData.getAnalyticsHost(),
    ui_host: appData.getAnalyticsUiHost(),
    defaults: "2025-05-24",
    persistence: "localStorage+cookie",
    disable_session_recording: !replayEnabled,
    autocapture: true,
    capture_pageview: true,
    capture_pageleave: true,
    // We identify explicitly once the session's user is known.
    person_profiles: "identified_only",
    before_send: (event) => {
      if (!event) {
        return null;
      }

      return {
        ...event,
        properties: {
          ...event.properties,
          surface,
          deployment_env: env,
          ...nativeAppProperties(),
          ...desktopAppProperties(),
        },
      };
    },
  });
  isAnalyticsEnabled = true;
};

export type IdentifyOptions = {
  userId: string;
  organizationId?: string | null;
  organizationSlug?: string | null;
};

let hasIdentified = false;

export const identifyUser = ({
  userId,
  organizationId,
  organizationSlug,
}: IdentifyOptions) => {
  if (!isAnalyticsEnabled) {
    return;
  }

  posthog.identify(userId);
  hasIdentified = true;

  if (organizationId) {
    posthog.group("organization", organizationId, {
      ...(organizationSlug ? { slug: organizationSlug } : {}),
    });
  }
};

export const resetAnalytics = () => {
  if (!isAnalyticsEnabled || !hasIdentified) {
    return;
  }

  posthog.reset();
  hasIdentified = false;
};

export const captureEvent = (
  event: string,
  properties?: Record<string, unknown>,
) => {
  if (!isAnalyticsEnabled) {
    return;
  }

  posthog.capture(event, properties);
};

export const captureException = (error: Error) => {
  if (!isAnalyticsEnabled) {
    return;
  }

  posthog.captureException(error);
};
