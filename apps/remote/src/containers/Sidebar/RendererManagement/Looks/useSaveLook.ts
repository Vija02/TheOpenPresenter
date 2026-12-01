import { useSaveOrganizationLookMutation } from "@repo/graphql";
import { getCodeFromError } from "@repo/lib";
import { usePluginData, usePluginMetaData } from "@repo/shared";
import { useCallback } from "react";
import { toast } from "react-toastify";

const SAVE_DELAY_MS = 300;
const pending = new Map<
  string,
  { timer: ReturnType<typeof setTimeout>; save: () => void }
>();
let warnedNotMember = false;

// Closing the tab doesn't wait for the delay
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    for (const { timer, save } of pending.values()) {
      clearTimeout(timer);
      save();
    }
  });
}

/** Saves a look the project just changed, for the organization's other projects */
export const useSaveLook = () => {
  const mainState = usePluginData().mainState!;
  const { orgId, projectId } = usePluginMetaData();
  const [, saveOrganizationLook] = useSaveOrganizationLookMutation();

  return useCallback(
    (key: string) => {
      const save = () => {
        pending.delete(key);
        const look = mainState.looks?.[key];
        if (!look) return;
        saveOrganizationLook({
          organizationId: orgId,
          key,
          look: JSON.parse(JSON.stringify(look)),
          projectId,
        }).catch((error) => {
          if (getCodeFromError(error) !== "DNIED") {
            toast.error("Couldn't save the look for the organization");
            return;
          }
          if (warnedNotMember) return;
          warnedNotMember = true;
          toast.error(
            "Only members of the organization can change its looks. This change stays in this project, and may be undone.",
          );
        });
      };
      clearTimeout(pending.get(key)?.timer);
      pending.set(key, { timer: setTimeout(save, SAVE_DELAY_MS), save });
    },
    [mainState, orgId, projectId, saveOrganizationLook],
  );
};
