import { ServerResponse } from "http";

// App assets and plugin chunks. Plugin entry files have no hash in their name
const HASHED_FILE =
  /(\/assets\/[^/]+-[\w-]{8}\.\w+(\.gz|\.br)?|-[\w-]{8}\.mjs)$/;

export const cacheHashedAssets = (res: ServerResponse, filePath: string) => {
  if (HASHED_FILE.test(filePath.replace(/\\/g, "/"))) {
    // Private because the response can carry a session cookie
    res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
  }
};
