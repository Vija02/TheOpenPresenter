import { DateDisplayRelative, Skeleton } from "@repo/ui";
import { Dispatch, SetStateAction } from "react";
import { VscChevronDown, VscChevronRight } from "react-icons/vsc";

import { SavedSong } from "../../../../src";
import { usePluginAPI } from "../../../pluginApi";
import { trpc } from "../../../trpc";
import { LoadMore, uniqueById } from "./LoadMore";
import { SavedSongPreview } from "./SavedSongPreview";

export const RecentSongs = ({
  selectedSavedSong,
  setSelectedSavedSong,
  open,
  onToggleOpen,
}: {
  selectedSavedSong: SavedSong | null;
  setSelectedSavedSong: Dispatch<SetStateAction<SavedSong | null>>;
  open: boolean;
  onToggleOpen: () => void;
}) => {
  const pluginApi = usePluginAPI();
  const pluginId = pluginApi.pluginContext.pluginId;

  const recentQuery = trpc.lyricsPresenter.savedSongs.recent.useInfiniteQuery(
    { pluginId },
    {
      enabled: !pluginApi.isPublicAccess,
      networkMode: "always",
      getNextPageParam: (lastPage) => lastPage.nextCursor,
    },
  );
  const recentSongs = uniqueById(
    (recentQuery.data?.pages ?? []).flatMap((page) => page.songs),
  );

  if (!recentQuery.isLoading && recentSongs.length === 0) return null;

  return (
    <div className="min-w-0 @4xl:flex @4xl:flex-col @4xl:min-h-0 @4xl:w-60 @4xl:shrink-0 @4xl:border-l @4xl:border-stroke @4xl:pl-4">
      <button
        type="button"
        onClick={onToggleOpen}
        className="flex items-center gap-2 w-full text-left cursor-pointer"
      >
        {open ? <VscChevronDown /> : <VscChevronRight />}
        <p className="font-bold">Recently used songs</p>
      </button>

      {open && (
        <div className="mt-2 @4xl:flex-1 @4xl:min-h-0 @4xl:overflow-y-auto">
          {recentQuery.isLoading && (
            <div className="stack-col items-stretch gap-2">
              {Array.from(new Array(6)).map((_, i) => (
                <Skeleton key={i} className="w-full h-12" />
              ))}
            </div>
          )}
          {recentSongs.map((saved) => {
            const isSelected = selectedSavedSong?.id === saved.id;
            return (
              <div
                key={saved.id}
                className="border-t border-stroke first:border-t-0"
              >
                <div
                  data-testid="ly-recent-song"
                  onClick={() => setSelectedSavedSong(saved)}
                  className={`cursor-pointer py-2 px-1 ${
                    isSelected
                      ? "bg-surface-primary-active"
                      : "hover:bg-surface-primary-hover"
                  }`}
                >
                  <p className="text-[10px] text-secondary opacity-60 leading-4">
                    <DateDisplayRelative date={new Date(saved.usedAt)} />
                  </p>
                  <p className="leading-4">{saved.title || "Untitled"}</p>
                  <p className="text-xs text-secondary">
                    {saved.author ? saved.author : "-"}
                  </p>
                </div>
                {isSelected && (
                  <SavedSongPreview
                    saved={saved}
                    stackInSidebar
                    onClose={() => setSelectedSavedSong(null)}
                  />
                )}
              </div>
            );
          })}
          <div className="py-3 empty:hidden">
            <LoadMore query={recentQuery} testId="ly-recent-load-more" />
          </div>
        </div>
      )}
    </div>
  );
};
