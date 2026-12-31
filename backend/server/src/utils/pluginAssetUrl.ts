import { createHash } from "crypto";
import { existsSync, readFileSync } from "fs";
import path from "path";

import { pluginsPath, serverPluginApi } from "../pluginManager";

const cache = new Map<string, string>();

const findFile = (pluginName: string, file: string) =>
  serverPluginApi
    .getRegisteredServeStatic()
    .filter((x) => x.pluginName === pluginName)
    .map((x) => path.resolve(pluginsPath, pluginName, x.path, file))
    .find((x) => existsSync(x));

// Entry files keep their name between releases, so the hash avoids a cached one
export const pluginAssetUrl = (pluginName: string, file: string): string => {
  const url = `/plugin/${pluginName}/static/${file}`;
  const cached = cache.get(url);
  if (cached) return cached;

  const filePath = findFile(pluginName, file);
  if (!filePath) return url;

  const hash = createHash("sha256")
    .update(readFileSync(filePath))
    .digest("hex");
  const versioned = `${url}?v=${hash.slice(0, 10)}`;
  if (process.env.NODE_ENV === "production") {
    cache.set(url, versioned);
  }
  return versioned;
};
