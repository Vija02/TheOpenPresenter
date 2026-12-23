import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RangedFile } from "./rangedFile";

const KB = 1024;
const file = Uint8Array.from({ length: 1000 * KB }, (_, i) => (i * 7) % 251);
let asked: { url: string; from: number; to: number }[];

const serve = (ranges = true) =>
  vi.fn(async (url: string, init: RequestInit) => {
    const range = (init.headers as Record<string, string>).Range!;
    const [from, to] = range.slice(6).split("-").map(Number) as [
      number,
      number,
    ];
    asked.push({ url, from, to });
    const response = new Response(
      ranges ? file.slice(from, to + 1) : file.slice(),
      {
        status: ranges ? 206 : 200,
        headers: { "Content-Range": `bytes ${from}-${to}/${file.length}` },
      },
    );
    Object.defineProperty(response, "redirected", { value: true });
    Object.defineProperty(response, "url", { value: "https://store/a.webm" });
    return response;
  });

beforeEach(() => {
  asked = [];
  vi.stubGlobal("fetch", serve());
});
afterEach(() => vi.unstubAllGlobals());

describe("RangedFile", () => {
  it("reads the right bytes, across chunks and at the end", async () => {
    const ranged = new RangedFile("https://app/a.webm");
    expect(await ranged.getSize()).toBe(file.length);
    for (const [start, end] of [
      [10, 20],
      [60 * KB, 200 * KB],
      [990 * KB, 1000 * KB],
    ] as const) {
      expect(await ranged.read(start, end)).toEqual(file.slice(start, end));
    }
  });

  it("loads one chunk ahead when playing on, and none after a jump", async () => {
    const ranged = new RangedFile("https://app/a.webm");
    await ranged.read(500 * KB, 501 * KB);
    expect(asked.map((a) => a.from / KB)).toEqual([0, 448]);
    await ranged.read(501 * KB, 502 * KB);
    await ranged.read(502 * KB, 503 * KB);
    expect(asked.map((a) => a.from / KB)).toEqual([0, 448, 512]);
  });

  it("is redirected only once", async () => {
    const ranged = new RangedFile("https://app/a.webm");
    await ranged.read(500 * KB, 501 * KB);
    expect(asked.map((a) => a.url)).toEqual([
      "https://app/a.webm",
      "https://store/a.webm",
    ]);
  });

  it("asks again for a chunk that failed", async () => {
    const ranged = new RangedFile("https://app/a.webm");
    await ranged.getSize();
    vi.stubGlobal("fetch", async () => new Response(null, { status: 503 }));
    await expect(ranged.read(500 * KB, 501 * KB)).rejects.toThrow("503");
    vi.stubGlobal("fetch", serve());
    expect((await ranged.read(500 * KB, 501 * KB)).length).toBe(KB);
  });

  it("copes with a server that only sends whole files", async () => {
    vi.stubGlobal("fetch", serve(false));
    const ranged = new RangedFile("https://app/a.webm");
    expect(await ranged.read(500 * KB, 700 * KB)).toEqual(
      file.slice(500 * KB, 700 * KB),
    );
    expect(asked).toHaveLength(1);
  });
});
