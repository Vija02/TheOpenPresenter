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

export const Waveform = ({
  parts,
  from,
  to,
  dim,
}: {
  parts: Part[];
  from: number;
  to: number;
  dim: boolean;
}) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [loaded, setLoaded] = useState<{ part: Part; peaks: Uint8Array }[]>([]);
  const [width, setWidth] = useState(0);
  const extents = parts.map((p) => `${p.start}-${p.end}`).join("|");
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
    const msPerPixel = (to - from) / w;
    // Where it was recording, which shows before the waveform is made
    ctx.fillStyle = "#eff6ff";
    for (const part of parts) {
      const start = Math.max(0, (part.start - from) / msPerPixel);
      const end = Math.min(w, (part.end - from) / msPerPixel);
      if (end > start) ctx.fillRect(start, 0, end - start, h);
    }
    ctx.fillStyle = "#3b82f6";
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, extents, width, from, to]);

  return (
    <canvas ref={canvas} className={`size-full ${dim ? "opacity-30" : ""}`} />
  );
};
