export type DesktopHost = "electron" | "tauri" | "browser";

export type Monitor = {
  /** Index the shell uses to address this output. */
  index: number;
  /**
   * Stable id for the output, when the shell provides one. Preferred over
   * `index`, which shifts when a display is plugged in or removed.
   */
  id?: string;
  name: string;
  width: number;
  height: number;
  /** Position in the desktop layout, for drawing the arrangement. */
  x: number;
  y: number;
  isPrimary?: boolean;
  /** The output the calling window is on. */
  isCurrent?: boolean;
};

export type AudioDevice = {
  id: string;
  name: string;
  /** How it's reached, eg. ASIO */
  system: string;
  channels: number;
  sampleRate: number;
};

export type AudioChannel = {
  /** From 1, as printed on the mixer. Two are a stereo pair */
  channels: number[];
  label: string;
  record: boolean;
};

export type AudioSetup = {
  deviceId: string;
  deviceName: string;
  /** Every channel of the device, also those that aren't recorded */
  channels: AudioChannel[];
};

export type AudioMonitorEvent =
  | { event: "opened"; channels: number }
  /** Per channel, where 1 is full scale. Exactly 0 is no signal at all */
  | { event: "levels"; peaks: number[] }
  /** It keeps trying */
  | { event: "waiting"; reason: string }
  /** Recording, so levels come back after */
  | { event: "busy"; reason: string };

/** This computer records audio whenever the project does */
export type ProjectAudioRecording = {
  deviceId: string;
  deviceName: string;
  channels: AudioChannel[];
  sourceId: string | null;
  status: {
    state: "starting" | "recording" | "waiting" | "error";
    since: number;
    message: string | null;
  } | null;
};

export type NdiOptions = {
  transparent: boolean;
  fps: number;
};

export type NdiOutput = NdiOptions & {
  rendererId: string;
  name: string;
  url: string;
  receivers: number;
};

export type ElectronBridge = {
  isDesktop: true;
  shell: "electron";
  platform: string;
  invoke(channel: string, args?: unknown): Promise<unknown>;
  on(channel: string, handler: (payload: unknown) => void): () => void;
  getPathForFile?(file: File): string;
  nodeId?(): Promise<string | null>;
  watchLinkedFiles?(filePaths: string[]): Promise<string[]>;
  readLinkedFile?(filePath: string): Promise<Uint8Array>;
  ndi?: {
    list(): Promise<NdiOutput[]>;
    options(rendererId: string): Promise<NdiOptions & { frameRates: number[] }>;
    start(
      url: string,
      rendererId: string,
      outputName: string,
    ): Promise<NdiOutput[]>;
    configure(rendererId: string, options: NdiOptions): Promise<void>;
    stop(rendererId: string): Promise<NdiOutput[]>;
  };
  audio?: {
    devices(): Promise<AudioDevice[]>;
    setups(): Promise<AudioSetup[]>;
    startMonitor(deviceId: string): Promise<void>;
    stopMonitor(): Promise<void>;
    projectRecording?(projectId: string): Promise<ProjectAudioRecording | null>;
    setProjectRecording?(input: {
      projectId: string;
      projectName: string;
      device: { id: string; name: string; channels: AudioChannel[] } | null;
    }): Promise<void>;
  };
};

declare global {
  interface Window {
    theOpenPresenterDesktop?: ElectronBridge;
    __TAURI_INTERNALS__?: unknown;
    __TAURI__?: Record<string, any>;
  }
}
