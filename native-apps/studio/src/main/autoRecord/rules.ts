import { randomUUID } from "crypto";

import {
  type AudioChannel,
  type AudioSetup,
  checkChannels,
} from "../audio/setup";
import { type ScreenSource, trimHost } from "../screens/config";
import { sameHost } from "../settings/host";
import { store } from "../settings/store";

/** One organization on one server. Its synced copy may have another slug */
export type OrgPlace = { source: ScreenSource; slug: string };

export type RecordScope =
  | { kind: "all" }
  | { kind: "organization"; orgName: string; places: OrgPlace[] }
  | {
      kind: "category";
      orgName: string;
      places: OrgPlace[];
      /** The same on both sides of a sync */
      categoryId: string;
      categoryName: string;
    }
  | {
      kind: "project";
      source: ScreenSource;
      projectId: string;
      projectName: string;
    };

export type RecordWith = {
  kind: "audio";
  deviceId: string;
  deviceName: string;
  channels: AudioChannel[];
};

export type AutoRecordRule = {
  id: string;
  what: RecordWith;
  scope: RecordScope;
};

const KEY = "autoRecordRules";
const MAX_RULES = 50;
const MAX_PLACES = 20;

/** Saved in Kiosk settings. Never for one project: that's a session */
export const getRules = (): AutoRecordRule[] => {
  const saved = store.get<unknown>(KEY);
  return Array.isArray(saved)
    ? saved.flatMap((r) => {
        const rule = checkRule(r);
        return rule && rule.scope.kind !== "project" ? rule : [];
      })
    : [];
};

export const saveRule = (input: unknown): AutoRecordRule => {
  const rule = checkRule({
    ...(input as object),
    id: (input as { id?: unknown })?.id ?? randomUUID(),
  });
  if (!rule || rule.scope.kind === "project") {
    throw new Error("This recording rule isn't valid.");
  }
  const rules = getRules();
  const index = rules.findIndex((r) => r.id === rule.id);
  if (index === -1) {
    if (rules.length >= MAX_RULES) throw new Error("There are too many rules.");
    rules.push(rule);
  } else {
    rules[index] = rule;
  }
  store.set(KEY, rules);
  return rule;
};

export const removeRule = (id: string): void => {
  store.set(
    KEY,
    getRules().filter((r) => r.id !== id),
  );
};

/** From a project's Recording window, until it's stopped or the app quits */
let sessions: AutoRecordRule[] = [];

export const getSessions = (): AutoRecordRule[] => sessions;

export const projectSession = (
  source: ScreenSource,
  projectId: string,
): AutoRecordRule | undefined =>
  sessions.find(
    (r) =>
      r.scope.kind === "project" &&
      sameSource(r.scope.source, source) &&
      r.scope.projectId === projectId,
  );

/** One device per project; null stops it */
export const setSession = (
  source: ScreenSource,
  project: { id: string; name: string },
  what: unknown,
): void => {
  const existing = projectSession(source, project.id);
  sessions = sessions.filter((r) => r !== existing);
  if (what === null) return;
  const rule = checkRule({
    id: existing?.id ?? `session-${randomUUID()}`,
    what: { ...(what as object), kind: "audio" },
    scope: {
      kind: "project",
      source,
      projectId: project.id,
      projectName: project.name,
    },
  });
  if (!rule) throw new Error("Choose a device and its channels first.");
  sessions.push(rule);
};

export const knownSetups = (): AudioSetup[] => {
  const setups: AudioSetup[] = [];
  for (const { what } of [...sessions].reverse().concat(getRules())) {
    if (
      !setups.some(
        (s) => s.deviceId === what.deviceId && s.deviceName === what.deviceName,
      )
    ) {
      setups.push({
        deviceId: what.deviceId,
        deviceName: what.deviceName,
        channels: what.channels,
      });
    }
  }
  return setups;
};

export const sameSource = (a: ScreenSource, b: ScreenSource): boolean =>
  a.kind === "local"
    ? b.kind === "local"
    : b.kind === "remote" && sameHost(a.host, b.host);

export const samePlace = (a: OrgPlace, b: OrgPlace): boolean =>
  sameSource(a.source, b.source) && a.slug === b.slug;

const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max;

const checkSource = (input: unknown): ScreenSource | null => {
  const source = (input ?? {}) as Partial<ScreenSource>;
  if (source.kind === "local") return { kind: "local" };
  if (source.kind !== "remote" || !isText(source.host, 500)) return null;
  try {
    const url = new URL(source.host);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return { kind: "remote", host: trimHost(url.origin + url.pathname) };
  } catch {
    return null;
  }
};

/** Null unless it's whole: it comes from a window or a file */
export const checkRule = (input: unknown): AutoRecordRule | null => {
  const rule = (input ?? {}) as Partial<AutoRecordRule>;
  const what = (rule.what ?? {}) as Partial<RecordWith>;
  if (
    !isText(rule.id, 100) ||
    what.kind !== "audio" ||
    !isText(what.deviceId, 500) ||
    !isText(what.deviceName, 500)
  ) {
    return null;
  }
  const channels = checkChannels(what.channels);
  const scope = checkScope(rule.scope);
  if (!channels || !channels.some((c) => c.record) || !scope) return null;
  return {
    id: rule.id,
    what: {
      kind: "audio",
      deviceId: what.deviceId,
      deviceName: what.deviceName,
      channels,
    },
    scope,
  };
};

const checkScope = (input: unknown): RecordScope | null => {
  const scope = (input ?? {}) as Record<string, unknown>;
  if (scope.kind === "all") return { kind: "all" };
  if (scope.kind === "project") {
    const source = checkSource(scope.source);
    if (
      !source ||
      !isText(scope.projectId, 100) ||
      !isText(scope.projectName, 500)
    ) {
      return null;
    }
    return {
      kind: "project",
      source,
      projectId: scope.projectId,
      projectName: scope.projectName,
    };
  }
  const places = checkPlaces(scope.places);
  if (!places || !isText(scope.orgName, 500)) return null;
  const org = { orgName: scope.orgName, places };
  if (scope.kind === "organization") return { kind: "organization", ...org };
  if (
    scope.kind !== "category" ||
    !isText(scope.categoryId, 100) ||
    !isText(scope.categoryName, 500)
  ) {
    return null;
  }
  return {
    kind: "category",
    ...org,
    categoryId: scope.categoryId,
    categoryName: scope.categoryName,
  };
};

const checkPlaces = (input: unknown): OrgPlace[] | null => {
  if (!Array.isArray(input) || input.length === 0) return null;
  const places: OrgPlace[] = [];
  for (const item of input.slice(0, MAX_PLACES) as unknown[]) {
    const place = (item ?? {}) as Partial<OrgPlace>;
    const source = checkSource(place.source);
    if (!source || !isText(place.slug, 200)) return null;
    places.push({ source, slug: place.slug });
  }
  return places;
};
