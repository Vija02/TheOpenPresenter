import { useMemo } from "react";

import { trpc } from "../../../trpc";
import { uniqueById } from "./LoadMore";
import { SetlistCard, SetlistCardSkeleton, SetlistGrid } from "./SetlistCard";
import { Setlist } from "./setlistTypes";

type MwlPlaylist = {
  id: number | string;
  title: string;
  content: { id: number; title: string; author?: string | null }[];
};

export const MyWorshipListSetlists = ({
  onSelectSetlist,
}: {
  onSelectSetlist: (setlist: Setlist) => void;
}) => {
  const playlistQuery =
    trpc.lyricsPresenter.myworshiplist.playlist.useInfiniteQuery(
      {},
      { getNextPageParam: (lastPage) => lastPage.nextCursor },
    );
  const { data, isLoading } = playlistQuery;

  const setlists = useMemo<Setlist[]>(
    () =>
      uniqueById(
        (data?.pages ?? []).flatMap((page) => page.data as MwlPlaylist[]),
      ).map((playlist) => ({
        source: "myworshiplist" as const,
        id: String(playlist.id),
        title: playlist?.title ?? "Untitled setlist",
        subtitle: null,
        content: (playlist.content ?? []).map((song) => ({
          key: String(song.id),
          title: song.title,
          author: song.author ?? null,
          matchSource: "myworshiplist",
          matchExternalId: String(song.id),
          importSetting: {
            type: "myworshiplist" as const,
            meta: { id: Number(song.id) },
          },
        })),
      })),
    [data],
  );

  if (isLoading) {
    return (
      <SetlistGrid>
        {Array.from(new Array(6)).map((_, i) => (
          <SetlistCardSkeleton key={i} />
        ))}
      </SetlistGrid>
    );
  }

  return (
    <SetlistGrid query={playlistQuery}>
      {setlists.map((setlist) => (
        <SetlistCard
          key={setlist.id}
          setlist={setlist}
          onSelect={() => onSelectSetlist(setlist)}
        />
      ))}
    </SetlistGrid>
  );
};
