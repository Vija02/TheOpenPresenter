import {
  ObjectToTypedMap,
  Plugin,
  PluginContext,
  ServerPluginApi,
  TRPCObject,
} from "@repo/base-plugin/server";
import { VIDEO_VOLUME_KEY } from "@repo/base-types";
import { TypedMap } from "@repo/lib";
import { logger } from "@repo/observability";
import { createProxyMiddleware } from "http-proxy-middleware";
import path from "path";
import { proxy } from "valtio";
import { bind } from "valtio-yjs";
import * as Y from "yjs";
import z from "zod";

import { dataBindings } from "./bindings";
import {
  pluginName,
  remoteWebComponentTag,
  rendererWebComponentTag,
} from "./consts";
import { isCustomImport, rebuildOrderAfterSlideRemoval } from "./customSlides";
import { derivationFields } from "./derivation";
import { createImporters } from "./importers";
import { getCanvaOAuthConfig } from "./importers/canva/oauth";
import { createCanvaRouter } from "./importers/canva/router";
import { registerCanvaRoutes } from "./importers/canva/routes";
import { loadSlidesHtml } from "./importers/googleSlides/htmlMedia";
import { getGoogleOAuthConfig } from "./importers/googleSlides/oauth";
import { canViewProject } from "./importers/googleSlides/proxyAccess";
import { createGoogleSlidesRouter } from "./importers/googleSlides/router";
import { registerGoogleSlidesRoutes } from "./importers/googleSlides/routes";
import { createImportHelpers } from "./importers/helpers";
import {
  checkLinkRequest,
  linkedFilesEnabled,
} from "./importers/office/local/linkedFiles";
import { createRemoveImportById } from "./importers/removeImport";
import {
  loadedContext,
  loadedPlugins,
  loadedRendererDataGetter,
  loadedYjsData,
} from "./loadedState";
import { sample } from "./sample";
import { screenLooks } from "./screenLooks";
import {
  activateSlide,
  updateSlideVideos,
  yjsActivationTarget,
} from "./slides/activation";
import { navigate } from "./slides/navigation";
import { createSlideRef } from "./slides/order";
import {
  AutoplayState,
  CustomImportData,
  DisplayMode,
  PluginBaseData,
  PluginRendererData,
} from "./types";
import {
  createLink,
  listLinksForPlugin,
  listUploadsForPlugin,
  queueProjectCloudSync,
  revokeLink,
} from "./uploadLink/db";
import { buildUploadLinkDeps } from "./uploadLink/deps";
import {
  getUploadLinkBaseUrl,
  registerUploadLinkRoutes,
} from "./uploadLink/routes";

export const init = (
  serverPluginApi: ServerPluginApi<PluginBaseData, PluginRendererData>,
) => {
  const canvaEnabled = getCanvaOAuthConfig() !== null;
  const googleStoresConnections = getGoogleOAuthConfig() !== null;

  serverPluginApi.registerCSPDirective(pluginName, {
    "frame-src": ["'self'", "*.google.com"],
    "img-src": ["*.googleusercontent.com", "ssl.gstatic.com", "data:", "blob:"],
    // We need these for Auth & Google Picker API
    "script-src": [
      "https://apis.google.com",
      "https://accounts.google.com/gsi/client",
    ],
    "connect-src": ["https://accounts.google.com/gsi/"],
    "default-src": ["https://accounts.google.com/gsi/"],
  });

  serverPluginApi.registerTrpcAppRouter(getAppRouter(serverPluginApi));

  registerUploadLinkRoutes(
    serverPluginApi,
    buildUploadLinkDeps(serverPluginApi),
  );

  serverPluginApi.registerMigrations(
    pluginName,
    path.join(__dirname, "../migrations"),
  );

  if (googleStoresConnections) {
    registerGoogleSlidesRoutes(serverPluginApi);
  }

  if (canvaEnabled) {
    registerCanvaRoutes(serverPluginApi);
  } else {
    logger.info(
      "Canva integration disabled (PLUGIN_SLIDES_CANVA_CLIENT_ID / _SECRET not set)",
    );
  }

  serverPluginApi.onPluginDataCreated(pluginName, onPluginDataCreated);
  serverPluginApi.onPluginDataLoaded(pluginName, onPluginDataLoaded);
  serverPluginApi.onRendererDataCreated(pluginName, onRendererDataCreated);
  serverPluginApi.registerSample(pluginName, sample);
  serverPluginApi.registerSceneCreator(pluginName, {
    title: "Slides",
    description:
      "Import & display presentations from PPT, Google Slides and more",
    categories: ["Display"],
    icon: "presentation",
  });

  serverPluginApi.serveStatic(pluginName, "out");

  serverPluginApi.registerDerivationFields(pluginName, derivationFields);
  serverPluginApi.registerLooks(pluginName, screenLooks);

  serverPluginApi.registerEnvToViews(pluginName, {
    PLUGIN_GOOGLE_SLIDES_CLIENT_ID:
      process.env.PLUGIN_GOOGLE_SLIDES_CLIENT_ID ?? "",
    PLUGIN_SLIDES_CANVA_ENABLED: canvaEnabled ? "1" : "",
    PLUGIN_SLIDES_LINKED_FILES: linkedFilesEnabled() ? "1" : "",
  });

  serverPluginApi.loadJsOnRemoteView(pluginName, `${pluginName}-remote.es.js`);
  serverPluginApi.loadCssOnRemoteView(pluginName, "RemoteEntry.css");
  serverPluginApi.registerRemoteViewWebComponent(
    pluginName,
    remoteWebComponentTag,
    { alwaysRender: true },
  );
  serverPluginApi.loadJsOnRendererView(
    pluginName,
    `${pluginName}-renderer.es.js`,
  );
  serverPluginApi.registerRendererViewWebComponent(
    pluginName,
    rendererWebComponentTag,
  );
  serverPluginApi.loadJsOnRendererView(
    pluginName,
    `${pluginName}-dataProvider.es.js`,
  );
  serverPluginApi.loadJsOnRemoteView(
    pluginName,
    `${pluginName}-dataProvider.es.js`,
  );
  serverPluginApi.registerDataBindings(pluginName, dataBindings);
  serverPluginApi.registerPrivateRoute(
    pluginName,
    "gslide/proxy",
    async (req, res) => {
      if (!req.query?.pluginId || !req.query?.importId) {
        res.sendStatus(400);
        return;
      }

      const pluginId = req.query.pluginId as string;
      const importId = req.query.importId as string;

      const loadedPlugin = loadedPlugins[pluginId];
      const context = loadedContext[pluginId];

      if (!loadedPlugin || !context) {
        res.sendStatus(404);
        return;
      }
      // 404 rather than 403, so it doesn't say the project exists
      try {
        if (!(await canViewProject(serverPluginApi, req, context.projectId))) {
          res.sendStatus(404);
          return;
        }
      } catch (err) {
        logger.error({ err, pluginId }, "Slides: failed to check access");
        res.sendStatus(500);
        return;
      }

      const importData = loadedPlugin.pluginData.imports[importId];
      if (!importData || importData.type !== "googleslides") {
        res.sendStatus(404);
        return;
      }

      let html: string;
      try {
        html = await loadSlidesHtml(serverPluginApi, importData);
      } catch (err) {
        logger.error(
          { err, pluginId, importId },
          "Slides: failed to load HTML",
        );
        res.sendStatus(500);
        return;
      }
      res.send(html.replace(/nonce="(.+?)"/g, `nonce="${res.locals.nonce}"`));
    },
  );

  const apiProxy = createProxyMiddleware({
    pathRewrite: (path) => {
      return "/" + path.split("/").slice(2).join("/");
    },
    router: (req) => {
      return `https://${req.url?.split("/")[1]}.googleusercontent.com`;
    },
    on: {
      proxyReq: (proxyReq) => {
        proxyReq.removeHeader("Referer");
      },
      proxyRes: (proxyRes) => {
        proxyRes.headers["cache-control"] =
          "public, max-age=31536000, immutable";
      },
    },
    changeOrigin: true,
  });

  serverPluginApi.registerPrivateRoute(
    pluginName,
    "gslide/userUploads",
    apiProxy,
  );

  serverPluginApi.registerKeyPressHandler(
    pluginName,
    (keyType, { rendererData, pluginData }) => {
      const pluginDataJson = pluginData.toJSON() as PluginBaseData;
      if ((pluginDataJson.slideOrder?.length ?? 0) === 0) {
        return;
      }
      if (keyType !== "NEXT" && keyType !== "PREV") {
        logger.warn("Unknown keyType");
        return;
      }

      const now = Date.now();
      const current = {
        slideIndex: rendererData.get("currentSlideIndex") ?? 0,
        clickCount: rendererData.get("currentClickCount") ?? 0,
        transitionEndsAt: rendererData.get("transitionEndsAt") ?? 0,
        isTransitioningBackwards:
          rendererData.get("isTransitioningBackwards") ?? false,
      };
      const displayModesData = rendererData.get("displayModes") as
        | { toJSON?: () => Record<string, DisplayMode> }
        | Record<string, DisplayMode>
        | undefined;
      const displayModes =
        typeof displayModesData?.toJSON === "function"
          ? displayModesData.toJSON()
          : (displayModesData as Record<string, DisplayMode> | undefined);
      const result = navigate(
        pluginDataJson,
        current,
        keyType,
        now,
        displayModes,
      );

      // Wrap every mutation in a single transaction so all changes for one
      // key press are applied atomically.
      rendererData.doc?.transact(() => {
        rendererData.set("lastClickTimestamp", now);
        rendererData.set(
          "isTransitioningBackwards",
          result.isTransitioningBackwards,
        );

        if (result.enteredSlide) {
          activateSlide(
            yjsActivationTarget(rendererData),
            pluginDataJson,
            result.slideIndex,
            {
              clickCount: result.clickCount,
              now,
              startLandedVideo: keyType === "NEXT",
            },
          );
        } else if (result.clickCount !== current.clickCount) {
          rendererData.set("currentClickCount", result.clickCount);
          // Videos set to play on a click start (or rewind) with it
          updateSlideVideos(
            yjsActivationTarget(rendererData),
            pluginDataJson,
            result.slideIndex,
            { from: current.clickCount, to: result.clickCount },
            now,
          );
        }

        if (result.transitionEndsAt !== current.transitionEndsAt) {
          rendererData.set("transitionEndsAt", result.transitionEndsAt);
        }
      });
    },
  );
};

const onPluginDataCreated = (pluginInfo: ObjectToTypedMap<Plugin>) => {
  const pluginData = pluginInfo.get("pluginData");

  pluginData?.set("imports", new Y.Map());
  pluginData?.set("slideOrder", new Y.Array());

  return {};
};

// Keep a local copy of the yjs data so that we can use it outside the initialization context
const onPluginDataLoaded = (
  pluginInfo: ObjectToTypedMap<Plugin<PluginBaseData>>,
  context: PluginContext,
  extras: {
    getRendererData: () => Record<string, ObjectToTypedMap<PluginRendererData>>;
  },
) => {
  const rawData = pluginInfo.toJSON() as Plugin<PluginBaseData>;

  const data = proxy(rawData);
  const unbind = bind(data, pluginInfo as any);

  // TODO: Handle this better
  for (const importData of Object.values(data.pluginData.imports)) {
    importData._isFetching = false;
    // A download cut short by a restart; picking it again retries
    if (importData.type === "googleslides") {
      for (const video of importData.driveVideos ?? []) {
        if (video.status === "downloading") video.status = "needsAccess";
      }
    }
  }

  loadedPlugins[context.pluginId] = data;
  loadedContext[context.pluginId] = context;
  loadedYjsData[context.pluginId] = pluginInfo;
  loadedRendererDataGetter[context.pluginId] = extras.getRendererData;

  return {
    dispose: () => {
      delete loadedPlugins[context.pluginId];
      delete loadedContext[context.pluginId];
      delete loadedYjsData[context.pluginId];
      delete loadedRendererDataGetter[context.pluginId];
      unbind();
    },
  };
};

const onRendererDataCreated = (
  rendererData: ObjectToTypedMap<Partial<PluginRendererData>>,
) => {
  rendererData.set("currentSlideIndex", null);
  rendererData.set("currentClickCount", null);
  rendererData.set("lastClickTimestamp", null);
  rendererData.set(VIDEO_VOLUME_KEY, 1);

  const autoPlay = new Y.Map() as TypedMap<AutoplayState>;
  autoPlay.set("enabled", false);
  autoPlay.set("loopDurationMs", 10000);
  rendererData.set("autoplay", autoPlay as any);

  return {};
};

const getAppRouter = (serverPluginApi: ServerPluginApi) => (t: TRPCObject) => {
  const importHelpers = createImportHelpers(serverPluginApi);
  const {
    importPpt,
    importGoogleSlidesDeck,
    importPdf,
    importImages,
    fetchDriveVideos,
  } = createImporters(serverPluginApi, importHelpers);
  const canvaRouter = createCanvaRouter(t, { serverPluginApi, importHelpers });
  const googleSlidesRouter = createGoogleSlidesRouter(t, {
    serverPluginApi,
    importGoogleSlidesDeck,
    fetchDriveVideos,
  });
  const removeImportById = createRemoveImportById(serverPluginApi);

  return t.router({
    slides: {
      selectPpt: t.procedure
        .input(
          z.object({
            pluginId: z.string(),
            mediaName: z.string(),
            name: z.string().optional(),
            replaceImportId: z.string().optional(),
            /** Re-import whenever this file is saved */
            link: z
              .object({ path: z.string(), watchedBy: z.string() })
              .optional(),
          }),
        )
        .mutation(
          async ({
            input: { pluginId, mediaName, name, replaceImportId, link },
            ctx,
          }) =>
            importPpt({
              pluginId,
              mediaName,
              name,
              replaceImportId,
              userId: ctx.userId,
              link: link && checkLinkRequest(link),
            }),
        ),

      selectPdf: t.procedure
        .input(
          z.object({
            pluginId: z.string(),
            mediaName: z.string(),
            name: z.string().optional(),
            replaceImportId: z.string().optional(),
          }),
        )
        .mutation(
          async ({
            input: { pluginId, mediaName, name, replaceImportId },
            ctx,
          }) =>
            importPdf({
              pluginId,
              mediaName,
              name,
              replaceImportId,
              userId: ctx.userId,
            }),
        ),
      selectImage: t.procedure
        .input(
          z.object({
            pluginId: z.string(),
            images: z.array(
              z.object({
                mediaName: z.string(),
                name: z.string().optional(),
              }),
            ),
            replaceImportId: z.string().optional(),
          }),
        )
        .mutation(async ({ input: { pluginId, images, replaceImportId } }) =>
          importImages({ pluginId, images, replaceImportId }),
        ),

      selectSlide: t.procedure
        .input(
          z.object({
            pluginId: z.string(),
            presentationId: z.string(),
            token: z.string(),
            name: z.string().optional(),
            replaceImportId: z.string().optional(),
          }),
        )
        .mutation(
          async ({
            input: { pluginId, presentationId, token, name, replaceImportId },
            ctx,
          }) =>
            importGoogleSlidesDeck({
              pluginId,
              presentationId,
              token,
              name,
              replaceImportId,
              userId: ctx.userId,
            }),
        ),

      ...canvaRouter.procedures,
      ...googleSlidesRouter.procedures,

      // Upload links stuff
      listUploadLinks: t.procedure
        .input(z.object({ pluginId: z.string() }))
        .query(async ({ input: { pluginId } }) => {
          const [links, uploads] = await Promise.all([
            listLinksForPlugin(serverPluginApi, pluginId),
            listUploadsForPlugin(serverPluginApi, pluginId),
          ]);
          // The scene may not be loaded on this server; its links know too.
          const projectId =
            loadedContext[pluginId]?.projectId ?? links[0]?.project_id ?? null;
          const baseUrl = await getUploadLinkBaseUrl(
            serverPluginApi,
            projectId,
          );
          return { links, uploads, baseUrl };
        }),
      createUploadLink: t.procedure
        .input(
          z.object({
            pluginId: z.string(),
            label: z.string().optional(),
            maxAttempts: z.number().int().positive().optional(),
            expiresAt: z.string().optional(),
          }),
        )
        .mutation(
          async ({
            input: { pluginId, label, maxAttempts, expiresAt },
            ctx,
          }) => {
            const loadedContextData = loadedContext[pluginId]!;

            const link = await createLink(serverPluginApi, {
              organizationId: loadedContextData.organizationId,
              projectId: loadedContextData.projectId,
              sceneId: loadedContextData.sceneId,
              pluginId,
              label,
              maxAttempts,
              expiresAt,
              userId: ctx.userId,
            });

            await queueProjectCloudSync(
              serverPluginApi,
              loadedContextData.projectId,
            );
            return {
              link,
              baseUrl: await getUploadLinkBaseUrl(
                serverPluginApi,
                loadedContextData.projectId,
              ),
            };
          },
        ),
      revokeUploadLink: t.procedure
        .input(z.object({ pluginId: z.string(), id: z.string() }))
        .mutation(async ({ input: { pluginId, id } }) => {
          const projectId = await revokeLink(serverPluginApi, {
            id,
            pluginId,
          });
          if (projectId)
            await queueProjectCloudSync(serverPluginApi, projectId);
        }),

      removeImport: t.procedure
        .input(
          z.object({
            pluginId: z.string(),
            importId: z.string(),
          }),
        )
        .mutation(async ({ input: { pluginId, importId } }) => {
          removeImportById(pluginId, importId);
        }),

      removeCustomSlide: t.procedure
        .input(
          z.object({
            pluginId: z.string(),
            importId: z.string(),
            slideIndex: z.number().int().min(0),
          }),
        )
        .mutation(async ({ input: { pluginId, importId, slideIndex } }) => {
          const loadedPlugin = loadedPlugins[pluginId]!;
          const loadedYjs = loadedYjsData[pluginId]!;
          const getRendererData = loadedRendererDataGetter[pluginId];

          const importData = loadedPlugin.pluginData.imports[importId];
          if (!isCustomImport(importData)) return;
          if (slideIndex >= importData.docs.length) return;

          // Last slide standing: the deck itself is what should go
          if (importData.docs.length <= 1) {
            removeImportById(pluginId, importId);
            return;
          }

          const oldSlideOrder = [...loadedPlugin.pluginData.slideOrder];
          const newSlideOrder = rebuildOrderAfterSlideRemoval(
            oldSlideOrder,
            importId,
            slideIndex,
          );
          const removedPos = oldSlideOrder.indexOf(
            createSlideRef(importId, slideIndex),
          );

          loadedYjs.doc?.transact(() => {
            const target = loadedPlugin.pluginData.imports[
              importId
            ] as CustomImportData;

            target.docs = target.docs.filter((_, i) => i !== slideIndex);
            target.slideIds = target.slideIds.filter(
              (_, i) => i !== slideIndex,
            );
            target.slideClickCounts = target.slideClickCounts.filter(
              (_, i) => i !== slideIndex,
            );

            loadedPlugin.pluginData.slideOrder = newSlideOrder;

            if (removedPos === -1) return;

            const rendererMap = getRendererData?.() ?? {};
            for (const rendererData of Object.values(rendererMap)) {
              const currentIdx = rendererData.get("currentSlideIndex");
              if (currentIdx === null || currentIdx === undefined) continue;
              if (currentIdx < removedPos) continue;

              if (currentIdx > removedPos) {
                rendererData.set("currentSlideIndex", currentIdx - 1);
                continue;
              }

              // The live slide was the one deleted. Hold the position so the
              // next slide moves up into view rather than blanking the output.
              const clamped = Math.min(removedPos, newSlideOrder.length - 1);
              rendererData.set(
                "currentSlideIndex",
                clamped < 0 ? null : clamped,
              );
              rendererData.set("currentClickCount", clamped < 0 ? null : 0);
            }
          });
        }),

      // // Move a slide in the order
      // moveSlide: t.procedure
      //   .input(
      //     z.object({
      //       pluginId: z.string(),
      //       fromIndex: z.number(),
      //       toIndex: z.number(),
      //     }),
      //   )
      //   .mutation(async ({ input: { pluginId, fromIndex, toIndex } }) => {
      //     const loadedPlugin = loadedPlugins[pluginId]!;
      //     const slideOrder = [...loadedPlugin.pluginData.slideOrder];

      //     if (
      //       fromIndex < 0 ||
      //       fromIndex >= slideOrder.length ||
      //       toIndex < 0 ||
      //       toIndex >= slideOrder.length
      //     ) {
      //       return;
      //     }

      //     const [removed] = slideOrder.splice(fromIndex, 1);
      //     slideOrder.splice(toIndex, 0, removed!);

      //     loadedPlugin.pluginData.slideOrder = slideOrder;
      //   }),
    },
  });
};

export type AppRouter = ReturnType<ReturnType<typeof getAppRouter>>;

export * from "./types";
