import type { ProjectLook, ProjectLooks } from "@repo/base-types";
import type { RegisteredPluginLooks } from "@repo/layout";
import { ReactNode, createContext, useContext } from "react";

export type LookStore = {
  /** Changes one look, adding it first if missing */
  change: (key: string, edit: (look: ProjectLook) => void) => void;
  /** False if it couldn't be deleted */
  remove: (key: string) => Promise<boolean>;
};

export type LooksContextValue = {
  looks: ProjectLooks | null | undefined;
  store: LookStore;
  registered: RegisteredPluginLooks;
  titleByPlugin: Map<string, string>;
  samplePlugins: string[];
  /** Renderer page for previews, eg. `/render/org/project` */
  previewPath: string;
  previewSearch?: string;
  /** Previews without a sample show the project's main screen */
  livePreview?: boolean;
  /** Outputs showing a look, to change before deleting it */
  usedBy?: (key: string) => string[];
  /** Opens the layout editor. Without it, layouts can't be customized */
  onEditLook?: (lookKey: string, pluginName: string) => void;
};

const LooksContext = createContext<LooksContextValue | null>(null);

export const LooksProvider = ({
  value,
  children,
}: {
  value: LooksContextValue;
  children: ReactNode;
}) => <LooksContext.Provider value={value}>{children}</LooksContext.Provider>;

export const useLooksContext = () => {
  const value = useContext(LooksContext);
  if (!value) throw new Error("useLooksContext needs a LooksProvider");
  return value;
};
