import { ChannelControls } from "../audio/ChannelControls";
import type { Audio } from "../audio/useAudio";
import { Lane } from "./Lane";
import { Waveform } from "./Waveform";
import type { Range } from "./timelineView";

export const AudioLanes = ({
  audio,
  view,
  position,
}: {
  audio: Audio;
  view: Range;
  position: number | null;
}) =>
  audio.device?.tracks.map((track) => (
    <Lane
      key={track.id}
      className="h-10"
      head={<ChannelControls audio={audio} track={track} position={position} />}
    >
      <Waveform
        parts={track.parts}
        from={view.from}
        to={view.to}
        dim={!audio.on.includes(track)}
      />
    </Lane>
  ));
