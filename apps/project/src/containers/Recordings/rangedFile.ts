/** About 9 s of Opus, or 5 s of FLAC */
const OPUS_CHUNK = 64 * 1024;
const FLAC_CHUNK = 512 * 1024;
const CHUNKS_KEPT = 8;

/**
 * A file read over the network in small chunks, one ahead of what's needed.
 * Mediabunny's own `UrlSource` reads up to 8 MB ahead, which with a desk's
 * worth of channels leaves no bandwidth for the ones about to play
 */
export class RangedFile {
  private chunks = new Map<number, Promise<Uint8Array>>();
  private size: Promise<number> | null = null;
  private closed = new AbortController();
  private chunkSize: number;

  constructor(private url: string) {
    this.chunkSize = /\.webm(\?|$)/.test(url) ? OPUS_CHUNK : FLAC_CHUNK;
  }

  getSize() {
    if (!this.size) {
      this.size = this.start();
      this.size.catch(() => (this.size = null));
    }
    return this.size;
  }

  async read(start: number, end: number) {
    const size = await this.getSize();
    const first = Math.floor(start / this.chunkSize);
    const last = Math.floor((end - 1) / this.chunkSize);
    const isSequential = this.chunks.has(first - 1) || this.chunks.has(last);
    const wanted: Promise<Uint8Array>[] = [];
    for (let i = first; i <= last; i++) wanted.push(this.chunk(i, size));
    if (isSequential && (last + 1) * this.chunkSize < size) {
      this.chunk(last + 1, size).catch(() => {});
    }

    const bytes = new Uint8Array(end - start);
    for (const [i, chunk] of (await Promise.all(wanted)).entries()) {
      const at = (first + i) * this.chunkSize;
      const part = chunk.subarray(Math.max(0, start - at), end - at);
      bytes.set(part, Math.max(0, at - start));
    }
    return bytes;
  }

  close() {
    this.closed.abort();
    this.chunks.clear();
  }

  private async start() {
    const response = await this.fetch(0, this.chunkSize);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (response.status !== 206) {
      // No ranges here: that was the whole file
      this.chunkSize = Math.max(1, bytes.length);
      this.chunks.set(0, Promise.resolve(bytes));
      return bytes.length;
    }
    const size = Number(
      /\/(\d+)$/.exec(response.headers.get("Content-Range") ?? "")?.[1],
    );
    if (!Number.isInteger(size)) throw new Error("The file's size is missing");
    this.chunks.set(0, Promise.resolve(bytes));
    return size;
  }

  private chunk(index: number, size: number) {
    let chunk = this.chunks.get(index);
    // Put back last, as the one used most recently
    this.chunks.delete(index);
    chunk ??= this.load(index, size);
    this.chunks.set(index, chunk);
    for (const old of this.chunks.keys()) {
      if (this.chunks.size <= CHUNKS_KEPT) break;
      this.chunks.delete(old);
    }
    return chunk;
  }

  private load(index: number, size: number) {
    const start = index * this.chunkSize;
    const end = Math.min(size, start + this.chunkSize);
    const chunk = this.fetch(start, end).then(async (response) => {
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (response.status !== 206 || bytes.length !== end - start) {
        throw new Error("Got a different part of the file");
      }
      return bytes;
    });
    chunk.catch(() => {
      if (this.chunks.get(index) === chunk) this.chunks.delete(index);
    });
    return chunk;
  }

  private async fetch(start: number, end: number) {
    const response = await fetch(this.url, {
      headers: { Range: `bytes=${start}-${end - 1}` },
      signal: this.closed.signal,
      priority: "high",
    });
    if (!response.ok) throw new Error(`${this.url}: ${response.status}`);
    // Straight to storage next time
    if (response.redirected) this.url = response.url;
    return response;
  }
}
