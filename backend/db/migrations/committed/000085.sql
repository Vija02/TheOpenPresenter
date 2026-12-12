--! Previous: sha1:7d72e8978e304e2a698cf491ea91d8277782426d
--! Hash: sha1:35607c95bef803890d4f3fd5dfafeb10469038de

--! split: 100-reset.sql
drop function if exists app_public.create_capture_invite(uuid);
drop function if exists app_public.register_capture_camera(uuid, text, text);
drop function if exists app_public.set_capture_source_enabled(uuid, boolean);
drop function if exists app_hidden.claim_capture_source(uuid, uuid, text, text);
drop function if exists app_public.projects_cameras(app_public.projects);
drop function if exists app_public.capture_sources_latest_track(app_public.capture_sources);
drop function if exists app_public.rename_capture_source(uuid, text);
drop function if exists app_public.remove_capture_source(uuid);
drop function if exists app_public.capture_sources_last_seen_at(app_public.capture_sources);
drop function if exists app_public.capture_tracks_upload_status(app_public.capture_tracks);
drop function if exists app_public.capture_tracks_bytes_to_upload(app_public.capture_tracks);

drop table if exists app_private.capture_invites cascade;
drop table if exists app_private.capture_track_pieces cascade;
drop table if exists app_private.capture_track_uploads cascade;
drop table if exists app_private.capture_source_secrets cascade;
drop table if exists app_public.capture_track_versions cascade;
drop table if exists app_public.capture_tracks cascade;
drop table if exists app_public.capture_sources cascade;
drop function if exists app_private.tg_capture_tracks__delete_pieces() cascade;
drop function if exists app_private.tg_capture_sources__sign_out_removed() cascade;

--! split: 300-capture-cameras.sql
-- `device_key` is `<browser id>:<webcam hash>`: the same device finds the same row
create table app_public.capture_sources (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app_public.organizations(id) on delete cascade,

  project_id uuid not null references app_public.projects(id) on delete cascade,
  device_key text not null check (length(device_key) between 8 and 64),
  label text not null check (length(label) between 1 and 100),
  is_enabled boolean not null default true,
  removed_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, device_key)
);
create index on app_public.capture_sources (organization_id);

comment on table app_public.capture_sources is
  E'@cloudSync\n@cloudSyncConflict cloudWins\n@omit create,update,delete\nA device turned on as a camera for a project.';
-- Knowing it would let someone claim the camera and sign its device out
comment on column app_public.capture_sources.device_key is
  E'@omit\nWhich browser and webcam it is.';
comment on constraint capture_sources_project_id_device_key_key on app_public.capture_sources is
  E'@omit';
comment on column app_public.capture_sources.is_enabled is
  E'Whether it records when the project does. Turned on and off from the device or the project.';
comment on column app_public.capture_sources.removed_at is
  E'Removed from the project''s cameras; its device is signed out. Its videos are kept.';

-- A camera that restarts mid-recording starts another track
create table app_public.capture_tracks (
  -- Made by the device, so it can record before it reaches the server
  id uuid primary key,

  organization_id uuid not null references app_public.organizations(id) on delete cascade,
  project_id uuid not null references app_public.projects(id) on delete cascade,

  take_id uuid not null references app_public.capture_takes(id) on delete cascade,
  source_id uuid not null references app_public.capture_sources(id) on delete cascade,

  mime_type text not null check (length(mime_type) <= 200),
  -- Server time: the device's clock corrected by `clock_offset_ms`
  started_at timestamptz not null,
  clock_offset_ms int not null default 0,
  ended_at timestamptz,
  ended_reason text check (ended_reason in (
    'stopped', 'interrupted', 'track_ended', 'max_duration', 'storage_full'
  )),
  piece_count int check (piece_count >= 0),
  duration_ms bigint check (duration_ms >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on app_public.capture_tracks (organization_id);
create index on app_public.capture_tracks (project_id);
create index on app_public.capture_tracks (take_id);
create index on app_public.capture_tracks (source_id);

comment on table app_public.capture_tracks is
  E'@cloudSync\n@cloudSyncConflict cloudWins\n@omit create,update,delete\nOne camera''s video in a recording, or one part of it after the camera restarted.';

-- Partial joins come first; the newest version is the one to show
create table app_public.capture_track_versions (
  id uuid primary key default gen_random_uuid(),

  organization_id uuid not null references app_public.organizations(id) on delete cascade,

  project_id uuid not null references app_public.projects(id) on delete cascade,
  track_id uuid not null references app_public.capture_tracks(id) on delete cascade,
  media_id uuid not null references app_public.medias(id) on delete cascade,
  pieces_included int not null check (pieces_included >= 0),
  is_complete boolean not null,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on app_public.capture_track_versions (organization_id);
create index on app_public.capture_track_versions (project_id);
create index on app_public.capture_track_versions (track_id, created_at desc);
create index on app_public.capture_track_versions (media_id);

comment on table app_public.capture_track_versions is
  E'@cloudSync\n@cloudSyncConflict cloudWins\n@omit create,update,delete\nA video joined from a track''s pieces.';

create trigger _100_timestamps
  before insert or update on app_public.capture_sources
  for each row execute procedure app_private.tg__timestamps();
create trigger _100_timestamps
  before insert or update on app_public.capture_tracks
  for each row execute procedure app_private.tg__timestamps();
create trigger _100_timestamps
  before insert or update on app_public.capture_track_versions
  for each row execute procedure app_private.tg__timestamps();

-- Private, and kept off the synced table so check-ins aren't synced changes
create table app_private.capture_source_secrets (
  source_id uuid primary key references app_public.capture_sources(id) on delete cascade,
  secret_hash text not null,
  last_seen_at timestamptz not null default now()
);

-- Changes every few seconds: kept off the synced table for the same reason
create table app_private.capture_track_uploads (
  track_id uuid primary key references app_public.capture_tracks(id) on delete cascade,
  -- As reported by the device; *_received is what this server has
  pieces_recorded int not null default 0,
  bytes_recorded bigint not null default 0,
  pieces_received int not null default 0,
  bytes_received bigint not null default 0,
  -- Pieces 0..n-1 are all here: only an unbroken run can be joined
  contiguous_pieces int not null default 0,
  last_seen_at timestamptz not null default now(),
  closing_at timestamptz,
  join_status text not null default 'none'
    check (join_status in ('none', 'queued', 'running', 'done', 'failed')),
  -- Set on the last failed attempt; the sweep retries with backoff
  join_failed_at timestamptz,
  join_retries int not null default 0,
  -- Closed after going quiet: further pieces are refused
  pieces_deleted_at timestamptz
);

-- The bytes live in the piece store; deleted once joined
create table app_private.capture_track_pieces (
  track_id uuid not null references app_public.capture_tracks(id) on delete cascade,
  seq int not null check (seq >= 0),
  size int not null,
  sha256 text not null,
  received_at timestamptz not null default now(),
  primary key (track_id, seq)
);

create table app_private.capture_invites (
  token_hash text primary key,
  organization_id uuid not null references app_public.organizations(id) on delete cascade,
  project_id uuid not null references app_public.projects(id) on delete cascade,
  created_by uuid references app_public.users(id) on delete set null,
  expires_at timestamptz not null
);
create index on app_private.capture_invites (project_id);
create index on app_private.capture_invites (organization_id);
create index on app_private.capture_invites (created_by);
create index on app_private.capture_invites (expires_at);

--! split: 400-capture-camera-functions.sql
create function app_public.create_capture_invite(project_id uuid) returns text as $$
declare
  project app_public.projects;
  token text := encode(gen_random_bytes(24), 'hex');
begin
  project := app_hidden.lock_project_for_capture(project_id);
  delete from app_private.capture_invites i where i.expires_at < now();
  insert into app_private.capture_invites
    (token_hash, organization_id, project_id, created_by, expires_at)
  values (
    encode(digest(token, 'sha256'), 'hex'), project.organization_id, project.id,
    app_public.current_user_id(), now() + interval '1 day'
  );
  return token;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.create_capture_invite(uuid) is
  E'A code that turns devices into cameras for the project. It works for a day.';

-- Returns `<camera id>:<secret>`. No permission check: callers do that
create function app_hidden.claim_capture_source(
  organization_id uuid, project_id uuid, device_key text, label text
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
    (organization_id, project_id, device_key, label)
  values (
    claim_capture_source.organization_id, claim_capture_source.project_id,
    claim_capture_source.device_key, trim(claim_capture_source.label)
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

create function app_public.register_capture_camera(
  project_id uuid, device_key text, label text
) returns text as $$
declare
  project app_public.projects;
begin
  project := app_hidden.lock_project_for_capture(project_id);
  return app_hidden.claim_capture_source(project.organization_id, project.id, device_key, label);
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.register_capture_camera(uuid, text, text) is
  E'Makes this device a camera for the project. Returns the credential it records with.';

create function app_public.set_capture_source_enabled(source_id uuid, is_enabled boolean)
returns app_public.capture_sources as $$
declare
  source app_public.capture_sources;
begin
  select * into source from app_public.capture_sources s
   where s.id = source_id and s.removed_at is null;
  if source.id is null then
    raise exception 'Camera not found' using errcode = 'NTFND';
  end if;
  perform app_hidden.lock_project_for_capture(source.project_id);
  update app_public.capture_sources s set is_enabled = set_capture_source_enabled.is_enabled
   where s.id = source.id and s.is_enabled <> set_capture_source_enabled.is_enabled;
  select * into source from app_public.capture_sources s where s.id = source_id;
  return source;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.set_capture_source_enabled(uuid, boolean) is
  E'Turns a camera on or off. Off, it doesn''t record with the project.';

create function app_public.rename_capture_source(source_id uuid, label text)
returns app_public.capture_sources as $$
declare
  source app_public.capture_sources;
begin
  select * into source from app_public.capture_sources s where s.id = source_id;
  if source.id is null then
    raise exception 'Camera not found' using errcode = 'NTFND';
  end if;
  perform app_hidden.lock_project_for_capture(source.project_id);
  if length(trim(label)) not between 1 and 100 then
    raise exception 'Give the camera a name of up to 100 characters' using errcode = 'CHECK';
  end if;
  update app_public.capture_sources s set label = trim(rename_capture_source.label)
   where s.id = source.id
  returning * into source;
  return source;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.rename_capture_source(uuid, text) is
  E'Renames a camera.';

-- Soft delete: hard-deleting would cascade to its tracks
create function app_public.remove_capture_source(source_id uuid)
returns app_public.capture_sources as $$
declare
  source app_public.capture_sources;
begin
  select * into source from app_public.capture_sources s where s.id = source_id;
  if source.id is null then
    raise exception 'Camera not found' using errcode = 'NTFND';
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
  E'Removes a camera from the project and signs its device out. Its videos are kept.';

create function app_public.capture_sources_last_seen_at(source app_public.capture_sources)
returns timestamptz as $$
  select s.last_seen_at from app_private.capture_source_secrets s
   where s.source_id = source.id;
$$ language sql stable security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.capture_sources_last_seen_at(app_public.capture_sources) is
  E'When the camera last checked in with this server. Null if it never has.';

create function app_public.capture_tracks_upload_status(track app_public.capture_tracks)
returns text as $$
  select case
    when u.track_id is null then null
    -- Closed after going quiet: what's saved is final
    when u.pieces_deleted_at is not null then 'done'
    when track.piece_count is null then 'recording'
    when track.piece_count = 0 then 'done'
    when u.contiguous_pieces < track.piece_count then 'uploading'
    when u.join_status = 'failed' then 'failed'
    -- Still done if someone deleted the video afterwards
    when u.join_status = 'done' then 'done'
    when exists (
      select 1 from app_public.capture_track_versions v
       where v.track_id = track.id and v.is_complete
    ) then 'done'
    else 'processing'
  end
  from (select track.id) t
  left join app_private.capture_track_uploads u on u.track_id = track.id;
$$ language sql stable security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.capture_tracks_upload_status(app_public.capture_tracks) is
  E'`recording`, `uploading`, `processing`, `done` or `failed`. Null on a server the camera doesn''t upload to.';

create function app_public.capture_tracks_bytes_to_upload(track app_public.capture_tracks)
returns bigint as $$
  select greatest(u.bytes_recorded - u.bytes_received, 0)
    from app_private.capture_track_uploads u
   where u.track_id = track.id;
$$ language sql stable security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.capture_tracks_bytes_to_upload(app_public.capture_tracks) is
  E'How much the camera has recorded that hasn''t reached this server yet.';

create function app_public.projects_cameras(project app_public.projects)
returns setof app_public.capture_sources as $$
  select * from app_public.capture_sources s
   where s.project_id = project.id and s.removed_at is null
   order by s.created_at, s.id;
$$ language sql stable set search_path to pg_catalog, public, pg_temp;

comment on function app_public.projects_cameras(app_public.projects) is
  E'The devices used as cameras for this project, on or off, oldest first.';

create function app_public.capture_sources_latest_track(source app_public.capture_sources)
returns app_public.capture_tracks as $$
  select * from app_public.capture_tracks t
   where t.source_id = source.id
   order by t.started_at desc, t.id desc
   limit 1;
$$ language sql stable set search_path to pg_catalog, public, pg_temp;

comment on function app_public.capture_sources_latest_track(app_public.capture_sources) is
  E'What the camera recorded last, to show how its upload is going.';

--! split: 800-capture-camera-policies.sql
-- GraphQL writes go through the functions; these write policies are for cloud
-- sync, which writes as the member.

alter table app_public.capture_sources enable row level security;
alter table app_public.capture_tracks enable row level security;
alter table app_public.capture_track_versions enable row level security;
alter table app_private.capture_source_secrets enable row level security;
alter table app_private.capture_track_uploads enable row level security;
alter table app_private.capture_track_pieces enable row level security;
alter table app_private.capture_invites enable row level security;

create policy select_for_org_member on app_public.capture_sources
  for select using (
    organization_id in (select app_public.current_user_member_organization_ids())
  );
create policy insert_for_org_member on app_public.capture_sources
  for insert with check (
    organization_id in (select app_public.current_user_member_organization_ids())
    and project_id in (
      select p.id from app_public.projects p
       where p.organization_id = capture_sources.organization_id
    )
  );
create policy update_for_org_member on app_public.capture_sources
  for update using (
    organization_id in (select app_public.current_user_member_organization_ids())
  ) with check (
    organization_id in (select app_public.current_user_member_organization_ids())
    and project_id in (
      select p.id from app_public.projects p
       where p.organization_id = capture_sources.organization_id
    )
  );
create policy delete_for_org_member on app_public.capture_sources
  for delete using (
    organization_id in (select app_public.current_user_member_organization_ids())
  );

-- A track's recording and camera must be the same project's
create policy select_for_org_member on app_public.capture_tracks
  for select using (
    organization_id in (select app_public.current_user_member_organization_ids())
  );
create policy insert_for_org_member on app_public.capture_tracks
  for insert with check (
    organization_id in (select app_public.current_user_member_organization_ids())
    and project_id in (
      select p.id from app_public.projects p
       where p.organization_id = capture_tracks.organization_id
    )
    and take_id in (
      select t.id from app_public.capture_takes t
       where t.project_id = capture_tracks.project_id
    )
    and source_id in (
      select s.id from app_public.capture_sources s
       where s.project_id = capture_tracks.project_id
    )
  );
create policy update_for_org_member on app_public.capture_tracks
  for update using (
    organization_id in (select app_public.current_user_member_organization_ids())
  ) with check (
    organization_id in (select app_public.current_user_member_organization_ids())
    and project_id in (
      select p.id from app_public.projects p
       where p.organization_id = capture_tracks.organization_id
    )
    and take_id in (
      select t.id from app_public.capture_takes t
       where t.project_id = capture_tracks.project_id
    )
    and source_id in (
      select s.id from app_public.capture_sources s
       where s.project_id = capture_tracks.project_id
    )
  );
create policy delete_for_org_member on app_public.capture_tracks
  for delete using (
    organization_id in (select app_public.current_user_member_organization_ids())
  );

create policy select_for_org_member on app_public.capture_track_versions
  for select using (
    organization_id in (select app_public.current_user_member_organization_ids())
  );
create policy insert_for_org_member on app_public.capture_track_versions
  for insert with check (
    organization_id in (select app_public.current_user_member_organization_ids())
    and track_id in (
      select t.id from app_public.capture_tracks t
       where t.organization_id = capture_track_versions.organization_id
         and t.project_id = capture_track_versions.project_id
    )
    and media_id in (
      select m.id from app_public.medias m
       where m.organization_id = capture_track_versions.organization_id
    )
  );
create policy update_for_org_member on app_public.capture_track_versions
  for update using (
    organization_id in (select app_public.current_user_member_organization_ids())
  ) with check (
    organization_id in (select app_public.current_user_member_organization_ids())
    and track_id in (
      select t.id from app_public.capture_tracks t
       where t.organization_id = capture_track_versions.organization_id
         and t.project_id = capture_track_versions.project_id
    )
    and media_id in (
      select m.id from app_public.medias m
       where m.organization_id = capture_track_versions.organization_id
    )
  );
create policy delete_for_org_member on app_public.capture_track_versions
  for delete using (
    organization_id in (select app_public.current_user_member_organization_ids())
  );

grant select, insert, update, delete on app_public.capture_sources to :DATABASE_VISITOR;
grant select, insert, update, delete on app_public.capture_tracks to :DATABASE_VISITOR;
grant select, insert, update, delete on app_public.capture_track_versions to :DATABASE_VISITOR;

--! split: 900-capture-camera-triggers.sql
-- Tells the project's remotes to fetch its recordings again
create trigger _500_gql_notify
  after insert or update or delete on app_public.capture_sources
  for each row execute procedure app_public.tg__graphql_subscription(
    'captureUpdate', 'graphql:capture:$1', 'project_id'
  );
create trigger _500_gql_notify
  after insert or update or delete on app_public.capture_tracks
  for each row execute procedure app_public.tg__graphql_subscription(
    'captureUpdate', 'graphql:capture:$1', 'project_id'
  );
create trigger _500_gql_notify
  after insert or update or delete on app_public.capture_track_versions
  for each row execute procedure app_public.tg__graphql_subscription(
    'captureUpdate', 'graphql:capture:$1', 'project_id'
  );

-- Pieces live in file/S3 storage, which no cascade reaches
create function app_private.tg_capture_tracks__delete_pieces() returns trigger as $$
begin
  perform graphile_worker.add_job(
    'capture_tracks__delete_pieces', json_build_object('trackId', OLD.id)
  );
  return OLD;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;
create trigger _900_delete_pieces
  after delete on app_public.capture_tracks
  for each row execute procedure app_private.tg_capture_tracks__delete_pieces();

-- Also covers removals arriving by sync
create function app_private.tg_capture_sources__sign_out_removed() returns trigger as $$
begin
  delete from app_private.capture_source_secrets x where x.source_id = NEW.id;
  return NEW;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;
create trigger _900_sign_out_removed
  after insert or update of removed_at on app_public.capture_sources
  for each row when (NEW.removed_at is not null)
  execute procedure app_private.tg_capture_sources__sign_out_removed();
