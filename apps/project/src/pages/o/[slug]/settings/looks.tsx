import { SharedOrgLayout } from "@/components/SharedOrgLayout";
import {
  useOrganizationLoading,
  useOrganizationSlug,
} from "@/lib/permissionHooks/organization";
import type { ProjectLook, ProjectLooks } from "@repo/base-plugin";
import {
  initStandalonePluginApi,
  useMediaPicker,
} from "@repo/base-plugin/client";
import type {
  DataBinding,
  DerivationField,
  PluginSample,
} from "@repo/base-types";
import {
  OrganizationSettingsLooksPageQuery,
  useCompleteMediaMutation,
  useDeleteMediaMutation,
  useDeleteOrganizationLookMutation,
  useOrganizationSettingsLooksPageQuery,
  useSaveOrganizationLookMutation,
} from "@repo/graphql";
import type { RegisteredPluginLooks } from "@repo/layout";
import type { LayoutPluginApi } from "@repo/layout/editor";
import {
  LookEditorDialog,
  LookStore,
  LooksBrowser,
  LooksProvider,
  useLooks,
  useSamples,
} from "@repo/layout/looks";
import { uuidFromMediaIdOrUUIDOrMediaName } from "@repo/lib";
import { MediaPickerProvider } from "@repo/media-picker/client";
import { Button } from "@repo/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";

const SAVE_DELAY_MS = 300;

const OrganizationSettingsLooksPage = () => {
  const slug = useOrganizationSlug();
  const query = useOrganizationSettingsLooksPageQuery({
    variables: { slug },
    // Edits save whole looks, so start from the latest
    requestPolicy: "network-only",
  });
  const organizationLoadingElement = useOrganizationLoading(query);
  const [{ data }] = query;

  return (
    <SharedOrgLayout title="Looks" sharedOrgQuery={query}>
      {organizationLoadingElement ||
        (data?.organizationBySlug && (
          <LooksSettings
            key={data.organizationBySlug.id}
            slug={slug}
            data={data}
          />
        ))}
    </SharedOrgLayout>
  );
};

export default OrganizationSettingsLooksPage;

const LooksSettings = ({
  slug,
  data,
}: {
  slug: string;
  data: OrganizationSettingsLooksPageQuery;
}) => {
  const organizationId = data.organizationBySlug!.id;
  const [looks, setLooks] = useState<ProjectLooks>(() =>
    Object.fromEntries(
      (data.organizationBySlug?.organizationLooks.nodes ?? [])
        .filter((row) => !row.deletedAt)
        .map((row) => [row.key, row.look as ProjectLook]),
    ),
  );
  const latest = useRef(looks);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const [, saveOrganizationLook] = useSaveOrganizationLookMutation();
  const [, deleteOrganizationLook] = useDeleteOrganizationLookMutation();

  const saveNow = useCallback(
    async (key: string) => {
      timers.current.delete(key);
      const look = latest.current[key];
      if (!look) return;
      try {
        await saveOrganizationLook({ organizationId, key, look });
      } catch {
        toast.error("Couldn't save the look");
      }
    },
    [organizationId, saveOrganizationLook],
  );

  // Saves what's pending when leaving the page
  const saveNowRef = useRef(saveNow);
  saveNowRef.current = saveNow;
  useEffect(() => {
    const pending = timers.current;
    const flush = () => {
      for (const [key, timer] of pending) {
        clearTimeout(timer);
        void saveNowRef.current(key);
      }
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);

  const store = useMemo(
    (): LookStore => ({
      change: (key, edit) => {
        const look = structuredClone(
          latest.current[key] ?? { plugins: {} },
        ) as ProjectLook;
        edit(look);
        latest.current = { ...latest.current, [key]: look };
        setLooks(latest.current);
        clearTimeout(timers.current.get(key));
        timers.current.set(
          key,
          setTimeout(() => void saveNow(key), SAVE_DELAY_MS),
        );
      },
      remove: async (key) => {
        try {
          await deleteOrganizationLook({ organizationId, key });
        } catch {
          toast.error("Couldn't delete the look");
          return false;
        }
        clearTimeout(timers.current.get(key));
        timers.current.delete(key);
        const rest = { ...latest.current };
        delete rest[key];
        latest.current = rest;
        setLooks(rest);
        return true;
      },
    }),
    [organizationId, saveNow, deleteOrganizationLook],
  );

  const pluginMeta = data.pluginMeta;
  const [editing, setEditing] = useState<{
    lookKey: string;
    pluginName: string;
  } | null>(null);
  const value = useMemo(
    () => ({
      looks,
      store,
      registered: (pluginMeta?.registeredLooks ?? []) as RegisteredPluginLooks,
      titleByPlugin: new Map(
        (pluginMeta?.sceneCreator ?? []).map((creator) => [
          creator.pluginName,
          creator.title,
        ]),
      ),
      samplePlugins: (pluginMeta?.registeredSamples ?? []).map(
        (entry) => entry.pluginName,
      ),
      // No project: sample previews only read these looks
      previewPath: `/render/${slug}/_looks`,
      onEditLook: (lookKey: string, pluginName: string) =>
        setEditing({ lookKey, pluginName }),
    }),
    [looks, store, pluginMeta, slug],
  );

  return (
    <LooksProvider value={value}>
      <MediaPickerProvider>
        <LooksPage />
        {editing && (
          <LookEditor
            {...editing}
            organizationId={organizationId}
            pluginMeta={pluginMeta}
            onClose={() => setEditing(null)}
          />
        )}
      </MediaPickerProvider>
    </LooksProvider>
  );
};

const LookEditor = ({
  lookKey,
  pluginName,
  organizationId,
  pluginMeta,
  onClose,
}: {
  lookKey: string;
  pluginName: string;
  organizationId: string;
  pluginMeta: OrganizationSettingsLooksPageQuery["pluginMeta"];
  onClose: () => void;
}) => {
  const mediaPicker = useMediaPicker();
  const [, deleteMedia] = useDeleteMediaMutation();
  const [, completeMedia] = useCompleteMediaMutation();

  // No project or plugin owns these layouts
  const pluginContext = useMemo(
    () => ({ organizationId, projectId: "", pluginId: "", sceneId: "" }),
    [organizationId],
  );
  const mediaPickerApi = useMemo<LayoutPluginApi>(
    () => ({ mediaPicker, pluginContext }),
    [mediaPicker, pluginContext],
  );
  const videoPluginApi = useMemo(
    () =>
      initStandalonePluginApi({
        pluginContext,
        misc: {
          mediaPicker,
          media: {
            permanentlyDeleteMedia: (mediaKey: string) =>
              deleteMedia({ id: uuidFromMediaIdOrUUIDOrMediaName(mediaKey) }),
            completeMedia: (mediaKey: string) =>
              completeMedia({ id: uuidFromMediaIdOrUUIDOrMediaName(mediaKey) }),
            unlinkMediaFromPlugin: () => Promise.resolve(),
          },
          surface: "remote",
        },
      }),
    [pluginContext, mediaPicker, deleteMedia, completeMedia],
  );

  const forPlugin = <T extends { pluginName: string }>(entries?: T[]) =>
    entries?.find((entry) => entry.pluginName === pluginName);

  return (
    <LookEditorDialog
      isOpen
      lookKey={lookKey}
      pluginName={pluginName}
      onClose={onClose}
      fields={
        (forPlugin(pluginMeta?.registeredDerivationFields)?.fields ??
          []) as DerivationField[]
      }
      bindings={
        (forPlugin(pluginMeta?.registeredDataBindings)?.bindings ??
          []) as DataBinding[]
      }
      sample={
        (forPlugin(pluginMeta?.registeredSamples)?.sample ??
          null) as PluginSample | null
      }
      mediaPickerApi={mediaPickerApi}
      videoPluginApi={videoPluginApi}
    />
  );
};

const LooksPage = () => {
  const samples = useSamples();
  const { looks } = useLooks();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [samplePlugin, setSamplePlugin] = useState<string | null>(null);
  const sample =
    samples.find((entry) => entry.pluginName === samplePlugin) ??
    samples[0] ??
    null;
  const selected = looks.find(
    (look) => look.key === selectedKey && !look.builtIn,
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium">
            {selected ? selected.name : "Looks"}
          </h2>
          <p className="text-sm text-secondary">
            {selected
              ? "Changes show in every project."
              : "How each type of screen shows your content, in every project."}
          </p>
        </div>
        {selected ? (
          <Button variant="outline" onClick={() => setSelectedKey(null)}>
            &larr; All looks
          </Button>
        ) : (
          samples.length > 0 && (
            <label className="flex items-center gap-2 text-xs text-secondary">
              Preview with
              <select
                aria-label="Preview with"
                className="max-w-40 rounded-sm border border-stroke bg-surface-primary px-2 py-1 text-sm text-primary"
                value={sample?.pluginName ?? ""}
                onChange={(e) => setSamplePlugin(e.target.value)}
              >
                {samples.map((entry) => (
                  <option key={entry.pluginName} value={entry.pluginName}>
                    {entry.title}
                  </option>
                ))}
              </select>
            </label>
          )
        )}
      </div>
      <LooksBrowser
        selectedKey={selectedKey}
        onSelect={setSelectedKey}
        sample={sample}
      />
    </div>
  );
};
