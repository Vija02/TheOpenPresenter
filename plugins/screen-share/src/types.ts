import { PluginRendererState } from "@repo/base-plugin";

export type PluginBaseData = {
  isSharing: boolean;
  sharerAwarenessUserId: string | null;
  sessionId: string | null;
  // iOS broadcast extension share. Only the token's hash, as anyone who can open
  // the project can read this.
  extensionShare?: { sessionId: string; tokenHash: string } | null;
};

export type PluginRendererData = PluginRendererState & {};

export type IceServer = {
  urls: string | string[];
  username?: string;
  credential?: string;
};
