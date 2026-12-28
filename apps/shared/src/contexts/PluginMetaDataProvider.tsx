import {
  OrganizationType,
  RemoteBasePluginQuery,
  RendererBasePluginQuery,
  useRemoteBasePluginQuery,
  useRendererBasePluginQuery,
} from "@repo/graphql";
import { preloader } from "@repo/lib";
import {
  identifyUser,
  resetAnalytics,
} from "@repo/observability/initAnalytics";
import { ErrorAlert, LoadingFull } from "@repo/ui";
import React, { createContext, useContext, useEffect, useMemo } from "react";

type Project = NonNullable<
  | NonNullable<
      RendererBasePluginQuery["organizationBySlug"]
    >["projects"]["nodes"][number]
  | RendererBasePluginQuery["publicOrGuestProject"]
>;

/** For a project the visitor can't look up themselves */
export type ProjectOverride = {
  project: Project;
  organizationId: string;
  organizationType: OrganizationType | null;
  experimentalFeaturesEnabled: boolean;
};

type PluginMeta =
  | RendererBasePluginQuery["pluginMeta"]
  | RemoteBasePluginQuery["pluginMeta"];

export type ScreenGuestSession = NonNullable<
  RemoteBasePluginQuery["currentScreenGuestSession"]
>;

type RemoteUser = NonNullable<RemoteBasePluginQuery["currentUser"]>;
// Only the remote asks for onboardingData
export type CurrentUser = Omit<RemoteUser, "onboardingData"> &
  Partial<Pick<RemoteUser, "onboardingData">>;

type PluginMetaDataProviderType = {
  pluginMeta: PluginMeta | null;
  project: Project | null;
  orgId: string;
  orgSlug: string;
  organizationType: OrganizationType | null;
  experimentalFeaturesEnabled: boolean;
  projectSlug: string;
  projectId: string;
  currentUser: CurrentUser | null;
  screenGuestSession: ScreenGuestSession | null;
  isPublicAccess: boolean;
  refetch: () => void;
};

const initialData: PluginMetaDataProviderType = {
  pluginMeta: null,
  project: null,
  orgId: "",
  orgSlug: "",
  organizationType: null,
  experimentalFeaturesEnabled: false,
  projectSlug: "",
  projectId: "",
  currentUser: null,
  screenGuestSession: null,
  isPublicAccess: false,
  refetch: () => {},
};

export const PluginMetaDataContext =
  createContext<PluginMetaDataProviderType>(initialData);

export function PluginMetaDataProvider({
  children,
  orgSlug,
  projectSlug,
  type,
  projectOptional = false,
  projectOverride,
}: React.PropsWithChildren<{
  orgSlug: string;
  projectSlug: string;
  type: "remote" | "renderer";
  /** For pages that don't read the project, eg. look previews in settings */
  projectOptional?: boolean;
  projectOverride?: ProjectOverride;
}>) {
  const useFunc =
    type === "remote" ? useRemoteBasePluginQuery : useRendererBasePluginQuery;
  const [{ data: pluginMetaData, fetching: loading, error }, refetch] = useFunc(
    {
      variables: { orgSlug, projectSlug },
    },
  );

  const project = useMemo(() => {
    if (projectOverride) return projectOverride.project;
    if (
      pluginMetaData?.organizationBySlug?.projects.nodes &&
      pluginMetaData?.organizationBySlug?.projects.nodes.length > 0
    ) {
      return pluginMetaData?.organizationBySlug?.projects.nodes[0];
    }
    return pluginMetaData?.publicOrGuestProject ?? null;
  }, [
    projectOverride,
    pluginMetaData?.organizationBySlug?.projects.nodes,
    pluginMetaData?.publicOrGuestProject,
  ]);

  const projectId = project?.id ?? null;

  const currentUser: CurrentUser | null = pluginMetaData?.currentUser ?? null;

  const screenGuestSession: ScreenGuestSession | null =
    pluginMetaData && "currentScreenGuestSession" in pluginMetaData
      ? (pluginMetaData.currentScreenGuestSession ?? null)
      : null;

  const organizationId = useMemo(() => {
    if (projectOverride) return projectOverride.organizationId;
    if (
      pluginMetaData?.organizationBySlug?.projects.nodes &&
      pluginMetaData?.organizationBySlug?.projects.nodes.length > 0
    ) {
      return pluginMetaData?.organizationBySlug?.id;
    }
    return (
      pluginMetaData?.publicOrGuestProject?.organizationId ??
      (projectOptional ? pluginMetaData?.organizationBySlug?.id : null) ??
      null
    );
  }, [
    projectOverride,
    pluginMetaData?.organizationBySlug?.id,
    pluginMetaData?.organizationBySlug?.projects.nodes,
    pluginMetaData?.publicOrGuestProject,
    projectOptional,
  ]);

  const isMember =
    !!organizationId &&
    !!currentUser?.organizationMemberships.nodes.some(
      (membership) => membership.organizationId === organizationId,
    );
  const isPublicAccess =
    !isMember && !screenGuestSession && !!project?.isPublic;

  const currentUserId = currentUser?.id;

  useEffect(() => {
    if (!currentUserId) {
      if (pluginMetaData && !loading) {
        resetAnalytics();
      }
      return;
    }

    identifyUser({
      userId: currentUserId,
      ...(!projectOverride && { organizationId, organizationSlug: orgSlug }),
    });
  }, [
    currentUserId,
    organizationId,
    orgSlug,
    projectOverride,
    pluginMetaData,
    loading,
  ]);

  // Register client plugin files. Not in useEffect due to loading behaviour
  const clientPluginViews: any[] =
    pluginMetaData?.pluginMeta &&
    "clientPluginViews" in pluginMetaData.pluginMeta
      ? ((pluginMetaData.pluginMeta as any).clientPluginViews ?? [])
      : [];
  for (const view of clientPluginViews) {
    preloader.registerRuntimePlugin(view.pluginName, {
      scripts:
        type === "remote"
          ? (view.remoteScripts ?? [])
          : (view.rendererScripts ?? []),
      css:
        type === "remote" ? (view.remoteCss ?? []) : (view.rendererCss ?? []),
    });
  }

  // Allow overriding the organization type
  const organizationTypeOverride = useMemo<OrganizationType | null>(() => {
    if (typeof window === "undefined") return null;
    const raw = new URLSearchParams(window.location.search).get(
      "organizationType",
    );
    if (!raw) return null;
    const match = Object.values(OrganizationType).find(
      (value) => value.toLowerCase() === raw.toLowerCase(),
    );
    return (match as OrganizationType | undefined) ?? null;
  }, []);

  if (error) {
    console.error(error);
    return <ErrorAlert error={error} />;
  }

  if (loading && !pluginMetaData) {
    return <LoadingFull />;
  }

  // Handle project doesn't exist. Without one, the organization still has to
  if (!projectId && !(projectOptional && organizationId)) {
    window.location.href = `/o/${orgSlug}`;
    return <p>Project does not exist. Redirecting...</p>;
  }

  return (
    <PluginMetaDataContext.Provider
      value={{
        pluginMeta: pluginMetaData?.pluginMeta ?? null,
        project,
        orgId: organizationId,
        orgSlug,
        organizationType:
          organizationTypeOverride ??
          projectOverride?.organizationType ??
          pluginMetaData?.organizationBySlug?.organizationType ??
          null,
        experimentalFeaturesEnabled:
          projectOverride?.experimentalFeaturesEnabled ??
          pluginMetaData?.organizationBySlug?.experimentalFeaturesEnabled ??
          false,
        projectSlug,
        projectId: projectId ?? "",
        currentUser,
        screenGuestSession,
        isPublicAccess,
        refetch,
      }}
    >
      {!!pluginMetaData && children}
    </PluginMetaDataContext.Provider>
  );
}

export function usePluginMetaData() {
  return useContext(PluginMetaDataContext);
}
