import {
  PluginAPIContext,
  initStandalonePluginApi,
} from "@repo/base-plugin/client";
import type {
  DataBinding,
  DerivationField,
  PluginSample,
} from "@repo/base-types";
import {
  HostElement,
  HostSource,
  LayoutDoc,
  LookTarget,
  SAMPLE_TARGET,
  activeFeeds,
  bindLookTarget,
  cloneDoc,
  createLayoutDoc,
  lookBackdrop,
  pluginLookChoice,
  resolvePluginLook,
  sampleProjectState,
  selfHost,
} from "@repo/layout";
import {
  LayoutInsertDefaults,
  LayoutPluginApi,
  LayoutWorkbench,
} from "@repo/layout/editor";
import {
  FeedSourceResolver,
  LayoutHostCatalog,
  resolveFeedSources,
  useFeedData,
} from "@repo/layout/react";
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui";
import { useCallback, useMemo, useState } from "react";

import { useLooksContext } from "./context";
import { useLooks } from "./useLooks";

const INSERT_DEFAULTS: LayoutInsertDefaults = {
  fills: { video: { playback: "loop" } },
};

/** For a plugin with no look of its own yet: the plugin, filling the screen */
const starterLook = (): LayoutDoc =>
  createLayoutDoc({
    fitMode: "letterbox",
    elements: [
      lookBackdrop(),
      selfHost({
        id: "content-1",
        name: "Live",
        rect: { x: 0, y: 0, w: 100, h: 100 },
      }),
    ],
  });

const noFeeds: FeedSourceResolver = (feed) =>
  resolveFeedSources({ data: {}, renderer: {} }, feed);

export type LookEditorDialogProps = {
  isOpen: boolean;
  lookKey: string;
  pluginName: string;
  onClose: () => void;
  fields: DerivationField[];
  bindings: DataBinding[];
  sample: PluginSample | null;
  mediaPickerApi: LayoutPluginApi;
  videoPluginApi: ReturnType<typeof initStandalonePluginApi>;
  /** For a plugin without a sample */
  resolveProjectFeeds?: FeedSourceResolver;
};

/** Customizes one plugin's layout in a look */
export const LookEditorDialog = ({
  isOpen,
  lookKey,
  pluginName,
  onClose,
  fields,
  bindings,
  sample: pluginSample,
  mediaPickerApi,
  videoPluginApi,
  resolveProjectFeeds = noFeeds,
}: LookEditorDialogProps) => {
  const {
    looks: projectLooks,
    store,
    registered,
    titleByPlugin,
    previewPath,
    previewSearch,
  } = useLooksContext();
  const { looks } = useLooks();

  const pluginTitle = titleByPlugin.get(pluginName) ?? pluginName;
  const lookName = looks.find((look) => look.key === lookKey)?.name ?? lookKey;

  // What the look shows without a change of its own: its picked style
  const fallback = useMemo(() => {
    const others = { ...(projectLooks ?? {}) };
    const look = others[lookKey];
    if (look?.plugins?.[pluginName]) {
      const plugins = { ...look.plugins };
      delete plugins[pluginName];
      others[lookKey] = { ...look, plugins };
    }
    return {
      doc: resolvePluginLook(registered, others, pluginName, lookKey),
      choice: pluginLookChoice(registered, others, pluginName, lookKey),
    };
  }, [registered, projectLooks, pluginName, lookKey]);
  const builtIn = fallback.doc;
  const saved = projectLooks?.[lookKey]?.plugins?.[pluginName] as
    | LayoutDoc
    | undefined;

  // Edited here, and only shown on screens on Save
  const [doc, setDoc] = useState<LayoutDoc>(() =>
    cloneDoc(saved ?? builtIn ?? starterLook()),
  );
  const [isDirty, setIsDirty] = useState(false);

  // Shown with the plugin's made-up content, as in the looks library
  const sample: LookTarget | null = pluginSample ? SAMPLE_TARGET : null;

  const bindSource = useCallback(
    (source: HostSource): HostSource =>
      source.kind === "self" && sample ? { kind: "plugin", ...sample } : source,
    [sample],
  );

  const previewUrl = useCallback(
    (element: HostElement) => {
      if (!sample) return null;
      const params = new URLSearchParams(previewSearch);
      params.delete("hostElement");
      params.set("lookSample", lookKey);
      params.set("samplePlugin", pluginName);
      params.set(
        "hostSpec",
        JSON.stringify({
          source: bindSource(element.source),
          derivation: element.derivation,
        }),
      );
      return `${previewPath}?${params.toString()}`;
    },
    [sample, previewSearch, bindSource, previewPath, lookKey, pluginName],
  );

  const hostCatalog = useMemo<LayoutHostCatalog>(
    () => ({
      sources: [
        {
          id: "self",
          label: `This ${pluginTitle.toLowerCase()}`,
          source: { kind: "self" },
        },
      ],
      derivationFields: (source) => (source.kind === "self" ? fields : []),
      dataBindings: (source) => (source.kind === "self" ? bindings : []),
      previewUrl,
    }),
    [pluginTitle, fields, bindings, previewUrl],
  );

  const bound = useMemo(
    () => (sample ? bindLookTarget(doc, sample) : doc),
    [doc, sample],
  );
  const feeds = useMemo(() => activeFeeds(bound), [bound]);
  const resolveSampleFeeds = useMemo<FeedSourceResolver | null>(() => {
    if (!pluginSample) return null;
    const state = sampleProjectState(pluginName, pluginSample);
    return (feed) => resolveFeedSources(state, feed);
  }, [pluginName, pluginSample]);
  const feedData = useFeedData(
    feeds,
    resolveSampleFeeds ?? resolveProjectFeeds,
  );

  const handleChange = useCallback((next: LayoutDoc) => {
    setDoc(cloneDoc(next));
    setIsDirty(true);
  }, []);

  const handleSave = useCallback(() => {
    store.change(lookKey, (look) => {
      look.plugins[pluginName] = cloneDoc(doc);
    });
    onClose();
  }, [store, lookKey, pluginName, doc, onClose]);

  const handleReset = useCallback(() => {
    store.change(lookKey, (look) => {
      delete look.plugins[pluginName];
    });
    setDoc(cloneDoc(builtIn ?? starterLook()));
    setIsDirty(false);
  }, [store, lookKey, pluginName, builtIn]);

  return (
    <Dialog open={isOpen} onOpenChange={() => onClose()}>
      <DialogContent
        size="full"
        className="desktop:w-[96vw] desktop:max-w-[1500px] desktop:h-[90vh] flex flex-col p-0 gap-0"
      >
        <DialogHeader className="px-4 py-3 border-b border-stroke shrink-0">
          <DialogTitle>
            <button
              onClick={onClose}
              className="text-tertiary hover:text-primary mr-2"
            >
              &larr;
            </button>
            {pluginTitle} on {lookName}
          </DialogTitle>
        </DialogHeader>

        <DialogBody className="flex-1 min-h-0 p-0 overflow-hidden flex flex-col">
          <div className="flex-1 min-h-0">
            <PluginAPIContext.Provider value={{ pluginAPI: videoPluginApi }}>
              <LayoutWorkbench
                doc={doc}
                onChange={handleChange}
                hostCatalog={hostCatalog}
                pluginApi={mediaPickerApi}
                insertDefaults={INSERT_DEFAULTS}
                data={feedData}
                ai={false}
              />
            </PluginAPIContext.Provider>
          </div>
        </DialogBody>

        <DialogFooter className="px-4 py-3 border-t border-stroke shrink-0">
          {saved && (
            <Button variant="outline" onClick={handleReset} className="mr-auto">
              {fallback.choice.kind === "style"
                ? `Reset to ${fallback.choice.style.name}`
                : "Reset to main"}
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            {isDirty ? "Discard" : "Back"}
          </Button>
          <Button onClick={handleSave} disabled={!isDirty}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
