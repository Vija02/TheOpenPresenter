import { MAIN_LOOK_KEY } from "@repo/base-plugin";
import {
  useDeleteOrganizationOutputMutation,
  useSaveOrganizationOutputMutation,
} from "@repo/graphql";
import {
  LayoutDoc,
  MAIN_OUTPUT_ID,
  Output,
  Outputs,
  cloneDoc,
  setHostLook,
} from "@repo/layout";
import { useReadOutputs } from "@repo/layout/react";
import { useData, usePluginData, usePluginMetaData } from "@repo/shared";
import { useCallback } from "react";
import { toast } from "react-toastify";

import { debounceSave, saveFailed } from "./organizationSave";

// Numbered ones never synced, so stay in this project
const isProjectOnly = (outputId: string) =>
  outputId !== MAIN_OUTPUT_ID && /^\d+$/.test(outputId);

export const useOutputs = () => {
  const data = useData();
  const mainState = usePluginData().mainState!;

  const outputs = useReadOutputs({
    renderer: data.renderer,
    outputs: data.outputs,
  });

  const writableOutputs = useCallback((): Outputs => {
    if (!mainState.outputs || Object.keys(mainState.outputs).length === 0) {
      // Through JSON: valtio-yjs can't take undefined
      mainState.outputs = JSON.parse(JSON.stringify(outputs));
    }
    return mainState.outputs as Outputs;
  }, [mainState, outputs]);

  const { orgId, projectId } = usePluginMetaData();
  const [, saveOrganizationOutput] = useSaveOrganizationOutputMutation();
  const saveOutput = useCallback(
    (outputId: string) =>
      debounceSave(`output:${outputId}`, async () => {
        const output = mainState.outputs?.[outputId];
        if (!output || isProjectOnly(outputId)) return;
        await saveOrganizationOutput({
          organizationId: orgId,
          key: outputId,
          output: JSON.parse(JSON.stringify(output)),
          projectId,
        }).catch((error) => saveFailed(error, "output"));
      }),
    [mainState, orgId, projectId, saveOrganizationOutput],
  );

  return { outputs, writableOutputs, saveOutput };
};

/** Every look an output's boxes show */
export const outputLookKeys = (output: Output): string[] =>
  output.layout.elements.flatMap((element) =>
    element.type === "host" ? [element.look ?? MAIN_LOOK_KEY] : [],
  );

/** Outputs showing a look, by name */
export const outputsUsingLook = (outputs: Outputs, lookKey: string): string[] =>
  Object.values(outputs)
    .filter((output) => outputLookKeys(output).includes(lookKey))
    .map((output) => output.name);

export const useOutputActions = () => {
  const { writableOutputs, saveOutput } = useOutputs();
  const { orgId } = usePluginMetaData();
  const [, deleteOrganizationOutput] = useDeleteOrganizationOutputMutation();

  const editLayout = useCallback(
    (outputId: string, edit: (layout: LayoutDoc) => LayoutDoc) => {
      const target = writableOutputs()[outputId];
      if (!target) return;
      target.layout = cloneDoc(edit(cloneDoc(target.layout)));
      saveOutput(outputId);
    },
    [writableOutputs, saveOutput],
  );

  const setLook = useCallback(
    (outputId: string, boxId: string, lookKey: string) =>
      editLayout(outputId, (layout) =>
        setHostLook(layout, boxId, lookKey === MAIN_LOOK_KEY ? null : lookKey),
      ),
    [editLayout],
  );

  const rename = useCallback(
    (outputId: string, name: string) => {
      const target = writableOutputs()[outputId];
      if (!target) return;
      target.name = name;
      saveOutput(outputId);
    },
    [writableOutputs, saveOutput],
  );

  const deleteOutput = useCallback(
    async (outputId: string) => {
      if (isProjectOnly(outputId)) {
        delete writableOutputs()[outputId];
        return;
      }
      try {
        await deleteOrganizationOutput({
          organizationId: orgId,
          key: outputId,
        });
      } catch {
        toast.error("Couldn't delete the output");
        return;
      }
      delete writableOutputs()[outputId];
    },
    [writableOutputs, deleteOrganizationOutput, orgId],
  );

  return { editLayout, setLook, rename, deleteOutput };
};
