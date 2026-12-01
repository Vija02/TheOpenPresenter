import type { ServerPluginApi } from "@repo/base-plugin/server";
import { streamToBuffer } from "@repo/lib";

import type { GoogleSlidesImportData } from "../../types";

/**
 * As .html, the media route would serve it as a page on our origin. Only
 * `gslide/proxy` serves it as HTML, with its nonce
 */
export const HTML_MEDIA_EXTENSION = "txt";

const CACHE_SIZE = 5;
const cache = new Map<string, string>();

type UploadContext = {
  organizationId: string;
  userId: string | null;
  projectId: string;
  pluginId: string;
  parentMediaIdOrUUID?: string;
};

export const uploadSlidesHtml = async (
  serverPluginApi: ServerPluginApi,
  html: string,
  ctx: UploadContext,
): Promise<string> => {
  const uploaded = await serverPluginApi.uploadMedia(
    Buffer.from(html, "utf8"),
    HTML_MEDIA_EXTENSION,
    {
      organizationId: ctx.organizationId,
      userId: ctx.userId,
      isGuest: ctx.userId == null,
      parentMediaIdOrUUID: ctx.parentMediaIdOrUUID,
      attachTo: { projectId: ctx.projectId, pluginId: ctx.pluginId },
    },
  );
  return uploaded.fileName;
};

const read = async (serverPluginApi: ServerPluginApi, mediaName: string) =>
  (
    await streamToBuffer(await serverPluginApi.media.getMedia(mediaName))
  ).toString("utf8");

/** Over a cloud bridge, the document arrives before media sync brings the file */
export const MEDIA_WAIT_MS = 20_000;
const MEDIA_RETRY_MS = 1_000;

export const isMissingMedia = (err: unknown) => {
  const e = err as {
    code?: string;
    name?: string;
    status_code?: number;
    statusCode?: number;
    $metadata?: { httpStatusCode?: number };
  } | null;
  return (
    e?.code === "ENOENT" ||
    e?.name === "NoSuchKey" ||
    e?.name === "NotFound" ||
    e?.status_code === 404 ||
    e?.statusCode === 404 ||
    e?.$metadata?.httpStatusCode === 404
  );
};

const readWhenAvailable = async (
  serverPluginApi: ServerPluginApi,
  mediaName: string,
): Promise<string> => {
  const giveUpAt = Date.now() + MEDIA_WAIT_MS;
  for (;;) {
    try {
      return await read(serverPluginApi, mediaName);
    } catch (err) {
      if (!isMissingMedia(err) || Date.now() + MEDIA_RETRY_MS > giveUpAt) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, MEDIA_RETRY_MS));
    }
  }
};

export const loadSlidesHtml = async (
  serverPluginApi: ServerPluginApi,
  importData: GoogleSlidesImportData,
): Promise<string> => {
  const mediaName = importData.htmlMediaName;
  // Not moved by the upgrade task yet
  if (!mediaName) return importData.html ?? "";

  const cached = cache.get(mediaName);
  if (cached !== undefined) {
    cache.delete(mediaName);
    cache.set(mediaName, cached);
    return cached;
  }

  const html = await readWhenAvailable(serverPluginApi, mediaName);
  cache.set(mediaName, html);
  if (cache.size > CACHE_SIZE) {
    cache.delete(cache.keys().next().value!);
  }
  return html;
};
