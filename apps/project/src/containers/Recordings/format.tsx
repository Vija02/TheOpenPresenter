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

export const formatDuration = (ms: number) => {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
};

export const formatClock = (at: number) =>
  new Date(at).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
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

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join("");
