// Messages between the dashboard's Recordings page and the renderer playing a
// recording (`/render/...?replay=1`)

/** `screen`/`present`: what the audience saw change. `edit`/`scene`/`setup`: preparation */
export type ActivityKind = "screen" | "present" | "edit" | "scene" | "setup";

export type ReplayCommand =
  | { type: "replay:load"; from: string; to: string }
  | { type: "replay:seek"; at: number }
  | { type: "replay:play"; speed: number; skipInactivity: boolean }
  | { type: "replay:pause" }
  | { type: "replay:output"; outputId: string };

/** `programId`: whose moments it shows */
export type ReplayOutput = { id: string; name: string; programId: string };

export type ReplayChange = {
  at: number;
  author: string | null;
  /** Changed while the project was closed (an import, an upgrade, a sync) */
  closed?: boolean;
  activities: { kind: ActivityKind; label: string }[];
};

/** A program started showing another song, passage or scene. No title: nothing */
export type ReplayMoment = {
  at: number;
  programId: string;
  title: string | null;
};

export type ReplayEvent =
  | { type: "replay:ready" }
  | {
      type: "replay:loaded";
      from: number;
      to: number;
      changes: ReplayChange[];
      moments: ReplayMoment[];
      outputs: ReplayOutput[];
      truncated: boolean;
    }
  | { type: "replay:position"; at: number; playing: boolean }
  | { type: "replay:error"; message: string };
