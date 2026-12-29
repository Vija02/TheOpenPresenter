import { media } from "@repo/backend-shared";
import { transcribeAudio } from "@repo/base-plugin/server";
import { logger } from "@repo/observability";
import { Task } from "graphile-worker";

import { trackAi } from "../aiUsage";
import { decodeSpeech, withLocalCopy } from "../transcription/audio";
import { canTranscribe } from "../transcription/queue";
import {
  Block,
  Line,
  isBlocked,
  isRefused,
  isTooShort,
  readBlocks,
  splitBlock,
  toBlocks,
  transcribeBlock,
} from "../transcription/transcribe";

const BLOCKS_AT_ONCE = 3;
const MAX_FAILURES = 3;
/** With nothing accepted yet, it's probably not the audio */
const MAX_REFUSED = 10;

const task: Task = async (inPayload, { withPgClient }) => {
  if (!canTranscribe()) return;
  const { trackId } = inPayload as { trackId: string };

  const { rows } = await withPgClient((client) =>
    client.query<{
      start_ms: number;
      end_ms: number;
      done: boolean;
      media_name: string;
      checked_at: string;
      organization_id: string;
    }>(
      `select p.start_ms, p.end_ms, p.transcribed_at is not null as done,
              coalesce(opus.media_name, original.media_name) as media_name,
              c.created_at::text as checked_at,
              original.organization_id
         from app_private.capture_voice_parts p
         join app_private.capture_voice_checks c on c.track_id = p.track_id
         cross join lateral (
           select * from app_public.capture_track_versions
            where track_id = p.track_id
            order by is_complete desc, created_at desc limit 1
         ) v
         join app_public.medias original on original.id = v.media_id
         left join app_public.medias opus on opus.id = v.opus_media_id
        where p.track_id = $1
          and exists (select 1 from app_public.capture_tracks t
                        join app_public.projects on projects.id = t.project_id
                       where t.id = p.track_id and projects.deleted_at is null)
        order by p.start_ms`,
      [trackId],
    ),
  );
  if (!rows.length) return;

  const save = (block: Block, lines: Line[]) =>
    withPgClient((client) =>
      // Together, and only if the voices haven't been searched for again
      client.query(
        `with done as (
           update app_private.capture_voice_parts set transcribed_at = now()
            where track_id = $1 and start_ms = any($2::int[])
              and transcribed_at is null
              and exists (select 1 from app_private.capture_voice_checks
                           where track_id = $1 and created_at = $6::timestamptz)
           returning 1
         )
         insert into app_private.capture_transcript_lines
           (track_id, start_ms, end_ms, text)
         select $1, l.* from unnest($3::int[], $4::int[], $5::text[]) l
          where exists (select 1 from done)`,
        [
          trackId,
          block.parts.map((part) => part.startMs),
          lines.map((line) => line.startMs),
          lines.map((line) => line.endMs),
          lines.map((line) => line.text),
          rows[0]!.checked_at,
        ],
      ),
    );

  const partsOf = (done: boolean) =>
    rows
      .filter((row) => row.done === done)
      .map((row) => ({ startMs: row.start_ms, endMs: row.end_ms }));
  const blocks = toBlocks(partsOf(false));
  for (const block of blocks.filter(isTooShort)) await save(block, []);
  const wanted = blocks.filter((block) => !isTooShort(block));
  if (!wanted.length) return;

  let hasWorked = toBlocks(partsOf(true)).some((block) => !isTooShort(block));
  const send = async (block: Block, audio: Buffer): Promise<void> => {
    if (isTooShort(block)) return void (await save(block, []));
    try {
      const lines = await transcribeBlock(transcribeAudio, block, audio);
      hasWorked = true;
      await save(block, lines);
    } catch (err) {
      const halves =
        hasWorked && isRefused(err) ? splitBlock(block, audio) : null;
      if (!halves) throw err;
      let failure: unknown;
      for (const half of halves) {
        await send(half.block, half.audio).catch((e) => (failure ??= e));
      }
      if (failure) throw failure;
    }
  };

  const { store } = new media[
    process.env.STORAGE_TYPE as "file" | "s3"
  ].mediaHandler(withPgClient);
  const failures: unknown[] = [];
  const shouldStop = () =>
    failures.some(isBlocked) ||
    failures.filter((err) => !isRefused(err)).length >= MAX_FAILURES ||
    (!hasWorked && failures.length >= MAX_REFUSED);
  const unread = new Set(wanted);
  const owner = { organizationId: rows[0]!.organization_id, userId: null };
  await trackAi(withPgClient, "recordings.transcribe", owner, () =>
    withLocalCopy(store, rows[0]!.media_name, async (file) => {
      const running = new Set<Promise<void>>();
      try {
        for await (const { block, audio } of readBlocks(
          decodeSpeech(file),
          wanted,
        )) {
          unread.delete(block);
          const work = send(block, audio)
            .catch((err) => void failures.push(err))
            .finally(() => running.delete(work));
          running.add(work);
          if (running.size >= BLOCKS_AT_ONCE) await Promise.race(running);
          if (shouldStop()) break;
        }
      } finally {
        await Promise.all(running);
      }
    }),
  );
  if (failures.length) throw failures.find(isBlocked) ?? failures[0];
  // The audio ended before them
  for (const block of unread) await save(block, []);
  logger.info({ trackId, blocks: wanted.length }, "capture transcribe: saved");
};

export default task;
