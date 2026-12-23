import { useEffect, useRef, useState } from "react";

import type { Part } from "../useRecordingInputs";

/** As the worker writes them: one byte per 1/50 s */
const PEAKS_PER_SECOND = 50;

const cache = new Map<string, Promise<Uint8Array>>();
const loadPeaks = (url: string) => {
  let peaks = cache.get(url);
  if (!peaks) {
    peaks = fetch(url, { priority: "low" })
      .then((res) => {
        if (!res.ok) throw new Error(`peaks ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buf) => new Uint8Array(buf));
    peaks.catch(() => cache.delete(url));
    cache.set(url, peaks);
  }
  return peaks;
};

/** A channel's loudness over the whole replay, with where it's playing */
export const Waveform = ({
  parts,
  from,
  to,
  position,
  dim,
  onSeek,
}: {
  parts: Part[];
  from: number;
  to: number;
  position: number | null;
  dim: boolean;
  onSeek: (at: number) => void;
}) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [loaded, setLoaded] = useState<{ part: Part; peaks: Uint8Array }[]>([]);
  const [width, setWidth] = useState(0);
  const urls = parts.map((p) => p.peaksUrl).join("|");

  useEffect(() => {
    let cancelled = false;
    Promise.all(
      parts
        .filter((part) => part.peaksUrl)
        .map((part) =>
          loadPeaks(part.peaksUrl!).then(
            (peaks) => ({ part, peaks }),
            () => null,
          ),
        ),
    ).then((all) => {
      if (!cancelled) setLoaded(all.filter((x) => x !== null));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urls]);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry!.contentRect.width),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = canvas.current;
    if (!el || width === 0) return;
    const ratio = Math.max(1, window.devicePixelRatio);
    const w = Math.round(width * ratio);
    const h = Math.round(el.clientHeight * ratio);
    el.width = w;
    el.height = h;
    const ctx = el.getContext("2d")!;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#3b82f6";
    const msPerPixel = (to - from) / w;
    for (const { part, peaks } of loaded) {
      // Peaks count the file's seconds, which run at `rate` per replay second
      const msPerPeak = 1000 / PEAKS_PER_SECOND / part.rate;
      const first = Math.max(0, Math.floor((part.start - from) / msPerPixel));
      const last = Math.min(
        w,
        Math.ceil((Math.min(part.end, to) - from) / msPerPixel),
      );
      for (let x = first; x < last; x++) {
        const t0 = from + x * msPerPixel - part.start;
        const i0 = Math.max(0, Math.floor(t0 / msPerPeak));
        const i1 = Math.min(
          peaks.length,
          Math.max(i0 + 1, Math.ceil((t0 + msPerPixel) / msPerPeak)),
        );
        let peak = 0;
        for (let i = i0; i < i1; i++) if (peaks[i]! > peak) peak = peaks[i]!;
        const bar = Math.max(ratio, (peak / 255) * h);
        ctx.fillRect(x, (h - bar) / 2, 1, bar);
      }
    }
  }, [loaded, width, from, to]);

  const playhead =
    position === null ? null : ((position - from) / (to - from)) * 100;

  return (
    <div
      className="relative h-8 min-w-0 flex-1 cursor-pointer"
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        onSeek(from + ((e.clientX - box.left) / box.width) * (to - from));
      }}
    >
      <canvas ref={canvas} className={`size-full ${dim ? "opacity-30" : ""}`} />
      {playhead !== null && playhead >= 0 && playhead <= 100 && (
        <div
          className="pointer-events-none absolute inset-y-0 w-px bg-red-500"
          style={{ left: `${playhead}%` }}
        />
      )}
    </div>
  );
};
