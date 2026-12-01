import type { ServerPluginApi } from "@repo/base-plugin/server";
import {
  extractMediaName,
  isPubliclyAccessibleUrl,
  streamToBuffer,
} from "@repo/lib";
import { logger } from "@repo/observability";
import axios from "axios";

import { loadedContext, loadedPlugins, loadedYjsData } from "../loadedState";
import type {
  GoogleSlidesImportData,
  ImageImportData,
  LinkRequest,
  LinkedFile,
  PdfImportData,
  PptImportData,
} from "../types";
import { createImageProcessor } from "./googleSlides/cacheGoogleSlideImage";
import {
  downloadDriveFile,
  getDrivePowerPointType,
} from "./googleSlides/drivePowerPoint";
import { createDriveVideoFetcher } from "./googleSlides/driveVideos";
import { uploadSlidesHtml } from "./googleSlides/htmlMedia";
import { googleUrl } from "./googleSlides/oauth";
import { processHtml } from "./googleSlides/processHtml";
import { extractSlideData } from "./googleSlides/slideData/slideDataExtractor";
import {
  buildSlideVideoDocs,
  collectDriveVideos,
  planSlideSteps,
} from "./googleSlides/slideVideos";
import type { ImportHelpers } from "./helpers";
import { convertPptToPdfViaOfficeOnline } from "./office/convertPptToPdf";
import { fetchOfficeSlideshow } from "./office/fetchOfficeSlideshow";
import { hashFile } from "./office/local/linkedFiles";
import {
  convertPptWithFallback,
  offlineUnavailableMessage,
} from "./office/local/localPptToPdf";
import { isOnline } from "./office/network";
import {
  storeOfficeSlideshow,
  warmOfficeSprites,
} from "./office/officeSlideshowImport";
import {
  extractPptxSlideNotes,
  notesForPages,
} from "./office/pptxSpeakerNotes";
import {
  deleteOldMedia,
  processPdfToThumbnails,
  startThumbnailWorker,
  uploadPdfAndPrepare,
} from "./pdfPipeline";
import { htmlNotesToPlainText, normalizeSpeakerNotes } from "./speakerNotes";

/**
 * Reads speaker notes straight out of the uploaded .pptx. The PDF we present
 * from carries no notes, so this is the only chance to keep them.
 */
const readPptSpeakerNotes = async (
  readPptx: () => Promise<Buffer>,
  slideCount: number,
  log: typeof logger,
): Promise<string[] | undefined> => {
  try {
    const slides = extractPptxSlideNotes(await readPptx());
    if (!slides) return undefined;

    const notes = notesForPages(slides, slideCount);
    if (!notes) {
      log.warn(
        { notesCount: slides.length, slideCount },
        "Speaker notes count doesn't match the converted slide count, skipping",
      );
      return undefined;
    }

    return normalizeSpeakerNotes(notes);
  } catch (err) {
    log.warn({ err }, "Could not read speaker notes from the PowerPoint file");
    return undefined;
  }
};

/**
 * A logged-out read of a deck that isn't shared publicly gets a 404, or is
 * sent to Google's sign-in page, rather than the content asked for. The PDF is
 * only read once the embed worked, so its refusal means downloading is off.
 */
const assertPublicGoogleResponse = (
  res: { status: number; headers: Record<string, unknown>; request?: any },
  kind: "embed" | "pdf",
) => {
  const finalUrl: string | undefined = res.request?.res?.responseUrl;
  const contentType = String(res.headers["content-type"] ?? "");
  const isSignIn =
    !!finalUrl && new URL(finalUrl).hostname === "accounts.google.com";
  const expected = kind === "embed" ? "text/html" : "application/pdf";

  if (res.status === 404) {
    throw new Error("Couldn't find that presentation. Check the link.");
  }
  if (res.status === 429 || res.status >= 500) {
    throw new Error("Google Slides isn't responding. Try again in a minute.");
  }
  if (
    isSignIn ||
    res.status === 401 ||
    res.status === 403 ||
    !contentType.startsWith(expected)
  ) {
    throw new Error(
      kind === "embed"
        ? 'That presentation isn\'t public. Set it to "Anyone with the link" in Google Slides.'
        : "The owner has turned off downloading for this presentation. Connect your Google account instead.",
    );
  }
  if (res.status < 200 || res.status >= 300) {
    throw new Error("Google Slides returned an error. Try again.");
  }
};

export const createImporters = (
  serverPluginApi: ServerPluginApi,
  { getBaseImport, finalizeImport, withHeldProject }: ImportHelpers,
) => {
  const fetchDriveVideos = withHeldProject(
    createDriveVideoFetcher(serverPluginApi).fetchDriveVideos,
  );

  /**
   * Import a PowerPoint file via Office Online, or this computer's PowerPoint
   * when offline or when Office Online fails.
   */
  const importPpt = async ({
    pluginId,
    mediaName,
    name,
    replaceImportId,
    userId,
    link,
  }: {
    pluginId: string;
    mediaName: string;
    name?: string;
    replaceImportId?: string;
    userId: string | null;
    link?: LinkRequest;
  }) => {
    const log = logger.child({ pluginId, mediaName, replaceImportId });
    const loadedPlugin = loadedPlugins[pluginId]!;
    const loadedContextData = loadedContext[pluginId]!;

    const readPptx = async () =>
      streamToBuffer(await serverPluginApi.media.getMedia(mediaName));

    // A save landing after the slides were replaced or removed would add them back
    const checkStillThere = () => {
      if (
        link &&
        replaceImportId &&
        !loadedPlugin.pluginData.imports[replaceImportId]
      ) {
        throw new Error("These slides were replaced or removed.");
      }
    };
    checkStillThere();
    // Two windows can hear the same save; let the first one do it
    if (
      link &&
      replaceImportId &&
      Object.values(loadedPlugin.pluginData.imports).some(
        (imp) => imp._isFetching && imp.replaceImportId === replaceImportId,
      )
    ) {
      throw new Error("These slides are already updating.");
    }
    const replaced = replaceImportId
      ? loadedPlugin.pluginData.imports[replaceImportId]
      : undefined;
    const linkedFile: LinkedFile | undefined = link && {
      ...link,
      mediaName,
      sha256: hashFile(await readPptx()),
    };
    const replacedLink =
      replaced?.type === "ppt" ? replaced.linkedFile : undefined;

    const newImport = {
      ...getBaseImport("ppt", name, replaceImportId),
      ...(linkedFile && { linkedFile }),
    } as PptImportData;
    loadedPlugin.pluginData.imports[newImport.importId] = newImport;

    const convertViaOfficeOnline = async () => {
      if (!process.env.ROOT_URL) {
        throw new Error(
          "ROOT_URL env var missing. It is required so Office Online can fetch the uploaded file.",
        );
      }
      const rootUrl = process.env.PUBLIC_ROOT_URL ?? process.env.ROOT_URL;
      let publicPptUrl: string;

      if (isPubliclyAccessibleUrl(rootUrl)) {
        publicPptUrl = `${rootUrl}/media/data/${mediaName}`;
      } else {
        if (!(await isOnline())) {
          throw new Error(offlineUnavailableMessage());
        }
        // Local/self-host with internet access:
        // Proxy our files through cloud server
        const proxyRes = await axios.post(
          `${rootUrl}/device/host/media-proxy-url`,
          { mediaName, organizationId: loadedContextData.organizationId },
          {
            headers: { "x-top-csrf-protection": "1" },
            validateStatus: () => true,
          },
        );
        if (proxyRes.status !== 200 || !proxyRes.data?.url) {
          log.error(
            { status: proxyRes.status, data: proxyRes.data },
            "Failed to get media proxy url",
          );
          throw new Error(
            "Unable to convert PowerPoint on this device. Please make sure you are connected the internet.",
          );
        }
        publicPptUrl = proxyRes.data.url as string;
      }

      log.info({ publicPptUrl }, "Converting PPT to PDF via Office Online...");

      // Captured alongside the PDF so the deck can play its animations.
      const slideshowPromise = fetchOfficeSlideshow(publicPptUrl, log).catch(
        (err) => {
          log.warn(
            { err },
            "Could not capture the PowerPoint slideshow, importing as images",
          );
          return null;
        },
      );

      return {
        pdfBuffer: await convertPptToPdfViaOfficeOnline(publicPptUrl, log),
        slideshowPromise: slideshowPromise as typeof slideshowPromise | null,
      };
    };

    try {
      const { pdfBuffer, slideshowPromise, source } =
        await convertPptWithFallback(
          {
            readPptx,
            extension: extractMediaName(mediaName).extension,
            viaOfficeOnline: convertViaOfficeOnline,
            localExtras: { slideshowPromise: null },
          },
          log,
        );
      (
        loadedPlugin.pluginData.imports[newImport.importId] as PptImportData
      ).source = source;
      log.info({ source }, "PPT converted to PDF");

      const {
        fileNames,
        workerPromise,
        uploadedPdfFileName,
        uploadedPdfMediaId,
      } = await processPdfToThumbnails(
        {
          serverPluginApi,
          organizationId: loadedContextData.organizationId,
          userId,
          projectId: loadedContextData.projectId,
          pluginId,
        },
        pdfBuffer,
        log,
        undefined,
        extractMediaName(mediaName).mediaId,
      );

      loadedPlugin.pluginData.imports[newImport.importId]!.thumbnailLinks =
        fileNames;
      loadedPlugin.pluginData.imports[newImport.importId]!.slideClickCounts =
        fileNames.map(() => 0);
      loadedPlugin.pluginData.imports[newImport.importId]!.slideIds =
        fileNames.map((_, i) => String(i));
      loadedPlugin.pluginData.imports[newImport.importId]!.pdfMediaName =
        uploadedPdfFileName;

      const speakerNotes = await readPptSpeakerNotes(
        readPptx,
        fileNames.length,
        log,
      );
      if (speakerNotes) {
        loadedPlugin.pluginData.imports[newImport.importId]!.speakerNotes =
          speakerNotes;
      }

      const slideshow = slideshowPromise && (await slideshowPromise);
      const officeFields =
        slideshow &&
        (await storeOfficeSlideshow(
          slideshow,
          {
            serverPluginApi,
            organizationId: loadedContextData.organizationId,
            userId,
            projectId: loadedContextData.projectId,
            pluginId,
            parentMediaId: uploadedPdfMediaId,
            pageCount: fileNames.length,
          },
          log,
        ).catch((err) => {
          log.warn({ err }, "Could not store the PowerPoint slideshow");
          return null;
        }));
      if (officeFields) {
        const target = loadedPlugin.pluginData.imports[
          newImport.importId
        ] as PptImportData;
        target.office = officeFields.office;
        target.slideClickCounts = officeFields.slideClickCounts;
        target.slideClickDurations = officeFields.slideClickDurations;
        target.slideAutoplayDurations = officeFields.slideAutoplayDurations;
        target.slideTransitionDurations = officeFields.slideTransitionDurations;
      }

      // Wait for thumbnails to be uploaded
      await workerPromise;

      checkStillThere();
      loadedPlugin.pluginData.imports[newImport.importId]!._isFetching = false;

      finalizeImport({
        loadedPlugin,
        newImportId: newImport.importId,
        slideCount: fileNames.length,
        replaceImportId,
      });
      if (replacedLink && replacedLink.mediaName !== mediaName) {
        deleteOldMedia(serverPluginApi, [replacedLink.mediaName]);
      }

      if (officeFields) {
        // In the background: the deck is usable now, this only speeds up its
        // first showing
        void warmOfficeSprites(officeFields.office, process.env.ROOT_URL!, log);
      }

      return { importId: newImport.importId };
    } catch (err) {
      const { [newImport.importId]: _, ...remaining } =
        loadedPlugin.pluginData.imports;
      loadedPlugin.pluginData.imports = remaining;
      log.error({ err }, "Failed to import PPT");
      // The old slides stay; say why they didn't update
      const stillThere = replaceImportId
        ? loadedPlugin.pluginData.imports[replaceImportId]
        : undefined;
      if (link && stillThere?.type === "ppt" && stillThere.linkedFile) {
        stillThere.linkedFile.error = String((err as Error)?.message ?? err);
      }
      throw err;
    }
  };

  /**
   * Import a Google Slides deck. With a token it reads through the user's
   * Google account; without one the deck must be shared with "Anyone with the
   * link", and is read the way a logged-out visitor would.
   */
  const importGoogleSlidesDeck = async ({
    pluginId,
    presentationId,
    token,
    name,
    replaceImportId,
    userId,
    googleConnectionId = null,
  }: {
    pluginId: string;
    presentationId: string;
    token: string | null;
    name?: string;
    replaceImportId?: string;
    userId: string | null;
    googleConnectionId?: string | null;
  }) => {
    const log = logger.child({
      pluginId,
      presentationId,
      replaceImportId,
    });

    // A PowerPoint in Drive has no Slides embed: import it as a PowerPoint
    const powerPoint = token
      ? await getDrivePowerPointType(presentationId, token)
      : null;
    if (powerPoint) {
      log.info("Picked file is a PowerPoint, importing as one");
      const context = loadedContext[pluginId]!;
      const buffer = await downloadDriveFile(presentationId, token!);
      const uploaded = await serverPluginApi.uploadMedia(
        buffer,
        powerPoint.extension,
        {
          organizationId: context.organizationId,
          userId,
          isGuest: userId == null,
          attachTo: { projectId: context.projectId, pluginId },
        },
      );
      return importPpt({
        pluginId,
        mediaName: uploaded.fileName,
        name: name ?? powerPoint.name ?? undefined,
        replaceImportId,
        userId,
      });
    }
    const loadedPlugin = loadedPlugins[pluginId]!;
    const loadedContextData = loadedContext[pluginId]!;
    const loadedYjs = loadedYjsData[pluginId]!;

    const startTime = Date.now();

    const newImport: GoogleSlidesImportData = {
      ...getBaseImport("googleslides", name, replaceImportId),
      type: "googleslides",
      presentationId,
      googleConnectionId,
    };
    loadedPlugin.pluginData.imports[newImport.importId] = newImport;

    const authHeaders: Record<string, string> = token
      ? { Authorization: `Bearer ${token}` }
      : {};

    try {
      // Step 1: Fetch HTML embed
      log.info({ isPublic: !token }, "Fetching HTML embed");
      const htmlData = await axios(
        googleUrl(
          `https://docs.google.com/presentation/d/${presentationId}/embed?rm=minimal`,
        ),
        {
          headers: authHeaders,
          validateStatus: (status) => !token || (status >= 200 && status < 300),
        },
      );
      if (!token) assertPublicGoogleResponse(htmlData, "embed");

      const ctx_media = {
        serverPluginApi,
        organizationId: loadedContextData.organizationId,
        userId,
        projectId: loadedContextData.projectId,
        pluginId,
      };

      // Step 2: Start the PDF download
      const pdfRequest = axios(
        googleUrl(
          token
            ? `https://docs.google.com/feeds/download/presentations/Export?id=${presentationId}&exportFormat=pdf`
            : `https://docs.google.com/presentation/d/${presentationId}/export/pdf`,
        ),
        {
          headers: authHeaders,
          responseType: "arraybuffer",
          validateStatus: (status) => !token || (status >= 200 && status < 300),
        },
      );
      // A public deck can still refuse its PDF, so check before caching
      // anything; with a token the images start right away
      if (!token) assertPublicGoogleResponse(await pdfRequest, "pdf");

      // Step 3: Download images while the PDF finishes
      log.info("Starting image downloads and PDF download in parallel...");
      const imageProcessor = createImageProcessor(htmlData.data, ctx_media);
      const pdfRes = await pdfRequest;
      const pdfBuffer = Buffer.from(pdfRes.data);
      log.info(`Downloaded PDF (${pdfBuffer.length} bytes)`);

      // Step 4: Upload PDF
      const { fileNames, mediaIds, uploadedPdfMediaId, uploadedPdfFileName } =
        await uploadPdfAndPrepare(ctx_media, pdfBuffer);

      loadedPlugin.pluginData.imports[newImport.importId]!.thumbnailLinks =
        fileNames;
      loadedPlugin.pluginData.imports[newImport.importId]!.pdfMediaName =
        uploadedPdfFileName;

      log.info("PDF uploaded. Signaling image uploads to start...");
      imageProcessor.setParentMediaId(uploadedPdfMediaId);

      // Step 5: Run thumbnail worker in parallel with remaining image uploads
      const [_, urlMapping] = await Promise.all([
        startThumbnailWorker(
          ctx_media,
          uploadedPdfFileName,
          mediaIds,
          uploadedPdfMediaId,
          log,
        ),
        imageProcessor.result,
      ]);

      log.info("All images processed");

      // Process HTML and extract slide data
      const processedHtml = processHtml(htmlData.data, urlMapping);
      const slideData = extractSlideData(processedHtml);

      if (!slideData) {
        log.error({ processedHtml }, "Unable to extract data from slide");
      }

      const htmlMediaName = await uploadSlidesHtml(
        serverPluginApi,
        processedHtml,
        { ...ctx_media, parentMediaIdOrUUID: uploadedPdfMediaId },
      );

      const slideIds = slideData
        ? slideData.slides.map((slide) => slide.slideId)
        : fileNames.map((_, i) => String(i));
      // Ours include a step per "Play (manually)" video; the embed's don't
      const steps = slideData ? planSlideSteps(slideData) : null;
      const slideClickCounts = steps?.clickCounts ?? fileNames.map(() => 0);
      const slideTransitionDurations = slideData
        ? slideData.slides.map((slide) => slide.slideTransitionDurationMs)
        : fileNames.map(() => 0);
      const slideClickDurations: number[][] = slideData
        ? slideData.slides.map((slide) => slide.clickDurationsMs)
        : fileNames.map(() => [] as number[]);
      const slideAutoplayDurations = slideData
        ? slideData.slides.map((slide) => slide.autoplayObjectDurationMs)
        : fileNames.map(() => 0);
      const slideVideoDocs = slideData
        ? buildSlideVideoDocs(slideData, steps?.slideVideos)
        : {};
      const driveVideos = slideData ? collectDriveVideos(slideData) : [];
      const speakerNotes = slideData
        ? normalizeSpeakerNotes(
            slideData.slides.map((slide) =>
              htmlNotesToPlainText(slide.speakerNotes),
            ),
          )
        : undefined;

      loadedYjs.doc?.transact(() => {
        loadedPlugin.pluginData.imports[newImport.importId]!.slideClickCounts =
          slideClickCounts;
        (
          loadedPlugin.pluginData.imports[
            newImport.importId
          ]! as GoogleSlidesImportData
        ).slideTransitionDurations = slideTransitionDurations;
        (
          loadedPlugin.pluginData.imports[
            newImport.importId
          ]! as GoogleSlidesImportData
        ).slideClickDurations = slideClickDurations;
        (
          loadedPlugin.pluginData.imports[
            newImport.importId
          ]! as GoogleSlidesImportData
        ).slideAutoplayDurations = slideAutoplayDurations;
        (
          loadedPlugin.pluginData.imports[
            newImport.importId
          ]! as GoogleSlidesImportData
        ).slideVideoDocs = slideVideoDocs;
        (
          loadedPlugin.pluginData.imports[
            newImport.importId
          ]! as GoogleSlidesImportData
        ).driveVideos = driveVideos;
        if (steps) {
          (
            loadedPlugin.pluginData.imports[
              newImport.importId
            ]! as GoogleSlidesImportData
          ).slideVideos = steps.slideVideos;
        }
        if (slideData) {
          (
            loadedPlugin.pluginData.imports[
              newImport.importId
            ]! as GoogleSlidesImportData
          ).slideSize = { width: slideData.width, height: slideData.height };
        }
        loadedPlugin.pluginData.imports[newImport.importId]!.slideIds =
          slideIds;
        if (speakerNotes) {
          loadedPlugin.pluginData.imports[newImport.importId]!.speakerNotes =
            speakerNotes;
        }
        (
          loadedPlugin.pluginData.imports[
            newImport.importId
          ]! as GoogleSlidesImportData
        ).htmlMediaName = htmlMediaName;
        loadedPlugin.pluginData.imports[newImport.importId]!._isFetching =
          false;

        finalizeImport({
          loadedPlugin,
          newImportId: newImport.importId,
          slideCount: fileNames.length,
          replaceImportId,
        });
      });

      const elapsed = Date.now() - startTime;
      log.info(
        {
          durationMs: elapsed,
          slideCount: slideClickCounts.length,
          cachedImages: urlMapping.size,
        },
        `Google Slides import completed in ${elapsed}ms`,
      );

      // Drive videos need a signed-in account; a public import can still
      // give access to them later from the deck
      if (token && driveVideos.length > 0) {
        void fetchDriveVideos({
          pluginId,
          projectId: loadedContextData.projectId,
          importId: newImport.importId,
          token,
          userId,
          quiet: true,
        }).catch((err) =>
          log.warn({ err }, "Could not fetch Drive videos after import"),
        );
      }

      return { importId: newImport.importId };
    } catch (err) {
      const { [newImport.importId]: _, ...remaining } =
        loadedPlugin.pluginData.imports;
      loadedPlugin.pluginData.imports = remaining;
      log.error({ err }, "Failed to import google slide");
      throw err;
    }
  };

  /**
   * Import a PDF into a plugin instance.
   */
  const importPdf = async ({
    pluginId,
    mediaName,
    name,
    replaceImportId,
    userId,
  }: {
    pluginId: string;
    mediaName: string;
    name?: string;
    replaceImportId?: string;
    userId: string | null;
  }) => {
    const log = logger.child({ pluginId, mediaName, replaceImportId });
    const loadedPlugin = loadedPlugins[pluginId]!;
    const loadedContextData = loadedContext[pluginId]!;

    const newImport = getBaseImport(
      "pdf",
      name,
      replaceImportId,
    ) as PdfImportData;
    loadedPlugin.pluginData.imports[newImport.importId] = newImport;

    try {
      const media = await serverPluginApi.media.getMedia(mediaName);
      const pdfBuffer = await streamToBuffer(media);

      const { fileNames, workerPromise, uploadedPdfFileName } =
        await processPdfToThumbnails(
          {
            serverPluginApi,
            organizationId: loadedContextData.organizationId,
            userId,
            projectId: loadedContextData.projectId,
            pluginId,
          },
          pdfBuffer,
          log,
          mediaName,
        );

      loadedPlugin.pluginData.imports[newImport.importId]!.pdfMediaName =
        uploadedPdfFileName;
      loadedPlugin.pluginData.imports[newImport.importId]!.thumbnailLinks =
        fileNames;
      loadedPlugin.pluginData.imports[newImport.importId]!.slideClickCounts =
        fileNames.map(() => 0);
      loadedPlugin.pluginData.imports[newImport.importId]!.slideIds =
        fileNames.map((_, i) => String(i));

      // Wait for thumbnails to be uploaded
      await workerPromise;

      loadedPlugin.pluginData.imports[newImport.importId]!._isFetching = false;

      finalizeImport({
        loadedPlugin,
        newImportId: newImport.importId,
        slideCount: fileNames.length,
        replaceImportId,
      });

      return { importId: newImport.importId };
    } catch (err) {
      const { [newImport.importId]: _, ...remaining } =
        loadedPlugin.pluginData.imports;
      loadedPlugin.pluginData.imports = remaining;
      log.error({ err }, "Failed to import pdf");
      throw err;
    }
  };

  /**
   * Import one or more images, each becoming a single-slide import.
   */
  const importImages = async ({
    pluginId,
    images,
    replaceImportId,
  }: {
    pluginId: string;
    images: { mediaName: string; name?: string }[];
    replaceImportId?: string;
  }) => {
    const log = logger.child({ pluginId, replaceImportId });
    const loadedPlugin = loadedPlugins[pluginId]!;

    const newImportIds: string[] = [];
    let currentReplaceId = replaceImportId;

    try {
      for (const img of images) {
        const newImport = getBaseImport(
          "image",
          img.name,
          currentReplaceId,
        ) as ImageImportData;

        loadedPlugin.pluginData.imports[newImport.importId] = newImport;

        loadedPlugin.pluginData.imports[newImport.importId]!.thumbnailLinks = [
          img.mediaName,
        ];
        loadedPlugin.pluginData.imports[newImport.importId]!.slideClickCounts =
          [0];
        loadedPlugin.pluginData.imports[newImport.importId]!.slideIds = ["0"];
        loadedPlugin.pluginData.imports[newImport.importId]!._isFetching =
          false;

        finalizeImport({
          loadedPlugin,
          newImportId: newImport.importId,
          slideCount: 1,
          replaceImportId: currentReplaceId,
        });

        newImportIds.push(newImport.importId);
        currentReplaceId = undefined;
      }

      return { importIds: newImportIds };
    } catch (err) {
      // rollback something fails
      for (const id of newImportIds) {
        const { [id]: _, ...remaining } = loadedPlugin.pluginData.imports;
        loadedPlugin.pluginData.imports = remaining;
      }
      log.error({ err }, "Failed to import image(s)");
      throw err;
    }
  };

  return {
    importPpt: withHeldProject(importPpt),
    importGoogleSlidesDeck: withHeldProject(importGoogleSlidesDeck),
    importPdf: withHeldProject(importPdf),
    importImages: withHeldProject(importImages),
    fetchDriveVideos,
  };
};

export type Importers = ReturnType<typeof createImporters>;
