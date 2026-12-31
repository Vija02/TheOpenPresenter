--! Previous: sha1:8bd31a72606aee523d485e21a5ebbac21a268522
--! Hash: sha1:f3f39fbc1713ff6b6029c03412ca0a42535e0659

--! split: 1-current.sql
-- Enter migration here

--! split: 100-reset.sql
drop trigger if exists _900_release on app_private.recording_medias;
drop trigger if exists _900_claim_media on app_private.project_document_updates;
drop trigger if exists _900_claim_media on app_private.project_document_checkpoints;
drop function if exists app_private.tg_recording_medias__release();
drop function if exists app_private.tg_project_document_updates__claim_media();
drop function if exists app_private.tg_project_document_checkpoints__claim_media();
drop table if exists app_private.recording_medias;
drop function if exists app_private.recorded_media_ids(bytea);
drop function if exists app_private.uuid_from_media_id(text);
drop policy if exists hide_deleted on app_public.medias;
alter table app_public.medias drop column if exists deleted_at;

--! split: 200-media-ids.sql
create function app_private.uuid_from_media_id(media_id text) returns uuid
  language sql immutable strict parallel safe
  set search_path to 'pg_catalog', 'public', 'pg_temp'
as $$
  with bits as (
    select string_agg(
      (strpos('0123456789abcdefghjkmnpqrstvwxyz', c) - 1)::bit(5)::text, ''
      order by i
    ) as b
    from unnest(string_to_array(substring(media_id from 7), null))
      with ordinality as x(c, i)
  )
  select (
    select string_agg(
      to_hex(substring(b from 3 + 4 * n for 4)::bit(4)::int), '' order by n
    )
    from generate_series(0, 31) as n
  )::uuid
  from bits
  where media_id ~ '^media_[0-7][0-9a-hjkmnp-tv-z]{25}$'
$$;

-- The media ids in a Yjs document or update.
create function app_private.recorded_media_ids(data bytea) returns setof uuid
  language sql immutable strict parallel safe
  set search_path to 'pg_catalog', 'public', 'pg_temp'
as $$
  select distinct app_private.uuid_from_media_id(r.k[1])
  from regexp_matches(encode(data, 'escape'), 'media_[0-9a-z]{26}', 'g') as r(k)
  where position('media_'::bytea in data) > 0
$$;

--! split: 300-media-deleted-at.sql
alter table app_public.medias add column deleted_at timestamptz;
comment on column app_public.medias.deleted_at is
  E'@omit\nWhen it was deleted. A file a recording shows is kept, so the recording still plays; it is hidden everywhere else.';

-- Restrictive, so it applies on top of every other policy
create policy hide_deleted on app_public.medias as restrictive
  for select using (deleted_at is null);

--! split: 400-recording-medias.sql
-- The files each project's recording shows. They stay while it does, which is
-- as long as the project row does: soft-deleted projects keep theirs.
create table app_private.recording_medias (
  project_id uuid not null references app_public.projects(id) on delete cascade,
  media_id uuid not null references app_public.medias(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (project_id, media_id)
);
create index on app_private.recording_medias (media_id);

create function app_private.tg_project_document_updates__claim_media() returns trigger
  language plpgsql
  security definer
  set search_path to 'pg_catalog', 'public', 'pg_temp'
as $$
begin
  insert into app_private.recording_medias (project_id, media_id)
  select distinct p.id, m.id
  from inserted i
  join app_public.projects p on p.id = i.project_id
  cross join lateral app_private.recorded_media_ids(i.update) as f(media_id)
  join app_public.medias m
    on m.id = f.media_id and m.organization_id = p.organization_id
  on conflict do nothing;
  return null;
end;
$$;

create function app_private.tg_project_document_checkpoints__claim_media() returns trigger
  language plpgsql
  security definer
  set search_path to 'pg_catalog', 'public', 'pg_temp'
as $$
begin
  insert into app_private.recording_medias (project_id, media_id)
  select distinct p.id, m.id
  from inserted i
  join app_public.projects p on p.id = i.project_id
  cross join lateral app_private.recorded_media_ids(i.state) as f(media_id)
  join app_public.medias m
    on m.id = f.media_id and m.organization_id = p.organization_id
  on conflict do nothing;
  return null;
end;
$$;

-- Whoever writes them, the recorder or cloud sync
create trigger _900_claim_media
  after insert on app_private.project_document_updates
  referencing new table as inserted
  for each statement
  execute function app_private.tg_project_document_updates__claim_media();
create trigger _900_claim_media
  after insert on app_private.project_document_checkpoints
  referencing new table as inserted
  for each statement
  execute function app_private.tg_project_document_checkpoints__claim_media();

--! split: 500-release-recording-medias.sql
create function app_private.tg_recording_medias__release() returns trigger
  language plpgsql
  security definer
  set search_path to 'pg_catalog', 'public', 'pg_temp'
as $$
declare
  v_is_user_uploaded boolean;
begin
  select is_user_uploaded into v_is_user_uploaded
  from app_public.medias
  where id = OLD.media_id and deleted_at is not null;

  if found and not exists (
    select 1 from app_private.recording_medias where media_id = OLD.media_id
  ) then
    perform graphile_worker.add_job(
      'medias__delete',
      json_build_object('id', OLD.media_id, 'onlyIfUnlinked', not v_is_user_uploaded),
      job_key => 'medias__delete_unclaimed:' || OLD.media_id
    );
  end if;

  return OLD;
end;
$$;

create trigger _900_release
  after delete on app_private.recording_medias
  for each row
  execute function app_private.tg_recording_medias__release();

--! split: 900-claim-existing-recordings.sql
select graphile_worker.add_job(
  'recordings__claim_media',
  job_key => 'recordings__claim_media'
);
