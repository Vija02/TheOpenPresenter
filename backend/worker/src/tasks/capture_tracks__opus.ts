import { capture, media } from "@repo/backend-shared";
import { uuidFromMediaId } from "@repo/lib";
import { logger } from "@repo/observability";
import ffmpegPath from "ffmpeg-static";
import { Task } from "graphile-worker";
import { spawn } from "node:child_process";
import fs, { createReadStream } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import { lowPriority } from "../lowPriority";

interface Payload {
  trackId: string;
}

const baseDir = path.join(os.tmpdir(), "captureOpus");

const task: Task = async (inPayload, { withPgClient }) => {
  const { trackId } = inPayload as Payload;
  const version = await withPgClient(async (client) => {
    const { rows } = await client.query<{
      id: string;
      media_name: string;
      organization_id: string;
      channels: number[] | null;
      opus_media_id: string | null;
    }>(
      `select v.id, m.media_name, v.organization_id, t.channels,
              v.opus_media_id
         from app_public.capture_track_versions v
         join app_public.capture_tracks t on t.id = v.track_id
         join app_public.capture_sources s on s.id = t.source_id
         join app_public.medias m on m.id = v.media_id
        where v.track_id = $1 and s.kind = 'audio'
        -- The one the player picks
        order by v.is_complete desc, v.created_at desc
        limit 1`,
      [trackId],
    );
    return rows[0];
  });
  if (!version || version.opus_media_id) return;
  const channels = Math.min(2, Math.max(1, (version.channels ?? []).length));
  const args = capture.opusArgs(channels);

  const mediaHandler = new media[
    process.env.STORAGE_TYPE as "file" | "s3"
  ].mediaHandler(withPgClient);
  const workDir = path.join(baseDir, `${version.id}-${Date.now()}`);
  // Written to a file, not a pipe, so the seek index goes in
  const output = path.join(workDir, "audio.webm");
  fs.mkdirSync(workDir, { recursive: true });

  try {
    // Opened first: failing after the spawn would leave ffmpeg waiting on its input
    const input = await mediaHandler.getReadable(version.media_name);
    const ffmpeg = spawn(
      ffmpegPath!,
      args.map((arg) =>
        arg === "{input}" ? "pipe:0" : arg === "{output}" ? output : arg,
      ),
      {
        stdio: ["pipe", "ignore", "pipe"],
        // Minutes for a service; this long means it's stuck
        timeout: 60 * 60_000,
      },
    );
    lowPriority(ffmpeg);
    let stderr = "";
    ffmpeg.stderr.on("data", (d) => (stderr = (stderr + d).slice(-2000)));
    const exited = new Promise<void>((resolve, reject) => {
      ffmpeg.on("error", reject);
      ffmpeg.on("close", (code, signal) =>
        code === 0
          ? resolve()
          : reject(
              new Error(`ffmpeg opus failed (${signal ?? code}): ${stderr}`),
            ),
      );
    });
    const feeding = pipeline(input as Readable, ffmpeg.stdin).catch((err) => {
      // ffmpeg exiting early closes its input; that error is reported below
      if (err.code !== "EPIPE") throw err;
    });
    await Promise.all([feeding, exited]);

    const { mediaId } = await mediaHandler.uploadMedia({
      file: () => createReadStream(output),
      fileExtension: "webm",
      fileSize: fs.statSync(output).size,
      userId: null,
      organizationId: version.organization_id,
      isUserUploaded: false,
      skipProcessing: true,
    });
    const outputId = uuidFromMediaId(mediaId);
    if (!(await capture.applyOpusResult(withPgClient, version.id, outputId))) {
      // Replaced or deleted meanwhile
      await withPgClient((client) =>
        client.query(
          `select graphile_worker.add_job('medias__delete', json_build_object('id', $1::uuid))`,
          [outputId],
        ),
      );
      return;
    }
    logger.info({ trackId, versionId: version.id }, "capture opus: saved");
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
};

module.exports = task;
