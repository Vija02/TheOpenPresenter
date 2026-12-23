import { useEffect, useRef } from "react";

const KEY = "top-recording-place";
const FINISHED_MS = 5_000;
const SOUND_WITHIN_MS = 1_000;

type Place = {
  id: string;
  /** The link's own time, which wins when it's a different link */
  link: string | null;
  at: number;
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

const shown = () =>
  new Promise<void>((resolve) => {
    if (!document.hidden) return resolve();
    const onChange = () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", onChange);
      resolve();
    };
    document.addEventListener("visibilitychange", onChange);
  });

/** Unless the page has been touched: then it's up to them. Returns whether it has */
export const useAutoplay = (ready: boolean, play: () => void) => {
  const latest = useRef(play);
  latest.current = play;
  const touched = useRef(false);
  useEffect(() => {
    const onTouch = () => {
      touched.current = true;
    };
    window.addEventListener("pointerdown", onTouch, true);
    window.addEventListener("keydown", onTouch, true);
    return () => {
      window.removeEventListener("pointerdown", onTouch, true);
      window.removeEventListener("keydown", onTouch, true);
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    let gone = false;
    void shown()
      .then(soundAllowed)
      .then((ok) => ok && !gone && !touched.current && latest.current());
    return () => {
      gone = true;
    };
  }, [ready]);
  return touched;
};

export const useRememberPlace = (
  place: Omit<Place, "at"> & { at: number | null },
  end: number,
) => {
  const latest = useRef({ ...place, end });
  latest.current = { ...place, end };
  useEffect(() => {
    const save = () => {
      const { end, at, ...rest } = latest.current;
      if (at === null) return;
      writePlace(end - at < FINISHED_MS ? null : { ...rest, at });
    };
    window.addEventListener("pagehide", save);
    // Phones can close a background tab without a pagehide
    document.addEventListener("visibilitychange", save);
    return () => {
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", save);
      save();
    };
  }, []);
};
