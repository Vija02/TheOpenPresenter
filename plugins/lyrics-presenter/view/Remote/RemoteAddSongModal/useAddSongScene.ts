import { useOverlayToggle } from "@repo/ui";
import { useCallback } from "react";
import { typeidUnboxed } from "typeid-js";

import { SavedSong, Song } from "../../../src";
import { usePluginAPI } from "../../pluginApi";
import { trpc } from "../../trpc";
import { useSongbookSync } from "../../useSongbookSync";

/** Brings a just-added song into view, once it has rendered */
const scrollToSong = (songId: string) => {
  let tries = 0;
  const look = () => {
    const el = document.querySelector(`[data-song-id="${songId}"]`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (tries++ < 20) {
      setTimeout(look, 100);
    }
  };
  setTimeout(look, 100);
};

export const useAddSongScene = () => {
  const pluginApi = usePluginAPI();
  const pluginInfo = pluginApi.scene.useValtioData();
  const pluginId = pluginApi.pluginContext.pluginId;
  const isPublicAccess = pluginApi.isPublicAccess;
  const { saveToSongbook } = useSongbookSync();
  const { onToggle, resetData } = useOverlayToggle();

  const recordRecentMutation =
    trpc.lyricsPresenter.savedSongs.recordRecent.useMutation();

  const recordRecent = useCallback(
    (savedSongId: string) => {
      if (isPublicAccess) return;
      recordRecentMutation.mutate({ pluginId, savedSongId });
    },
    [isPublicAccess, pluginId, recordRecentMutation],
  );

  const close = useCallback(() => {
    onToggle?.();
    resetData?.();
  }, [onToggle, resetData]);

  // Add an already-saved songbook song to the scene (linked)
  const addLinkedSavedSong = useCallback(
    (saved: SavedSong) => {
      const id = typeidUnboxed();
      pluginInfo.pluginData.songs.push({
        ...saved.song,
        id,
        songbookId: saved.id,
      });
      recordRecent(saved.id);
      scrollToSong(id);
    },
    [pluginInfo, recordRecent],
  );

  // Push a song to the scene. When `save` is set, also save it to the songbook
  // client-side and link the resulting id back onto the song
  const addSong = useCallback(
    (song: Song, save: boolean) => {
      pluginInfo.pluginData.songs.push(song);
      scrollToSong(song.id);
      if (save) {
        void saveToSongbook(song).then((id) => {
          if (!id) return;
          const idx = pluginInfo.pluginData.songs.findIndex(
            (s) => s.id === song.id,
          );
          if (idx >= 0) pluginInfo.pluginData.songs[idx]!.songbookId = id;
          recordRecent(id);
        });
      }
    },
    [pluginInfo, recordRecent, saveToSongbook],
  );

  return { close, addLinkedSavedSong, addSong };
};
