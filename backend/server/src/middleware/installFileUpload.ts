import { cloud, media } from "@repo/backend-shared";
import {
  ALLOWED_IMAGE_WIDTH,
  PROCESSED_IMAGE_FORMATS,
  SUPPORTED_IMAGE_EXTENSIONS,
  constructMediaName,
  extractMediaName,
  mediaIdFromUUID,
  streamToBuffer,
  uuidFromMediaId,
} from "@repo/lib";
import { logger } from "@repo/observability";
import { Server } from "@tus/server";
import express, { Express, static as staticMiddleware } from "express";
import fs from "fs";
import http from "http";
import { createProxyMiddleware } from "http-proxy-middleware";
import multer from "multer";
import os from "os";
import sharp from "sharp";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import { TypeId, fromString, toUUID, typeidUnboxed } from "typeid-js";

import { checkUserAuth } from "../utils/auth";
import { withPgClientFromPool } from "../utils/withPgClientFromPool";
import { getRootPgPool } from "./installDatabasePools";

export function getMediaObject(app: Express): media.MediaDataHandler {
  return app.get("mediaObject");
}
export function getMediaHandler(app: Express): media.MediaHandlerInterface {
  return app.get("mediaHandler");
}

// TODO: File size validation & increase caddy max_size
export default (app: Express) => {
  const rootPgPool = getRootPgPool(app);
  const rootWithPgClient = withPgClientFromPool(rootPgPool);
  const mediaObject = media[process.env.STORAGE_TYPE as "file" | "s3"];
  const mediaHandler = new mediaObject.mediaHandler(rootWithPgClient);
  app.set("mediaObject", mediaObject);
  app.set("mediaHandler", mediaHandler);

  app.use(["/media/data", "/media/processed"], (_req, res, next) => {
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    next();
  });

  // Handle serving the media
  if (process.env.STORAGE_PROXY) {
    if (
      process.env.STORAGE_PROXY === "local" &&
      process.env.STORAGE_TYPE === "file"
    ) {
      app.use(
        `/media/data`,
        staticMiddleware(media.UPLOADS_PATH, {
          immutable: true,
          maxAge: "1y",
        }),
      );
    } else if (isValidURL(process.env.STORAGE_PROXY)) {
      const apiProxy = createProxyMiddleware({
        target: process.env.STORAGE_PROXY,
        changeOrigin: true,
        on: {
          proxyRes: (proxyRes) => {
            proxyRes.headers["cache-control"] =
              "public, max-age=31536000, immutable";
          },
        },
      });
      app.use(`/media/data`, apiProxy);
    }
  }

  app.use(`/media/processed/:width/:mediaName`, async (req, res) => {
    const width = parseInt(req.params.width, 10);

    // Validate
    if (!ALLOWED_IMAGE_WIDTH.includes(width)) {
      res.status(400).send("Invalid image width");
      return;
    }

    let mediaDetails: ReturnType<typeof extractMediaName>;

    try {
      mediaDetails = extractMediaName(req.params.mediaName);
    } catch (e) {
      res.status(400).send("Invalid media name");
      return;
    }

    if (
      !SUPPORTED_IMAGE_EXTENSIONS.includes(`.${mediaDetails.extension}` as any)
    ) {
      res.status(400).send();
      return;
    }

    const format = req.query.format;
    if (
      format !== undefined &&
      !PROCESSED_IMAGE_FORMATS.includes(format as any)
    ) {
      res.status(400).send("Invalid image format");
      return;
    }
    // Served as it is where images cannot be processed.
    if (!media.canProcessImages()) {
      res.redirect(`/media/data/${req.params.mediaName}`);
      return;
    }

    const outputExtension =
      typeof format === "string" ? format : mediaDetails.extension;
    // A conversion still has work to do when no resize is needed
    const converting = outputExtension !== mediaDetails.extension;

    // If processed file exist, redirect to data URL
    try {
      const {
        rows: [row],
      } = await rootPgPool.query(
        `SELECT processed_media_id FROM app_public.media_image_sizes
        WHERE 
        image_media_id = $1 AND 
        width = $2 AND 
        file_type = $3
        `,
        [mediaDetails.uuid, width, outputExtension],
      );
      redirectForever(
        res,
        `/media/data/${constructMediaName(mediaIdFromUUID(row.processed_media_id), outputExtension)}`,
      );

      return;
    } catch (e) {}

    // If doesn't exist, then we do something
    try {
      // Get the metadata first
      const {
        rows: [mediaRow],
      } = await rootPgPool.query(
        `select m.*, mim.width, mim.height from app_public.medias m left join app_public.media_image_metadata mim on m.id = mim.image_media_id where m.id = $1`,
        [mediaDetails.uuid],
      );

      // If media doesn't exist, return 404
      if (!mediaRow) {
        res.status(404).send("Media not found");
        return;
      }

      // If requested size is bigger than original file, skip the resize and just give the original file
      if (!converting && mediaRow.width && width > mediaRow.width) {
        redirectForever(res, `/media/data/${req.params.mediaName}`);
        return;
      }

      let rawData = await mediaHandler.store.read(req.params.mediaName);

      // If image metadata doesn't exist, let's process that and store it to the db
      if (mediaRow.width === null || mediaRow.height === null) {
        logger.warn(
          { mediaId: mediaRow.id },
          "/media/processed endpoint: width or height not available on image. This should only happen on old data",
        );
        // Store in buffer as we consume, so that we can reuse it later
        const bufferPromise = streamToBuffer(rawData);
        const metadata = await new Promise<sharp.Metadata>(
          (resolve, reject) => {
            pipeline(
              rawData,
              sharp().metadata((err, metadata) => {
                if (err) reject(err);
                resolve(metadata);
              }),
            );
          },
        );
        const buffer = await bufferPromise;
        // Restore the stream to be used later on
        rawData = Readable.from(buffer);

        await rootPgPool.query(
          `INSERT INTO app_public.media_image_metadata (image_media_id, width, height)
            VALUES ($1, $2, $3) ON CONFLICT (image_media_id) DO UPDATE 
            SET 
              width = $2,
              height = $3
          `,
          [mediaDetails.uuid, metadata.width, metadata.height],
        );

        // Again, if requested size is bigger than original file, skip the resize and just give the original file
        if (!converting && metadata.width && width > metadata.width) {
          redirectForever(res, `/media/data/${req.params.mediaName}`);
          return;
        }
      }

      const processedMediaId = typeidUnboxed("media");

      const tempFilePath = os.tmpdir() + `/${processedMediaId}`;
      // Convert
      const transform = sharp({
        // Without this a converted GIF keeps only its first frame
        animated: converting && mediaDetails.extension === "gif",
      })
        .rotate()
        .resize({ width, withoutEnlargement: true })
        .withMetadata();
      if (outputExtension === "webp") {
        transform.webp({ quality: 90, alphaQuality: 100 });
      }
      await pipeline(rawData, transform, fs.createWriteStream(tempFilePath));

      // Upload to media
      await mediaHandler.uploadMedia({
        file: fs.createReadStream(tempFilePath),
        userId: mediaRow.user_id,
        organizationId: mediaRow.organization_id,
        isUserUploaded: false,
        fileSize: fs.statSync(tempFilePath).size,
        fileExtension: outputExtension,
        mediaId: processedMediaId,
      });

      // Add the record to DB
      await rootPgPool.query(
        `INSERT INTO app_public.media_image_sizes (image_media_id, processed_media_id, width, file_type)
          VALUES ($1, $2, $3, $4)
          ON CONFLICT (image_media_id, width, file_type)
          DO NOTHING
          `,
        [
          mediaDetails.uuid,
          uuidFromMediaId(processedMediaId),
          width,
          outputExtension,
        ],
      );

      // Create the dependency
      await mediaHandler.createDependency(
        mediaDetails.uuid,
        uuidFromMediaId(processedMediaId),
      );

      fs.rmSync(tempFilePath);

      redirectForever(
        res,
        `/media/data/${constructMediaName(processedMediaId, outputExtension)}`,
      );
    } catch (err) {
      logger.error({ err }, "/media/processed endpoint error");
      res.status(500).send("Error when processing image");
      return;
    }
  });

  // ================================== //
  // =========== Tus Upload =========== //
  // ================================== //
  const server = new Server({
    path: "/media/upload/tus",
    datastore:
      media[process.env.STORAGE_TYPE as "file" | "s3"].createTusStore(
        rootWithPgClient,
      ),
    respectForwardedHeaders: true,
    onIncomingRequest: async (req) => {
      if (req.method === "HEAD" && !req.headers["cloud-sync"]) {
        throw {
          status_code: 404,
          body: "The file for this url was not found\n",
        };
      }
    },
    onUploadCreate: async (req, res, upload) => {
      if (!req.headers["organization-id"]) {
        throw new Error("Missing organization-id header");
      }

      const organizationId = req.headers["organization-id"].toString();
      const projectId = req.headers["project-id"]?.toString();
      const pluginId = req.headers["plugin-id"]?.toString();

      try {
        const userId = await checkUserAuth(app, {
          organizationId: organizationId,
          sessionId: (req as OurRequest)?.user?.session_id ?? "",
          screenGuestSessionId: (req as OurRequest)?.session?.screenGuestSession
            ?.id,
          projectId,
        });
        // A connected instance syncing its media keeps derived media
        const syncedDerived =
          !!req.headers["cloud-sync"] &&
          req.headers["cloud-sync-user-uploaded"] === "0";
        return Promise.resolve({
          res,
          metadata: {
            originalFileName: upload.metadata?.filename ?? null,
            organizationId,
            userId,
            projectId: projectId ?? null,
            pluginId: pluginId ?? null,
            isUserUploaded: userId && !syncedDerived ? "1" : "0",
            isGuest: userId ? "0" : "1",
            normalizeLoudness:
              req.headers["normalize-loudness"]?.toString() === "0" ? "0" : "1",
          },
        });
      } catch (e) {
        throw new Error("You are not allowed to do this action.");
      }
    },
    namingFunction: (req, metadata) => {
      const fileExtension = media.extractFileExtension({
        explicitFileExtension: req.headers["file-extension"]?.toString(),
        originalFileName: metadata?.filename?.toString(),
      });

      let mediaId: string = typeidUnboxed("media");
      if (req.headers["custom-media-id"]) {
        mediaId = req.headers["custom-media-id"].toString();
        try {
          // This works as validation since it will throw if invalid
          fromString(mediaId, "media");
        } catch (e) {
          throw new Error("Invalid custom-media-id");
        }
      }

      return `${mediaId}.${fileExtension}`;
    },
    onUploadFinish: async (req, res, upload) => {
      const splittedKey = upload.id.split(".");
      const mediaId = splittedKey[0];
      const uuid = toUUID(mediaId as TypeId<string>);

      const origin = cloud.cloudSyncOriginFromHeaders(req.headers);
      const withPgClient =
        req.headers["cloud-sync"] && origin
          ? cloud.withCloudSyncOrigin(rootWithPgClient, origin)
          : rootWithPgClient;
      await withPgClient((client) =>
        client.query(
          `UPDATE app_public.medias
            SET 
              is_complete = $1
            WHERE id = $2
          `,
          [true, uuid],
        ),
      );

      // Synced media arrive with their derived media and metadata.
      if (!req.headers["cloud-sync"]) {
        const isUserUploaded = upload.metadata?.isUserUploaded === "1";
        await mediaHandler.processCompletedMedia(upload.id, {
          isUserUploaded,
          normalizeLoudness: upload.metadata?.normalizeLoudness !== "0",
        });
      } else if (splittedKey[1]?.toLowerCase() === "pdf") {
        await mediaHandler.queueReadPdf(uuid);
      }

      return res;
    },
  });
  const tusUploadServer = express();
  tusUploadServer.all("*", (req, res) => {
    server.handle(req, res);
  });

  app.use("/media/upload/tus", tusUploadServer);

  // ================================== //
  // ==== Form Data / Multer Upload === //
  // ================================== //
  const upload = multer({
    storage: new media[process.env.STORAGE_TYPE as "file" | "s3"].multerStorage(
      rootWithPgClient,
    ),
  });

  app.use(
    `/media/upload/form-data`,
    async (reqRaw, res, next) => {
      const req = reqRaw as media.OurMulterRequest;

      if (!req.headers["organization-id"]) {
        res.status(400).send("Missing organization-id header");
        return;
      }
      if (!req.headers["upload-length"]) {
        res.status(400).send("Missing upload-length header");
        return;
      }

      const uploadLength = parseInt(
        req.headers["upload-length"].toString(),
        10,
      );
      if (!Number.isSafeInteger(uploadLength)) {
        res.status(400).send("Invalid upload-length");
        return;
      }

      req.customMulterData = {
        organizationId: req.headers["organization-id"].toString(),
        projectId: req.headers["project-id"]?.toString(),
        pluginId: req.headers["plugin-id"]?.toString(),
        uploadLength,
        explicitFileExtension: req.headers["file-extension"]
          ? req.headers["file-extension"].toString()
          : undefined,
      };

      let mediaId: string = typeidUnboxed("media");
      if (req.headers["custom-media-id"]) {
        mediaId = req.headers["custom-media-id"].toString();
        try {
          // This works as validation since it will throw if invalid
          fromString(mediaId, "media");
        } catch (e) {
          res.status(400).send("Invalid custom-media-id");
        }
      }
      req.customMulterData.mediaId = mediaId;

      try {
        const userId = await checkUserAuth(app, {
          organizationId: req.customMulterData.organizationId ?? "",
          sessionId: (req as OurRequest)?.user?.session_id ?? "",
          screenGuestSessionId: (req as OurRequest)?.session?.screenGuestSession
            ?.id,
          projectId: req.customMulterData.projectId ?? "",
        });
        req.customMulterData.userId = userId ?? undefined;
        req.customMulterData.isGuest = userId == null;
      } catch (e) {
        res.status(403).send("You are not allowed to do this action.");
        return;
      }

      next();
    },
    // Handle the upload
    upload.single("file"),
    async (reqRaw, res) => {
      const req = reqRaw as media.OurMulterRequest;

      const { fileExtension } = media.multerProcessFileName(
        req.file as Express.Multer.File,
        req.customMulterData,
      );

      res.status(200).json({
        mediaId: req.customMulterData?.mediaId,
        fileExtension,
        fileName: req.file?.filename,
        originalFileName: req.file?.originalname,
        url: process.env.ROOT_URL + "/media/data/" + req.file?.filename,
      });
    },
  );
};

function redirectForever(res: express.Response, url: string) {
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  res.redirect(301, url);
}

function isValidURL(string: string) {
  try {
    new URL(string);
    return true;
  } catch {
    return false;
  }
}

interface OurRequest extends http.IncomingMessage {
  user?: { session_id: string };
  session?: { screenGuestSession?: { id?: string } };
}
