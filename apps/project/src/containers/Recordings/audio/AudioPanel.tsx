import type { SoundSource } from "../transport/Transport";
import { ChannelControls } from "./ChannelControls";
import { MixMenu } from "./MixMenu";
import type { Audio } from "./useAudio";

/** The channels without their waveforms, for small screens */
export const AudioPanel = ({
  audio,
  sources,
  source,
  onSourceChange,
  position,
}: {
  audio: Audio;
  sources: SoundSource[];
  source: string;
  onSourceChange: (id: string) => void;
  position: number | null;
}) => (
  <div className="min-h-0 flex-1 overflow-y-auto">
    {sources.length > 1 && (
      <label className="flex items-center gap-3 border-b border-stroke px-4 py-2 text-sm">
        <span className="shrink-0 text-secondary">Sound from</span>
        <select
          className="ml-auto h-8 min-w-0 rounded-sm border border-stroke px-2 text-sm"
          value={source}
          onChange={(e) => onSourceChange(e.target.value)}
        >
          {sources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
    )}
    {(audio.heard || !sources.some((s) => s.id === audio.device?.id)) && (
      <>
        <div className="flex items-center gap-3 border-b border-stroke px-4 py-2 text-sm">
          <span className="text-secondary">Mix</span>
          <div className="ml-auto">
            <MixMenu
              mixes={audio.mixes}
              edited={audio.edited}
              channels={audio.channels}
            />
          </div>
        </div>
        {audio.device?.tracks.map((track) => (
          <div
            key={track.id}
            className="flex h-12 items-center gap-3 border-b border-stroke px-4"
          >
            <ChannelControls audio={audio} track={track} position={position} />
          </div>
        ))}
      </>
    )}
  </div>
);
