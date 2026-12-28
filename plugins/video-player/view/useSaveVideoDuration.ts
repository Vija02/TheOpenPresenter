import { useCallback } from "react";

import { usePluginAPI } from "./pluginApi";

/** Videos don't play until their duration is known, so any player can save it */
export const useSaveVideoDuration = (videoId: string) => {
  const pluginApi = usePluginAPI();
  const mutableSceneData = pluginApi.scene.useValtioData();

  return useCallback(
    (duration: number) => {
      const video = mutableSceneData.pluginData.videos.find(
        (x) => x.id === videoId,
      );
      if (video && duration && !video.metadata.duration) {
        video.metadata.duration = duration;
      }
    },
    [mutableSceneData, videoId],
  );
};
