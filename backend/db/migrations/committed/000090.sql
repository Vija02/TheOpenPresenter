--! Previous: sha1:1ddafc151291f2b99c4376e9b6d94cb69237fc91
--! Hash: sha1:41e71eec10bdf6d70dd3b25a5b5eccfc04368e06

--! split: 1-current.sql
alter table app_public.capture_track_versions
  drop column if exists peaks_media_id;

-- Waveform of an audio version: one byte per 1/50 s, 0 = -60 dBFS, 255 = 0 dBFS
alter table app_public.capture_track_versions
  add column peaks_media_id uuid references app_public.medias(id) on delete set null;
  
create index on app_public.capture_track_versions (peaks_media_id);
