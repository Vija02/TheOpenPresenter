import {
  SUPPORTED_AUDIO_EXTENSIONS,
  SUPPORTED_IMAGE_EXTENSIONS,
  SUPPORTED_VIDEO_EXTENSIONS,
  uuidFromMediaIdOrUUIDOrMediaName,
  uuidFromPluginIdOrUUID,
} from "@repo/lib";
import { logger } from "@repo/observability";
import { Upload } from "@tus/server";
import { backOff } from "exponential-backoff";
import { Request } from "express";
import type { Readable } from "stream";
import { StorageEngine } from "multer";
import sharp from "sharp";
import { TypeId, toUUID, typeidUnboxed } from "typeid-js";

import { WithPgClient } from "../types";
import { OurDataStore } from "./OurDataStore";
import { canProcessImages, multerProcessFileName } from "./helper";
import {
  MediaHandlerConstructor,
  MediaHandlerInterface,
  OurMulterRequest,
  UploadMediaParam,
} from "./types";

export const createMediaHandler = <T extends OurDataStore>(
  createStore: (withPgClient: WithPgClient) => T,
) => {
  return class MediaHandler implements MediaHandlerInterface {
    store: T;
    withPgClient: WithPgClient;

    constructor(withPgClient: WithPgClient) {
      this.store = createStore(withPgClient);
      this.withPgClient = withPgClient;
    }

    async uploadMedia({
      file,
      fileExtension,
      fileSize,
      userId,
      organizationId,
      creationDate,
      mediaId = typeidUnboxed("media"),
      originalFileName,
      isUserUploaded,
      isGuest,
      skipProcessing = false,
    }: UploadMediaParam) {
      const finalFileName = mediaId + "." + fileExtension;
      const openFile = typeof file === "function" ? file : null;
      try {
        return await backOff(
          async () => {
            const upload = new Upload({
              id: finalFileName,
              offset: 0,
              size: fileSize,
              creation_date: creationDate,
              metadata: {
                originalFileName: originalFileName ?? null,
                userId,
                organizationId,
                isUserUploaded: isUserUploaded ? "1" : "0",
                isGuest: isGuest ? "1" : "0",
              },
            });

            await this.store.create(upload);
            const src = openFile ? openFile() : (file as Readable);
            try {
              // Write to storage
              await this.store.write(src, upload.id, 0);
            } catch (err: any) {
              if (err?.Code === "NoSuchUpload") {
                logger.warn(
                  { err },
                  "uploadMedia: File not uploaded but resolving function as normal. This probably happens because the file has already been uploaded.",
                );
                return { mediaId, fileExtension, fileName: finalFileName };
              }
              throw err;
            } finally {
              // Releases the file handle when a failed attempt left it open
              if (openFile) src.destroy();
            }

            // Update is_complete flag
            const uuid = toUUID(mediaId as TypeId<string>);
            await this.withPgClient((client) =>
              client.query(
                `UPDATE app_public.medias
              SET 
                is_complete = $1
              WHERE id = $2
            `,
                [true, uuid],
              ),
            );

            if (!skipProcessing) {
              // Process media (image metadata extraction, video transcoding)
              await this.processCompletedMedia(finalFileName, {
                isUserUploaded,
              });
            }

            return { mediaId, fileExtension, fileName: finalFileName };
          },
          {
            retry: (err, attemptNumber) => {
              if (!openFile) {
                logger.warn(
                  { err },
                  "uploadMedia: Failed to upload; not retrying since the stream can't be replayed",
                );
                return false;
              }
              logger.warn(
                { err, attemptNumber },
                "uploadMedia: Failed to upload, retrying...",
              );
              return true;
            },
          },
        );
      } catch (err) {
        logger.error(
          { err },
          "uploadMedia: Failed to upload. Throwing an error",
        );
        throw err;
      }
    }

    async getReadable(mediaName: string) {
      return this.store.getReadable(mediaName);
    }

    async deleteMedia(mediaName: string) {
      try {
        return await backOff(
          async () => {
            await this.store.remove(mediaName);
          },
          {
            numOfAttempts: 3,
            retry: (err, attemptNumber) => {
              logger.warn(
                { err, attemptNumber },
                "deleteMedia: Failed to delete, retrying...",
              );
              return true;
            },
          },
        );
      } catch (err) {
        logger.error(
          { err },
          "deleteMedia: Failed to delete. Throwing an error",
        );
        throw err;
      }
    }

    async completeMedia(mediaName: string) {
      try {
        return await backOff(
          async () => {
            await this.store.complete(mediaName);
          },
          {
            numOfAttempts: 3,
            retry: (err, attemptNumber) => {
              logger.warn(
                { err, attemptNumber },
                "completeMedia: Failed to complete, retrying...",
              );
              return true;
            },
          },
        );
      } catch (err) {
        logger.error(
          { err },
          "completeMedia: Failed to complete. Throwing an error",
        );
        throw err;
      }
    }

    async createDependency(
      parentMediaIdOrUUID: string,
      childMediaIdOrUUID: string,
    ) {
      try {
        await this.withPgClient((client) =>
          client.query(
            `
            INSERT INTO app_public.media_dependencies(parent_media_id, child_media_id)
            VALUES($1, $2)
            ON CONFLICT (parent_media_id, child_media_id) DO NOTHING
          `,
            [
              uuidFromMediaIdOrUUIDOrMediaName(parentMediaIdOrUUID),
              uuidFromMediaIdOrUUIDOrMediaName(childMediaIdOrUUID),
            ],
          ),
        );
      } catch (err: any) {
        logger.error(
          { err },
          "createDependency: Failed to create media dependency",
        );
        throw err;
      }
    }

    async attachToProject(
      mediaIdOrUUID: string,
      projectId: string,
      pluginId: string,
    ) {
      try {
        await this.withPgClient((client) =>
          client.query(
            `
            INSERT INTO app_public.project_medias(project_id, media_id, plugin_id)
            VALUES($1, $2, $3)
            ON CONFLICT (project_id, media_id, plugin_id) DO NOTHING
          `,
            [
              projectId,
              uuidFromMediaIdOrUUIDOrMediaName(mediaIdOrUUID),
              uuidFromPluginIdOrUUID(pluginId),
            ],
          ),
        );
      } catch (err: any) {
        logger.error(
          { err },
          "attachToProject: Failed to attach media to a project",
        );
        throw err;
      }
    }
    async unlinkPlugin(
      pluginId: string,
      extraMetadata?: { mediaIdOrUUID?: string; projectId?: string },
    ) {
      try {
        const { mediaIdOrUUID, projectId } = extraMetadata || {};

        // Build WHERE clause dynamically based on provided parameters
        const conditions = ["plugin_id = $1"];
        const params = [uuidFromPluginIdOrUUID(pluginId)];

        if (mediaIdOrUUID) {
          conditions.push("media_id = $" + (params.length + 1));
          params.push(uuidFromMediaIdOrUUIDOrMediaName(mediaIdOrUUID));
        }

        if (projectId) {
          conditions.push("project_id = $" + (params.length + 1));
          params.push(projectId);
        }

        await this.withPgClient((client) =>
          client.query(
            `DELETE FROM app_public.project_medias WHERE ${conditions.join(" AND ")}`,
            params,
          ),
        );
      } catch (err: any) {
        logger.error({ err }, "unlinkPlugin: Failed to unlink plugin");
        throw err;
      }
    }

    async queueVideoTranscode(mediaUUID: string) {
      const transcodePipeline = process.env.VIDEO_TRANSCODE_PIPELINE || "hls";

      const taskName =
        transcodePipeline === "mp4"
          ? "medias__transcodeVideoToMP4"
          : "medias__transcodeVideoToHLS";

      const jobKey = `video_transcode_${mediaUUID}`;

      try {
        // Create initial metadata row
        await this.withPgClient((client) =>
          client.query(
            `
          INSERT INTO app_public.media_video_metadata (video_media_id)
          VALUES ($1)
          ON CONFLICT (video_media_id) DO NOTHING
        `,
            [mediaUUID],
          ),
        );

        await this.withPgClient((client) =>
          client.query(
            `
          SELECT graphile_worker.add_job(
            $1,
            payload := $2::json,
            queue_name := $3,
            job_key := $4
          );
        `,
            [taskName, JSON.stringify({ id: mediaUUID }), jobKey, jobKey],
          ),
        );
        logger.info(
          { mediaUUID, taskName, jobKey },
          "Queued video transcoding job",
        );
      } catch (err) {
        logger.error(
          { err, mediaUUID, taskName },
          "Failed to queue video transcoding job",
        );
        throw err;
      }
    }

    async queueAudioTranscode(
      mediaUUID: string,
      { normalizeLoudness }: { normalizeLoudness: boolean },
    ) {
      const taskName = "medias__transcodeAudio";
      const jobKey = `audio_transcode_${mediaUUID}`;

      try {
        await this.withPgClient((client) =>
          client.query(
            `
          INSERT INTO app_public.media_audio_metadata (audio_media_id, normalize_loudness)
          VALUES ($1, $2)
          ON CONFLICT (audio_media_id) DO NOTHING
        `,
            [mediaUUID, normalizeLoudness],
          ),
        );

        await this.withPgClient((client) =>
          client.query(
            `
          SELECT graphile_worker.add_job(
            $1,
            payload := $2::json,
            queue_name := $3,
            job_key := $4
          );
        `,
            [taskName, JSON.stringify({ id: mediaUUID }), jobKey, jobKey],
          ),
        );
        logger.info(
          { mediaUUID, taskName, jobKey },
          "Queued audio transcoding job",
        );
      } catch (err) {
        logger.error(
          { err, mediaUUID, taskName },
          "Failed to queue audio transcoding job",
        );
        throw err;
      }
    }

    async queueReadPdf(mediaUUID: string) {
      try {
        await this.withPgClient((client) =>
          client.query(
            `select graphile_worker.add_job(
               'medias__read_pdf', $1::json, job_key := $2,
               run_at := now() + interval '1 minute',
               max_attempts := 5
             )`,
            [JSON.stringify({ id: mediaUUID }), `read_pdf:${mediaUUID}`],
          ),
        );
      } catch (err) {
        // Not worth failing the upload over
        logger.warn({ err, mediaUUID }, "Failed to queue reading the PDF");
      }
    }

    async processCompletedMedia(
      mediaName: string,
      options?: { isUserUploaded?: boolean; normalizeLoudness?: boolean },
    ) {
      const splittedKey = mediaName.split(".");
      const mediaId = splittedKey[0]!;
      const fileExtension = splittedKey[1]!;
      const uuid = toUUID(mediaId as TypeId<string>);

      const isImage = SUPPORTED_IMAGE_EXTENSIONS.includes(
        "." + fileExtension.toLowerCase(),
      );
      const isVideo = SUPPORTED_VIDEO_EXTENSIONS.includes(
        "." + fileExtension.toLowerCase(),
      );
      const isAudio = SUPPORTED_AUDIO_EXTENSIONS.includes(
        "." + fileExtension.toLowerCase(),
      );

      // For images: extract and store metadata. Left empty where images
      // cannot be read, as for older media.
      if (isImage && canProcessImages()) {
        try {
          const readable = await this.store.getReadable(mediaName);
          const metadata = await new Promise<sharp.Metadata>(
            (resolve, reject) => {
              readable.pipe(
                sharp().metadata((err, metadata) => {
                  if (err) reject(err);
                  resolve(metadata);
                }),
              );
            },
          );

          await this.withPgClient((client) =>
            client.query(
              `INSERT INTO app_public.media_image_metadata (image_media_id, width, height)
              VALUES ($1, $2, $3) ON CONFLICT (image_media_id) DO UPDATE 
              SET 
                width = $2,
                height = $3
              `,
              [uuid, metadata?.width, metadata?.height],
            ),
          );
        } catch (err) {
          logger.error(
            { err, mediaName },
            "processCompletedMedia: Failed to extract image metadata",
          );
          throw err;
        }
      }

      // For videos: queue transcoding (if user-uploaded)
      if (isVideo && options?.isUserUploaded !== false) {
        await this.queueVideoTranscode(uuid);
      }

      // For audio: queue a playable copy (if user-uploaded)
      if (isAudio && options?.isUserUploaded !== false) {
        await this.queueAudioTranscode(uuid, {
          normalizeLoudness: options?.normalizeLoudness ?? true,
        });
      }

      if (fileExtension.toLowerCase() === "pdf") {
        await this.queueReadPdf(uuid);
      }
    }
  };
};

export const createMulterStorage = (MediaHandler: MediaHandlerConstructor) => {
  return class MulterFileStorage implements StorageEngine {
    mediaHandler: MediaHandlerInterface;

    constructor(withPgClient: WithPgClient) {
      this.mediaHandler = new MediaHandler(withPgClient);
    }

    async _handleFile(
      req: OurMulterRequest,
      file: Express.Multer.File,
      cb: (error?: any, info?: Partial<Express.Multer.File>) => void,
    ) {
      const { fileExtension } = multerProcessFileName(
        file,
        req.customMulterData,
      );

      try {
        const { fileName } = await this.mediaHandler.uploadMedia({
          file: file.stream,
          fileExtension,
          fileSize: req.customMulterData?.uploadLength!,
          originalFileName: file.originalname,
          // These should be validated on the calling method
          userId: req.customMulterData?.userId ?? null,
          organizationId: req.customMulterData?.organizationId!,
          mediaId: req.customMulterData?.mediaId,
          isGuest: req.customMulterData?.isGuest,
        });
        if (
          req.customMulterData?.mediaId &&
          req.customMulterData?.projectId &&
          req.customMulterData?.pluginId
        ) {
          await this.mediaHandler.attachToProject(
            req.customMulterData.mediaId,
            req.customMulterData.projectId,
            req.customMulterData.pluginId,
          );
        }

        cb(null, { filename: fileName });
      } catch (e) {
        cb(e);
      }
    }

    async _removeFile(
      _req: Request,
      file: Express.Multer.File,
      cb: (error?: any, info?: Partial<Express.Multer.File>) => void,
    ) {
      try {
        await this.mediaHandler.deleteMedia(file.filename);

        cb();
      } catch (e) {
        cb(e);
      }
    }
  };
};
