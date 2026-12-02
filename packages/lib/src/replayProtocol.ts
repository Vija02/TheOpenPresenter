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

export type ReplayOutput = { id: string; name: string };

export type ReplayChange = {
  at: number;
  author: string | null;
  /** Changed while the project was closed (an import, an upgrade, a sync) */
  closed?: boolean;
  activities: { kind: ActivityKind; label: string }[];
};

export type ReplayEvent =
  | { type: "replay:ready" }
  | {
      type: "replay:loaded";
      from: number;
      to: number;
      changes: ReplayChange[];
      outputs: ReplayOutput[];
      truncated: boolean;
    }
  | { type: "replay:position"; at: number; playing: boolean }
  | { type: "replay:error"; message: string };
