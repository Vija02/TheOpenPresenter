import { formatDuration } from "@repo/lib";
import { Tabs, TabsContent, TabsList, TabsTrigger, cn } from "@repo/ui";
import { useRef, useState } from "react";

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
  audio,
  className,
  onSeek,
}: {
  loaded: LoadedReplay | null;
  failed: boolean;
  moments: Moment[];
  current: number;
  position: number | null;
  audio: React.ReactNode;
  className?: string;
  onSeek: (at: number) => void;
}) => {
  const [picked, setPicked] = useState("moments");
  const tab = picked === "audio" && !audio ? "moments" : picked;
  return (
    <Tabs
      className={cn(
        "flex size-full min-h-0 flex-col gap-0 bg-white",
        className,
      )}
      value={tab}
      onValueChange={setPicked}
    >
      <TabsList className="shrink-0 max-lg:landscape:*:px-3">
        <TabsTrigger value="moments">Moments</TabsTrigger>
        <TabsTrigger value="activity">All activity</TabsTrigger>
        {audio && <TabsTrigger value="audio">Audio</TabsTrigger>}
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
      {audio && (
        <TabsContent value="audio" className="flex min-h-0 flex-1 flex-col">
          {audio}
        </TabsContent>
      )}
    </Tabs>
  );
};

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
  const hasHours =
    from !== null && (moments.at(-1)?.at ?? 0) - from >= 3_600_000;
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
            className={`flex w-full cursor-pointer items-baseline gap-3 border-l-4 px-3 py-2 text-left max-lg:py-2.5 text-sm ${
              i === current
                ? "border-l-blue-500 bg-blue-50 font-medium"
                : "border-l-transparent hover:bg-gray-50"
            }`}
          >
            <span
              className={`shrink-0 text-xs tabular-nums text-secondary ${hasHours ? "w-12" : ""}`}
            >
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
