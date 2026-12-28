import { useEffect } from "react";

type CaptionTrack = { languageCode?: string };

/** The parts of YouTube's iframe player that deal with captions */
export type YouTubeCaptionsApi = {
  getOptions: () => string[] | undefined;
  getOption: (module: "captions", option: "track") => CaptionTrack | undefined;
  setOption: (module: "captions", option: "track", value: CaptionTrack) => void;
  addEventListener: (event: "onApiChange", listener: () => void) => void;
  removeEventListener: (event: "onApiChange", listener: () => void) => void;
};

export const applyCaptions = (api: YouTubeCaptionsApi, enabled: boolean) => {
  if (!api.getOptions()?.includes("captions")) return;

  // YouTube keeps the track it picked, even while captions are hidden
  const picked = api.getOption("captions", "track");
  const track = picked?.languageCode ? picked : { languageCode: "en" };
  api.setOption("captions", "track", enabled ? track : {});
};

/**
 * YouTube shows captions whatever `cc_load_policy` says, so we set them here.
 * It needs to be 1 though, or YouTube may not pick a track for us to show
 */
export const useYouTubeCaptions = (
  api: YouTubeCaptionsApi | null,
  enabled: boolean,
) => {
  useEffect(() => {
    if (!api) return;

    const apply = () => applyCaptions(api, enabled);
    apply();
    // Captions can only be set once the video starts, which this tells us
    api.addEventListener("onApiChange", apply);
    return () => api.removeEventListener("onApiChange", apply);
  }, [api, enabled]);
};
