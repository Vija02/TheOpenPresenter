import { useMemo } from "react";

import { trpc } from "../../../trpc";
import { uniqueById } from "./LoadMore";
import { SetlistCard, SetlistCardSkeleton, SetlistGrid } from "./SetlistCard";
import { Setlist } from "./setlistTypes";

type Plan = {
  id: string;
  name: string;
  date: string;
  time: string | null;
  status: "draft" | "published";
  songs: {
    itemId: string;
    songId: string;
    arrangementId: string;
    title: string;
    author: string | null;
    key: string | null;
  }[];
};

const formatPlanDate = ({ date, time }: Plan) => {
  // Date-only strings parse as UTC, so build it as a local time instead
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(year!, month! - 1, day!);
  const label = value.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return time ? `${label}, ${time.slice(0, 5)}` : label;
};

const toSetlist = (plan: Plan): Setlist => ({
  source: "churchSuite",
  id: plan.id,
  title: formatPlanDate(plan),
  subtitle: plan.status === "draft" ? `${plan.name} (draft)` : plan.name,
  content: plan.songs.map((song) => ({
    key: song.itemId,
    title: song.title,
    author: song.author,
    songKey: song.key,
    matchSource: "churchSuite",
    matchExternalId: song.songId,
    importSetting: {
      type: "churchSuite" as const,
      meta: { songId: song.songId, arrangementId: song.arrangementId },
    },
  })),
});

export const ChurchSuiteSetlists = ({
  pluginId,
  onSelectSetlist,
}: {
  pluginId: string;
  onSelectSetlist: (setlist: Setlist) => void;
}) => {
  const plansQuery = trpc.lyricsPresenter.churchSuite.plans.useInfiniteQuery(
    {
      pluginId,
    },
    { getNextPageParam: (lastPage) => lastPage.nextCursor },
  );

  const setlists = useMemo(
    () =>
      uniqueById(
        (plansQuery.data?.pages ?? []).flatMap((page) => page.plans),
      ).map(toSetlist),
    [plansQuery.data],
  );

  return (
    <div className="stack-col items-stretch gap-2">
      <SetlistGrid query={plansQuery}>
        {plansQuery.isLoading &&
          Array.from(new Array(4)).map((_, i) => (
            <SetlistCardSkeleton key={i} />
          ))}

        {setlists.map((setlist) => (
          <SetlistCard
            key={setlist.id}
            setlist={setlist}
            onSelect={() => onSelectSetlist(setlist)}
          />
        ))}

        {plansQuery.data && setlists.length === 0 && (
          <p className="text-sm text-secondary py-2 col-span-full">
            No plans in ChurchSuite from the last year or the next two months.
          </p>
        )}
      </SetlistGrid>

      {plansQuery.error && !plansQuery.isFetchNextPageError && (
        <p className="text-sm text-red-600">
          {plansQuery.error.message || "Could not load plans from ChurchSuite."}
        </p>
      )}
    </div>
  );
};
