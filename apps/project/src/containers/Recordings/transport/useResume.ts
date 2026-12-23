import { useEffect, useRef } from "react";

const KEY = "top-recording-place";
const FINISHED_MS = 5_000;
const SOUND_WITHIN_MS = 1_000;

type Place = {
  id: string;
  /** The link's own time, which wins when it's a different link */
  link: string | null;
  at: number;
  playing: boolean;
  speed: number;
};

export const readPlace = (id: string, link: string | null): Place | null => {
  try {
    const place = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    return place?.id === id && place.link === link ? place : null;
  } catch {
    return null;
  }
};

const writePlace = (place: Place | null) => {
  try {
    if (place) sessionStorage.setItem(KEY, JSON.stringify(place));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Storage is off
  }
};

/** Browsers may hold sound back until a tap */
const soundAllowed = async () => {
  const context = new AudioContext();
  const late = new Promise((resolve) => setTimeout(resolve, SOUND_WITHIN_MS));
  await Promise.race([context.resume().catch(() => {}), late]);
  const allowed = context.state === "running";
  void context.close();
  return allowed;
};

export const useResume = ({
  id,
  link,
  resumed,
  end,
  ready,
  position,
  playing,
  speed,
  play,
}: Omit<Place, "at"> & {
  resumed: Place | null;
  end: number;
  ready: boolean;
  position: number | null;
  play: () => void;
}) => {
  const latest = useRef({ id, link, end, position, playing, speed, play });
  latest.current = { id, link, end, position, playing, speed, play };

  useEffect(() => {
    const save = (leaving: boolean) => {
      const { id, link, end, position, playing, speed } = latest.current;
      if (position === null) return;
      writePlace(
        end - position < FINISHED_MS
          ? null
          : { id, link, at: position, playing: playing && !leaving, speed },
      );
    };
    const onHide = () => save(false);
    window.addEventListener("pagehide", onHide);
    // Phones can close a background tab without a pagehide
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onHide);
      save(true);
    };
  }, []);

  const wasPlaying = !!resumed?.playing;
  useEffect(() => {
    if (!ready || !wasPlaying) return;
    let gone = false;
    void soundAllowed().then((ok) => ok && !gone && latest.current.play());
    return () => {
      gone = true;
    };
  }, [ready, wasPlaying]);
};
