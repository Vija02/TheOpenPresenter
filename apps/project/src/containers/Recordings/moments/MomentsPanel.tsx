import { formatDuration } from "@repo/lib";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@repo/ui";
import { useRef } from "react";

import type { LoadedReplay } from "../useReplay";
import { ActivityPanel } from "./ActivityPanel";
import type { Moment } from "./moments";
import { useFollow } from "./useFollow";

export const MomentsPanel = ({
  loaded,
  failed,
  moments,
  current,
  position,
  showAll,
  onShowAllChange,
  onSeek,
}: {
  loaded: LoadedReplay | null;
  failed: boolean;
  moments: Moment[];
  current: number;
  position: number | null;
  showAll: boolean;
  onShowAllChange: (showAll: boolean) => void;
  onSeek: (at: number) => void;
}) => (
  <Tabs
    className="flex size-full min-h-0 flex-col gap-0 rounded-sm border border-stroke bg-white"
    value={showAll ? "activity" : "moments"}
    onValueChange={(value) => onShowAllChange(value === "activity")}
  >
    <TabsList className="shrink-0">
      <TabsTrigger value="moments">Moments</TabsTrigger>
      <TabsTrigger value="activity">All activity</TabsTrigger>
    </TabsList>
    <TabsContent value="moments" className="flex min-h-0 flex-1 flex-col">
      <MomentList
        from={loaded?.from ?? null}
        failed={failed}
        moments={moments}
        current={current}
        onSeek={onSeek}
      />
    </TabsContent>
    <TabsContent value="activity" className="flex min-h-0 flex-1 flex-col">
      <ActivityPanel
        loaded={loaded}
        failed={failed}
        position={position}
        onSeek={onSeek}
      />
    </TabsContent>
  </Tabs>
);

const MomentList = ({
  from,
  failed,
  moments,
  current,
  onSeek,
}: {
  from: number | null;
  failed: boolean;
  moments: Moment[];
  current: number;
  onSeek: (at: number) => void;
}) => {
  const list = useRef<HTMLDivElement>(null);
  useFollow(list, current);
  return (
    <div ref={list} className="min-h-0 flex-1 overflow-y-auto">
      {from === null ? (
        <p className="p-3 text-sm text-secondary">
          {failed ? "Couldn't load." : "Loading…"}
        </p>
      ) : moments.length === 0 ? (
        <p className="p-3 text-sm text-secondary">
          Nothing was shown in this recording.
        </p>
      ) : (
        moments.map((moment, i) => (
          <button
            key={moment.at}
            data-index={i}
            aria-current={i === current}
            type="button"
            onClick={() => onSeek(moment.at)}
            className={`flex w-full cursor-pointer items-baseline gap-3 border-l-4 px-3 py-2 text-left text-sm ${
              i === current
                ? "border-l-blue-500 bg-blue-50 font-medium"
                : "border-l-transparent hover:bg-gray-50"
            }`}
          >
            <span className="shrink-0 text-xs tabular-nums text-secondary">
              {formatDuration(moment.at - from)}
            </span>
            <span className="min-w-0 flex-1 truncate" title={moment.title}>
              {moment.title}
            </span>
          </button>
        ))
      )}
    </div>
  );
};
