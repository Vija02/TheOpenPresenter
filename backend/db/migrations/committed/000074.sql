--! Previous: sha1:6e7b9211257cfb072f349cdd072deb8eae8b72ee
--! Hash: sha1:21a4db27947599451ec87b5bbe960475f5165436

--! split: 100-reset.sql
drop table if exists app_private.project_recording_sync;

alter table app_public.cloud_sync_runs
  drop column if exists clock_offset_ms;

drop trigger if exists _010_id_in_commit_order
  on app_private.project_document_updates;
drop trigger if exists _010_id_in_commit_order
  on app_private.project_document_checkpoints;
drop function if exists app_private.tg__recording_id_in_commit_order();

drop index if exists app_private.project_document_updates_project_uid;
drop index if exists app_private.project_document_updates_project_id;
alter table app_private.project_document_updates
  drop column if exists synced_from;

drop index if exists app_private.project_document_checkpoints_project_uid;
drop index if exists app_private.project_document_checkpoints_project_id;
drop index if exists app_private.project_document_checkpoints_project_origin_id;
alter table app_private.project_document_checkpoints
  drop column if exists uid,
  drop column if exists origin,
  drop column if exists synced_from;

--! split: 300-recording-sync.sql
-- uid is unique per project, so one database can be both sides (e2e).
-- synced_from: the pushing studio, so the cloud doesn't serve rows back to it
alter table app_private.project_document_updates
  drop constraint if exists project_document_updates_uid_key,
  add column if not exists synced_from uuid;
create unique index if not exists project_document_updates_project_uid
  on app_private.project_document_updates (project_id, uid);
create index if not exists project_document_updates_project_id
  on app_private.project_document_updates (project_id, id);

-- Without a checkpoint, the other side can't rebuild a project it never opened
alter table app_private.project_document_checkpoints
  add column if not exists uid uuid not null default gen_random_uuid(),
  add column if not exists origin text not null default 'local'
    check (origin in ('local', 'synced')),
  add column if not exists synced_from uuid;
create unique index if not exists project_document_checkpoints_project_uid
  on app_private.project_document_checkpoints (project_id, uid);
create index if not exists project_document_checkpoints_project_id
  on app_private.project_document_checkpoints (project_id, id);

-- Ids in commit order per project, so a sync cursor never passes a row still
-- being written (the recorder and pushes write at the same time)
create or replace function app_private.tg__recording_id_in_commit_order()
  returns trigger language plpgsql as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.project_id::text, 0));
  new.id := nextval(pg_get_serial_sequence(tg_table_schema || '.' || tg_table_name, 'id'));
  return new;
end $$;
drop trigger if exists _010_id_in_commit_order
  on app_private.project_document_updates;
create trigger _010_id_in_commit_order
  before insert on app_private.project_document_updates
  for each row execute function app_private.tg__recording_id_in_commit_order();
drop trigger if exists _010_id_in_commit_order
  on app_private.project_document_checkpoints;
create trigger _010_id_in_commit_order
  before insert on app_private.project_document_checkpoints
  for each row execute function app_private.tg__recording_id_in_commit_order();

-- Studio side. Pulled ids are the cloud's
create table app_private.project_recording_sync (
  project_id uuid primary key references app_public.projects on delete cascade,
  cloud_host text not null,
  cloud_project_id uuid not null,
  pushed_update_id bigint not null default 0,
  pushed_checkpoint_id bigint not null default 0,
  pulled_update_id bigint not null default 0,
  pulled_checkpoint_id bigint not null default 0
);
alter table app_private.project_recording_sync enable row level security;

-- Rows replay in time order across both sides, so a wrong clock shuffles them
alter table app_public.cloud_sync_runs
  add column clock_offset_ms integer;
