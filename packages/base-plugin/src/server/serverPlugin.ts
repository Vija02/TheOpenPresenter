import { WithPgClient, job, media } from "@repo/backend-shared";
import type {
  DataBinding,
  DerivationField,
  PluginLook,
  PluginSample,
} from "@repo/base-types";
import { OrganizationType } from "@repo/graphql";
import { mediaIdFromUUID } from "@repo/lib";
import { logger } from "@repo/observability";
import { Express, RequestHandler } from "express";
import { Pool } from "pg";
import stream from "stream";

import { SceneCategories, SceneIcon } from "../types";
import {
  AiCapability,
  AiStatus,
  AnyAiCapability,
  ChatCompletionOptions,
  ChatMessage,
  ChatResponseMessage,
  ChatStreamEvent,
  aiStatus,
  chatCompletion,
  chatCompletionEvents,
  chatCompletionMessage,
  chatCompletionStream,
  isAIConfigured,
  resolveAiUsageOwner,
  runAi,
  saveAiUsage,
  trackAiUsage,
} from "./ai";
import { IntegrationsApi } from "./integrations";
import {
  PluginDb,
  PluginDbAuth,
  RegisteredMigration,
  createPluginDb,
  listenToChannel,
} from "./pluginDatabase";
import {
  RegisterKeyPressHandlerCallback,
  RegisterOnPluginDataCreated,
  RegisterOnPluginDataLoaded,
  RegisterOnRendererDataCreated,
  RegisterOnRendererDataLoaded,
  RemoteViewWebComponentConfig,
} from "./serverPluginTypes";
import { TRPCObject } from "./types";

const withPgClientFromPool = (pool: Pool): WithPgClient => {
  return async (callback) => {
    const client = await pool.connect();
    try {
      return await callback(client);
    } finally {
      client.release();
    }
  };
};

/** Keeps a project's Yjs document loaded until released. */
export type ProjectDocumentHold = { release: () => Promise<void> };

/**
 * Loads a project's document if needed and keeps it loaded, even when no
 * client is connected. Supplied by the server, which owns the documents.
 */
export type OpenProjectDocument = (
  projectId: string,
) => Promise<ProjectDocumentHold>;

export type ServerPluginApiOptions = {
  openProjectDocument?: OpenProjectDocument;
};

export class ServerPluginApi<PluginDataType = any, RendererDataType = any> {
  protected registeredTrpcAppRouter: ((t: TRPCObject) => any)[] = [];
  protected registeredOnPluginDataCreated: {
    pluginName: string;
    callback: RegisterOnPluginDataCreated<PluginDataType>;
  }[] = [];
  protected registeredOnPluginDataLoaded: {
    pluginName: string;
    callback: RegisterOnPluginDataLoaded<PluginDataType>;
  }[] = [];
  protected registeredOnRendererDataCreated: {
    pluginName: string;
    callback: RegisterOnRendererDataCreated<RendererDataType>;
  }[] = [];
  protected registeredOnRendererDataLoaded: {
    pluginName: string;
    callback: RegisterOnRendererDataLoaded<RendererDataType>;
  }[] = [];
  protected registeredServeStatic: {
    pluginName: string;
    path: string;
  }[] = [];
  protected registeredLoadJsOnRemoteView: {
    pluginName: string;
    path: string;
  }[] = [];
  protected registeredLoadCssOnRemoteView: {
    pluginName: string;
    path: string;
  }[] = [];
  protected registeredRemoteViewWebComponent: {
    pluginName: string;
    webComponentTag: string;
    config?: RemoteViewWebComponentConfig;
  }[] = [];
  protected registeredLoadJsOnRendererView: {
    pluginName: string;
    path: string;
  }[] = [];
  protected registeredLoadCssOnRendererView: {
    pluginName: string;
    path: string;
  }[] = [];
  protected registeredRendererViewWebComponent: {
    pluginName: string;
    webComponentTag: string;
  }[] = [];
  protected registeredSceneCreator: {
    pluginName: string;
    sceneCreatorMeta: {
      title: string;
      description: string;
      categories: SceneCategories[];
      icon?: SceneIcon;
      organizationTypeWhitelist?: OrganizationType[];
      isExperimental?: boolean;
      isStarred?: boolean;
    };
  }[] = [];
  protected registeredPrivateRoute: {
    pluginName: string;
    path: string;
    middleware: RequestHandler;
  }[] = [];
  protected registeredKeyPressHandler: {
    pluginName: string;
    callback: RegisterKeyPressHandlerCallback<PluginDataType, RendererDataType>;
  }[] = [];
  protected registeredCSPDirectives: {
    pluginName: string;
    cspDirective: any;
  }[] = [];
  protected registeredEnvToViews: {
    pluginName: string;
    envVars: Record<string, string>;
  }[] = [];
  protected registeredMigrations: RegisteredMigration[] = [];
  protected registeredDerivationFields: {
    pluginName: string;
    fields: DerivationField[];
  }[] = [];
  protected registeredDataBindings: {
    pluginName: string;
    bindings: DataBinding[];
  }[] = [];
  protected registeredLooks: {
    pluginName: string;
    looks: PluginLook[];
  }[] = [];
  protected registeredSamples: {
    pluginName: string;
    sample: PluginSample;
  }[] = [];
  protected registeredAiCapabilities = new Map<string, AnyAiCapability>();

  private app: Express;
  private openProjectDocument?: OpenProjectDocument;

  public constructor(app: Express, options: ServerPluginApiOptions = {}) {
    this.app = app;
    this.openProjectDocument = options.openProjectDocument;
  }

  /**
   * Runs `fn` with the project's document loaded, and keeps it loaded until
   * `fn` settles.
   */
  public async withProjectDocument<T>(
    projectId: string,
    fn: () => Promise<T>,
  ): Promise<T> {
    if (!this.openProjectDocument) return fn();

    const hold = await this.openProjectDocument(projectId);
    try {
      return await fn();
    } finally {
      await hold.release().catch((err) => {
        logger.warn({ err, projectId }, "Failed to release project document");
      });
    }
  }

  public registerTrpcAppRouter(getAppRouter: (t: TRPCObject) => any) {
    this.registeredTrpcAppRouter.push(getAppRouter);
  }

  public onPluginDataCreated(
    pluginName: string,
    callback: RegisterOnPluginDataCreated<PluginDataType>,
  ) {
    this.registeredOnPluginDataCreated.push({ pluginName, callback });
  }

  public onPluginDataLoaded(
    pluginName: string,
    callback: RegisterOnPluginDataLoaded<PluginDataType>,
  ) {
    this.registeredOnPluginDataLoaded.push({ pluginName, callback });
  }

  public onRendererDataCreated(
    pluginName: string,
    callback: RegisterOnRendererDataCreated<RendererDataType>,
  ) {
    this.registeredOnRendererDataCreated.push({ pluginName, callback });
  }

  public onRendererDataLoaded(
    pluginName: string,
    callback: RegisterOnRendererDataLoaded<RendererDataType>,
  ) {
    this.registeredOnRendererDataLoaded.push({ pluginName, callback });
  }

  public serveStatic(pluginName: string, path: string) {
    this.registeredServeStatic.push({ pluginName, path });
  }

  public loadJsOnRemoteView(pluginName: string, path: string) {
    this.registeredLoadJsOnRemoteView.push({ pluginName, path });
  }

  public loadCssOnRemoteView(pluginName: string, path: string) {
    this.registeredLoadCssOnRemoteView.push({ pluginName, path });
  }

  public registerRemoteViewWebComponent(
    pluginName: string,
    webComponentTag: string,
    config?: RemoteViewWebComponentConfig,
  ) {
    this.registeredRemoteViewWebComponent.push({
      pluginName,
      webComponentTag,
      config,
    });
  }

  public loadJsOnRendererView(pluginName: string, path: string) {
    this.registeredLoadJsOnRendererView.push({ pluginName, path });
  }

  public loadCssOnRendererView(pluginName: string, path: string) {
    this.registeredLoadCssOnRendererView.push({ pluginName, path });
  }

  public registerRendererViewWebComponent(
    pluginName: string,
    webComponentTag: string,
  ) {
    this.registeredRendererViewWebComponent.push({
      pluginName,
      webComponentTag,
    });
  }

  public registerSceneCreator(
    pluginName: string,
    meta: {
      title: string;
      description: string;
      categories: SceneCategories[];
      icon?: SceneIcon;
      organizationTypeWhitelist?: OrganizationType[];
      isExperimental?: boolean;
      isStarred?: boolean;
    },
  ) {
    this.registeredSceneCreator.push({
      pluginName,
      sceneCreatorMeta: meta,
    });
  }

  public registerPrivateRoute(
    pluginName: string,
    path: string,
    middleware: RequestHandler,
  ) {
    this.registeredPrivateRoute.push({ pluginName, path, middleware });
  }

  public registerKeyPressHandler(
    pluginName: string,
    callback: RegisterKeyPressHandlerCallback<PluginDataType, RendererDataType>,
  ) {
    this.registeredKeyPressHandler.push({ pluginName, callback });
  }

  public registerCSPDirective(pluginName: string, cspDirective: any) {
    this.registeredCSPDirectives.push({ pluginName, cspDirective });
  }

  public registerEnvToViews(
    pluginName: string,
    envVars: Record<string, string>,
  ) {
    this.registeredEnvToViews.push({ pluginName, envVars });
  }

  public registerMigrations(pluginName: string, migrationsPath: string) {
    this.registeredMigrations.push({ pluginName, migrationsPath });
  }

  public registerDerivationFields(
    pluginName: string,
    fields: DerivationField[],
  ) {
    this.registeredDerivationFields.push({ pluginName, fields });
  }

  public registerDataBindings(pluginName: string, bindings: DataBinding[]) {
    this.registeredDataBindings.push({ pluginName, bindings });
  }

  /** The plugin's own versions of looks. A screen falls back to main */
  public registerLooks(pluginName: string, looks: PluginLook[]) {
    this.registeredLooks.push({ pluginName, looks });
  }

  /** Content to preview the plugin with, eg. in a look */
  public registerSample(pluginName: string, sample: PluginSample) {
    this.registeredSamples.push({ pluginName, sample });
  }

  public registerAiCapability<T>(capability: AiCapability<T>) {
    this.registeredAiCapabilities.set(capability.id, capability);
  }

  public hasAiCapability(id: string): boolean {
    return this.registeredAiCapabilities.has(id);
  }

  public getPluginDb(pluginName: string, asUser: PluginDbAuth): PluginDb {
    const pool = this.app.get("authPgPool") as Pool | undefined;
    if (!pool) {
      throw new Error(
        "authPgPool is not available yet. getPluginDb() must be called at " +
          "request/runtime, after the database pools are installed.",
      );
    }
    return createPluginDb(pool, pluginName, asUser);
  }

  // DANGER: plugin storage access as the database owner, which BYPASSES Row
  // Level Security
  public getDangerousRootPluginDb(pluginName: string): PluginDb {
    const pool = this.app.get("rootPgPool") as Pool | undefined;
    if (!pool) {
      throw new Error(
        "rootPgPool is not available yet. getDangerousRootPluginDb() must be " +
          "called at request/runtime, after the database pools are installed.",
      );
    }
    return createPluginDb(pool, pluginName);
  }

  public pgListen(
    channel: string,
    onPayload: (payload: string) => void,
  ): () => void {
    const pool = this.app.get("rootPgPool") as Pool | undefined;
    if (!pool) {
      throw new Error(
        "rootPgPool is not available yet. pgListen() must be called at " +
          "request/runtime, after the database pools are installed.",
      );
    }
    return listenToChannel(pool, channel, onPayload);
  }

  public async uploadMedia(
    data: string | Buffer,
    fileExtension: string,
    {
      organizationId,
      userId,
      isGuest,
      parentMediaIdOrUUID,
      attachTo,
    }: {
      organizationId: string;
      userId: string | null;
      isGuest?: boolean;
      parentMediaIdOrUUID?: string;
      attachTo?: { projectId: string; pluginId: string };
    },
  ) {
    const fileSize =
      typeof data === "object" && "byteLength" in data
        ? data.byteLength
        : data.length;

    const mediaHandler = new media[
      process.env.STORAGE_TYPE as "file" | "s3"
    ].mediaHandler(withPgClientFromPool(this.app.get("rootPgPool") as Pool));

    const { mediaId, fileName } = await mediaHandler.uploadMedia({
      file: () => stream.Readable.from(data),
      fileExtension,
      fileSize,
      userId,
      organizationId,
      isUserUploaded: false,
      isGuest,
    });

    if (attachTo) {
      await mediaHandler.attachToProject(
        mediaId,
        attachTo.projectId,
        attachTo.pluginId,
      );
    }

    if (parentMediaIdOrUUID) {
      await mediaHandler.createDependency(parentMediaIdOrUUID, mediaId);
    }

    return {
      mediaId,
      fileExtension,
      fileName,
      url: process.env.ROOT_URL + "/media/data/" + fileName,
    };
  }

  public async deleteMedia(fullFileId: string) {
    try {
      // TODO: Permission?
      await new media[process.env.STORAGE_TYPE as "file" | "s3"].mediaHandler(
        withPgClientFromPool(this.app.get("rootPgPool") as Pool),
      ).deleteMedia(fullFileId);
      return { success: true };
    } catch (e) {
      return { success: false };
    }
  }

  /** Shared plumbing for third-party integrations. See ./integrations.ts */
  public integrations = new IntegrationsApi(() => {
    const pool = this.app.get("rootPgPool") as Pool | undefined;
    if (!pool) {
      throw new Error(
        "rootPgPool is not available yet. integrations must be used at " +
          "request/runtime, after the database pools are installed.",
      );
    }
    return pool;
  });

  public ai = {
    isConfigured: (): boolean => isAIConfigured(),
    /** Whether AI works for this organization, and what to do if not. */
    status: (
      req: Parameters<IntegrationsApi["getRequestUserId"]>[0],
      organizationId: string | undefined,
    ): Promise<AiStatus> => aiStatus(this.integrations, req, organizationId),
    run: (
      req: Parameters<IntegrationsApi["getRequestUserId"]>[0],
      options: {
        organizationId: string | undefined;
        feature: string;
        signal: AbortSignal;
        /** The same route, on the cloud. */
        cloudPath: string;
        /** What the cloud receives. */
        body: unknown;
        local: () => AsyncGenerator<unknown, void, unknown>;
      },
    ): AsyncGenerator<unknown, void, unknown> =>
      runAi({
        integrations: this.integrations,
        req,
        ...options,
        local: () =>
          trackAiUsage(
            {
              feature: options.feature,
              getOwner: () =>
                resolveAiUsageOwner(
                  this.integrations,
                  req,
                  options.organizationId,
                ),
              save: saveAiUsage(() => this.app.get("rootPgPool") as Pool),
            },
            options.local,
          ),
      }),
    chatCompletion: (
      messages: ChatMessage[],
      options?: ChatCompletionOptions,
    ): Promise<string> => chatCompletion(messages, options),
    /** The whole assistant turn: tool calls, reasoning, truncation, usage. */
    chatCompletionMessage: (
      messages: ChatMessage[],
      options?: ChatCompletionOptions & { stream?: boolean },
    ): Promise<ChatResponseMessage> => chatCompletionMessage(messages, options),
    /** Text deltas as they arrive. */
    chatCompletionStream: (
      messages: ChatMessage[],
      options?: ChatCompletionOptions,
    ): AsyncGenerator<string, void, unknown> =>
      chatCompletionStream(messages, options),
    /**
     * Everything as it happens: text, reasoning and tool calls.
     * The primitive the other three are built on
     */
    chatCompletionEvents: (
      messages: ChatMessage[],
      options?: ChatCompletionOptions,
    ): AsyncGenerator<ChatStreamEvent, void, unknown> =>
      chatCompletionEvents(messages, options),
  };

  public media = {
    getMedia: async (mediaName: string) => {
      return await new media[
        process.env.STORAGE_TYPE as "file" | "s3"
      ].mediaHandler(
        withPgClientFromPool(this.app.get("rootPgPool") as Pool),
      ).store.getReadable(mediaName);
    },
    /** Undefined until the audio has been queued for processing */
    getAudioMetadata: async (mediaUUID: string) => {
      const pool = this.app.get("rootPgPool") as Pool;
      const {
        rows: [row],
      } = await pool.query(
        `
        select
          a.transcode_status,
          a.duration,
          a.title,
          a.artist,
          a.album,
          playback.media_name as playback_media_name,
          cover.media_name as cover_media_name
        from app_public.media_audio_metadata a
          left join app_public.medias playback on playback.id = a.playback_media_id
          left join app_public.medias cover on cover.id = a.cover_media_id
        where a.audio_media_id = $1
      `,
        [mediaUUID],
      );
      if (!row) {
        return undefined;
      }

      return {
        transcodeStatus: row.transcode_status as
          | "pending"
          | "processing"
          | "completed"
          | "failed",
        playbackMediaName: (row.playback_media_name as string | null) ?? null,
        coverMediaName: (row.cover_media_name as string | null) ?? null,
        duration: row.duration === null ? null : Number(row.duration),
        title: (row.title as string | null) ?? null,
        artist: (row.artist as string | null) ?? null,
        album: (row.album as string | null) ?? null,
      };
    },
    getVideoMetadata: async (mediaUUID: string) => {
      const pool = this.app.get("rootPgPool") as Pool;
      const {
        rows: [row],
      } = await pool.query(
        `
        select * from app_public.media_video_metadata where video_media_id = $1
      `,
        [mediaUUID],
      );
      if (!row) {
        return undefined;
      }

      const result: {
        videoMediaId: string;
        hlsMediaId?: string;
        hlsMediaName?: string;
        mp4MediaId?: string;
        mp4MediaName?: string;
        thumbnailMediaId?: string;
        thumbnailMediaName?: string;
        duration: number;
      } = {
        videoMediaId: row.video_media_id as string,
        duration: row.duration as number,
      };

      if (row.thumbnail_media_id) {
        result.thumbnailMediaId = row.thumbnail_media_id as string;
        result.thumbnailMediaName =
          mediaIdFromUUID(row.thumbnail_media_id as string) + ".jpg";
      }

      if (row.hls_media_id) {
        result.hlsMediaId = row.hls_media_id as string;
        result.hlsMediaName =
          mediaIdFromUUID(row.hls_media_id as string) + ".m3u8";
      }

      if (row.mp4_media_id) {
        result.mp4MediaId = row.mp4_media_id as string;
        result.mp4MediaName =
          mediaIdFromUUID(row.mp4_media_id as string) + ".mp4";
      }

      return result;
    },
  };

  public async runJobAndAwait<TPayload extends object, TResult = unknown>(
    taskIdentifier: string,
    payload: TPayload,
    options?: job.AwaitJobOptions,
  ): Promise<job.JobResult<TResult>> {
    const pgPool = this.app.get("rootPgPool") as Pool;
    return job.addJobAndAwait<TPayload, TResult>(
      pgPool,
      taskIdentifier,
      payload,
      options,
    );
  }

  public async addJob<TPayload extends object>(
    taskIdentifier: string,
    payload: TPayload,
  ): Promise<void> {
    const pgPool = this.app.get("rootPgPool") as Pool;
    await pgPool.query(`SELECT graphile_worker.add_job($1, $2::json)`, [
      taskIdentifier,
      JSON.stringify(payload),
    ]);
  }
}

// Class to access the data in ServerPluginApi
export class ServerPluginApiPrivate extends ServerPluginApi {
  getRegisteredTrpcAppRouter() {
    return this.registeredTrpcAppRouter;
  }
  getRegisteredOnPluginDataCreated() {
    return this.registeredOnPluginDataCreated;
  }
  getRegisteredOnPluginDataLoaded() {
    return this.registeredOnPluginDataLoaded;
  }
  getRegisteredOnRendererDataCreated() {
    return this.registeredOnRendererDataCreated;
  }
  getRegisteredOnRendererDataLoaded() {
    return this.registeredOnRendererDataLoaded;
  }
  getRegisteredServeStatic() {
    return this.registeredServeStatic;
  }
  getRegisteredLoadJsOnRemoteView() {
    return this.registeredLoadJsOnRemoteView;
  }
  getRegisteredLoadCssOnRemoteView() {
    return this.registeredLoadCssOnRemoteView;
  }
  getRegisteredRemoteViewWebComponent() {
    return this.registeredRemoteViewWebComponent;
  }
  getRegisteredLoadJsOnRendererView() {
    return this.registeredLoadJsOnRendererView;
  }
  getRegisteredLoadCssOnRendererView() {
    return this.registeredLoadCssOnRendererView;
  }
  getRegisteredRendererViewWebComponent() {
    return this.registeredRendererViewWebComponent;
  }
  getRegisteredSceneCreator() {
    return this.registeredSceneCreator;
  }
  getRegisteredPrivateRoute() {
    return this.registeredPrivateRoute;
  }
  getRegisteredKeyPressHandler() {
    return this.registeredKeyPressHandler;
  }
  getRegisteredCSPDirectives() {
    return this.registeredCSPDirectives;
  }
  getRegisteredEnvToViews() {
    return this.registeredEnvToViews;
  }
  getRegisteredMigrations() {
    return this.registeredMigrations;
  }
  getRegisteredDerivationFields() {
    return this.registeredDerivationFields;
  }
  getRegisteredDataBindings() {
    return this.registeredDataBindings;
  }
  getRegisteredLooks() {
    return this.registeredLooks;
  }

  getRegisteredSamples() {
    return this.registeredSamples;
  }
  getRegisteredAiCapabilities() {
    return this.registeredAiCapabilities;
  }
}
