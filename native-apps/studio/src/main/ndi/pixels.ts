const STRAIGHT = new Uint8Array(256 * 256);
for (let a = 1; a < 256; a++) {
  for (let c = 0; c < 256; c++) {
    STRAIGHT[(a << 8) | c] = Math.min(255, Math.round((c * 255) / a));
  }
}

/** Electron paints premultiplied BGRA, NDI wants it straight. In place. */
export function unpremultiply(frame: ArrayBuffer): void {
  const pixels = new Uint32Array(frame);
  for (let i = 0; i < pixels.length; i++) {
    const p = pixels[i]!;
    const a = p >>> 24;
    if (a === 0 || a === 255) continue;
    const row = a << 8;
    pixels[i] =
      ((a << 24) |
        (STRAIGHT[row | ((p >>> 16) & 255)]! << 16) |
        (STRAIGHT[row | ((p >>> 8) & 255)]! << 8) |
        STRAIGHT[row | (p & 255)]!) >>>
      0;
  }
}
