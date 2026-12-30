import {
  uuidFromMediaIdOrUUIDOrMediaName,
  uuidFromPluginIdOrUUID,
} from "@repo/lib";
import * as Y from "yjs";

import { WithPgClient } from "../types";

const MEDIA_ID = /(?<![0-9a-z_])media_[0-9a-z]{26}(?![0-9a-z])/g;

export type PluginMedia = { pluginId: string; mediaUUID: string };

const addFound = (
  found: Map<string, Set<string>>,
  pluginId: string,
  value: unknown,
) => {
  if (value === undefined) return;
  const json = JSON.stringify(
    value instanceof Y.AbstractType ? value.toJSON() : value,
  );
  const mediaIds = json?.match(MEDIA_ID);
  if (!mediaIds) return;
  let set = found.get(pluginId);
  if (!set) {
    set = new Set();
    found.set(pluginId, set);
  }
  for (const mediaId of mediaIds) set.add(mediaId);
};

/**
 * Every file each plugin's scene and renderer data names
 */
export const findPluginMedia = (doc: Y.Doc): PluginMedia[] => {
  const found = new Map<string, Set<string>>();
  const state = doc.getMap();

  const data = state.get("data");
  if (data instanceof Y.Map) {
    for (const scene of data.values()) {
      if (!(scene instanceof Y.Map) || scene.get("type") !== "scene") continue;
      const children = scene.get("children");
      if (!(children instanceof Y.Map)) continue;
      for (const [pluginId, plugin] of children.entries()) {
        if (plugin instanceof Y.Map) {
          addFound(found, pluginId, plugin.get("pluginData"));
        }
      }
    }
  }

  const renderer = state.get("renderer");
  if (renderer instanceof Y.Map) {
    for (const renderData of renderer.values()) {
      if (!(renderData instanceof Y.Map)) continue;
      const scenes = renderData.get("children");
      if (!(scenes instanceof Y.Map)) continue;
      for (const plugins of scenes.values()) {
        if (!(plugins instanceof Y.Map)) continue;
        for (const [pluginId, pluginData] of plugins.entries()) {
          addFound(found, pluginId, pluginData);
        }
      }
    }
  }

  const result: PluginMedia[] = [];
  for (const [pluginId, mediaIds] of found) {
    let pluginUUID: string;
    try {
      pluginUUID = uuidFromPluginIdOrUUID(pluginId);
    } catch {
      continue;
    }
    for (const mediaId of mediaIds) {
      try {
        result.push({
          pluginId: pluginUUID,
          mediaUUID: uuidFromMediaIdOrUUIDOrMediaName(mediaId),
        });
      } catch {
        // Not a real id, eg. text that only looks like one
      }
    }
  }
  return result;
};

/**
 * Links each plugin to the files its data uses, so a file stays while any
 * scene still shows it.
 */
export const linkDocumentMedia = async (
  withPgClient: WithPgClient,
  projectId: string,
  doc: Y.Doc,
): Promise<number> => {
  const pluginMedia = findPluginMedia(doc);
  if (pluginMedia.length === 0) return 0;

  const { rowCount } = await withPgClient((client) =>
    client.query(
      `insert into app_public.project_medias (project_id, media_id, plugin_id)
       select p.id, m.id, f.plugin_id
       from unnest($2::uuid[], $3::uuid[]) as f(plugin_id, media_id)
       join app_public.projects p on p.id = $1
       join app_public.medias m
         on m.id = f.media_id and m.organization_id = p.organization_id
       on conflict (project_id, media_id, plugin_id) do nothing`,
      [
        projectId,
        pluginMedia.map((x) => x.pluginId),
        pluginMedia.map((x) => x.mediaUUID),
      ],
    ),
  );
  return rowCount ?? 0;
};
