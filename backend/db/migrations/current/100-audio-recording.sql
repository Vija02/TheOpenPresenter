alter table app_public.capture_sources
  add column if not exists kind text not null default 'camera'
    check (kind in ('camera', 'audio'));
comment on column app_public.capture_sources.kind is
  E'`camera`, or `audio` for an audio interface with a track per channel.';

alter table app_public.capture_tracks
  add column if not exists group_id uuid,
  add column if not exists channels int[],
  add column if not exists label text check (length(label) <= 100),
  add column if not exists sample_rate int check (sample_rate > 0),
  add column if not exists frame_count bigint check (frame_count >= 0),
  add column if not exists dropouts jsonb;
comment on column app_public.capture_tracks.group_id is
  E'Audio tracks with the same one start at the same sample.';
comment on column app_public.capture_tracks.channels is
  E'The device''s channels in this track, from 1. Two are a stereo pair.';
comment on column app_public.capture_tracks.frame_count is
  E'Samples per channel. Against the start and end times, shows how fast the device''s clock runs.';
comment on column app_public.capture_tracks.dropouts is
  E'Where lost audio was replaced by silence: a list of `atFrame`, `frames` and `cause`.';

drop function if exists app_hidden.claim_capture_source(uuid, uuid, text, text);
-- Returns `<source id>:<secret>`. No permission check: callers do that
create or replace function app_hidden.claim_capture_source(
  organization_id uuid, project_id uuid, device_key text, label text,
  kind text default 'camera'
) returns text as $$
declare
  claimed_id uuid;
  secret text := encode(gen_random_bytes(32), 'hex');
begin
  if length(device_key) not between 8 and 64 then
    raise exception 'Invalid device' using errcode = 'CHECK';
  end if;
  if length(trim(label)) not between 1 and 100 then
    raise exception 'Give the camera a name of up to 100 characters' using errcode = 'CHECK';
  end if;
  -- A removed camera starts afresh; otherwise it keeps its name and on/off
  insert into app_public.capture_sources as s
    (organization_id, project_id, device_key, label, kind)
  values (
    claim_capture_source.organization_id, claim_capture_source.project_id,
    claim_capture_source.device_key, trim(claim_capture_source.label),
    claim_capture_source.kind
  )
  on conflict on constraint capture_sources_project_id_device_key_key do update set
    label = case when s.removed_at is null then s.label else excluded.label end,
    is_enabled = s.is_enabled or s.removed_at is not null,
    removed_at = null
  returning s.id into claimed_id;
  insert into app_private.capture_source_secrets (source_id, secret_hash)
  values (claimed_id, encode(digest(secret, 'sha256'), 'hex'))
  on conflict on constraint capture_source_secrets_pkey do update set
    secret_hash = excluded.secret_hash, last_seen_at = now();
  return claimed_id || ':' || secret;
end;
$$ language plpgsql volatile set search_path to pg_catalog, public, pg_temp;

create or replace function app_public.projects_cameras(project app_public.projects)
returns setof app_public.capture_sources as $$
  select * from app_public.capture_sources s
   where s.project_id = project.id and s.removed_at is null and s.kind = 'camera'
   order by s.created_at, s.id;
$$ language sql stable set search_path to pg_catalog, public, pg_temp;

create or replace function app_private.tg_capture_track_versions__tag_media() returns trigger as $$
declare
  new_tags text[];
begin
  select array['recording', s.kind] into new_tags
    from app_public.capture_tracks t
    join app_public.capture_sources s on s.id = t.source_id
    where t.id = NEW.track_id;
  update app_public.medias
    set tags = tags || array(
      select t from unnest(new_tags) t where t <> all(tags)
    )
    where id = NEW.media_id and not tags @> new_tags;
  return NEW;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;
