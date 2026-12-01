import { LookEditorDialog } from "@repo/layout/looks";

import { useFeedSourceResolver } from "./useFeedSourceResolver";
import { useLayoutEditorApis } from "./useLayoutEditorApis";
import { useRegisteredPluginMeta } from "./useRegisteredPluginMeta";

type LookEditorModalProps = {
  isOpen: boolean;
  lookKey: string;
  pluginName: string;
  onClose: () => void;
};

/** Needs a RemoteLooksProvider */
const LookEditorModal = ({
  isOpen,
  lookKey,
  pluginName,
  onClose,
}: LookEditorModalProps) => {
  const { fieldsByPlugin, bindingsByPlugin, sampleByPlugin } =
    useRegisteredPluginMeta();
  const { mediaPickerApi, videoPluginApi } = useLayoutEditorApis();
  const resolveProjectFeeds = useFeedSourceResolver();

  return (
    <LookEditorDialog
      isOpen={isOpen}
      lookKey={lookKey}
      pluginName={pluginName}
      onClose={onClose}
      fields={fieldsByPlugin.get(pluginName) ?? []}
      bindings={bindingsByPlugin.get(pluginName) ?? []}
      sample={sampleByPlugin.get(pluginName) ?? null}
      mediaPickerApi={mediaPickerApi}
      videoPluginApi={videoPluginApi}
      resolveProjectFeeds={resolveProjectFeeds}
    />
  );
};

export default LookEditorModal;
