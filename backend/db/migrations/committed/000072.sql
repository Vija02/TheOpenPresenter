--! Previous: sha1:851d5431fbb25206d58cb75e5721fbe021da04d8
--! Hash: sha1:72939fa34b15abf35fa1e82f4707acab3faa0e0e

--! split: 100-reset.sql
drop table if exists app_private.project_document_checkpoints;
drop table if exists app_private.project_document_updates;

alter table app_public.cloud_connections
  drop column if exists cloud_user_id,
  drop column if exists cloud_user_name;

--! split: 300-project-recording.sql
-- Project recording
create table app_private.project_document_updates (
  id bigint primary key generated always as identity,
  -- Same on every instance, so synced rows are not inserted twice
  uid uuid not null unique default gen_random_uuid(),
  project_id uuid not null references app_public.projects on delete cascade,
  created_at timestamptz not null,
  origin text not null default 'local' check (origin in ('local', 'synced')),
  source text not null check (source in ('connection', 'server')),
  -- Users and screens don't sync, so these are null on synced rows
  author_user_id uuid references app_public.users on delete set null,
  author_screen_id uuid references app_public.screens on delete set null,
  -- Auto-login changes: the cloud account of the project's cloud connection
  author_cloud_user_id uuid,
  -- Synced rows and auto-login rows: the name as text
  author_name text,
  update bytea not null
);

create index on app_private.project_document_updates (project_id, created_at);
create index on app_private.project_document_updates (project_id, origin, id);
create index on app_private.project_document_updates (author_user_id);
create index on app_private.project_document_updates (author_screen_id);

alter table app_private.project_document_updates enable row level security;

comment on table app_private.project_document_updates is
  E'Every change to a project document, with when and by whom. Replayed on top of a checkpoint.';

create table app_private.project_document_checkpoints (
  id bigint primary key generated always as identity,
  project_id uuid not null references app_public.projects on delete cascade,
  created_at timestamptz not null,
  -- Highest local update id already included in `state`
  upto_update_id bigint,
  reason text not null check (reason in ('load', 'interval', 'unload')),
  state bytea not null,
  -- sha256 of `state`, to skip writing a checkpoint when nothing changed
  state_hash text not null
);

create index on app_private.project_document_checkpoints (project_id, created_at);

alter table app_private.project_document_checkpoints enable row level security;

comment on table app_private.project_document_checkpoints is
  E'Full document state at a moment, so replays need not start from the beginning. Not synced.';

-- Auto-login changes are attributed to this account
alter table app_public.cloud_connections
  add column cloud_user_id uuid,
  add column cloud_user_name text;
