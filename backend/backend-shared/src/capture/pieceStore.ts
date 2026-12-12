import {
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { capturePieceKey } from "@repo/lib";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";

import { UPLOADS_PATH } from "../media/file";
import { s3Config } from "../media/s3/config";

/**
 * A separate store from our media since we don't want it part of media
 *
 * Pieces are written whole or not at all: a dropped upload leaves nothing.
 */
export interface CapturePieceStore {
  put(
    trackId: string,
    seq: number,
    sha256: string,
    data: Buffer,
  ): Promise<void>;
  get(trackId: string, seq: number, sha256: string): Promise<Readable>;
  deleteTrack(trackId: string): Promise<void>;
}

class FilePieceStore implements CapturePieceStore {
  private file(trackId: string, seq: number, sha256: string) {
    return path.join(UPLOADS_PATH, capturePieceKey(trackId, seq, sha256));
  }

  async put(trackId: string, seq: number, sha256: string, data: Buffer) {
    const target = this.file(trackId, seq, sha256);
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    // Rename is atomic, so readers see the old piece or the whole new one
    const temp = `${target}.${randomUUID()}.tmp`;
    try {
      await fs.promises.writeFile(temp, data);
      await fs.promises.rename(temp, target);
    } catch (err) {
      await fs.promises.rm(temp, { force: true });
      throw err;
    }
  }

  async get(trackId: string, seq: number, sha256: string) {
    return fs.createReadStream(this.file(trackId, seq, sha256));
  }

  async deleteTrack(trackId: string) {
    await fs.promises.rm(path.join(UPLOADS_PATH, "captures", trackId), {
      recursive: true,
      force: true,
    });
  }
}

class S3PieceStore implements CapturePieceStore {
  private bucket: string;
  private client: S3Client;

  constructor() {
    const { bucket, ...config } = s3Config();
    this.bucket = bucket;
    this.client = new S3Client(config);
  }

  async put(trackId: string, seq: number, sha256: string, data: Buffer) {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: capturePieceKey(trackId, seq, sha256),
        Body: data,
        ContentLength: data.length,
      }),
    );
  }

  async get(trackId: string, seq: number, sha256: string) {
    const res = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: capturePieceKey(trackId, seq, sha256),
      }),
    );
    return res.Body as Readable;
  }

  async deleteTrack(trackId: string) {
    const prefix = `captures/${trackId}/`;
    let token: string | undefined;
    do {
      const list = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: token,
        }),
      );
      const keys = (list.Contents ?? []).flatMap((x) =>
        x.Key ? [{ Key: x.Key }] : [],
      );
      if (keys.length > 0) {
        await this.client.send(
          new DeleteObjectsCommand({
            Bucket: this.bucket,
            Delete: { Objects: keys },
          }),
        );
      }
      token = list.IsTruncated ? list.NextContinuationToken : undefined;
    } while (token);
  }
}

let store: CapturePieceStore | null = null;

export const getCapturePieceStore = (): CapturePieceStore => {
  if (!store) {
    store =
      process.env.STORAGE_TYPE === "s3"
        ? new S3PieceStore()
        : new FilePieceStore();
  }
  return store;
};
