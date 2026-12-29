import { media } from "@repo/backend-shared";
import { uuidFromMediaId } from "@repo/lib";
import { logger } from "@repo/observability";
import ffmpegPath from "ffmpeg-static";
import { Task } from "graphile-worker";
import { spawn } from "node:child_process";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import { PEAKS_PER_SECOND, loudestDb, peaksOf } from "../capture/peaks";
import { lowPriority } from "../lowPriority";

interface Payload {
  versionId: string;
}

const task: Task = async (inPayload, { withPgClient }) => {
  const { versionId } = inPayload as Payload;
  const version = await withPgClient(async (client) => {
    const { rows } = await client.query<{
      media_name: string;
      media_id: string;
      organization_id: string;
      channels: number[] | null;
      sample_rate: number | null;
      peaks_media_id: string | null;
    }>(
      `select m.media_name, v.media_id, v.organization_id, t.channels,
              t.sample_rate, v.peaks_media_id
         from app_public.capture_track_versions v
         join app_public.capture_tracks t on t.id = v.track_id
         join app_public.capture_sources s on s.id = t.source_id
         join app_public.medias m on m.id = v.media_id
        where v.id = $1 and s.kind = 'audio'`,
      [versionId],
    );
    return rows[0];
  });
  // Replaced or deleted since
  if (!version || version.peaks_media_id) return;

  const mediaHandler = new media[
    process.env.STORAGE_TYPE as "file" | "s3"
  ].mediaHandler(withPgClient);
  const channels = Math.max(1, (version.channels ?? []).length);
  const sampleRate = version.sample_rate ?? 48000;

  const input = await mediaHandler.getReadable(version.media_name);
  const ffmpeg = spawn(
    ffmpegPath!,
    ["-nostats", "-loglevel", "error", "-i", "pipe:0"]
      .concat(["-f", "s16le", "-ac", String(channels)])
      .concat(["-ar", String(sampleRate), "pipe:1"]),
    { stdio: ["pipe", "pipe", "pipe"], timeout: 30 * 60_000 },
  );
  lowPriority(ffmpeg);
  let stderr = "";
  ffmpeg.stderr.on("data", (d) => (stderr = (stderr + d).slice(-2000)));
  const exited = new Promise<void>((resolve, reject) => {
    ffmpeg.on("error", reject);
    ffmpeg.on("close", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`ffmpeg peaks failed: ${stderr}`)),
    );
  });
  const feeding = pipeline(input as Readable, ffmpeg.stdin).catch((err) => {
    // ffmpeg exiting early closes its input; that error is reported below
    if (err.code !== "EPIPE") throw err;
  });
  const [peaks] = await Promise.all([
    peaksOf(ffmpeg.stdout, channels, sampleRate),
    feeding,
    exited,
  ]);

  const { mediaId } = await mediaHandler.uploadMedia({
    file: () => Readable.from([peaks]),
    fileExtension: "bin",
    fileSize: peaks.length,
    userId: null,
    organizationId: version.organization_id,
    isUserUploaded: false,
    skipProcessing: true,
  });
  // Deleted with the recording
  await mediaHandler.createDependency(version.media_id, mediaId);
  await withPgClient((client) =>
    client.query(
      `update app_public.capture_track_versions set peaks_media_id = $2, peak_db = $3
        where id = $1`,
      [versionId, uuidFromMediaId(mediaId), loudestDb(peaks)],
    ),
  );
  logger.info(
    { versionId, seconds: peaks.length / PEAKS_PER_SECOND },
    "capture peaks: saved",
  );
};

module.exports = task;
