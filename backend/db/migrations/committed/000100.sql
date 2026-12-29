--! Previous: sha1:c9da87f37587cf682dea0d8916ba5a480e1712c4
--! Hash: sha1:75f32936ecc69ba3b62b50cf3ea828632d8f9e84

--! split: 1-current.sql
-- Enter migration here

--! split: 100-voices.sql
drop table if exists app_private.capture_voice_levels;
drop table if exists app_private.capture_voice_parts;
drop table if exists app_private.capture_voice_checks cascade;

alter table app_public.capture_track_versions
  drop column if exists peak_db,
  add column peak_db real;

comment on column app_public.capture_track_versions.peak_db is
  E'@omit\nLoudest moment of an audio version in dBFS, never below -60. Null until its waveform is made.';

-- Kept only while a recording's mics are being listened to
create table app_private.capture_voice_levels (
  track_id uuid primary key references app_public.capture_tracks(id) on delete cascade,
  pieces_included integer not null,
  voice bytea,
  level bytea
);

alter table app_private.capture_voice_levels enable row level security;

comment on table app_private.capture_voice_levels is
  E'When a mic hears a voice and how loud it is, every 32 ms. Deleted once the mics are compared.';
comment on column app_private.capture_voice_levels.voice is
  E'A byte each: 1 for a voice. Null if the track can''t be read, empty if it is silent.';
comment on column app_private.capture_voice_levels.level is
  E'A 32-bit float each, in dBFS. Null or empty like `voice`.';

create table app_private.capture_voice_checks (
  track_id uuid primary key references app_public.capture_tracks(id) on delete cascade,
  result text not null check (result in ('voice', 'silent', 'no_voice', 'room_mic', 'unreadable')),
  pieces_included integer not null,
  created_at timestamptz not null default now()
);

alter table app_private.capture_voice_checks enable row level security;

comment on table app_private.capture_voice_checks is
  E'Whether each mic of a recording has a voice of its own.';
comment on column app_private.capture_voice_checks.result is
  E'Only `voice` has parts. A `room_mic` mostly hears what other mics have better.';
comment on column app_private.capture_voice_checks.pieces_included is
  E'How much of the track there was. Checked again once there is more.';

create table app_private.capture_voice_parts (
  track_id uuid not null references app_private.capture_voice_checks(track_id) on delete cascade,
  start_ms integer not null,
  end_ms integer not null check (end_ms > start_ms),
  primary key (track_id, start_ms)
);

alter table app_private.capture_voice_parts enable row level security;

comment on table app_private.capture_voice_parts is
  E'When someone speaks or sings into a mic, from the start of its track.';

--! split: 101-transcripts.sql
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
