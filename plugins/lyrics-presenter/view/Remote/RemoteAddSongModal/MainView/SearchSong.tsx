import { Input, LoadingInline, Pagination, Skeleton, cn } from "@repo/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import Highlighter from "react-highlight-words";
import { VscClose, VscSearch } from "react-icons/vsc";
import { useDebounce } from "use-debounce";

import { SavedSong } from "../../../../src";
import { usePluginAPI } from "../../../pluginApi";
import { trpc } from "../../../trpc";
import { SavedSongPreview } from "./SavedSongPreview";
import "./SearchSong.css";

export const SearchSong = ({
  initialValue,
  selectedSavedSong,
  setSelectedSavedSong,
  onSelectImportSong,
  onSearchingChange,
  variant = "compact",
}: {
  initialValue: string | null;
  selectedSavedSong: SavedSong | null;
  setSelectedSavedSong: React.Dispatch<React.SetStateAction<SavedSong | null>>;
  onSelectImportSong: (id: number) => void;
  onSearchingChange?: (searching: boolean) => void;
  variant?: "hero" | "compact";
}) => {
  const pluginApi = usePluginAPI();
  const pluginId = pluginApi.pluginContext.pluginId;
  const isPublicAccess = pluginApi.isPublicAccess;

  const [searchInput, setSearchInput] = useState(initialValue ?? "");
  const [debouncedSearchInput] = useDebounce(searchInput, 200);
  const [pageOffset, setPageOffset] = useState(0);

  const hasQuery = debouncedSearchInput.trim().length > 0;

  const savedSongsQuery = trpc.lyricsPresenter.savedSongs.list.useQuery(
    { pluginId },
    // Studio's server is on this machine, so it still answers when offline
    { enabled: !isPublicAccess, networkMode: "always" },
  );

  const {
    data: songData,
    isLoading: isSearchLoading,
    isError: isSearchError,
    isPaused: isSearchPaused,
  } = trpc.lyricsPresenter.myworshiplist.search.useQuery(
    { title: debouncedSearchInput, page: pageOffset + 1 },
    { enabled: hasQuery },
  );

  // A new search may not have as many pages as the last one
  useEffect(() => setPageOffset(0), [debouncedSearchInput]);

  const localResults = useMemo(() => {
    const all = savedSongsQuery.data ?? [];
    const q = debouncedSearchInput.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        (s.author ?? "").toLowerCase().includes(q),
    );
  }, [savedSongsQuery.data, debouncedSearchInput]);

  const myWorshipListResults: any[] = hasQuery ? (songData?.data ?? []) : [];

  const isSongbookLoading = !isPublicAccess && savedSongsQuery.isLoading;
  const isLoading = isSongbookLoading || (hasQuery && isSearchLoading);

  const focusElement = useRef<HTMLInputElement>(null);
  useEffect(() => {
    void (focusElement.current && focusElement.current!.focus());
  }, [focusElement]);

  useEffect(() => {
    onSearchingChange?.(hasQuery);
  }, [hasQuery, onSearchingChange]);

  const isHero = variant === "hero" && !hasQuery;

  const sectionHeader = (label: string) => (
    <p className="font-bold text-sm px-1 mb-1">{label}</p>
  );

  return (
    <div
      className={cn("w-full gap-2 flex flex-col", hasQuery && "flex-1 min-h-0")}
    >
      {isHero && (
        <div className="stack-col items-center gap-1 text-center mb-1 @xl:gap-2 @xl:mb-4">
          <p className="text-2xl @xl:text-3xl font-bold">Find a song</p>
          <p className="text-secondary max-w-2xl">
            Search thousands of worship songs and import the lyrics in one
            click.
          </p>
        </div>
      )}
      <div
        className={cn("relative", isHero && "w-full max-w-2xl mx-auto")}
        data-cue="lyrics-search"
      >
        <VscSearch
          className={cn(
            "absolute top-1/2 -translate-y-1/2 text-secondary pointer-events-none",
            "left-3 size-4",
            isHero && "@xl:left-5 @xl:size-5",
          )}
        />
        <Input
          ref={focusElement}
          className={cn(
            isHero
              ? "h-12 pl-9 pr-8 text-base @xl:h-14 @xl:pl-13 @xl:pr-12 @xl:text-lg"
              : "h-11 pl-9 pr-8 text-base",
          )}
          placeholder="Search by song title or artist..."
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
        <div
          className={cn(
            "absolute top-0 bottom-0 right-2 flex items-center",
            isHero && "@xl:right-4",
          )}
        >
          {isLoading ? (
            <LoadingInline />
          ) : searchInput ? (
            <button
              type="button"
              onClick={() => setSearchInput("")}
              className="text-secondary hover:text-primary p-1 cursor-pointer"
              title="Clear search"
            >
              <VscClose />
            </button>
          ) : null}
        </div>
      </div>

      {hasQuery && (
        <div
          className="flex-1 min-h-0 overflow-y-auto"
          data-cue={
            localResults.length + myWorshipListResults.length > 0
              ? "lyrics-search-results"
              : undefined
          }
        >
          {isSongbookLoading && (
            <div className="stack-col gap-1">
              {Array.from(new Array(8)).map((_, i) => (
                <Skeleton key={i} className="w-full h-10" />
              ))}
            </div>
          )}

          {/* Songbook (yours) */}
          {!isPublicAccess && !savedSongsQuery.isLoading && (
            <div>
              {sectionHeader("Songbook")}
              {localResults.length === 0 && (
                <p className="text-secondary text-sm px-1 py-2">
                  No matching songs in your songbook.
                </p>
              )}
              {localResults.map((saved) => (
                <div key={`local-${saved.id}`}>
                  <div
                    data-testid="ly-songbook-result"
                    className={cn(
                      "cursor-pointer py-1 px-1",
                      selectedSavedSong?.id === saved.id
                        ? "bg-surface-primary-active"
                        : "hover:bg-surface-primary-hover",
                    )}
                    onClick={() => {
                      setSelectedSavedSong(saved);
                    }}
                  >
                    <p className="leading-4">
                      {/* @ts-ignore */}
                      <Highlighter
                        searchWords={[debouncedSearchInput]}
                        autoEscape={true}
                        textToHighlight={saved.title || "Untitled"}
                      />
                    </p>
                    <p className="text-xs text-secondary">
                      {/* @ts-ignore */}
                      <Highlighter
                        searchWords={[debouncedSearchInput]}
                        autoEscape={true}
                        textToHighlight={saved.author ? saved.author : "-"}
                      />
                    </p>
                  </div>
                  {selectedSavedSong?.id === saved.id && (
                    <SavedSongPreview
                      saved={saved}
                      onClose={() => setSelectedSavedSong(null)}
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          {/* MyWorshipList (third-party) */}
          <div
            className={cn(
              !isPublicAccess && "mt-3 pt-3 border-t border-stroke",
            )}
          >
            {sectionHeader("Online search")}
            {isSearchLoading ? (
              <div className="stack-col items-stretch gap-1">
                {Array.from(new Array(4)).map((_, i) => (
                  <Skeleton key={i} className="w-full h-10" />
                ))}
              </div>
            ) : isSearchPaused && !songData ? (
              <p className="text-secondary text-sm px-1 py-2">
                You're offline. Connect to the internet to search for songs
                online.
              </p>
            ) : isSearchError ? (
              <p className="text-secondary text-sm px-1 py-2">
                Online search isn't working right now. Please try again later.
              </p>
            ) : myWorshipListResults.length === 0 ? (
              <p className="text-secondary text-sm px-1 py-2">
                No matching songs online. Try a different title or artist.
              </p>
            ) : null}
            {myWorshipListResults.map((x: any) => (
              <div
                key={`mwl-${x.id}`}
                data-testid="ly-import-result"
                className="cursor-pointer py-1 px-1 hover:bg-surface-primary-hover"
                onClick={() => onSelectImportSong(x.id)}
              >
                <p className="leading-4">
                  {/* @ts-ignore */}
                  <Highlighter
                    searchWords={[debouncedSearchInput]}
                    autoEscape={true}
                    textToHighlight={x.title || "Untitled"}
                  />
                </p>
                <p className="text-xs text-secondary">
                  {/* @ts-ignore */}
                  <Highlighter
                    searchWords={[debouncedSearchInput]}
                    autoEscape={true}
                    textToHighlight={x.author || "-"}
                  />
                </p>
              </div>
            ))}

            {(songData?.totalPage ?? 0) > 1 && (
              <div className="flex mt-3 justify-center">
                <Pagination
                  onPageChange={(page) => {
                    setPageOffset(page.selected);
                  }}
                  pageCount={songData?.totalPage}
                  forcePage={pageOffset}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
