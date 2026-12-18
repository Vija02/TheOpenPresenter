--! Previous: sha1:aba28efaaf538d6594739d705ed921b91ab6b9da
--! Hash: sha1:1ddafc151291f2b99c4376e9b6d94cb69237fc91

--! split: 1-current.sql
-- Enter migration here

--! split: 100-audio-recording.sql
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
    raise exception 'Give it a name of up to 100 characters' using errcode = 'CHECK';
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

create or replace function app_public.register_capture_source(
  project_id uuid, device_key text, label text, kind text
) returns text as $$
declare
  project app_public.projects;
begin
  if kind not in ('camera', 'audio') then
    raise exception 'Unknown kind of device' using errcode = 'CHECK';
  end if;
  project := app_hidden.lock_project_for_capture(project_id);
  return app_hidden.claim_capture_source(
    project.organization_id, project.id, device_key, label, kind
  );
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;
comment on function app_public.register_capture_source(uuid, text, text, text) is
  E'Makes this device a camera or audio interface for the project. Returns the credential it records with.';
grant execute on function app_public.register_capture_source(uuid, text, text, text) to :DATABASE_VISITOR;

create or replace function app_public.current_capture_takes()
returns setof app_public.capture_takes as $$
  select t.* from app_public.capture_takes t
    join app_public.organizations o on o.id = t.organization_id
   where o.experimental_features_enabled
     and t.organization_id in (select app_public.current_user_member_organization_ids())
     and t.started_at <= now() and t.stopped_at is null and t.cancelled_at is null
     and (t.stops_at is null or t.stops_at > now())
   order by t.started_at, t.id;
$$ language sql stable set search_path to pg_catalog, public, pg_temp;
comment on function app_public.current_capture_takes() is
  E'Recordings going on now in the user''s organizations, for devices that record whatever starts.';
grant execute on function app_public.current_capture_takes() to :DATABASE_VISITOR;

create or replace function app_public.projects_audio_sources(project app_public.projects)
returns setof app_public.capture_sources as $$
  select * from app_public.capture_sources s
   where s.project_id = project.id and s.removed_at is null and s.kind = 'audio'
   order by s.created_at, s.id;
$$ language sql stable set search_path to pg_catalog, public, pg_temp;

comment on function app_public.projects_audio_sources(app_public.projects) is
  E'The audio devices that record with this project, on any computer, on or off, oldest first.';

create or replace function app_public.set_capture_source_enabled(source_id uuid, is_enabled boolean)
returns app_public.capture_sources as $$
declare
  source app_public.capture_sources;
begin
  select * into source from app_public.capture_sources s
   where s.id = source_id and s.removed_at is null;
  if source.id is null then
    raise exception 'Device not found' using errcode = 'NTFND';
  end if;
  perform app_hidden.lock_project_for_capture(source.project_id);
  update app_public.capture_sources s set is_enabled = set_capture_source_enabled.is_enabled
   where s.id = source.id and s.is_enabled <> set_capture_source_enabled.is_enabled;
  select * into source from app_public.capture_sources s where s.id = source_id;
  return source;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.set_capture_source_enabled(uuid, boolean) is
  E'Turns a camera or audio device on or off. Off, it doesn''t record with the project.';

create or replace function app_public.rename_capture_source(source_id uuid, label text)
returns app_public.capture_sources as $$
declare
  source app_public.capture_sources;
begin
  select * into source from app_public.capture_sources s where s.id = source_id;
  if source.id is null then
    raise exception 'Device not found' using errcode = 'NTFND';
  end if;
  perform app_hidden.lock_project_for_capture(source.project_id);
  if length(trim(label)) not between 1 and 100 then
    raise exception 'Give it a name of up to 100 characters' using errcode = 'CHECK';
  end if;
  update app_public.capture_sources s set label = trim(rename_capture_source.label)
   where s.id = source.id
  returning * into source;
  return source;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.rename_capture_source(uuid, text) is
  E'Renames a camera or audio device.';

create or replace function app_public.remove_capture_source(source_id uuid)
returns app_public.capture_sources as $$
declare
  source app_public.capture_sources;
begin
  select * into source from app_public.capture_sources s where s.id = source_id;
  if source.id is null then
    raise exception 'Device not found' using errcode = 'NTFND';
  end if;
  perform app_hidden.lock_project_for_capture(source.project_id);
  update app_public.capture_sources s set is_enabled = false, removed_at = now()
   where s.id = source.id
  returning * into source;
  -- The sign-out trigger deletes its secret
  return source;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.remove_capture_source(uuid) is
  E'Removes a camera or audio device from the project and signs it out. Its recordings are kept.';
