import { invoke, listen } from "../bridge/ipc";

/**
 * PostHog for the shell's own pages, with session recording. Main decides
 * whether it is on and who the user is, so every window and main agree.
 */

type AnalyticsConfig = {
  enabled: boolean;
  key: string;
  host: string;
  distinctId: string;
  userId: string | null;
  properties: Record<string, unknown>;
};

/** The page's name, e.g. "onboarding". */
function pageName(): string {
  const file = location.pathname.split("/").pop() ?? "";
  return file.replace(/\.html$/, "") || "unknown";
}

/** file:// URLs carry the install path, and with it the user's name. */
function studioUrl(url: unknown): unknown {
  if (typeof url !== "string" || !url.startsWith("file:")) return url;
  try {
    const parsed = new URL(url);
    const file = parsed.pathname
      .split("/")
      .pop()
      ?.replace(/\.html$/, "");
    return `studio://${file ?? "unknown"}${parsed.hash}`;
  } catch {
    return "studio://unknown";
  }
}

const URL_PROPERTIES = [
  "$current_url",
  "$referrer",
  "$initial_current_url",
  "$initial_referrer",
  "$prev_pageview_pathname",
];

type RrwebEvent = { type?: number; data?: { href?: string } };

function scrub(event: { properties: Record<string, unknown> }) {
  const props = event.properties;
  for (const key of URL_PROPERTIES) {
    if (key in props) props[key] = studioUrl(props[key]);
  }
  if (typeof props.$pathname === "string" && location.protocol === "file:") {
    props.$pathname = `/${pageName()}`;
  }
  // Recording meta events carry the page's href too.
  const snapshots = props.$snapshot_data;
  if (Array.isArray(snapshots)) {
    for (const snap of snapshots as RrwebEvent[]) {
      if (snap?.type === 4 && snap.data?.href) {
        snap.data.href = studioUrl(snap.data.href) as string;
      }
    }
  }
  return event;
}

let started = false;

/** `record: false` for passive displays, which only make long, empty recordings. */
export async function initAnalytics({ record = true } = {}): Promise<void> {
  if (started || !window.theOpenPresenterDesktop) return;
  started = true;

  let config: AnalyticsConfig;
  try {
    config = await invoke<AnalyticsConfig>("analytics:config");
  } catch {
    return;
  }
  if (!config.enabled || !config.key) return;

  // The full bundle with the recorder built in: these pages may not load
  // scripts. Loaded only when on, as it is large.
  const { default: posthog } = await import(
    "posthog-js/dist/module.full.no-external"
  );

  posthog.init(config.key, {
    api_host: config.host,
    defaults: "2025-05-24",
    persistence: "localStorage",
    person_profiles: "identified_only",
    disable_external_dependency_loading: true,
    disable_session_recording: !record,
    capture_exceptions: true,
    autocapture: true,
    capture_pageview: "history_change",
    capture_pageleave: true,
    bootstrap: {
      distinctID: config.distinctId,
      isIdentifiedID: !!config.userId,
    },
    before_send: (event) => (event ? (scrub(event) as typeof event) : event),
  });
  posthog.register({ ...config.properties, studio_page: pageName() });

  listen<AnalyticsConfig>("analytics:config", (next) => {
    if (!next.enabled) {
      posthog.opt_out_capturing();
      return;
    }
    if (next.userId && posthog.get_distinct_id() !== next.userId) {
      posthog.identify(next.userId);
    } else if (!next.userId && config.userId) {
      posthog.reset();
    }
    config = next;
    posthog.register({ ...next.properties, studio_page: pageName() });
  });
}
