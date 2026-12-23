import {
  RecordingMixesDocument,
  useCreateRecordingMixMutation,
  useDeleteRecordingMixMutation,
  useRecordingMixesQuery,
  useUpdateRecordingMixMutation,
} from "@repo/graphql";
import { useMemo } from "react";
import { useClient } from "urql";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { type Choice, type SavedMix, defaultMix, mixOf, readMix } from "./mix";

type Local = {
  picked?: string;
  edits: Record<string, Choice>;
};

const useLocal = create<{
  takes: Record<string, Local>;
  update: (takeId: string, change: (local: Local) => Local) => void;
}>()(
  persist(
    (set) => ({
      takes: {},
      update: (takeId, change) =>
        set((state) => {
          const { [takeId]: was, ...takes } = state.takes;
          const next = change(was ?? { edits: {} });
          const empty = !next.picked && Object.keys(next.edits).length === 0;
          return { takes: empty ? takes : { ...takes, [takeId]: next } };
        }),
    }),
    { name: "top-recording-mix" },
  ),
);

const NO_EDITS: Record<string, Choice> = {};

/** A recording's saved mixes, the one in use, and changes made to it here */
export const useMixes = (takeId: string) => {
  const [{ data, error: loadError }] = useRecordingMixesQuery({
    variables: { takeId },
  });
  const client = useClient();
  const [, createMix] = useCreateRecordingMixMutation();
  const [, updateMix] = useUpdateRecordingMixMutation();
  const [, deleteMix] = useDeleteRecordingMixMutation();
  const local = useLocal((s) => s.takes[takeId]);
  const update = useLocal((s) => s.update);

  const mixes: SavedMix[] = useMemo(
    () =>
      (data?.captureTake?.captureMixesByTakeId.nodes ?? [])
        .map((m) => ({
          ...m,
          mix: readMix(m.mix),
          createdBy:
            m.userByCreatedBy?.name || m.userByCreatedBy?.username || null,
        }))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [data],
  );
  const fallback = defaultMix(mixes);
  const current = mixes.find((m) => m.id === local?.picked) ?? fallback;
  const edits = local?.edits ?? NO_EDITS;

  // Until it's back, dropping changes would play the mix as it was
  const reload = () =>
    client
      .query(
        RecordingMixesDocument,
        { takeId },
        { requestPolicy: "network-only" },
      )
      .toPromise();
  /** Mutations throw on failure */
  const after = async (mutation: Promise<unknown>) => {
    await mutation;
    await reload();
  };

  const edit = (id: string, choice: Choice) =>
    update(takeId, (l) => ({ ...l, edits: { ...l.edits, [id]: choice } }));
  const pick = (id: string) =>
    update(takeId, () => ({ picked: id, edits: {} }));
  const reset = () => update(takeId, (l) => ({ ...l, edits: {} }));

  const save = async (channels: Record<string, Choice>) => {
    if (!current) return;
    await after(updateMix({ id: current.id, patch: { mix: mixOf(channels) } }));
    reset();
  };
  const saveAs = async (
    name: string,
    channels: Record<string, Choice>,
    makeDefault: boolean,
  ) => {
    const organizationId = data?.captureTake?.organizationId;
    if (!organizationId) throw new Error("The recording hasn't loaded");
    const result = await createMix({
      mix: {
        organizationId,
        takeId,
        name,
        mix: mixOf(channels),
        madeDefaultAt: makeDefault ? new Date().toISOString() : null,
      },
    });
    await reload();
    const id = result?.createCaptureMix?.captureMix?.id;
    if (id) pick(id);
  };
  const makeDefault = (id: string) =>
    after(
      updateMix({ id, patch: { madeDefaultAt: new Date().toISOString() } }),
    );
  const rename = (id: string, name: string) =>
    after(updateMix({ id, patch: { name } }));
  const remove = async (id: string) => {
    await after(deleteMix({ id }));
    if (local?.picked === id)
      update(takeId, (l) => ({ ...l, picked: undefined }));
  };

  return {
    loaded: data !== undefined || loadError !== undefined,
    mixes,
    current,
    defaultId: fallback?.id ?? null,
    edits,
    edit,
    pick,
    reset,
    save,
    saveAs,
    makeDefault,
    rename,
    remove,
  };
};

export type Mixes = ReturnType<typeof useMixes>;
