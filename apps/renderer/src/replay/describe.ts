import type { ActivityKind, ReplayMoment } from "@repo/lib";
import * as Y from "yjs";

import type { ReplayData } from "./engine";

export type Activity = { kind: ActivityKind; label: string };

type Titles = Record<string, string>;

/** Plugin state that changes with every click, or that nobody would recognise */
const QUIET_KEYS = new Set([
  "currentClickCount",
  "lastClickTimestamp",
  "transitionEndsAt",
  "isTransitioningBackwards",
  "backgroundRun",
  "timeAdjustment",
]);

const INDEX_KEYS = new Set(["currentSlideIndex", "slideIndex", "currentIndex"]);
const PICK_KEYS = new Set(["songId", "passageId", "activeVideoId"]);

const humanize = (key: string) =>
  key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .toLowerCase();

const asMap = (value: unknown) => (value instanceof Y.Map ? value : null);

const sceneName = (
  root: Y.Map<unknown>,
  sceneId: string | undefined,
  unnamed = "a scene",
) => {
  const name = asMap(asMap(root.get("data"))?.get(sceneId ?? ""))?.get("name");
  return typeof name === "string" && name ? name : unnamed;
};

const pluginOf = (
  root: Y.Map<unknown>,
  sceneId: string | undefined,
  pluginId: string | undefined,
) =>
  asMap(
    asMap(
      asMap(asMap(root.get("data"))?.get(sceneId ?? ""))?.get("children"),
    )?.get(pluginId ?? ""),
  );

const titleOf = (titles: Titles, name: unknown) => {
  if (typeof name !== "string") return "A plugin";
  if (titles[name]) return titles[name]!;
  const words = humanize(name);
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** The title or name of whatever in the plugin's data has this id */
const nameById = (data: unknown, id: string, depth = 0): string | null => {
  if (depth > 6) return null;
  if (data instanceof Y.Map) {
    if (data.get("id") === id) {
      const metadata = data.get("metadata");
      const name =
        data.get("title") ??
        data.get("name") ??
        data.get("reference") ??
        (metadata instanceof Y.Map ? metadata.get("title") : null);
      if (typeof name === "string" && name) return name;
    }
    for (const value of data.values()) {
      const found = nameById(value, id, depth + 1);
      if (found) return found;
    }
  } else if (data instanceof Y.Array) {
    for (const value of data.toArray()) {
      const found = nameById(value, id, depth + 1);
      if (found) return found;
    }
  }
  return null;
};

/** The song or passage picked in the program's scene, or else the scene */
const showing = (root: Y.Map<unknown>, programId: string) => {
  const program = asMap(asMap(root.get("renderer"))?.get(programId));
  const sceneId = program?.get("currentScene");
  if (typeof sceneId !== "string") return null;
  const scene = () => sceneName(root, sceneId, "Untitled scene");
  const states = asMap(asMap(program?.get("children"))?.get(sceneId));
  for (const [pluginId, state] of states?.entries() ?? []) {
    for (const key of PICK_KEYS) {
      const id = asMap(state)?.get(key);
      if (typeof id !== "string" || !id) continue;
      const data = pluginOf(root, sceneId, pluginId)?.get("pluginData");
      return {
        key: `${sceneId}/${id}`,
        title: () => nameById(data, id) ?? scene(),
      };
    }
  }
  return { key: sceneId, title: scene };
};

const describePluginState = (
  root: Y.Map<unknown>,
  titles: Titles,
  sceneId: string,
  pluginId: string,
  map: Y.Map<unknown>,
  keys: string[],
): Activity[] => {
  const plugin = pluginOf(root, sceneId, pluginId);
  const title = titleOf(titles, plugin?.get("plugin"));
  const activities: Activity[] = [];
  for (const key of keys) {
    if (key.startsWith("__") || QUIET_KEYS.has(key)) continue;
    const value = map.get(key);
    if (INDEX_KEYS.has(key)) {
      activities.push({
        kind: "present",
        label:
          typeof value === "number"
            ? `${title}: slide ${value + 1}`
            : `${title}: cleared`,
      });
    } else if (PICK_KEYS.has(key)) {
      const name =
        typeof value === "string"
          ? nameById(plugin?.get("pluginData"), value)
          : null;
      activities.push({
        kind: "present",
        label: value
          ? `${title}: ${name ?? "picked one"}`
          : `${title}: cleared`,
      });
    } else if (key === "isRunning") {
      activities.push({
        kind: "present",
        label: `${title}: ${value ? "started" : "stopped"}`,
      });
    } else {
      activities.push({ kind: "present", label: `${title}: ${humanize(key)}` });
    }
  }
  return activities;
};

const describeEvent = (
  event: Y.YEvent<any>,
  root: Y.Map<unknown>,
  titles: Titles,
): Activity[] => {
  const path = event.path.map(String);
  const keys =
    event instanceof Y.YMapEvent ? [...event.keysChanged].map(String) : [];
  const [top, a, b, c, d] = path;

  if (top === "renderer") {
    // renderer.<output>
    if (path.length === 2) {
      const output = asMap(asMap(root.get("renderer"))?.get(a!));
      return keys.flatMap((key): Activity[] => {
        if (key === "currentScene") {
          const sceneId = output?.get("currentScene");
          return [
            {
              kind: "screen",
              label:
                typeof sceneId === "string"
                  ? `Showed ${sceneName(root, sceneId)}`
                  : "Cleared the screen",
            },
          ];
        }
        if (key === "overlay") {
          const raw = output?.get("overlay");
          const overlay =
            raw instanceof Y.Map ? raw.get("type") : (raw as any)?.type;
          return [
            {
              kind: "screen",
              label:
                overlay === "black"
                  ? "Black screen"
                  : overlay === "white"
                    ? "White screen"
                    : overlay === "clear"
                      ? "Clear screen"
                      : "Back to the scene",
            },
          ];
        }
        return [{ kind: "setup", label: "Changed the screen layout" }];
      });
    }
    // renderer.<output>.children.<scene>.<plugin>[...]
    if (b === "children" && c && d) {
      const state = asMap(
        asMap(
          asMap(
            asMap(asMap(root.get("renderer"))?.get(a!))?.get("children"),
          )?.get(c),
        )?.get(d),
      );
      if (!state) return [];
      if (path.length === 5) {
        return describePluginState(root, titles, c, d, state, keys);
      }
      const title = titleOf(titles, pluginOf(root, c, d)?.get("plugin"));
      const key = path[5]!;
      if (key.startsWith("__") || QUIET_KEYS.has(key)) return [];
      return [
        {
          kind: "present",
          label:
            key === "videoStates"
              ? `${title}: playback`
              : `${title}: ${humanize(key)}`,
        },
      ];
    }
    return [];
  }

  if (top === "data") {
    if (path.length === 1) {
      return keys.map((key): Activity => {
        const change = (event as Y.YMapEvent<unknown>).changes.keys.get(key);
        const added = asMap(asMap(root.get("data"))?.get(key));
        if (change?.action === "delete") {
          const old = asMap(change.oldValue)?.get("name");
          return {
            kind: "scene",
            label: `Removed ${typeof old === "string" && old ? old : "a scene"}`,
          };
        }
        const kind = added?.get("type") === "section" ? "section" : "scene";
        return {
          kind: "scene",
          label: `Added ${kind} ${sceneName(root, key)}`,
        };
      });
    }
    if (path.length === 2) {
      if (keys.includes("name")) {
        return [{ kind: "scene", label: `Renamed to ${sceneName(root, a)}` }];
      }
      if (keys.includes("order")) {
        return [{ kind: "scene", label: "Reordered scenes" }];
      }
      return [];
    }
    if (b === "children") {
      const scene = sceneName(root, a);
      if (path.length === 3) {
        return keys.map((key): Activity => {
          const change = (event as Y.YMapEvent<unknown>).changes.keys.get(key);
          if (change?.action === "delete") {
            const old = asMap(change.oldValue)?.get("plugin");
            return {
              kind: "scene",
              label: `Removed ${titleOf(titles, old)} from ${scene}`,
            };
          }
          return {
            kind: "scene",
            label: `Added ${titleOf(titles, pluginOf(root, a, key)?.get("plugin"))} to ${scene}`,
          };
        });
      }
      const title = titleOf(titles, pluginOf(root, a, c)?.get("plugin"));
      return [{ kind: "edit", label: `Edited ${title} in ${scene}` }];
    }
    return [];
  }

  if (top === "outputs") return [{ kind: "setup", label: "Changed outputs" }];
  if (top === "looks") return [{ kind: "setup", label: "Changed looks" }];
  if (top === "meta" && keys.includes("name")) {
    return [{ kind: "setup", label: "Renamed the project" }];
  }
  if (path.length === 0) {
    return keys
      .filter((key) => key === "outputs" || key === "looks")
      .map((key) => ({ kind: "setup", label: `Changed ${key}` }));
  }
  return [];
};

/**
 * What each update from `from` on did, in words, and when each program moved
 * on to something else. Updates before `from` only build the document up
 */
export const describeUpdates = (
  data: ReplayData,
  from: number,
  titles: Titles,
): { activities: Activity[][]; moments: ReplayMoment[] } => {
  const doc = new Y.Doc();
  if (data.checkpoint) Y.applyUpdate(doc, data.checkpoint);
  const root = doc.getMap<unknown>();
  let collected: Activity[] = [];
  root.observeDeep((events) => {
    for (const event of events) {
      collected.push(...describeEvent(event, root, titles));
    }
  });

  const moments: ReplayMoment[] = [];
  const shown = new Map<string, string | null>();
  const noteMoments = (at: number) => {
    for (const programId of asMap(root.get("renderer"))?.keys() ?? []) {
      const now = showing(root, programId);
      const key = now?.key ?? null;
      if ((shown.get(programId) ?? null) === key) continue;
      shown.set(programId, key);
      moments.push({ at, programId, title: now?.title() ?? null });
    }
  };

  let started = false;
  const activities = data.updates.map((u) => {
    if (!started && u.at >= from) {
      started = true;
      noteMoments(from);
    }
    collected = [];
    Y.applyUpdate(doc, u.update);
    if (u.at < from) return [];
    noteMoments(u.at);
    const seen = new Set<string>();
    return collected.filter((activity) => {
      if (seen.has(activity.label)) return false;
      seen.add(activity.label);
      return true;
    });
  });
  if (!started) noteMoments(from);
  doc.destroy();
  return { activities, moments };
};
