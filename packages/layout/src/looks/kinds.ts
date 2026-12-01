import {
  CONFIDENCE_LOOK_KEY,
  MAIN_LOOK_KEY,
  OVERLAY_LOOK_KEY,
} from "@repo/base-types";
import { IconType } from "react-icons";
import { MdLayers, MdOutlineSpeakerNotes, MdTv } from "react-icons/md";

export const LOOK_TYPES: {
  key: string;
  title: string;
  plural: string;
  icon: IconType;
}[] = [
  { key: MAIN_LOOK_KEY, title: "Main view", plural: "Main view", icon: MdTv },
  {
    key: CONFIDENCE_LOOK_KEY,
    title: "Confidence monitor",
    plural: "Confidence monitors",
    icon: MdOutlineSpeakerNotes,
  },
  {
    key: OVERLAY_LOOK_KEY,
    title: "Overlay",
    plural: "Overlays",
    icon: MdLayers,
  },
];

/** "Confidence monitor", then "Confidence monitor 2", ... */
export const uniqueName = (taken: string[], base: string): string => {
  const names = new Set(taken.map((name) => name.trim().toLowerCase()));
  if (!names.has(base.toLowerCase())) return base;
  let n = 2;
  while (names.has(`${base} ${n}`.toLowerCase())) n += 1;
  return `${base} ${n}`;
};
