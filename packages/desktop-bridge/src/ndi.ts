import { withoutIpcPrefix } from "./audio";
import { electronBridge } from "./host";
import type { NdiOptions, NdiOutput } from "./types";

const bridge = () => {
  const ndi = electronBridge()?.ndi;
  if (!ndi) throw new Error("Only Studio can send NDI.");
  return ndi;
};

const call = <T>(fn: () => Promise<T>): Promise<T> =>
  fn().catch((err) => {
    throw withoutIpcPrefix(err);
  });

/** Also false in a Studio older than NDI */
export const canSendNdi = (): boolean => !!electronBridge()?.ndi;

export const listNdiOutputs = async (): Promise<NdiOutput[]> =>
  canSendNdi() ? call(() => bridge().list()) : [];

export const watchNdiOutputs = (
  onChange: (outputs: NdiOutput[]) => void,
): (() => void) => {
  const host = electronBridge();
  if (!host?.ndi) return () => {};
  return host.on("ndi:changed", (payload) => onChange(payload as NdiOutput[]));
};

export const getNdiOptions = async (
  rendererId: string,
): Promise<NdiOptions & { frameRates: number[] }> =>
  call(() => bridge().options(rendererId));

export const startNdi = async (
  url: string,
  rendererId: string,
  outputName: string,
): Promise<NdiOutput[]> =>
  call(() => bridge().start(url, rendererId, outputName));

export const configureNdi = async (
  rendererId: string,
  options: NdiOptions,
): Promise<void> => call(() => bridge().configure(rendererId, options));

export const stopNdi = async (rendererId: string): Promise<void> => {
  if (canSendNdi()) await call(() => bridge().stop(rendererId));
};
