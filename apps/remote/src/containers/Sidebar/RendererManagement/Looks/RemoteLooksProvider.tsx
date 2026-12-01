import { ProjectLooks } from "@repo/base-plugin";
import { useDeleteOrganizationLookMutation } from "@repo/graphql";
import { Outputs } from "@repo/layout";
import { LookStore, LooksProvider } from "@repo/layout/looks";
import { useData, usePluginData, usePluginMetaData } from "@repo/shared";
import { ReactNode, useMemo } from "react";
import { toast } from "react-toastify";
import { useSearch } from "wouter";

import { useRegisteredPluginMeta } from "../Layout/useRegisteredPluginMeta";
import { outputsUsingLook } from "../useOutputs";
import { useSaveLook } from "./useSaveLook";

/** The project's looks: edited here, then saved for the organization */
export const RemoteLooksProvider = ({
  outputs,
  onEditLook,
  children,
}: {
  outputs: Outputs;
  onEditLook?: (lookKey: string, pluginName: string) => void;
  children: ReactNode;
}) => {
  const looks = useData().looks;
  const mainState = usePluginData().mainState!;
  const { orgId, orgSlug, projectSlug } = usePluginMetaData();
  const {
    looks: registered,
    titleByPlugin,
    samplePlugins,
  } = useRegisteredPluginMeta();
  const [, deleteOrganizationLook] = useDeleteOrganizationLookMutation();
  const saveLook = useSaveLook();
  const search = useSearch();

  const store = useMemo((): LookStore => {
    const writable = (): ProjectLooks => {
      if (!mainState.looks) mainState.looks = {};
      return mainState.looks as ProjectLooks;
    };
    return {
      change: (key, edit) => {
        const target = writable();
        if (!target[key]) target[key] = { plugins: {} };
        edit(target[key]);
        saveLook(key);
      },
      remove: async (key) => {
        try {
          await deleteOrganizationLook({ organizationId: orgId, key });
        } catch {
          toast.error("Couldn't delete the look");
          return false;
        }
        delete writable()[key];
        return true;
      },
    };
  }, [mainState, saveLook, deleteOrganizationLook, orgId]);

  const value = useMemo(
    () => ({
      looks,
      store,
      registered,
      titleByPlugin,
      samplePlugins,
      previewPath: `/render/${orgSlug}/${projectSlug}`,
      previewSearch: search,
      livePreview: true,
      usedBy: (key: string) => outputsUsingLook(outputs, key),
      onEditLook,
    }),
    [
      looks,
      store,
      registered,
      titleByPlugin,
      samplePlugins,
      orgSlug,
      projectSlug,
      search,
      outputs,
      onEditLook,
    ],
  );

  return <LooksProvider value={value}>{children}</LooksProvider>;
};
