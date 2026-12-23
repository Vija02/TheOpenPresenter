import type { ActivityKind } from "@repo/lib";
import type { IconType } from "react-icons";
import {
  PiGearSix,
  PiMonitor,
  PiPencilSimple,
  PiPresentationChart,
  PiStack,
} from "react-icons/pi";

export const KINDS: Record<
  ActivityKind,
  { icon: IconType; color: string; onScreen: boolean }
> = {
  screen: { icon: PiMonitor, color: "#2563eb", onScreen: true },
  present: { icon: PiPresentationChart, color: "#16a34a", onScreen: true },
  edit: { icon: PiPencilSimple, color: "#d97706", onScreen: false },
  scene: { icon: PiStack, color: "#9333ea", onScreen: false },
  setup: { icon: PiGearSix, color: "#6b7280", onScreen: false },
};

export const formatClock = (at: number) =>
  new Date(at).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

/** Always am/pm, so it can't be taken for a length */
export const formatTimeOfDay = (at: number) =>
  new Date(at).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

export const formatDateTime = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

export const formatDay = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join("");
