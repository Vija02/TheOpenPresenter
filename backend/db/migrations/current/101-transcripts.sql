drop table if exists app_private.capture_transcript_lines;

alter table app_private.capture_voice_parts
  drop column if exists transcribed_at,
  add column transcribed_at timestamptz;

comment on column app_private.capture_voice_parts.transcribed_at is
  E'Also set when nothing was said. Null while it still needs transcribing.';

create table app_private.capture_transcript_lines (
  id bigint generated always as identity primary key,
  track_id uuid not null references app_private.capture_voice_checks(track_id) on delete cascade,
  start_ms integer not null,
  end_ms integer not null check (end_ms >= start_ms),
  text text not null
);

create index on app_private.capture_transcript_lines (track_id, start_ms);

alter table app_private.capture_transcript_lines enable row level security;

comment on table app_private.capture_transcript_lines is
  E'What was said into a mic, as AI heard it. Includes anything said before and after the service.';
comment on column app_private.capture_transcript_lines.start_ms is
  E'From the start of the track.';
