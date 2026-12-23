import {
  RecordingMixesDocument,
  useCreateRecordingMixMutation,
  useDeleteRecordingMixMutation,
  useRecordingMixesQuery,
  useUpdateRecordingMixMutation,
} from "@repo/graphql";
import { useEffect, useMemo, useState } from "react";
import { useClient } from "urql";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import {
  type Choice,
  type SavedMix,
  defaultMix,
  mixOf,
  readMix,
  unsaved,
} from "./mix";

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

  /** Saved here, but not in the list yet */
  const [made, setMade] = useState<SavedMix | null>(null);
  const [saving, setSaving] = useState(false);

  const listed: SavedMix[] = useMemo(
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
  const mixes = useMemo(
    () =>
      made && !listed.some((m) => m.id === made.id)
        ? [...listed, made]
        : listed,
    [listed, made],
  );
  useEffect(() => {
    if (made && listed.some((m) => m.id === made.id)) setMade(null);
  }, [listed, made]);
  const fallback = defaultMix(mixes);
  const current = mixes.find((m) => m.id === local?.picked) ?? fallback;
  const edits = local?.edits ?? NO_EDITS;

  // Edits the mix already has would hide later changes to it. Not while
  // saving, when one may undo what's being saved
  useEffect(() => {
    if (saving || !current) return;
    const left = unsaved(edits, current.mix.audio.channels);
    if (left !== edits) update(takeId, (l) => ({ ...l, edits: left }));
  }, [saving, current, edits, takeId, update]);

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
    setSaving(true);
    try {
      await updateMix({ id: current.id, patch: { mix: mixOf(channels) } });
      const { error } = await reload();
      if (error) throw error;
    } finally {
      setSaving(false);
    }
  };
  const saveAs = async (
    name: string,
    channels: Record<string, Choice>,
    makeDefault: boolean,
  ) => {
    const organizationId = data?.captureTake?.organizationId;
    if (!organizationId) throw new Error("The recording hasn't loaded");
    const now = new Date().toISOString();
    const mix = {
      name,
      mix: mixOf(channels),
      madeDefaultAt: makeDefault ? now : null,
    };
    setSaving(true);
    try {
      const result = await createMix({
        mix: { organizationId, takeId, ...mix },
      });
      const id = result?.createCaptureMix?.captureMix?.id;
      if (id) {
        setMade({ id, ...mix, createdAt: now, createdBy: null });
        update(takeId, (l) => ({ ...l, picked: id }));
      }
      await reload();
    } finally {
      setSaving(false);
    }
  };
  const makeDefault = (id: string) =>
    after(
      updateMix({ id, patch: { madeDefaultAt: new Date().toISOString() } }),
    );
  const rename = (id: string, name: string) =>
    after(updateMix({ id, patch: { name } }));
  const remove = async (id: string) => {
    await after(deleteMix({ id }));
    setMade((m) => (m?.id === id ? null : m));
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
