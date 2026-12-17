import { useMemo } from "react";

import { trpc } from "../../../trpc";
import { uniqueById } from "./LoadMore";
import { SetlistCard, SetlistCardSkeleton, SetlistGrid } from "./SetlistCard";
import { Setlist } from "./setlistTypes";

const PlanCard = ({
  pluginId,
  connectionId,
  plan,
  onSelectSetlist,
}: {
  pluginId: string;
  connectionId: string;
  plan: {
    id: string;
    serviceTypeId: string;
    serviceTypeName: string;
    title: string;
    dates: string | null;
  };
  onSelectSetlist: (setlist: Setlist) => void;
}) => {
  const songsQuery = trpc.lyricsPresenter.planningCenter.planSongs.useQuery({
    pluginId,
    connectionId,
    serviceTypeId: plan.serviceTypeId,
    planId: plan.id,
  });

  const setlist = useMemo<Setlist>(
    () => ({
      source: "planningCenter",
      id: plan.id,
      title: plan.dates ?? plan.title,
      subtitle: plan.serviceTypeName,
      connectionId,
      content: (songsQuery.data?.songs ?? [])
        // Items without a song record have no lyrics to import
        .filter((song) => !!song.songId && !!song.arrangementId)
        .map((song) => ({
          key: song.itemId,
          title: song.title,
          author: song.author,
          songKey: song.key,
          matchSource: "planningCenter",
          matchExternalId: song.songId,
          importSetting: {
            type: "planningCenter" as const,
            meta: {
              songId: song.songId!,
              arrangementId: song.arrangementId!,
            },
          },
        })),
    }),
    [plan, connectionId, songsQuery.data],
  );

  if (songsQuery.isLoading) {
    return <SetlistCardSkeleton />;
  }

  return (
    <SetlistCard setlist={setlist} onSelect={() => onSelectSetlist(setlist)} />
  );
};

export const PlanningCenterSetlists = ({
  pluginId,
  connectionId,
  onSelectSetlist,
}: {
  pluginId: string;
  connectionId: string | null;
  onSelectSetlist: (setlist: Setlist) => void;
}) => {
  const plansQuery = trpc.lyricsPresenter.planningCenter.plans.useInfiniteQuery(
    { pluginId, connectionId: connectionId! },
    {
      enabled: !!connectionId,
      getNextPageParam: (lastPage) => lastPage.nextCursor,
    },
  );
  const plans = uniqueById(
    (plansQuery.data?.pages ?? []).flatMap((page) => page.plans),
  );

  return (
    <div className="stack-col items-stretch gap-2">
      <SetlistGrid query={plansQuery}>
        {plansQuery.isLoading &&
          Array.from(new Array(4)).map((_, i) => (
            <SetlistCardSkeleton key={i} />
          ))}

        {plans.map((plan) => (
          <PlanCard
            key={`${plan.serviceTypeId}-${plan.id}`}
            pluginId={pluginId}
            connectionId={connectionId!}
            plan={plan}
            onSelectSetlist={onSelectSetlist}
          />
        ))}

        {plansQuery.data && plans.length === 0 && (
          <p className="text-sm text-secondary py-2 col-span-full">
            No service plans found in this Planning Center account.
          </p>
        )}
      </SetlistGrid>

      {plansQuery.error && !plansQuery.isFetchNextPageError && (
        <p className="text-sm text-red-600">
          {plansQuery.error.message ||
            "Could not load plans from Planning Center."}
        </p>
      )}
    </div>
  );
};
