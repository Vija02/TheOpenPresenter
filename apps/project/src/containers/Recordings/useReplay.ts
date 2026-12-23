import type {
  ReplayChange,
  ReplayCommand,
  ReplayEvent,
  ReplayMoment,
  ReplayOutput,
} from "@repo/lib";
import { useCallback, useEffect, useRef, useState } from "react";

export type LoadedReplay = {
  from: number;
  to: number;
  changes: ReplayChange[];
  moments: ReplayMoment[];
  outputs: ReplayOutput[];
  truncated: boolean;
};

/** Talks to the renderer iframe that plays the recording */
export const useReplay = (
  from: string,
  to: string,
  startAt?: number,
  outputId?: string,
) => {
  const frame = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState<LoadedReplay | null>(null);
  const [position, setPosition] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [speed, setSpeed] = useState(1);
  const startAtRef = useRef(startAt);
  startAtRef.current = startAt;

  const send = useCallback((command: ReplayCommand) => {
    if (command.type === "replay:play") setSpeed(command.speed);
    frame.current?.contentWindow?.postMessage(command, window.location.origin);
  }, []);

  useEffect(() => {
    setLoaded(null);
    setPosition(null);
    setPlaying(false);
    setError(null);
    const onMessage = (event: MessageEvent<ReplayEvent>) => {
      if (event.origin !== window.location.origin) return;
      if (event.source !== frame.current?.contentWindow) return;
      const message = event.data;
      switch (message?.type) {
        case "replay:ready":
          send({ type: "replay:load", from, to });
          break;
        case "replay:loaded":
          setLoaded(message);
          if (startAtRef.current) {
            send({ type: "replay:seek", at: startAtRef.current });
          }
          break;
        case "replay:position":
          setPosition(message.at);
          setPlaying(message.playing);
          break;
        case "replay:error":
          setError(message.message);
          break;
      }
    };
    window.addEventListener("message", onMessage);
    // The renderer may have said it was ready before we listened
    send({ type: "replay:load", from, to });
    return () => window.removeEventListener("message", onMessage);
  }, [from, to, send]);

  // An output from an old link may be gone: show the first one instead
  const shownOutput =
    loaded && !loaded.outputs.some((o) => o.id === outputId)
      ? (loaded.outputs[0]?.id ?? outputId)
      : outputId;

  useEffect(() => {
    if (loaded && shownOutput) {
      send({ type: "replay:output", outputId: shownOutput });
    }
  }, [loaded, shownOutput, send]);

  return {
    frame,
    loaded,
    position,
    playing,
    speed,
    error,
    send,
    outputId: shownOutput,
  };
};
