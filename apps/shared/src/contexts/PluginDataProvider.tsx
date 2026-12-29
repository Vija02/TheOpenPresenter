import { HocuspocusProvider, WebSocketStatus } from "@hocuspocus/provider";
import type {
  AwarenessUserData,
  ObjectToTypedMap,
  Plugin,
  RenderData,
  Scene,
  State,
  YState,
} from "@repo/base-plugin";
import { PROJECT_DELETED_MESSAGE, appData } from "@repo/lib";
import { Button, ErrorAlert, FullPageMessage, LoadingFull } from "@repo/ui";
import {
  type QueryClient,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import uaParser from "ua-parser-js";
import { v4 } from "uuid";
import { proxy, useSnapshot } from "valtio";
import { bind } from "valtio-yjs";
import { Awareness } from "y-protocols/awareness";
import type * as Y from "yjs";

import { useError } from "./ErrorProvider";
import { usePluginMetaData } from "./PluginMetaDataProvider";
import { useAwarenessState } from "./awarenessState";
import { useOutputPresence } from "./outputPresence";
import { syncDocAcrossTabs } from "./tabSync";

type PluginDataProviderType = {
  provider: HocuspocusProvider | null;
  awareness: Awareness | null;
  mainYMap: YState | null;
  currentUserId: string | null;
  mainState: State | null;
  rendererId: string;
  getYJSPluginSceneData: (
    sceneId: string,
    pluginId: string,
  ) => ObjectToTypedMap<Plugin> | undefined;
  getYJSPluginRendererData: (
    sceneId: string,
    pluginId: string,
    overrideRendererId?: string,
  ) => ObjectToTypedMap<Record<string, any>> | undefined;
  getYJSPluginRenderer: (
    overrideRendererId?: string,
  ) => ObjectToTypedMap<RenderData> | undefined;
};

const initialData: PluginDataProviderType = {
  provider: null,
  awareness: null,
  mainYMap: null,
  currentUserId: null,
  mainState: null,
  rendererId: "1",
  getYJSPluginSceneData: () => undefined,
  getYJSPluginRendererData: () => undefined,
  getYJSPluginRenderer: () => undefined,
};

export const PluginDataContext =
  createContext<PluginDataProviderType>(initialData);

function PluginDataProviderInner({
  children,
  provider,
  awareness,
  document,
  currentUserId,
  rendererId,
}: React.PropsWithChildren<{
  provider: HocuspocusProvider | null;
  awareness: Awareness | null;
  document: Y.Doc;
  currentUserId: string;
  rendererId: string;
}>) {
  const [bound, setBound] = useState(false);
  const mainYMap = useMemo(() => document.getMap() as YState, [document]);

  const mainState = useMemo(() => proxy({} as State), []);

  useLayoutEffect(() => {
    const unbind = bind(mainState, mainYMap as any);
    // Binding doesn't trigger a refresh on react so we set a state to force it
    setBound(true);

    return () => {
      unbind();
    };
  }, [mainState, mainYMap]);

  const getYJSPluginSceneData: PluginDataProviderType["getYJSPluginSceneData"] =
    useCallback(
      (sceneId: string, pluginId: string) => {
        return (mainYMap.get("data")?.get(sceneId) as ObjectToTypedMap<Scene>)
          ?.get("children")
          ?.get(pluginId);
      },
      [mainYMap],
    );
  const getYJSPluginRendererData = useCallback(
    (sceneId: string, pluginId: string, overrideRendererId?: string) => {
      const effectiveRendererId = overrideRendererId ?? rendererId;
      const pluginRenderData = mainYMap
        .get("renderer")
        ?.get(effectiveRendererId)
        ?.get("children")
        ?.get(sceneId)
        ?.get(pluginId);
      return pluginRenderData;
    },
    [mainYMap, rendererId],
  );
  const getYJSPluginRenderer = useCallback(
    (overrideRendererId?: string) => {
      const effectiveRendererId = overrideRendererId ?? rendererId;
      return mainYMap.get("renderer")?.get(effectiveRendererId);
    },
    [mainYMap, rendererId],
  );

  return (
    <PluginDataContext.Provider
      value={{
        provider,
        awareness,
        mainYMap,
        currentUserId,
        mainState,
        rendererId,
        getYJSPluginSceneData,
        getYJSPluginRendererData,
        getYJSPluginRenderer,
      }}
    >
      {bound && !!mainState.data && children}
    </PluginDataContext.Provider>
  );
}

type HocuspocusClientInfo = {
  type: "remote" | "renderer";
  rendererId: string;
  isPreview: boolean;
  /** Identifies this client across reconnects */
  instanceId: string;
  screenId?: string | null;
};

const initializeHocuspocusProvider = (
  projectId: string,
  { type, rendererId, isPreview, instanceId, screenId }: HocuspocusClientInfo,
) => {
  return new Promise<HocuspocusProvider>((resolve, reject) => {
    let provider: HocuspocusProvider | null = null;
    let timeout: ReturnType<typeof setTimeout> | undefined;

    const fail = (error: Error) => {
      clearTimeout(timeout);
      provider?.destroy();
      reject(error);
    };

    // Set a timeout to reject if we can't connect
    // Due to how the provider works, some error could go uncaught
    // So this is an effort to at least show an error if that happens
    // https://github.com/ueberdosis/hocuspocus/issues/762
    timeout = setTimeout(() => {
      fail(new Error("Unable to connect: Timeout reached"));
    }, 60000);

    const wsUrl = new URL(
      `${window.location.origin.replace(/^http/, "ws")}/wlink`,
    );
    for (const [key, value] of Object.entries(
      appData.getProxyConfig().headers,
    )) {
      wsUrl.searchParams.set(key, value);
    }

    wsUrl.searchParams.set("client", type);
    wsUrl.searchParams.set("rendererId", rendererId);
    wsUrl.searchParams.set("instanceId", instanceId);
    if (isPreview) {
      wsUrl.searchParams.set("preview", "1");
    }
    if (screenId) {
      wsUrl.searchParams.set("screenId", screenId);
    }

    provider = new HocuspocusProvider({
      url: wsUrl.toString(),
      name: projectId,
      // Here only to force authentication
      token: " ",
      onAuthenticationFailed: () => {
        fail(new Error("Authentication Failed"));
      },
      onClose: (data) => {
        if (data.event.code === 4401) {
          fail(new Error("Authentication Failed"));
        }
      },
      onSynced: () => {
        clearTimeout(timeout);
        resolve(provider!);
      },
    });

    // Lets tabs in this browser keep controlling each other while offline
    const stopTabSync = syncDocAcrossTabs(provider.document, projectId);
    provider.on("destroy", stopTabSync);
  });
};

const PROVIDER_QUERY_KEY = "provider";

/** Closes a connection once react-query drops it */
const closingClients = new WeakSet<QueryClient>();
const closeDroppedProviders = (queryClient: QueryClient) => {
  if (closingClients.has(queryClient)) return;
  closingClients.add(queryClient);
  queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== "removed") return;
    if (event.query.queryKey[0] !== PROVIDER_QUERY_KEY) return;
    (event.query.state.data as HocuspocusProvider | undefined)?.destroy();
  });
};

const ProjectDeleted = () => {
  const { orgSlug } = usePluginMetaData();
  return (
    <FullPageMessage title="This project was deleted">
      <Button asChild>
        <a href={`/o/${orgSlug}`}>Back to projects</a>
      </Button>
    </FullPageMessage>
  );
};

export const PluginDataProvider = ({
  children,
  type,
  rendererId = "1",
  isPreview = false,
  screenId = null,
}: {
  children: React.ReactNode;
  type: "remote" | "renderer";
  rendererId?: string;
  isPreview?: boolean;
  screenId?: string | null;
}) => {
  const projectId = usePluginMetaData().projectId;
  const [currentUserId] = useState(v4());
  const queryClient = useQueryClient();
  closeDroppedProviders(queryClient);

  const {
    data: provider,
    isLoading,
    error,
    isError,
  } = useQuery({
    queryKey: [PROVIDER_QUERY_KEY, projectId],
    queryFn: () =>
      initializeHocuspocusProvider(projectId, {
        type,
        rendererId,
        isPreview,
        instanceId: currentUserId,
        screenId,
      }),
    retry: (failureCount, err) =>
      failureCount < 3 &&
      !/Authentication Failed/i.test((err as Error)?.message ?? ""),
    // One connection per project
    staleTime: Infinity,
    refetchOnMount: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    // Dropped, and so closed, as soon as nothing uses it
    gcTime: 0,
  });
  const { errors } = useError();

  const uaData = useMemo(() => uaParser(), []);
  const awarenessState = useAwarenessState((x) => x.awarenessState);
  const presence = useOutputPresence((x) => x.presence);

  const setAwarenessData = useCallback(() => {
    provider?.setAwarenessField("user", {
      id: currentUserId,
      type,
      isPreview,
      userAgentInfo: uaData,
      errors,
      state: awarenessState,
      ...(presence ? { presence } : {}),
    } satisfies AwarenessUserData);
  }, [
    awarenessState,
    presence,
    currentUserId,
    errors,
    isPreview,
    provider,
    type,
    uaData,
  ]);
  const clearAwarenessData = useCallback(() => {
    provider?.setAwarenessField("user", null);
  }, [provider]);

  useEffect(() => {
    if (provider?.synced) {
      // Set the data
      setAwarenessData();

      addEventListener("pageshow", setAwarenessData);
      addEventListener("pagehide", clearAwarenessData);
      addEventListener("unload", clearAwarenessData);

      return () => {
        removeEventListener("pageshow", setAwarenessData);
        removeEventListener("pagehide", clearAwarenessData);
        removeEventListener("unload", clearAwarenessData);
      };
    }
  }, [
    clearAwarenessData,
    currentUserId,
    provider,
    provider?.synced,
    setAwarenessData,
  ]);

  // Retry connection straight away when network changes
  useEffect(() => {
    if (!provider) return;
    const socket = provider.configuration.websocketProvider;
    const reconnectNow = () => {
      if (document.visibilityState === "hidden") return;
      if (socket.status === WebSocketStatus.Connected) return;
      void socket.connect();
    };
    addEventListener("online", reconnectNow);
    document.addEventListener("visibilitychange", reconnectNow);
    return () => {
      removeEventListener("online", reconnectNow);
      document.removeEventListener("visibilitychange", reconnectNow);
    };
  }, [provider]);

  const [deleted, setDeleted] = useState(false);
  useEffect(() => {
    if (!provider) return;
    const onStateless = ({ payload }: { payload: string }) => {
      try {
        if (JSON.parse(payload).type === PROJECT_DELETED_MESSAGE) {
          setDeleted(true);
        }
      } catch {
        // Not ours
      }
    };
    provider.on("stateless", onStateless);
    return () => {
      provider.off("stateless", onStateless);
    };
  }, [provider]);

  if (deleted) {
    return type === "remote" ? <ProjectDeleted /> : null;
  }

  // Only before connecting: once connected, the connection recovers itself
  if (isError && !provider) {
    return <ErrorAlert error={error} />;
  }
  if (isLoading || !provider) {
    return <LoadingFull />;
  }

  return (
    <PluginDataProviderInner
      provider={provider}
      awareness={provider.awareness}
      document={provider.document}
      currentUserId={currentUserId}
      rendererId={rendererId}
    >
      {children}
    </PluginDataProviderInner>
  );
};

/**
 * Plugins below draw from a document of their own instead of the project's,
 * eg. made-up content for a preview. Needs no connection
 */
export const LocalPluginDataProvider = ({
  document,
  rendererId,
  children,
}: {
  document: Y.Doc;
  rendererId: string;
  children: React.ReactNode;
}) => {
  const { provider, currentUserId } = usePluginData();
  const awareness = useMemo(() => new Awareness(document), [document]);
  useEffect(() => () => awareness.destroy(), [awareness]);

  return (
    <PluginDataProviderInner
      provider={provider}
      awareness={awareness}
      document={document}
      currentUserId={currentUserId ?? "local"}
      rendererId={rendererId}
    >
      {children}
    </PluginDataProviderInner>
  );
};

export function usePluginData() {
  return useContext(PluginDataContext);
}

export const useData = () => {
  const mainState = usePluginData().mainState;

  return useSnapshot(mainState!);
};
