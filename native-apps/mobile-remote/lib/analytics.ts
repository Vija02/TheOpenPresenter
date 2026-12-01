import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import PostHog from "posthog-react-native";

import { isDefaultServer } from "./server";

const KEY = process.env.EXPO_PUBLIC_ANALYTICS_KEY;
const HOST =
  process.env.EXPO_PUBLIC_ANALYTICS_HOST || "https://eu.i.posthog.com";

let client: PostHog | null = null;

export const getPosthog = () => client;

const create = (key: string) =>
  new PostHog(key, {
    host: HOST,
    customStorage: AsyncStorage,
    personProfiles: "identified_only",
    captureAppLifecycleEvents: true,
    errorTracking: {
      autocapture: { uncaughtExceptions: true, unhandledRejections: true },
    },
    // Without expo-application, so updates can still ship over the air
    customAppProperties: (props) => ({
      ...props,
      $app_name: "TheOpenPresenter",
      $app_namespace: "com.theopenpresenter.mobile",
      $app_version: Constants.expoConfig?.version ?? null,
    }),
  });

// reset() wipes the opt-out and super properties, so set them again after it
const applyServerState = () => {
  if (!client) return;
  if (isDefaultServer()) {
    client.optIn();
    client.register({ surface: "mobile" });
  } else {
    client.optOut();
  }
};

/**
 * Call once the server is known. Self-hosted servers keep their own analytics
 * (if any), so we only send while the app is on the default server. The
 * client is created here, not on import, so nothing is sent before we know.
 */
export function syncAnalyticsToServer() {
  // Local builds would pollute the numbers
  if (!KEY || __DEV__) return;
  if (!client) {
    if (!isDefaultServer()) return;
    client = create(KEY);
  } else if (!isDefaultServer()) {
    client.reset();
  }
  applyServerState();
}

export function identifyUser(user: { id: string }) {
  if (!client || !isDefaultServer()) return;
  client.identify(user.id);
}

export function setAnalyticsOrganization(
  org: { id: string; slug: string } | null,
) {
  if (!client || !org || !isDefaultServer()) return;
  client.group("organization", org.id, { slug: org.slug });
}

export function resetAnalytics() {
  if (!client) return;
  client.reset();
  applyServerState();
}

export function captureEvent(
  event: string,
  properties?: Record<string, string | number | boolean | null>,
) {
  if (!isDefaultServer()) return;
  client?.capture(event, properties);
}

export function captureScreen(route: string) {
  if (!isDefaultServer()) return;
  client?.screen(route);
}
