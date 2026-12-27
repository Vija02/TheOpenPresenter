import { store } from "../settings/store";

export type NdiOptions = {
  transparent: boolean;
  fps: number;
};

export const NDI_SIZE = { width: 1920, height: 1080 };
export const NDI_FRAME_RATES = [25, 30, 50, 60];

const DEFAULTS: NdiOptions = { transparent: false, fps: 30 };
const KEY = "ndiOutputs";

export function getNdiOptions(rendererId: string): NdiOptions {
  const saved = store.get<Record<string, NdiOptions>>(KEY)?.[rendererId];
  return cleanOptions({ ...DEFAULTS, ...saved });
}

export function saveNdiOptions(rendererId: string, options: NdiOptions): void {
  store.set(KEY, {
    ...store.get<Record<string, NdiOptions>>(KEY),
    [rendererId]: options,
  });
}

export function cleanOptions(options: Partial<NdiOptions>): NdiOptions {
  return {
    transparent: options.transparent === true,
    fps: NDI_FRAME_RATES.includes(options.fps as number)
      ? options.fps!
      : DEFAULTS.fps,
  };
}

/** Receivers list it as "COMPUTER (name)" */
export function ndiSourceName(outputName: string): string {
  const name = outputName
    .replace(/[()\p{Cc}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return name ? `TheOpenPresenter - ${name}` : "TheOpenPresenter";
}

export function ndiPageUrl(url: string, options: NdiOptions): string {
  const page = new URL(url);
  page.searchParams.set("ndi", "1");
  if (options.transparent) page.searchParams.set("transparent", "1");
  else page.searchParams.delete("transparent");
  return page.toString();
}

type Size = { width: number; height: number };

/**
 * On X11 a window exactly as big as a display comes out a pixel short, so
 * draw into a smaller one at a higher scale instead.
 */
export function windowFor(
  size: Size,
  displays: { size: Size; scaleFactor: number }[],
  platform = process.platform,
): Size & { scale: number } {
  const matches = displays.some(
    ({ size: d, scaleFactor }) =>
      (d.width === size.width && d.height === size.height) ||
      (Math.round(d.width * scaleFactor) === size.width &&
        Math.round(d.height * scaleFactor) === size.height),
  );
  if (platform !== "linux" || !matches) return { ...size, scale: 1 };
  const scale = 1.25;
  return { width: size.width / scale, height: size.height / scale, scale };
}
