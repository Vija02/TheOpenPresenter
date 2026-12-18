import { useEffect, useRef, useState } from "react";
import { MdLink, MdLinkOff } from "react-icons/md";

import { Alert } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { Checkbox } from "../components/ui/checkbox";
import { Input } from "../components/ui/input";
import "./AudioChannels.css";
import {
  type AudioChannel,
  canPair,
  meterPosition,
  pair,
  recordedCount,
  unpair,
} from "./channels";
import type { AudioLevels, AudioProblem } from "./levels";

export * from "./channels";
export * from "./levels";

export const AudioChannels = ({
  channels,
  onChange,
  levels,
  problem,
  allSilent,
}: {
  channels: AudioChannel[];
  onChange: (channels: AudioChannel[]) => void;
  levels: AudioLevels;
  problem: AudioProblem | null;
  allSilent: boolean;
}) => {
  const chosen = recordedCount(channels);
  const total = channels.flatMap((c) => c.channels).length;
  const change = (index: number, patch: Partial<AudioChannel>) =>
    onChange(channels.map((c, i) => (i === index ? { ...c, ...patch } : c)));

  return (
    <>
      {problem && (
        <Alert
          variant="warning"
          title="Can't hear this device"
          subtitle={
            problem.retrying
              ? `${problem.message.replace(/\.$/, "")}. It keeps trying.`
              : problem.message
          }
        />
      )}
      {allSilent && !problem && (
        <Alert
          variant="warning"
          title="No sound is arriving on any channel"
          subtitle="Check what the mixer sends over USB."
        />
      )}
      <div>
        <label className="ui--audio-all">
          <Checkbox
            checked={chosen === 0 ? false : chosen === total || "indeterminate"}
            onCheckedChange={(checked) =>
              onChange(
                channels.map((c) => ({ ...c, record: checked === true })),
              )
            }
          />
          {chosen} of {total} channels chosen
        </label>
        <ul className="ui--audio-channels">
          {channels.map((channel, index) => (
            <ChannelRow
              key={channel.channels.join("+")}
              channel={channel}
              levels={levels}
              onChange={(patch) => change(index, patch)}
              onPair={
                canPair(channels, index)
                  ? () => onChange(pair(channels, index))
                  : undefined
              }
              onUnpair={
                channel.channels.length === 2
                  ? () => onChange(unpair(channels, index))
                  : undefined
              }
            />
          ))}
        </ul>
      </div>
    </>
  );
};

const ChannelRow = ({
  channel,
  levels,
  onChange,
  onPair,
  onUnpair,
}: {
  channel: AudioChannel;
  levels: AudioLevels;
  onChange: (patch: Partial<AudioChannel>) => void;
  onPair?: () => void;
  onUnpair?: () => void;
}) => {
  const number = channel.channels.join("+");
  const pairLabel = onUnpair
    ? `Split ${number} into two channels`
    : `Record ${number} and ${channel.channels[0]! + 1} as stereo`;
  return (
    <li className="ui--audio-channel" data-off={!channel.record || undefined}>
      <Checkbox
        checked={channel.record}
        onCheckedChange={(checked) => onChange({ record: checked === true })}
        aria-label={`Record channel ${number}`}
      />
      <span className="ui--audio-number">{number}</span>
      <Input
        value={channel.label}
        maxLength={100}
        onChange={(e) => onChange({ label: e.target.value })}
        placeholder="Name"
        aria-label={`Name of channel ${number}`}
        className="h-8"
      />
      {onPair || onUnpair ? (
        <Button
          variant="ghost"
          size="xs"
          className="ui--audio-pair"
          onClick={onUnpair ?? onPair}
          aria-label={pairLabel}
          title={pairLabel}
        >
          {onUnpair ? <MdLinkOff /> : <MdLink />}
        </Button>
      ) : (
        <span />
      )}
      <div className="ui--audio-meters">
        {channel.channels.map((n) => (
          <Meter key={n} channel={n} levels={levels} />
        ))}
      </div>
    </li>
  );
};

const Meter = ({
  channel,
  levels,
}: {
  channel: number;
  levels: AudioLevels;
}) => {
  const bar = useRef<HTMLSpanElement>(null);
  const [state, setState] = useState<"ok" | "clipped" | "noSignal">("ok");

  useEffect(
    () =>
      levels.subscribe(channel, (level) => {
        if (bar.current) {
          bar.current.style.transform = `scaleX(${meterPosition(level.peak)})`;
        }
        setState(
          level.clipped ? "clipped" : level.noSignal ? "noSignal" : "ok",
        );
      }),
    [channel, levels],
  );

  return (
    <span className="ui--audio-meter" data-state={state}>
      <span className="ui--audio-meter-track" aria-hidden>
        <span ref={bar} />
      </span>
      <span className="ui--audio-meter-text">
        {state === "clipped" && "Too loud"}
        {state === "noSignal" && "No signal"}
      </span>
    </span>
  );
};
