import {
  ObjectToTypedMap,
  Plugin,
  PluginContext,
  ServerPluginApi,
  TRPCObject,
  createSseRoute,
} from "@repo/base-plugin/server";
import { OrganizationType } from "@repo/graphql";
import { logger } from "@repo/observability";
import axios from "axios";
import path from "path";
import { proxy } from "valtio";
import { bind } from "valtio-yjs";
import * as Y from "yjs";
import z from "zod";

import { activateLyricSlide, yjsLyricsActivationTarget } from "./activation";
import { formatLyricsStream } from "./ai/formatLyrics";
import { createChurchSuiteRouter } from "./churchSuite/router";
import {
  pluginName,
  remoteWebComponentTag,
  rendererWebComponentTag,
} from "./consts";
import { getSongData } from "./data";
import { derivationFields } from "./derivation";
import { convertMWLData } from "./importer/myworshiplist";
import {
  deleteLook,
  ensureLookListener,
  refreshOrganizationLooks,
  syncLooks,
  upsertLook,
} from "./lookStore";
import type { Look } from "./looks";
import { getPcoOAuthConfig } from "./planningCenter/oauth";
import { createPlanningCenterRouter } from "./planningCenter/router";
import { registerPlanningCenterRoutes } from "./planningCenter/routes";
import { sample } from "./sample";
import { screenLooks } from "./screenLooks";
import {
  SETLIST_SOURCES,
  listEnabledSources,
  setSourceEnabled,
} from "./setlistSources/db";
import { getMaxIndex, processSong } from "./songHelpers";
import {
  deleteSavedSong,
  ensureSongbookListener,
  insertSavedSong,
  listRecentSongs,
  listSavedSongs,
  recordRecentSong,
  registerLoadedPlugin,
  resolveContext,
  syncSongsFromSongbook,
  unregisterLoadedPlugin,
  updateSavedSong,
} from "./songbook";
import { PluginBaseData, PluginRendererData, Song } from "./types";

let serverPluginApiRef:
  | ServerPluginApi<PluginBaseData, PluginRendererData>
  | undefined;

const formatInput = z.object({
  content: z.string().trim().min(1).max(100_000),
  linesPerSlide: z.number().int().min(1).max(20).optional(),
  instructions: z.string().trim().max(1000).optional(),
  organizationId: z.string().uuid().optional(),
});

export const init = (
  serverPluginApi: ServerPluginApi<PluginBaseData, PluginRendererData>,
) => {
  serverPluginApiRef = serverPluginApi;

  serverPluginApi.registerTrpcAppRouter(getAppRouter(serverPluginApi));

  serverPluginApi.registerPrivateRoute(
    pluginName,
    "ai/format",
    createSseRoute({
      name: `${pluginName}/ai/format`,
      parse: (raw) => formatInput.parse(raw),
      maxBodyBytes: 256 * 1024,
      handler: ({ body, signal, req }) =>
        serverPluginApi.ai.run(req, {
          organizationId: body.organizationId,
          feature: "lyrics.format",
          signal,
          cloudPath: `/plugin/${pluginName}/ai/format`,
          body: {
            content: body.content,
            linesPerSlide: body.linesPerSlide,
            instructions: body.instructions,
          },
          local: async function* () {
            for await (const delta of formatLyricsStream(
              serverPluginApi,
              body.content,
              {
                linesPerSlide: body.linesPerSlide,
                instructions: body.instructions,
                signal,
              },
            )) {
              yield { delta };
            }
            yield { done: true };
          },
        }),
    }),
  );

  serverPluginApi.registerMigrations(
    pluginName,
    path.join(__dirname, "../migrations"),
  );

  if (getPcoOAuthConfig()) {
    registerPlanningCenterRoutes(serverPluginApi);
  } else {
    logger.info(
      "Planning Center integration disabled (PLUGIN_LYRICS_PCO_CLIENT_ID / _SECRET not set)",
    );
  }

  serverPluginApi.onPluginDataCreated(pluginName, onPluginDataCreated);
  serverPluginApi.onPluginDataLoaded(pluginName, onPluginDataLoaded);
  serverPluginApi.onRendererDataCreated(pluginName, onRendererDataCreated);
  serverPluginApi.registerSample(pluginName, sample);
  serverPluginApi.registerSceneCreator(pluginName, {
    title: "Lyrics Presenter",
    description: "Display song lyrics to the screen",
    categories: ["Display"],
    icon: "musicNotes",
    organizationTypeWhitelist: [OrganizationType.Church],
    isStarred: true,
  });

  serverPluginApi.serveStatic(pluginName, "out");

  serverPluginApi.registerDerivationFields(pluginName, derivationFields);
  serverPluginApi.registerLooks(pluginName, screenLooks);

  serverPluginApi.loadJsOnRemoteView(pluginName, `${pluginName}-remote.es.js`);
  serverPluginApi.loadCssOnRemoteView(pluginName, `RemoteEntry.css`);
  serverPluginApi.registerRemoteViewWebComponent(
    pluginName,
    remoteWebComponentTag,
  );
  serverPluginApi.loadJsOnRendererView(
    pluginName,
    `${pluginName}-renderer.es.js`,
  );
  serverPluginApi.loadCssOnRendererView(pluginName, `RendererEntry.css`);
  serverPluginApi.registerRendererViewWebComponent(
    pluginName,
    rendererWebComponentTag,
  );

  serverPluginApi.registerKeyPressHandler(
    pluginName,
    (keyType, { document, pluginData, rendererData }) => {
      const data = pluginData.toJSON() as PluginBaseData;
      const songs: Song[] = data.songs ?? [];
      const songIds = songs.map((x) => x.id);

      const currentSongId = rendererData.get("songId") ?? null;
      const currentIndex = rendererData.get("currentIndex");

      const activate = (songId: string | null, index: number) => {
        document.transact(() => {
          activateLyricSlide(
            yjsLyricsActivationTarget(rendererData),
            data,
            songId,
            index,
          );
        });
      };

      // If nothing yet, we can just set it to the first item
      if (currentIndex === null || currentIndex === undefined) {
        if (songIds.length > 0) {
          activate(songIds[0]!, 0);
        }
        return;
      }

      const currentSong = songs.find((x) => x.id === currentSongId);
      const currentSongMaxIndex = getMaxIndex(
        processSong(
          currentSong?.content ?? "",
          currentSong?.setting?.sectionOrder,
        ),
      );

      // Then handle next
      if (keyType === "NEXT") {
        const newIndex = (currentIndex ?? 0) + 1;

        // Handle going to next song if at the end
        if (newIndex >= currentSongMaxIndex) {
          const nextSongId =
            songIds[songIds.findIndex((x) => x === currentSongId) + 1];
          if (nextSongId) {
            activate(nextSongId, 0);
          }
        } else {
          activate(currentSongId, newIndex);
        }
      } else {
        // Then handle previous
        const newIndex = (currentIndex ?? 0) - 1;

        // Handle going to previous song if at the beginning
        if (newIndex < 0) {
          const prevSongId =
            songIds[songIds.findIndex((x) => x === currentSongId) - 1];
          if (prevSongId) {
            const prevSong = songs.find((x) => x.id === prevSongId);
            const prevSongMaxIndex = getMaxIndex(
              processSong(
                prevSong?.content ?? "",
                prevSong?.setting?.sectionOrder,
              ),
            );
            activate(prevSongId, prevSongMaxIndex - 1);
          }
        } else {
          activate(currentSongId, newIndex);
        }
      }
    },
  );
};

const onPluginDataCreated = (pluginInfo: ObjectToTypedMap<Plugin>) => {
  pluginInfo.get("pluginData")?.set("songs", new Y.Array());
  pluginInfo.get("pluginData")?.set("looks", new Y.Map());

  return {};
};

const onPluginDataLoaded = (
  pluginInfo: ObjectToTypedMap<Plugin>,
  context: PluginContext,
) => {
  const data = proxy(pluginInfo.toJSON() as Plugin<PluginBaseData>);
  const unbind = bind(data, pluginInfo as any);

  registerLoadedPlugin(context, data);
  if (serverPluginApiRef) {
    ensureSongbookListener(serverPluginApiRef);
    ensureLookListener(serverPluginApiRef);
  }

  // Pick up songbook and look edits made while this scene was unloaded
  void (async () => {
    if (serverPluginApiRef) {
      await syncLooks(serverPluginApiRef, context.organizationId, data);
      await syncSongsFromSongbook(
        serverPluginApiRef,
        context.organizationId,
        data,
      );
    }
  })();

  return {
    dispose: () => {
      unregisterLoadedPlugin(context.pluginId);
      unbind();
    },
  };
};

const onRendererDataCreated = (
  rendererData: ObjectToTypedMap<Partial<PluginRendererData>>,
) => {
  rendererData.set("songId", null);
  rendererData.set("currentIndex", null);
  rendererData.set("backgroundRun", null);

  return {};
};

const getAppRouter =
  (serverPluginApi: ServerPluginApi<PluginBaseData, PluginRendererData>) =>
  (t: TRPCObject) => {
    // Per-request auth forwarded to as-user (RLS) songbook queries.
    const authOf = (ctx: {
      sessionId: string | null;
      screenGuestSessionId: string | null;
    }) => ({
      sessionId: ctx.sessionId,
      screenGuestSessionId: ctx.screenGuestSessionId,
    });

    return t.router({
      lyricsPresenter: {
        savedSongs: {
          list: t.procedure
            .input(z.object({ pluginId: z.string() }))
            .query(async ({ input, ctx }) => {
              const { organizationId } = resolveContext(input.pluginId);
              return listSavedSongs(
                serverPluginApi,
                authOf(ctx),
                organizationId,
              );
            }),

          save: t.procedure
            .input(
              z.object({
                pluginId: z.string(),
                songbookId: z.string().optional(),
                song: z
                  .object({
                    title: z.string().default(""),
                    content: z.string().default(""),
                    author: z.string().nullish(),
                    album: z.string().nullish(),
                  })
                  .passthrough(),
              }),
            )
            .mutation(async ({ input, ctx }) => {
              const { organizationId } = resolveContext(input.pluginId);
              const auth = authOf(ctx);
              const song = input.song as Song;

              if (input.songbookId) {
                await updateSavedSong(
                  serverPluginApi,
                  auth,
                  input.songbookId,
                  organizationId,
                  { song },
                );
                return { id: input.songbookId };
              }

              const id = await insertSavedSong(serverPluginApi, auth, {
                organizationId,
                userId: ctx.userId,
                song,
              });
              return { id };
            }),

          remove: t.procedure
            .input(z.object({ pluginId: z.string(), id: z.string() }))
            .mutation(async ({ input, ctx }) => {
              const { organizationId } = resolveContext(input.pluginId);
              await deleteSavedSong(
                serverPluginApi,
                authOf(ctx),
                organizationId,
                input.id,
              );
              return { success: true };
            }),

          recent: t.procedure
            .input(
              z.object({
                pluginId: z.string(),
                cursor: z.number().int().min(0).nullish(),
              }),
            )
            .query(async ({ input, ctx }) => {
              const { organizationId } = resolveContext(input.pluginId);
              return listRecentSongs(
                serverPluginApi,
                authOf(ctx),
                organizationId,
                { offset: input.cursor ?? 0 },
              );
            }),

          recordRecent: t.procedure
            .input(z.object({ pluginId: z.string(), savedSongId: z.string() }))
            .mutation(async ({ input, ctx }) => {
              const { organizationId } = resolveContext(input.pluginId);
              await recordRecentSong(
                serverPluginApi,
                authOf(ctx),
                organizationId,
                input.savedSongId,
              );
              return { success: true };
            }),
        },

        // The organization's looks
        looks: {
          save: t.procedure
            .input(
              z.object({
                pluginId: z.string(),
                look: z.object({
                  key: z.string().min(1),
                  name: z.string().min(1),
                  position: z.number().int(),
                  template: z.object({}).passthrough(),
                  background: z.object({}).passthrough().nullable(),
                }),
              }),
            )
            .mutation(async ({ input, ctx }) => {
              const { organizationId } = resolveContext(input.pluginId);
              await upsertLook(
                serverPluginApi,
                authOf(ctx),
                organizationId,
                input.look as Look,
              );
              // Without waiting for the notification
              await refreshOrganizationLooks(serverPluginApi, organizationId);
            }),

          /** A built-in back to its default */
          reset: t.procedure
            .input(z.object({ pluginId: z.string(), key: z.string() }))
            .mutation(async ({ input, ctx }) => {
              const { organizationId } = resolveContext(input.pluginId);
              await deleteLook(
                serverPluginApi,
                authOf(ctx),
                organizationId,
                input.key,
              );
              await refreshOrganizationLooks(serverPluginApi, organizationId);
            }),
        },

        // Setlist info
        setlistSources: {
          list: t.procedure
            .input(z.object({ pluginId: z.string() }))
            .query(async ({ input, ctx }) => {
              const { organizationId } = resolveContext(input.pluginId);
              return {
                enabled: await listEnabledSources(
                  serverPluginApi,
                  authOf(ctx),
                  organizationId,
                ),
              };
            }),

          setEnabled: t.procedure
            .input(
              z.object({
                pluginId: z.string(),
                source: z.enum(SETLIST_SOURCES),
                enabled: z.boolean(),
              }),
            )
            .mutation(async ({ input, ctx }) => {
              const { organizationId } = resolveContext(input.pluginId);
              await setSourceEnabled(serverPluginApi, authOf(ctx), {
                organizationId,
                userId: ctx.userId,
                source: input.source,
                enabled: input.enabled,
              });
              return { success: true };
            }),
        },

        // MyWorshipList integration
        myworshiplist: {
          search: t.publicProcedure
            .input(
              z.object({
                title: z.string(),
                page: z.number().optional(),
              }),
            )
            .query(async (opts) => {
              try {
                const res = await axios(
                  "https://myworshiplist.com/api/songs?search=" +
                    encodeURIComponent(opts.input.title) +
                    (opts.input.page !== null
                      ? `&page=${opts.input.page}`
                      : ""),
                );
                return {
                  data: res.data.data,
                  totalPage: res.data.meta.last_page,
                };
              } catch (err) {
                logger.error(
                  { err, ctx: opts.ctx, input: opts.input },
                  "/lyricsPresenter.myworshiplist.search: Error",
                );
                throw err;
              }
            }),

          getSong: t.publicProcedure
            .input(z.object({ id: z.number() }))
            .query(async ({ input }) => {
              const songData = await getSongData(input.id);
              const key = (songData.original_chord as string | null) || null;
              return {
                title: (songData.title ?? "") as string,
                author: (songData.author ?? null) as string | null,
                content: convertMWLData(songData.content, { key }),
                key,
              };
            }),

          playlist: t.publicProcedure
            .input(z.object({ cursor: z.number().int().min(1).nullish() }))
            .query(async ({ input }) => {
              const page = input.cursor ?? 1;
              const res = await axios(
                `https://myworshiplist.com/api/songlists?page=${page}`,
              );
              return {
                data: res.data.data,
                nextCursor: page < res.data.meta.last_page ? page + 1 : null,
              };
            }),
        },

        planningCenter: createPlanningCenterRouter(t, serverPluginApi),

        churchSuite: createChurchSuiteRouter(t, serverPluginApi),
      },
    });
  };

export type AppRouter = ReturnType<ReturnType<typeof getAppRouter>>;

export * from "./types";
export * from "./sectionOrder";
export * from "./chords";
