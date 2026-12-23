export type Choice = { on: boolean; volume: number };

/** As saved; `audio.channels` is by track id */
export type Mix = {
  version: 1;
  audio: { channels: Record<string, Choice> };
};

export type SavedMix = {
  id: string;
  name: string;
  mix: Mix;
  madeDefaultAt: string | null;
  createdAt: string;
  createdBy: string | null;
};

const isChoice = (value: unknown): value is Choice =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as Choice).on === "boolean" &&
  typeof (value as Choice).volume === "number";

/** What this version can use of a saved mix */
export const readMix = (value: unknown): Mix => {
  const channels: Record<string, Choice> = {};
  const saved = (value as { audio?: { channels?: unknown } } | null)?.audio
    ?.channels;
  if (typeof saved === "object" && saved !== null) {
    for (const [id, choice] of Object.entries(saved)) {
      if (isChoice(choice)) {
        channels[id] = {
          on: choice.on,
          volume: Math.min(1, Math.max(0, choice.volume)),
        };
      }
    }
  }
  return { version: 1, audio: { channels } };
};

export const mixOf = (channels: Record<string, Choice>): Mix => ({
  version: 1,
  audio: { channels },
});

/** The one made default last */
export const defaultMix = (mixes: SavedMix[]) =>
  mixes
    .filter((m) => m.madeDefaultAt !== null)
    .sort((a, b) => b.madeDefaultAt!.localeCompare(a.madeDefaultAt!))[0] ??
  null;

/** The edits still different from the mix, or the same object if all are */
export const unsaved = (
  edits: Record<string, Choice>,
  saved: Record<string, Choice>,
) => {
  const left = Object.entries(edits).filter(
    ([id, choice]) => !saved[id] || !sameChoice(choice, saved[id]),
  );
  return left.length === Object.keys(edits).length
    ? edits
    : Object.fromEntries(left);
};

export const sameChoice = (a: Choice, b: Choice) =>
  a.on === b.on && a.volume === b.volume;
