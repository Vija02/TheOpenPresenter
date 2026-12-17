import { OverlayToggle, Skeleton, cn } from "@repo/ui";
import { useEffect, useState } from "react";

import { SavedSong } from "../../../../src";
import { usePluginAPI } from "../../../pluginApi";
import SetlistSourcesModal from "../../SetlistSourcesModal";
import { useSetlistSources } from "../../useSetlistSources";
import { ImportPlaylist } from "./ImportPlaylist";
import { RecentSongs } from "./RecentSongs";
import { SearchSong } from "./SearchSong";
import { SetlistSourcesEmptyState } from "./SetlistSourcesEmptyState";
import { Setlist } from "./setlistTypes";

type MainViewProps = {
  onImportSong: (mwlId: number) => void;
  onSelectSetlist: (setlist: Setlist) => void;
};

export const MainView = ({ onImportSong, onSelectSetlist }: MainViewProps) => {
  const pluginApi = usePluginAPI();
  const isPublicAccess = pluginApi.isPublicAccess;

  const { sources, isLoading: isSourcesLoading } = useSetlistSources();
  const hasSources = sources.length > 0;
  // Also true while loading, so they can search right away
  const leadWithSearch = !hasSources;

  const [selectedSavedSong, setSelectedSavedSong] = useState<SavedSong | null>(
    null,
  );
  const [isSearching, setIsSearching] = useState(false);

  const [setlistOpenOverride, setSetlistOpenOverride] = useState<
    boolean | null
  >(null);
  const [recentOpen, setRecentOpen] = useState(true);
  useEffect(() => {
    setSetlistOpenOverride(null);
  }, [isSearching]);

  const setlistOpen = !isSearching && (setlistOpenOverride ?? true);

  // Public viewers can't connect anything
  const showPromo = !isPublicAccess && !hasSources;
  const renderSetlists = (onOpenSources: () => void) =>
    showPromo ? (
      !isSearching && (
        <div className="w-full max-w-2xl mx-auto">
          {isSourcesLoading ? (
            <Skeleton className="w-full h-28 @xl:h-16" />
          ) : (
            <SetlistSourcesEmptyState isPublicAccess={false} />
          )}
        </div>
      )
    ) : (
      <ImportPlaylist
        open={setlistOpen}
        onToggleOpen={() => setSetlistOpenOverride(!setlistOpen)}
        onSelectSetlist={onSelectSetlist}
        onOpenSources={onOpenSources}
      />
    );

  return (
    <div className="@container/main w-full min-w-0 min-h-0 flex-1 flex flex-col">
      <div
        className={cn(
          // Stacked content runs past the parent's padding, so it brings its own
          "flex-1 flex flex-col gap-6 pb-4 @4xl/main:flex-row @4xl/main:min-h-0 @4xl/main:pb-0",
          isSearching && "min-h-0",
        )}
      >
        <div
          className={cn(
            "@container stack-col items-stretch gap-4 min-w-0",
            isSearching
              ? "flex-1 min-h-0"
              : "@4xl/main:flex-1 @4xl/main:min-h-0",
            leadWithSearch &&
              !isSearching &&
              "pt-2 @xl/main:pt-[8vh] @xl/main:gap-6",
          )}
        >
          <SearchSong
            initialValue={null}
            selectedSavedSong={selectedSavedSong}
            setSelectedSavedSong={setSelectedSavedSong}
            onSelectImportSong={onImportSong}
            onSearchingChange={setIsSearching}
            variant={leadWithSearch ? "hero" : "compact"}
          />
          <div
            className={cn(
              !isSearching &&
                "@4xl/main:flex-1 @4xl/main:min-h-0 @4xl/main:overflow-y-auto",
            )}
          >
            <OverlayToggle toggler={({ onOpen }) => renderSetlists(onOpen)}>
              <SetlistSourcesModal />
            </OverlayToggle>
          </div>
        </div>

        {!isPublicAccess && !isSearching && (
          <RecentSongs
            selectedSavedSong={selectedSavedSong}
            setSelectedSavedSong={setSelectedSavedSong}
            open={recentOpen}
            onToggleOpen={() => setRecentOpen(!recentOpen)}
          />
        )}
      </div>
    </div>
  );
};
