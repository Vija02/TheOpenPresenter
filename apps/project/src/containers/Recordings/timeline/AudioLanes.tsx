import { Switch } from "@repo/ui";

import { type Audio, partsNear } from "../audio/useAudio";
import type { AudioTrack } from "../useRecordingInputs";
import { Lane } from "./Lane";
import { Waveform } from "./Waveform";
import type { Range } from "./timelineView";

const statusText = (track: AudioTrack, position: number | null) => {
  if (track.parts.length === 0 || track.waiting) {
    return "Plays once its computer has uploaded it";
  }
  if (position !== null && position < track.parts[0]!.start) {
    return "Started a little later";
  }
  return "Wasn't recording here";
};

export const AudioLanes = ({
  audio,
  view,
  position,
}: {
  audio: Audio;
  view: Range;
  position: number | null;
}) =>
  audio.device?.tracks.map((track) => {
    const choice = audio.choiceOf(track);
    const isSoloed = audio.soloed.has(track.id);
    const audible = audio.on.includes(track);
    const near = position !== null && partsNear(track, position).length > 0;
    return (
      <Lane
        key={track.id}
        className="h-auto lg:h-10"
        head={
          <>
            <Switch
              checked={choice.on}
              onCheckedChange={(on) =>
                audio.setChoice(track, { ...choice, on })
              }
              aria-label={`Play ${track.label}`}
            />
            <button
              type="button"
              aria-label={`Solo ${track.label}`}
              aria-pressed={isSoloed}
              title="Solo: hear only the soloed channels"
              className={`size-6 shrink-0 cursor-pointer rounded-sm border text-xs font-semibold ${isSoloed ? "border-amber-500 bg-amber-400 text-black" : "border-stroke text-secondary hover:bg-gray-100"}`}
              onClick={() => audio.toggleSolo(track)}
            >
              S
            </button>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-sm" title={track.label}>
                {track.label}
              </p>
              {audible && !near && (
                <p
                  className="truncate text-[11px] text-secondary"
                  title={statusText(track, position)}
                >
                  {statusText(track, position)}
                </p>
              )}
              {audible && near && audio.failing.has(track.id) && (
                <p className="truncate text-[11px] text-red-600">
                  Couldn&apos;t load, trying again
                </p>
              )}
            </div>
            <input
              type="range"
              aria-label={`${track.label} volume`}
              className="w-20 shrink-0 cursor-pointer accent-blue-500"
              min={0}
              max={1}
              step={0.05}
              value={choice.volume}
              disabled={!choice.on && !isSoloed}
              onChange={(e) =>
                audio.setChoice(track, {
                  ...choice,
                  volume: Number(e.target.value),
                })
              }
            />
          </>
        }
      >
        <Waveform
          parts={track.parts}
          from={view.from}
          to={view.to}
          dim={!audible}
        />
      </Lane>
    );
  });
