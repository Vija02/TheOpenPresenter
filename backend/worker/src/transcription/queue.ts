import { QUIET_DB, saveSilent } from "./levels";

type Queryable = {
  query: (text: string, values?: unknown[]) => Promise<{ rows: any[] }>;
};

/** Off until a model is chosen */
export const canTranscribe = () => !!process.env.AI_RECORDINGS_TRANSCRIBE_MODEL;

/** Only recently saved recordings, so switching this on doesn't send years of them */
const LOOK_BACK = "3 days";
/** Tracks of a recording are finished one by one */
const SETTLE = "15 minutes";
/** Opus copies are far quicker to fetch, so wait a while for them */
const WAIT_FOR_OPUS = "2 hours";

// One at a time, after anything people are waiting for. 8 attempts outlast
// about half an hour of storage being down
const JOB = `queue_name := 'capture_voices', priority := 20, max_attempts := 8`;

/** Listens to audio tracks that start together, once they've all been saved */
export const queueDetectVoice = async (client: Queryable) => {
  const { rows } = await client.query(
    `with tracks as (
       select t.id, coalesce(t.group_id, t.id) as group_key, v.*,
              c.pieces_included as checked, l.pieces_included as listened,
              u.join_status, u.last_seen_at
         from app_public.capture_tracks t
         join app_public.capture_sources s on s.id = t.source_id
         join app_public.capture_takes k on k.id = t.take_id
         join app_public.projects p on p.id = t.project_id
         join app_public.organizations o on o.id = t.organization_id
         left join app_private.capture_track_uploads u on u.track_id = t.id
         left join app_private.capture_voice_checks c on c.track_id = t.id
         left join app_private.capture_voice_levels l on l.track_id = t.id
         left join lateral (
           select pieces_included, created_at, opus_media_id, peak_db
             from app_public.capture_track_versions
            where track_id = t.id
            order by is_complete desc, created_at desc limit 1
         ) v on true
        where s.kind = 'audio' and k.cancelled_at is null
          and p.deleted_at is null and not o.is_practice
     )
     select group_key, array_agg(id) filter (
              where pieces_included > coalesce(listened, 0)
              and coalesce(peak_db > $1, true)
            ) as track_ids,
            array_agg(id) filter (
              where pieces_included > coalesce(listened, 0) and peak_db <= $1
            ) as silent_ids
       from tracks
      group by group_key
     having not exists (
              -- Failed ones stay here, so they aren't tried forever
              select 1 from graphile_worker.jobs
               where starts_with(key, 'capture_voices:' || group_key)
            )
        and bool_or(pieces_included > coalesce(checked, 0))
        and max(created_at) between now() - interval '${LOOK_BACK}'
                                and now() - interval '${SETTLE}'
        and coalesce(bool_and(last_seen_at < now() - interval '${SETTLE}'), true)
        and not coalesce(bool_or(join_status in ('queued', 'running')), false)
        and (bool_and(opus_media_id is not null) filter (where pieces_included is not null)
             or max(created_at) < now() - interval '${WAIT_FOR_OPUS}')`,
    [QUIET_DB],
  );
  for (const row of rows) {
    const { group_key: groupKey, track_ids: trackIds } = row;
    if (row.silent_ids) await saveSilent(client, row.silent_ids);
    if (!trackIds) await queueCompareMics(client, groupKey);
    else {
      // All in one statement, as a group with any job is left alone
      await client.query(
        `select graphile_worker.add_job(
                  'capture_tracks__detect_voice',
                  json_build_object('trackId', id, 'groupKey', $1::text),
                  job_key := 'capture_voices:' || $1::text || ':' || id, ${JOB}
                )
           from unnest($2::uuid[]) id`,
        [groupKey, trackIds],
      );
    }
  }
  return rows.length;
};

/** Compares the mics, if there are none left to listen to */
export const queueCompareMics = (client: Queryable, groupKey: string) =>
  client.query(
    `select graphile_worker.add_job(
              'capture_tracks__compare_mics', json_build_object('groupKey', $1::text),
              job_key := 'capture_voices:' || $1::text, ${JOB}
            )
      where not exists (
              select 1 from app_public.capture_tracks t
               where coalesce(t.group_id, t.id) = $1::uuid
                 and exists (select 1 from app_public.capture_track_versions
                              where track_id = t.id)
                 and not exists (select 1 from app_private.capture_voice_levels
                                  where track_id = t.id)
            )`,
    [groupKey],
  );

export const retryTranscriptions = async (client: Queryable) => {
  const { rows } = await client.query(
    `select graphile_worker.add_job(
              'capture_tracks__transcribe', json_build_object('trackId', c.track_id),
              job_key := 'capture_transcribe:' || c.track_id,
              priority := 20, max_attempts := 2
            )
       from app_private.capture_voice_checks c
       join app_public.capture_tracks t on t.id = c.track_id
       join app_public.projects p on p.id = t.project_id
      where c.created_at > now() - interval '7 days' and p.deleted_at is null
        and exists (select 1 from app_private.capture_voice_parts
                     where track_id = c.track_id and transcribed_at is null)
        and not exists (
              select 1 from graphile_worker.jobs j
               where j.key = 'capture_transcribe:' || c.track_id
                 and (j.attempts < j.max_attempts or j.locked_at is not null
                      or j.updated_at > now() - interval '6 hours')
            )`,
  );
  return rows.length;
};
