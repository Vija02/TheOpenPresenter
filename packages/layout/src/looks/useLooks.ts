import {
  LayoutDoc,
  cloneDoc,
  listLooks,
  newProjectLookKey,
} from "@repo/layout";
import { useCallback, useMemo } from "react";

import { useLooksContext } from "./context";
import { uniqueName } from "./kinds";

export type SamplePlugin = { pluginName: string; title: string };

/** Every look, and edits to them */
export const useLooks = () => {
  const { looks: projectLooks, store } = useLooksContext();
  const looks = useMemo(() => listLooks(projectLooks), [projectLooks]);
  const names = useMemo(() => looks.map((look) => look.name), [looks]);

  /** Shows as its type's look until changed */
  const createLook = useCallback(
    (type: string, name: string) => {
      const key = newProjectLookKey(projectLooks, type);
      store.change(key, (look) => {
        Object.assign(look, {
          name: uniqueName(names, name),
          base: type,
          plugins: {},
          styles: {},
        });
      });
      return key;
    },
    [projectLooks, store, names],
  );

  /** Its own copy of every change, from where the look started */
  const duplicateLook = useCallback(
    (key: string) => {
      const source = projectLooks?.[key];
      const base = source?.base ?? key;
      const copyKey = newProjectLookKey(projectLooks, base);
      const sourceName = looks.find((look) => look.key === key)?.name ?? key;
      const plugins: Record<string, LayoutDoc> = {};
      for (const [pluginName, doc] of Object.entries(source?.plugins ?? {})) {
        plugins[pluginName] = cloneDoc(doc as LayoutDoc);
      }
      store.change(copyKey, (look) => {
        Object.assign(look, {
          name: uniqueName(names, `${sourceName} copy`),
          base,
          plugins,
          styles: { ...(source?.styles ?? {}) },
        });
      });
      return copyKey;
    },
    [projectLooks, store, looks, names],
  );

  const renameLook = useCallback(
    (key: string, name: string) => {
      if (!projectLooks?.[key]) return;
      store.change(key, (look) => {
        look.name = name;
      });
    },
    [projectLooks, store],
  );

  const setLookHidden = useCallback(
    (key: string, hidden: boolean) => {
      store.change(key, (look) => {
        look.hidden = hidden;
      });
    },
    [store],
  );

  /** One of the plugin's styles, instead of any change made there */
  const setPluginStyle = useCallback(
    (key: string, pluginName: string, style: string) => {
      if (!projectLooks?.[key]) return;
      store.change(key, (look) => {
        if (!look.styles) look.styles = {};
        look.styles[pluginName] = style;
        delete look.plugins[pluginName];
      });
    },
    [projectLooks, store],
  );

  return {
    looks,
    createLook,
    duplicateLook,
    renameLook,
    setLookHidden,
    setPluginStyle,
    deleteLook: store.remove,
  };
};

/** Plugins with made-up content to preview with, `first` first */
export const useSamples = (first?: string | null): SamplePlugin[] => {
  const { samplePlugins, titleByPlugin } = useLooksContext();
  return useMemo(
    () =>
      samplePlugins
        .filter((name) => titleByPlugin.has(name))
        .sort((a, b) => (a === first ? -1 : b === first ? 1 : 0))
        .map((pluginName) => ({
          pluginName,
          title: titleByPlugin.get(pluginName) ?? pluginName,
        })),
    [samplePlugins, titleByPlugin, first],
  );
};
