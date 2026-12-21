import { capture, media } from "@repo/backend-shared";
import { uuidFromMediaId } from "@repo/lib";
import { logger } from "@repo/observability";
import ffmpegPath from "ffmpeg-static";
import { Task } from "graphile-worker";
import { execFile } from "node:child_process";
import fs, { createReadStream, createWriteStream } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";

import { OPUS_SETTLE_MS, queueOpus } from "../capture/opus";
import { queuePeaks } from "../capture/peaks";
import { lowPriority } from "../lowPriority";

interface Payload {
  trackId: string;
}

const baseDir = path.join(os.tmpdir(), "captureJoin");

const FORMATS = {
  mp4: ["-c", "copy", "-movflags", "+faststart"],
  webm: ["-c", "copy"],
  // Copying leaves the length unknown. Encoding again is still lossless
  flac: ["-c:a", "flac"],
};
type Extension = keyof typeof FORMATS;

const extensionOf = (mimeType: string): Extension =>
  /flac/i.test(mimeType) ? "flac" : /mp4/i.test(mimeType) ? "mp4" : "webm";

/** Recorder output has no duration or seek index until it's remuxed */
const remux = (input: string, output: string, extension: Extension) =>
  new Promise<void>((resolve, reject) => {
    const child = execFile(
      ffmpegPath!,
      [
        "-y",
        "-nostats",
        "-loglevel",
        "error",
        "-fflags",
        "+genpts",
        "-i",
        input,
        ...FORMATS[extension],
        output,
      ],
      // A stream copy takes seconds; this long means it's stuck
      { maxBuffer: 16 * 1024 * 1024, timeout: 30 * 60 * 1000 },
      (err, _stdout, stderr) => {
        if (err) {
          reject(new Error(`ffmpeg remux failed: ${stderr.slice(-2000)}`));
          return;
        }
        resolve();
      },
    );
    lowPriority(child);
  });

/** Eg. `01 Vocals` or `17+18` */
const channelName = (channels: number[], label: string | null) =>
  [channels.map((c) => String(c).padStart(2, "0")).join("+"), label]
    .filter(Boolean)
    .join(" ");

const task: Task = async (inPayload, { withPgClient, job }) => {
  const { trackId } = inPayload as Payload;
  const store = capture.getCapturePieceStore();
  const workDir = path.join(baseDir, `${trackId}-${Date.now()}`);

  const setStatus = (status: string) =>
    withPgClient((client) =>
      client.query(
        `update app_private.capture_track_uploads set join_status = $2
          where track_id = $1`,
        [trackId, status],
      ),
    );

  try {
    const track = await withPgClient(async (client) => {
      const { rows } = await client.query(
        `select t.id, t.organization_id, t.project_id, t.mime_type,
                t.piece_count, t.started_at, u.contiguous_pieces, s.label,
                s.kind, t.channels, t.label as track_label,
                -- Earlier tracks of this camera or channel in the same recording
                (select count(*) from app_public.capture_tracks e
                  where e.take_id = t.take_id and e.source_id = t.source_id
                    and e.channels is not distinct from t.channels
                    and (e.started_at, e.id) < (t.started_at, t.id)
                )::int + 1 as part_number,
                (select max(v.pieces_included) from app_public.capture_track_versions v
                  where v.track_id = t.id) as joined_pieces,
                exists(select 1 from app_public.capture_track_versions v
                  where v.track_id = t.id and v.is_complete) as has_complete
           from app_public.capture_tracks t
           join app_private.capture_track_uploads u on u.track_id = t.id
           join app_public.capture_sources s on s.id = t.source_id
          where t.id = $1`,
        [trackId],
      );
      return rows[0];
    });
    if (!track) {
      logger.warn({ trackId }, "capture join: track no longer exists");
      return;
    }

    const contiguous: number = track.contiguous_pieces;
    const isComplete =
      track.piece_count !== null && contiguous >= track.piece_count;
    // Nothing new to join. A partial version holding every piece still needs
    // its complete one; a run that died before deleting the pieces ends here
    if (
      contiguous === 0 ||
      ((track.joined_pieces ?? 0) >= contiguous &&
        (!isComplete || track.has_complete))
    ) {
      if (isComplete && track.has_complete) await store.deleteTrack(trackId);
      await setStatus("done");
      return;
    }
    await setStatus("running");

    const pieces = await withPgClient(async (client) => {
      const { rows } = await client.query<{ seq: number; sha256: string }>(
        `select seq, sha256 from app_private.capture_track_pieces
          where track_id = $1 and seq < $2 order by seq`,
        [trackId, contiguous],
      );
      return rows;
    });
    // Order comes from the piece number, never from when a piece arrived
    if (pieces.length !== contiguous || pieces.some((p, i) => p.seq !== i)) {
      throw new Error("capture join: pieces don't form an unbroken run");
    }

    fs.mkdirSync(workDir, { recursive: true });
    const extension = extensionOf(track.mime_type);
    const joinedPath = path.join(workDir, `joined.${extension}`);
    const out = createWriteStream(joinedPath);
    for (const piece of pieces) {
      const input = await store.get(trackId, piece.seq, piece.sha256);
      await pipeline(input, out, { end: false });
    }
    await new Promise<void>((resolve, reject) =>
      out.end((err?: Error | null) => (err ? reject(err) : resolve())),
    );

    const remuxedPath = path.join(workDir, `remuxed.${extension}`);
    let finalPath = remuxedPath;
    try {
      await remux(joinedPath, remuxedPath, extension);
    } catch (err) {
      // The raw recording still plays, just without seeking
      logger.warn({ err, trackId }, "capture join: remux failed, keeping raw");
      finalPath = joinedPath;
    }

    const startedAt = new Date(track.started_at);
    const fileName = [
      track.kind === "audio"
        ? `${track.label} ${channelName(track.channels, track.track_label)}`
        : `Camera ${track.label}`,
      startedAt.toISOString().slice(0, 16).replace("T", " "),
      track.part_number > 1 ? `part ${track.part_number}` : null,
      isComplete ? null : "(incomplete)",
    ]
      .filter(Boolean)
      .join(" - ");

    const mediaHandler = new media[
      process.env.STORAGE_TYPE as "file" | "s3"
    ].mediaHandler(withPgClient);
    const { mediaId } = await mediaHandler.uploadMedia({
      file: () => createReadStream(finalPath),
      fileExtension: extension,
      fileSize: fs.statSync(finalPath).size,
      originalFileName: `${fileName}.${extension}`,
      creationDate: startedAt.toISOString(),
      userId: null,
      organizationId: track.organization_id,
      // Kept in the library like an upload, so it syncs and can be downloaded
      isUserUploaded: true,
      // Played as recorded; converting hours of video isn't worth it
      skipProcessing: true,
    });

    await withPgClient(async (client) => {
      const { rows } = await client.query<{ id: string }>(
        `insert into app_public.capture_track_versions
           (organization_id, project_id, track_id, media_id, pieces_included, is_complete)
         values ($1, $2, $3, $4, $5, $6)
         returning id`,
        [
          track.organization_id,
          track.project_id,
          trackId,
          uuidFromMediaId(mediaId),
          contiguous,
          isComplete,
        ],
      );
      if (track.kind === "audio") {
        await queuePeaks(client, rows[0]!.id);
        await queueOpus(client, trackId, isComplete ? 0 : OPUS_SETTLE_MS);
      }
    });

    if (isComplete) {
      await store.deleteTrack(trackId);
      // Partial videos are replaced, unless someone already put one in a project
      await withPgClient((client) =>
        client.query(
          `select graphile_worker.add_job(
             'medias__delete', json_build_object('id', v.media_id)
           )
             from app_public.capture_track_versions v
            where v.track_id = $1
              and not v.is_complete
              and not exists (
                select 1 from app_public.project_medias pm
                 where pm.media_id = v.media_id
              )`,
          [trackId],
        ),
      );
    }
    await setStatus("done");
    logger.info(
      { trackId, pieces: contiguous, isComplete },
      "capture join: saved version",
    );
  } catch (err) {
    logger.error({ err, trackId }, "capture join: failed");
    // Only the last attempt counts as failed; the sweep retries after that
    const lastAttempt = job.attempts >= job.max_attempts;
    await withPgClient((client) =>
      client.query(
        `update app_private.capture_track_uploads set
           join_status = $2,
           join_failed_at = case when $2 = 'failed' then now() else join_failed_at end
         where track_id = $1`,
        [trackId, lastAttempt ? "failed" : "queued"],
      ),
    ).catch(() => {});
    throw err;
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
};

module.exports = task;
