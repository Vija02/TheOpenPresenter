--! Previous: sha1:37e7a94fe784461e7314a15dc2f1a2d67362ab7a
--! Hash: sha1:15824f86c77a1186835e1d0dcdafb5cfab383ace

--! split: 1-current.sql
alter table app_public.capture_track_versions
  drop column if exists opus_media_id;

-- Opus copy of an audio version, for playback
alter table app_public.capture_track_versions
  add column opus_media_id uuid references app_public.medias(id) on delete set null;

create index on app_public.capture_track_versions (opus_media_id);
