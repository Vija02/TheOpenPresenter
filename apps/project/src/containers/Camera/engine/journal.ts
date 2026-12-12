// Enough to finish uploading after a crash, a reload or days offline. IndexedDB
// (not OPFS) so tabs and workers can update it safely together.
import type { CaptureEndReason } from "@repo/lib";

export type JournalTrack = {
  id: string;
  /** The camera's id and secret, sent with every upload */
  credential: string;
  projectId: string;
  takeId: string;
  sourceId: string;
  mimeType: string;
  /** Server time, in ms */
  startedAt: number;
  clockOffsetMs: number;
  createdAt: number;

  // Written by the recorder
  state: "recording" | "ended";
  endReason: CaptureEndReason | null;
  /** Server time, in ms */
  endedAt: number | null;
  /** Pieces 0..sealedPieces-1 are final and can be uploaded */
  sealedPieces: number;
  bytesRecorded: number;
  durationMs: number;

  // Written by the uploader
  registered: boolean;
  confirmed: number[];
  endAcked: boolean;
  /** Something the server refused that retrying won't fix */
  error: string | null;
  failedAt?: number;
  /** When the server first refused its secret: the camera was removed */
  refusedSince?: number;
};

const DB_NAME = "top-capture";
const STORE = "tracks";

let dbPromise: Promise<IDBDatabase> | null = null;

const openDb = () => {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(STORE, { keyPath: "id" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        dbPromise = null;
        reject(request.error);
      };
    });
  }
  return dbPromise;
};

const run = async <T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T> => {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    let result: T;
    const request = fn(tx.objectStore(STORE));
    if (request) {
      request.onsuccess = () => {
        result = request.result;
      };
    }
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
};

export const journal = {
  async all(): Promise<JournalTrack[]> {
    const rows = await run<JournalTrack[]>("readonly", (s) => s.getAll());
    return rows.sort((a, b) => a.createdAt - b.createdAt);
  },

  get(id: string) {
    return run<JournalTrack | undefined>("readonly", (s) => s.get(id));
  },

  put(track: JournalTrack) {
    return run<IDBValidKey>("readwrite", (s) => s.put(track));
  },

  /** Read-modify-write in one transaction, so tabs never overwrite each other */
  async update(
    id: string,
    fn: (track: JournalTrack) => Partial<JournalTrack>,
  ): Promise<JournalTrack | undefined> {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      let updated: JournalTrack | undefined;
      const get = store.get(id);
      get.onsuccess = () => {
        const current = get.result as JournalTrack | undefined;
        if (!current) return;
        updated = { ...current, ...fn(current) };
        store.put(updated);
      };
      tx.oncomplete = () => resolve(updated);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  },

  /** Setting the camera up again gives it a new secret; older uploads need it */
  async setCredential(sourceId: string, credential: string) {
    for (const track of await this.all()) {
      if (track.sourceId === sourceId && track.credential !== credential) {
        await this.update(track.id, () => ({
          credential,
          refusedSince: undefined,
        }));
      }
    }
  },

  remove(id: string) {
    return run<undefined>("readwrite", (s) => s.delete(id));
  },
};
