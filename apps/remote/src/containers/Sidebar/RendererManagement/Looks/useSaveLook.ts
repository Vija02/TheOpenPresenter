import { useSaveOrganizationLookMutation } from "@repo/graphql";
import { usePluginData, usePluginMetaData } from "@repo/shared";
import { useCallback } from "react";

import { debounceSave, saveFailed } from "../organizationSave";

/** Saves a look the project just changed, for the organization's other projects */
export const useSaveLook = () => {
  const mainState = usePluginData().mainState!;
  const { orgId, projectId } = usePluginMetaData();
  const [, saveOrganizationLook] = useSaveOrganizationLookMutation();

  return useCallback(
    (key: string) =>
      debounceSave(`look:${key}`, async () => {
        const look = mainState.looks?.[key];
        if (!look) return;
        await saveOrganizationLook({
          organizationId: orgId,
          key,
          look: JSON.parse(JSON.stringify(look)),
          projectId,
        }).catch((error) => saveFailed(error, "look"));
      }),
    [mainState, orgId, projectId, saveOrganizationLook],
  );
};
